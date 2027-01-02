// app-phases.js -- Phases: the blocks a goal is actually run in.
//
// One part of the former single app.js (see docs/ARCHITECTURE.md > "Source layout"). Classic
// <script>, loaded after app-goals.js; see that file's header for what load order does and
// doesn't constrain.
//
// ---- Why two levels ----
// Anchoring a goal is normally a fight between two fields: type a date and it computes a rate, type
// a rate and it computes a date, and the two overwrite each other forever. Putting them at
// DIFFERENT levels dissolves that. The goal holds the destination and the deadline. Each phase
// holds how hard you're pushing during it -- aggressive early, gentler when you're tired -- and
// nothing derives one from the other. The app just reports whether the phases you planned add up to
// the goal you set, and whether what you've actually done matches the phase you're in.
//
// ---- Dates are DERIVED, never stored ----
// A phase stores its LENGTH, not its start. Phases run back to back from the goal's start date, so
// every start is a running sum of the lengths before it.
//
// The scope called for a stored startDate. Deriving it is strictly better, because the rule that
// matters most here -- "extend a phase and every later phase, and every deload inside them, pushes
// out by the same amount" -- stops being an operation that has to remember to rewrite N records and
// becomes a property of the model. Extending is one number changing. There is nothing to fall out
// of sync, which is the same reason the goal's required rate is computed on every read instead of
// stored.
//
// What it costs is the ability to represent a GAP between phases. That's the right trade: an
// unplanned stretch in the middle of a goal isn't something you schedule. Both ends are reported
// instead -- a plan running past the target date, or leaving weeks at the end unplanned, shows up
// in the summary line rather than being silently allowed.
//
// ---- What a phase owns ----
// A weight phase owns a RATE and a CALORIE TARGET. An exercise block owns a PLAN. Each goal kind
// therefore claims exactly one scarce resource, which is what lets both run at once with no
// precedence rule to remember.
//
// The single deliberate exception is a DELOAD: it cuts training volume, which the training goal
// owns, and also wants maintenance calories, which the weight goal owns. calorieTargetForDate()
// makes that the top rung, because eating at a deficit through a deload defeats the point of it.

// Cut / Maintain / Bulk are the LABELS; the stored keys stay deficit/maintain/surplus. The keys are
// never user-visible and carry the sign, so renaming them would be churn for nothing -- but the
// words people actually use for these are cut and bulk, so that's what the screen says.
//
// "Maintain", not "Maintenance": the select sits in a third of a phone-width card and the longer
// word truncates to "Maintena" behind the dropdown arrow. It's also the better label -- all three
// are then what you're DOING rather than what state you're in.
const PHASE_DIRECTIONS = [
  { key: 'deficit',  label: 'Cut',      sign: -1, verb: 'losing' },
  { key: 'maintain', label: 'Maintain', sign:  0, verb: 'holding' },
  { key: 'surplus',  label: 'Bulk',     sign: +1, verb: 'gaining' },
];
const PHASE_DEFAULT_WEEKS = 8;
const PHASE_MAX_WEEKS = 52;
// A phase's rate is a number you can see and edit, so it's stored rounded to two decimals of
// %bw/wk -- otherwise the screen would show 0.84 while the arithmetic quietly used 0.83671, and
// checking the app's work by hand would give a different answer than the app.
//
// The cost is that a plan can only ever land within that rounding error of its target: a freshly
// seeded 22-week phase comes out a fifth of a pound off. Reporting that as "short of target" would
// be the app nagging about its own rounding, so anything inside this counts as reaching it. Half a
// pound is an order of magnitude below a single day's water swing.
const PHASE_TARGET_TOLERANCE_LB = 0.5;

function phaseDirection(key) {
  return PHASE_DIRECTIONS.find(d => d.key === key) || PHASE_DIRECTIONS[0];
}
// phaseSignedPct() moved to app-weight-plan.js, where the rate schedule it now has to average over
// lives. Direction still carries the sign and a stored rate is still only a magnitude.

// ---- ONE timeline ----
//
// Phases used to belong to a goal, and there were two independent sequences -- weight phases and
// training blocks -- that could overlap and neither of which could exist without first creating a
// goal. That is now inverted: the PHASE is the record, and a goal is something it optionally carries.
// "Working out" with no goal at all is a first-class state rather than a thing you had to invent a
// fake goal to express.
//
// Dates stay DERIVED, for the reason they always were: phases run back to back, so extending one
// pushes every later one out as a property of the model rather than an operation that has to
// remember to rewrite N records. The anchor is now a single STATE.phaseOrigin instead of one
// start date per goal.
//
// A PERPETUAL phase (weeks == null) runs until something replaces it. It has no end date, so it must
// be last -- nothing can be scheduled after a phase that never finishes. loadState() enforces that.
function phaseIsPerpetual(phase) { return !phase || phase.weeks == null; }

// The weight a projection compounds from: the 7-day trailing average as of a date. Deliberately the
// same line the Body Weight chart draws, so a projection and the chart can never disagree about what
// you currently weigh -- one number, one definition.
//
// It averages whatever entries fall in the window, so "a full week of weigh-ins" and "one weigh-in
// that week" are the same operation rather than two cases.
//
// Falls back to a weigh-in up to 14 days old, then gives up rather than guessing. 14 because that is
// already this app's bound for "too stale to report an honest rate" (GOAL_RATE_MIN_DAYS), and
// because a month is long enough to be several pounds wrong in either direction.
const PHASE_START_WEIGHT_MAX_STALE_DAYS = 14;
function trendWeightOn(dateStr) {
  const list = (STATE.weightLog || [])
    .filter(e => e.weightLb != null && e.date <= dateStr)
    .map(e => ({ date: e.date, value: Number(e.weightLb) }))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!list.length) return null;
  const asOf = list[list.length - 1].date;
  if (daysBetween(asOf, dateStr) > PHASE_START_WEIGHT_MAX_STALE_DAYS) return null;
  const avg = trailingAverage(list, WEIGHT_TREND_WINDOW_DAYS);
  return { weightLb: avg[avg.length - 1], asOf };
}
// Null, not a guess, when there's nothing recent enough -- the screen asks for a weight instead.
function phaseOriginWeightLb() {
  const t = trendWeightOn(programNutritionStart() || todayStr());
  return t ? t.weightLb : null;
}
// Where the active Phase's nutrition track starts -- what STATE.phaseOrigin used to be.
function programNutritionStart() {
  const tl = programTrackTimeline(activeProgram(), 'nutrition');
  return tl.length ? tl[0].startDate : null;
}

// Everything positional about the phase sequence, in one walk: when each runs, what weight the plan
// expects it to start and end at, and whether it's behind, on, or ahead of today. Every read goes
// through here rather than recomputing a start date at the call site.
function phaseTimeline() { return phaseTimelineFor(activeProgram()); }
// The nutrition track of ANY Phase, with weight projections, in the old entry shape.
function phaseTimelineFor(program) {
  const today = todayStr();
  const startTl = programTrackTimeline(program, 'nutrition');
  const origin = startTl.length ? startTl[0].startDate : (program && program.startDate);
  const t0 = origin ? trendWeightOn(origin) : null;
  let weightLb = t0 ? t0.weightLb : null;
  // The NUTRITION track: weight projections, rates and calories are all its business. Each entry
  // keeps the old shape -- `phase` is the block -- so every caller reading entry.phase.weightGoal /
  // .calorieTarget / .label works unchanged. The training track has trainingTimeline().
  return startTl.map(t => {
    const phase = t.block;
    const perpetual = t.perpetual;
    const weeks = t.weeks;
    const startDate = t.startDate;
    const endDate = t.endDate;
    // A block that has already STARTED compounds from what you actually weighed when it began; a
    // future one chains from the plan. (See the history of this rule in git: it's what stops a stale
    // origin from poisoning every projection after it.)
    const measured = startDate <= today ? trendWeightOn(startDate) : null;
    const startWeightLb = measured ? measured.weightLb : weightLb;
    let endWeightLb = null;
    if (!perpetual && startWeightLb != null) {
      endWeightLb = startWeightLb;
      for (let w = 0; w < weeks; w++) endWeightLb *= 1 + phaseRateForWeek(phase, w) / 100;
    }
    weightLb = endWeightLb;
    return {
      phase, block: phase, track: 'nutrition', program: t.program, index: t.index,
      weeks, startDate, endDate, perpetual,
      startWeightLb, endWeightLb,
      plannedLbPerWeek: startWeightLb == null ? null
        : endWeightLb == null ? startWeightLb * phaseSignedPct(phase) / 100
        : (endWeightLb - startWeightLb) / weeks,
      state: today < startDate ? 'future' : (endDate && today > endDate) ? 'past' : 'current',
      band: phaseHasWeightGoal(phase)
        ? rateBand(phaseWeightGoal(phase).direction, phaseSignedPct(phase))
        : null,
    };
  });
}
// The training track, in the same entry shape (`phase` is the block).
function trainingTimeline(program) {
  return programTrackTimeline(program === undefined ? activeProgram() : program, 'training').map(t => Object.assign(t, { phase: t.block }));
}

// Which phase covers a date. The choke point every later step reads through -- the calorie target,
// the exercise plan and the meal plan all answer "what was in effect on this day?" and none of them
// should re-derive the walk.
//
// No `kind` any more: there is one sequence, so at most one phase can cover a date and there is
// nothing to disambiguate. A perpetual phase covers everything from its start onward.
function phaseForDate(dateStr) {
  return phaseTimelineFor(programForDate(dateStr)).find(s =>
    dateStr >= s.startDate && (s.endDate == null || dateStr <= s.endDate)) || null;
}
// The phase you're in right now, which is what most callers actually mean.
function currentPhase() { return phaseForDate(todayStr()); }

// The phase whose plans govern a date, including the case where the date is past the end of
// everything planned. Both plan resolvers read through this so they can never disagree about which
// phase a day belongs to.
//
// 'carried' is the deliberate answer to "the block ended, now what?". A plan that was working
// doesn't stop working because a date passed, so it simply continues and the editor says that it's
// doing so rather than silently reverting you to nothing. It can only happen when the last phase is
// finite -- a perpetual one never ends, so nothing is ever past it.
//
// Returns null only for a date BEFORE the first phase began, which is honest: there was no plan then.
function phaseOrCarriedForDate(dateStr) {
  const tl = phaseTimelineFor(programForDate(dateStr));
  if (!tl.length) return null;
  const hit = tl.find(s => dateStr >= s.startDate && (s.endDate == null || dateStr <= s.endDate));
  if (hit) return { entry: hit, carried: false };
  const last = tl[tl.length - 1];
  if (last.endDate && dateStr > last.endDate) return { entry: last, carried: true };
  return null;
}

// Where the plan as written actually LANDS. It used to answer "does this reach the goal?" -- whether
// the phases added up to a target weight by a target date, and by how much they fell short.
//
// There is no target weight any more, so there is nothing to fall short OF. You choose a rate and a
// length; the ending weight is the OUTPUT of those, not a thing to be chased. That inverts what this
// reports: not a verdict, just the number the plan arrives at, which is the honest version of what
// the old summary was approximating.
//
// Null while the projection can't be made -- no phases, no recent weigh-in to compound from, or a
// perpetual phase at the end with no end weight to report.
function phasePlanSummary() { return phasePlanSummaryFor(phaseTimeline()); }
function phasePlanSummaryFor(sched) {
  if (!sched || !sched.length) return null;
  const last = sched[sched.length - 1];
  return {
    endDate: last.endDate,
    endWeightLb: last.endWeightLb,
    startWeightLb: sched[0].startWeightLb,
    plannedWeeks: sched.reduce((s, x) => s + (x.weeks || 0), 0),
    perpetualTail: last.perpetual,
    covered: sched.length,
  };
}

// How a phase that has already started is actually going, as the mean of its weeks' rates -- the same
// weekly averaging the plan walk and the tracking table use, on the same grid, so a phase's Actual is
// the arithmetic of the week rows rather than a second opinion beside them.
//
// It used to read the 7-day trend line over the phase's whole span, which needed 14 days between the
// first and last weigh-in before it would say anything. Weekly averaging answers in the phase's
// second week, since one week's mean against the next is a rate.
function phaseActualRate(entry) {
  if (entry.state === 'future') return null;
  const until = entry.state === 'current' ? todayStr() : entry.endDate;
  return weeklyWeightRateBetween(weightWeekGridOrigin(), entry.startDate, until);
}

// ---- The exercise plan in effect ----
//
// An exercise goal owns training the way a weight goal owns calories, and each of its phases carries
// its own weekday->workout plan. Starting a new block therefore means BUILDING something rather than
// editing over the top of what you were doing, and last block's plan survives intact to look back at.
//
// STATE.exercisePlan keeps its meaning as the plan in effect before any phase exists -- so the
// Planner and Home behave exactly as they do now for anyone who never creates an exercise goal, and
// nothing had to be migrated into a phase to make this ship.
// A weekday plan is { 0..6: [entry] }, and an entry is { id, kind, refId }.
//
// `kind` was added on 2026-09-15 so a day could hold something other than a workout. It could
// have been a second nullable `skillId` beside `workoutId` -- half the edits and no migration --
// but two nullable fields where exactly one is ever set IS a discriminated union, with the rule
// living in a comment instead of in the data. That shape is what the Skill model spent a fortnight
// removing elsewhere; it doesn't get reintroduced here to save an afternoon.
const PLAN_ENTRY_KINDS = ['workout', 'skill', 'stack'];

// ---- Rotations ----
//
// A plan used to be keyed by WEEKDAY (0=Sun..6=Sat), which hard-codes a seven-day rotation. The
// classic every-other-day split -- A, rest, B, rest, C, rest, D, rest -- is eight days and cannot
// be written on a weekday grid at all: Workout A lands Monday this time and Tuesday next, and
// "Monday" stops meaning anything.
//
// So a plan is keyed by POSITION IN THE ROTATION instead: slot 0 is the phase's first day, and a
// date resolves to slot (daysSinceStart % rotationDays). A seven-day rotation on a phase starting
// Wednesday has slot 0 = Wednesday, and the editor labels it that way rather than pretending every
// week starts on Sunday. The weekday grid everyone used to have is exactly the N=7 case.
//
// The MEAL plan can either follow the workout rotation (so "eat more on training days" lines up
// by construction -- meal slot 0 IS workout slot 0) or stay on the calendar week, keyed by absolute
// weekday, for anyone whose eating runs on groceries and the work week rather than the split.
// One choice, not a second free-running length: two rotations that drift against each other would
// make the alignment meaningless.
const ROTATION_DAYS_DEFAULT = 7;
const ROTATION_DAYS_MIN = 2;
const ROTATION_DAYS_MAX = 14;
const MEAL_ROTATIONS = ['week', 'workout'];
function rotationDaysOf(phase) {
  const n = Math.round(Number(phase && phase.workoutRotationDays));
  return (n >= ROTATION_DAYS_MIN && n <= ROTATION_DAYS_MAX) ? n : ROTATION_DAYS_DEFAULT;
}

function emptyRotationPlan(n) {
  const out = {};
  for (let i = 0; i < n; i++) out[i] = [];
  return out;
}

// ---- When a rotation is actually fixed ----
//
// "Once the phase starts" was the wrong test, and it made the rotation effectively unchangeable.
// A fresh install has exactly ONE phase, perpetual and current from day one, so its rotation was
// locked before anyone had trained a single session -- and the only way out was CHANGE…, which ends
// the block you're in. Setting up a five-day split meant burning a phase you never trained, and the
// dialog for it talked about ending a phase rather than about rotations, so it read as broken.
//
// What the lock is FOR is not changing the plan out from under sessions you've already logged
// against it: the slots are keyed to this number, so reshaping them mid-block moves what "day 3"
// meant. A phase you haven't trained in yet has nothing to move. So the test is whether anything is
// logged inside it, not whether the calendar has reached it.
//
// A past phase stays locked whatever it holds -- editing a finished block rewrites the record of
// what you did, which is a different thing from planning.
function phaseHasLoggedSessions(entry) {
  if (!entry) return false;
  const today = todayStr();
  // A perpetual phase has no end date, and a current one runs to today whatever its end says.
  const end = (entry.endDate && entry.endDate < today) ? entry.endDate : today;
  return sessionsLoggedBetween(entry.startDate, end).length > 0;
}
function rotationIsLocked(entry) {
  if (!entry) return true;
  if (entry.state === 'future') return false;
  if (entry.state === 'past') return true;
  return phaseHasLoggedSessions(entry);
}
function mealRotationOf(phase) {
  return (phase && phase.mealRotation === 'workout') ? 'workout' : 'week';
}
// How many slots a phase's meal plan has: seven absolute weekdays, or the workout rotation's length.
function mealSlotsOf(phase) {
  if (mealRotationOf(phase) !== 'workout') return 7;
  // A nutrition block carries its own meal-rotation length (it used to borrow the phase's workout
  // rotation; the two tracks are separate now).
  const n = Math.round(Number(phase && (phase.mealRotationDays || phase.workoutRotationDays)));
  return (n >= ROTATION_DAYS_MIN && n <= ROTATION_DAYS_MAX) ? n : ROTATION_DAYS_DEFAULT;
}
// The seven-slot case, kept under its old name because it's what the tests and the two former
// global plans were written against.
const EMPTY_WEEK_PLAN = () => emptyRotationPlan(7);

// Which slot a date falls in. `entry` is a phaseTimeline() entry -- the rotation is anchored at the
// phase's start, and a date past a finite phase's end keeps counting, so a carried-forward plan
// simply continues its rotation rather than restarting.
function workoutSlotFor(entry, dateStr) {
  const n = rotationDaysOf(entry.phase);
  return ((daysBetween(entry.startDate, dateStr) % n) + n) % n;
}
function mealSlotFor(entry, dateStr) {
  const saved = mealPlanById(entry.phase.mealPlanId);
  if (saved) return mealPlanSlotOn(saved, dateStr);
  if (mealRotationOf(entry.phase) === 'workout') {
    const n = mealSlotsOf(entry.phase);
    return ((daysBetween(entry.startDate, dateStr) % n) + n) % n;
  }
  return new Date(dateStr + 'T12:00:00').getDay();
}
// The week of its phase a date sits in, 1-based -- the "WEEK 3 / 12" figure. Motivating precisely
// because it's derived: it can't drift from the calendar, and it can't be forgotten.
function weekOfPhase(entry, dateStr) {
  return Math.floor(daysBetween(entry.startDate, dateStr) / 7) + 1;
}

// What's planned on a date, resolved all the way through: which phase, which plan, which slot.
// Every reader goes through these two rather than indexing a plan by weekday, which is the whole
// change -- a weekday index silently assumes a seven-day rotation.
// What the plan says for a day, before OFF days and swaps (the day sheet lists these).
// The Phase's plan plus every program running that day (app-program-runs.js).
function rawPlannedWorkoutsOn(dateStr) { return mergeRunEntries(dateStr, phasePlannedOn(dateStr)); }
function phasePlannedOn(dateStr) {
  const eff = exercisePlanInEffect(dateStr);
  if (!eff.slotEntry) return [];
  // A Stack entry becomes its member workouts here, so nothing downstream has to know about it.
  return expandStackPlanEntries(eff.plan[workoutSlotFor(eff.slotEntry, dateStr)] || []);
}
// What you're actually down to do: an OFF day skips it, swaps replace (app-day-off.js).
function plannedWorkoutsOn(dateStr) {
  const extra = extraPlanEntries(dateStr);   // added to this date by hand, so a day off doesn't hide them (app-week.js)
  if (dayOffSkipsWorkouts(dateStr)) return extra;
  return applySwaps(dateStr, rawPlannedWorkoutsOn(dateStr)).concat(extra);
}
function rawPlannedMealsOn(dateStr) {
  const eff = mealPlanInEffect(dateStr);
  if (!eff.slotEntry) return [];
  return eff.plan[mealSlotFor(eff.slotEntry, dateStr)] || [];
}
function plannedMealsOn(dateStr) {
  const off = dayOffFor(dateStr);
  if (off && off.calories !== 'plan') return [];
  const eff = mealPlanInEffect(dateStr);
  if (!eff.slotEntry) return [];
  return eff.plan[mealSlotFor(eff.slotEntry, dateStr)] || [];
}

// A label for a slot in the editor. A seven-day rotation gets real weekday names counted from the
// phase's start (so a phase starting Wednesday reads Wed, Thu, Fri...); anything else gets "Day k".
// Either way the next real date it lands on is shown, because "Day 3" means nothing on its own but
// "Day 3 -- next Thu 18" does.
function rotationSlotLabel(entry, slot, kind) {
  const n = kind === 'meal' ? mealSlotsOf(entry.phase) : rotationDaysOf(entry.phase);
  if (kind === 'meal' && mealRotationOf(entry.phase) === 'week') return MEAL_PLAN_DAY_LABELS[slot];
  if (n === 7) return MEAL_PLAN_DAY_LABELS[new Date(shiftDate(entry.startDate, slot) + 'T12:00:00').getDay()];
  return 'Day ' + (slot + 1);
}
function rotationSlotNextDate(entry, slot, kind) {
  const n = kind === 'meal' ? mealSlotsOf(entry.phase) : rotationDaysOf(entry.phase);
  const today = todayStr();
  if (kind === 'meal' && mealRotationOf(entry.phase) === 'week') {
    const wd = new Date(today + 'T12:00:00').getDay();
    return shiftDate(today, (slot - wd + 7) % 7);
  }
  const cur = ((daysBetween(entry.startDate, today) % n) + n) % n;
  return shiftDate(today, (slot - cur + n) % n);
}
// The order slots are listed in. Weekday-keyed meal plans keep the Monday-first order the editor
// has always used; rotation-keyed plans list slot 0 first, since that's the phase's first day.
function rotationSlotOrder(entry, kind) {
  if (kind === 'meal' && mealRotationOf(entry.phase) === 'week') return MEAL_PLAN_DAY_ORDER.slice();
  const n = kind === 'meal' ? mealSlotsOf(entry.phase) : rotationDaysOf(entry.phase);
  return Array.from({ length: n }, (_, i) => i);
}

// A rotation that doesn't divide into the phase's length. Allowed -- the plan simply truncates at
// the end -- but said out loud, with the actual numbers, since both are known.
function rotationMisalignment(entry) {
  if (entry.perpetual) return null;
  const n = rotationDaysOf(entry.phase);
  const days = entry.weeks * 7;
  const rem = days % n;
  if (rem === 0) return null;
  return { rotationDays: n, weeks: entry.weeks, fullRotations: Math.floor(days / n), lastRotationDays: rem };
}
// `minutes` is meaningful only for a skill. A workout carries its own content -- the plan says
// WHICH workout and the workout says what to do -- but the block builder can't pick anything for
// a skill without a budget, which is why the practice starter asks for one. Optional, so a plan
// can say "a short Tuesday, a long Thursday" without forcing that call on every entry.
function planEntry(kind, refId, minutes) {
  const m = Math.round(Number(minutes) || 0);
  return { id: uid(), kind: kind || 'workout', refId: refId || null, minutes: m > 0 ? m : null };
}
// The one-time conversion, and the only place that knows the old shape. Idempotent: an entry
// that already has a `kind` is left exactly as it is, so this can run on every load forever.
function migrateWeekPlanEntries(plan) {
  if (!plan || typeof plan !== 'object') return;
  // Every slot the plan has -- a rotation may have more or fewer than seven.
  for (const k of Object.keys(plan)) {
    const d = Number(k);
    if (!Array.isArray(plan[d])) continue;
    plan[d] = plan[d].map(e => (e && e.kind)
      ? e
      : { id: (e && e.id) || uid(), kind: 'workout', refId: (e && e.workoutId) || null, minutes: null });
  }
}

// Which plan governs a given date, and why -- the single answer every reader and the editor share.
// Returns { plan, source, label, entry }:
//   'phase'   a phase covers this date and carries a plan
//   'carried' no phase covers it, but an earlier one's plan is still what you're running
//   'global'  no exercise phase has ever applied; STATE.exercisePlan
//
// 'carried' is the deliberate answer to "the goal ended, now what?". A plan that was working doesn't
// stop working because a date passed, so it simply continues and the Planner says that it's doing so
// rather than silently reverting you to a global plan you last touched months ago.
function exercisePlanInEffect(dateStr) {
  const eff = pgExercisePlanInEffect(dateStr);
  const entry = eff.entry ? Object.assign({}, eff.entry, { phase: eff.entry.block }) : null;
  if (!eff.sourceEntry) {
    return { plan: eff.plan, source: eff.source, label: entry && eff.source === 'activeRest' ? 'light activity' : null, entry, slotEntry: null };
  }
  // The slot entry's startDate IS the rotation anchor, so workoutSlotFor() / the slot labels keep
  // reading entry.startDate as "day 0" and stay right for a block whose rotation began earlier.
  const src = eff.sourceEntry;
  const slotEntry = Object.assign({}, src, { phase: src.block, startDate: shiftDate(src.startDate, Number(src.block.rotationAnchorDays) || 0) });
  return {
    plan: eff.plan,
    // 'activeRestDeload' for active rest's week 1 (the outgoing plan, lighter), as it always was.
    source: eff.source === 'carried' ? 'carried' : (eff.entry && eff.entry.block.restLead ? 'activeRestDeload' : 'phase'),
    label: eff.label,
    entry,
    slotEntry,
  };
}
// The plan alone, for the many callers that only want to read a weekday out of it.
// A deep copy, because a phase's plan must not alias the one it was seeded from -- sharing the
// object would make editing the new block silently rewrite the old one, which is the exact failure
// this whole feature exists to prevent.
function copyRotationPlan(plan, n, offset) {
  const out = emptyRotationPlan(n);
  const src = planSlotCount(plan);
  // Copies the slots that FIT and leaves the rest empty. Going 5 -> 8 you're usually adding a rest
  // day or a fourth session, not starting over; going 8 -> 5 drops three slots, and the caller
  // confirms before doing that.
  //
  // `offset` rotates the copy: new slot 0 reads from old slot `offset`. A phase seeded from the one
  // before it uses the slot the calendar had reached at the boundary, so the rotation CONTINUES
  // across it -- A, rest, B on the last three days of one phase is followed by rest, C, rest on
  // the first three of the next, not by A, rest, B all over again.
  const off = src ? ((Number(offset) || 0) % src + src) % src : 0;
  for (let d = 0; d < n; d++) {
    const from = src ? (d + off) % src : d;
    out[d] = ((plan && plan[from]) || []).map(e => ({ id: uid(), kind: e.kind || 'workout',
                                                      refId: e.refId || null, minutes: e.minutes || null }));
  }
  return out;
}
function copyWeekPlan(plan) { return copyRotationPlan(plan, 7); }
// The highest slot index a plan holds, so a copy or a count can walk whatever shape it has.
function planSlotCount(plan) {
  return plan ? Object.keys(plan).reduce((m, k) => Math.max(m, Number(k) + 1), 0) : 0;
}
// Workouts and practice counted SEPARATELY. Rolling them together would have a training block
// report a guitar session as training volume, which it isn't -- and this summary line is the one
// place someone reads a block's shape at a glance.
function weekPlanCount(plan) {
  let workouts = 0, practice = 0, days = 0;
  // Over whatever slots the plan has, not a hard-coded seven: a plan is a rotation now.
  const n = planSlotCount(plan);
  for (let d = 0; d < n; d++) {
    const filled = ((plan && plan[d]) || []).filter(e => e.refId);
    workouts += filled.filter(e => e.kind !== 'skill').length;
    practice += filled.filter(e => e.kind === 'skill').length;
    if (filled.length) days++;
  }
  return { workouts, practice, days, slots: n };
}

// ---- The meal plan in effect ----
//
// The same rule as the exercise plan above, applied to eating, and for the same reason: a weight
// phase already owns a calorieTarget, so a single global meal plan could only ever match ONE phase's
// number. Phase 1 at 2,100 and Phase 2 at 2,300 sharing one week of meals meant one of them was
// always planning against the wrong target. A phase's plan now belongs to the phase, so the meals
// are targeted at the goal the way the calories already were.
//
// It hangs off the WEIGHT goal, not the exercise one, because that is where calorieTarget lives --
// calorieTargetForDate() resolves through phaseForDate(dateStr) and this must agree with
// it. A meal plan answering to a training block while its calorie target answered to a weight phase
// would be two screens disagreeing about the same day.
//
// STATE.diet.mealPlan keeps its meaning as the plan in effect before any phase claims one, exactly
// as STATE.exercisePlan does -- so nothing had to be migrated to ship this, and anyone who never
// creates a weight goal sees the Meal Plan behave precisely as it always has.
// A meal plan is { 0..6: [entry] }, and an entry is { id, mealId }.
const EMPTY_MEAL_PLAN = () => emptyRotationPlan(7);
function mealPlanEntry(mealId) { return { id: uid(), mealId: mealId || null }; }

// Which meal plan governs a given date, and why. Returns { plan, source, label, entry } with the
// same sources exercisePlanInEffect() uses -- 'phase', 'carried', 'none'.
//
// Deliberately NO active-rest branch, which is the one place this departs from the exercise rule.
// A deload changes how MUCH you eat, not WHAT you eat, and calorieTargetForDate() already overrides
// the number to maintenance for those weeks. Swapping the week's meals out as well would be the same
// override applied twice, in two different units.
function mealPlanInEffect(dateStr) {
  const eff = pgMealPlanInEffect(dateStr);
  if (!eff.entry) return { plan: eff.plan, source: 'none', label: null, entry: null, slotEntry: null };
  const e = eff.entry;
  const entry = Object.assign({}, e, { phase: e.block });
  const slotEntry = Object.assign({}, entry, { startDate: shiftDate(e.startDate, Number(e.block.mealAnchorDays) || 0) });
  return { plan: eff.plan, source: eff.source === 'carried' ? 'carried' : 'phase', label: eff.label, entry, slotEntry };
}
// The plan alone, for the callers that only want to read a weekday out of it.
function activeMealPlan(dateStr) { return mealPlanInEffect(dateStr).plan; }

// A deep copy, for the same reason copyWeekPlan() is one: a phase's plan must not alias the plan it
// was seeded from, or editing the new block would silently rewrite the old one.
function copyMealPlan(plan, n, offset) {
  const slots = n || 7;
  const out = emptyRotationPlan(slots);
  const src = planSlotCount(plan);
  // Same rotation-continues-across-the-boundary rule as copyRotationPlan(); see its comment. A
  // weekday-keyed meal plan passes offset 0, since absolute weekdays don't shift at a phase edge.
  const off = src ? ((Number(offset) || 0) % src + src) % src : 0;
  for (let d = 0; d < slots; d++) {
    const from = src ? (d + off) % src : d;
    out[d] = ((plan && plan[from]) || []).map(e => mealPlanEntry(e.mealId));
  }
  return out;
}
// Every meal plan that exists, global and phase-owned alike -- for the sweeps that have to reach all
// of them, the way deleteWorkout() reaches every exercise plan. Deleting a meal used to leave its id
// behind in the one global plan; now that a plan exists per phase, one dangling reference would
// become one per phase, so the sweep has to be exhaustive rather than incidental.
function allMealPlans() {
  const out = [];
  (STATE.programs || []).forEach(p => ((p.nutrition && p.nutrition.blocks) || []).forEach(b => { if (b.mealPlan) out.push(b.mealPlan); }));
  allSavedMealPlans().forEach(p => out.push(p.week, p.split));
  return out;
}
// The same, for workouts -- deleteWorkout() has to reach every phase for exactly the same reason.
function allExercisePlans() {
  const out = [];
  (STATE.programs || []).forEach(p => ((p.training && p.training.blocks) || []).forEach(b => { if (b.exercisePlan) out.push(b.exercisePlan); }));
  return out;
}

// ---- Deloads ----
//
// A deload is a training concept as much as a nutrition one: reduced volume AND maintenance
// calories. All of it applies at DISPLAY time -- a saved workout is never edited, so turning a
// deload off restores the real numbers exactly rather than leaving a halved version behind.
//
// The levers, and why these defaults: cutting SETS is the primary one and needs no new data, since
// an exercise already carries a set count and the log grows rows to match. Cutting TARGET REPS makes
// a deload set lighter work rather than the same set fewer times. WEIGHT is held at 100% because
// holding load while cutting volume is the point -- but it goes down to 50% for the weeks you're
// beaten up. ACC EXERCISES on means accessories are still performed with the other three scalings
// applied; off drops them for the week.
const DELOAD_STYLE_DEFAULT = { setsPct: 50, repsPct: 50, weightPct: 100, accExercises: true };
const DELOAD_PCT_MIN = 50;
const DELOAD_PCT_MAX = 100;
const DELOAD_LEVERS = [
  { key: 'setsPct', label: 'Sets' },
  { key: 'repsPct', label: 'Target reps' },
  { key: 'weightPct', label: 'Weight' },
];

function deloadStyleOf(phase) {
  return Object.assign({}, DELOAD_STYLE_DEFAULT, (phase && phase.deloadStyle) || {});
}


// Which half of an active-rest span a date falls in, or null. 'deload' is week 1, 'light' the rest.
function activeRestKindForDate(dateStr) { return pgActiveRestKindForDate(dateStr); }

function dateIsDeloadWeek(dateStr) { return pgDateIsDeloadWeek(dateStr); }

// The whole active-rest span eats at maintenance, not just its deload week. Light activity is a
// planned break from training, and running a deficit through one wastes it the same way.
function dateIsMaintenanceWeek(dateStr) { return pgDateIsMaintenanceWeek(dateStr); }

// ---- Phase boundaries, for the charts ----
//
// Every phase start inside a window, so a chart can divide a year of weight data into the blocks it
// was actually produced by. One timeline now, so this is a filter rather than a merge of two.
function phaseBoundaryMarks(fromDate, toDate) {
  return phaseTimeline()
    .filter(s => s.startDate >= fromDate && s.startDate <= toDate)
    .map(s => ({ date: s.startDate, label: s.phase.label }));
}
function deloadStyleForDate(dateStr) { return pgDeloadStyleForDate(dateStr); }

// P-Zero (GZCL) opts out of the trailing week by default: that program already deloads as it goes,
// so stacking another one on top would be deloading a deload. Promoting one by hand still works --
// this is a default, not a prohibition.
function workoutOptsOutOfTrailingDeload(workout) {
  return !!(workout && workout.style === 'P-Zero (GZCL)');
}

// Whether a log counts as a deload FOR PROGRESSION -- the stamp, and only the stamp. Never the
// dates. An unstamped log predates this feature and is ordinary work; deriving it from dates would
// mean extending a phase silently rewrote which of your past sessions counted, which is exactly the
// corruption this whole section exists to prevent.
function logIsDeload(log) { return !!(log && log.deload); }

// ---- "Modded": a session you deliberately cut short ----
//
// A MOD IS A LABEL, NOT A MECHANISM, and that is the whole design. The progression semantics it
// would seem to need already exist and always have: both stage walks skip an entry with no logged
// reps (`if (!hasData) continue`), and the weight walks look back for the last entry that actually
// has a weight. An exercise you didn't do doesn't advance, doesn't fail, and doesn't trip a reset --
// the chain isn't broken, it just doesn't move. Anything you DID do progresses completely normally,
// and its sets count for PRs, because full-effort work is full-effort work whatever else you skipped.
//
// So this flag changes NO arithmetic anywhere. It exists because the app otherwise cannot tell a
// session you cut short from one you did in full -- both are simply "logged" -- and that difference
// is the whole point of looking back at a week. It is also why it is set by hand and never inferred:
// deciding on your behalf that you had a bad day is exactly the second-guessing this app doesn't do.
//
// Deliberately NOT a deload. A deload is scheduled, reduces load and volume across the session, and
// is excluded from progression and PRs outright. A mod is unscheduled, keeps full intensity on
// whatever you actually perform, and excludes nothing. They can both be true of one session.
function logIsModded(log) { return !!(log && log.modded); }
function setWorkoutModded(cycle, workoutId, on) {
  const log = getLog(cycle, workoutId);
  if (on) log.modded = true; else delete log.modded;
  saveState(); render();
}
function renderWorkoutModdedControl(cycle, workoutId) {
  const log = STATE.logs[logKey(cycle, workoutId)];
  const on = logIsModded(log);
  return `
    <div class="deload-bar${on ? ' deload-bar-on' : ''}" style="margin-top:6px;">
      <div class="deload-bar-head">
        <span>${on ? '<span class="deload-flag">MODDED</span> short session, on purpose' : 'Full session'}</span>
        <button class="btn btn-sm" onclick="setWorkoutModded(${cycle},'${workoutId}',${on ? 'false' : 'true'})">
          ${on ? 'FULL SESSION' : 'MARK MODDED'}
        </button>
      </div>
      ${on ? `<div class="phase-cal-note">Everything you actually log still progresses normally and still counts for PRs.
        What you skip simply doesn't move — no stage lost, no reset. This only marks the session so your week reads honestly.</div>` : ''}
    </div>`;
}

// THE choke point. All four cycle walks (t3HistoryBaseWeightLb, rpExHistoryBaseWeightLb,
// computeStageState, computeT3StageState) reach for STATE.logs[logKey(c, id)] the same way, and
// every one of them would be corrupted by a deload:
//
//   - the two backward walks take the first logged weight they find, so a 50% deload weight would
//     silently become the next cycle's base and STAY there;
//   - the two forward walks read reduced reps as a FAILED stage, so a deload wouldn't merely fail to
//     progress you, it would knock you back a stage and possibly trip needsReset.
//
// One function they all go through, rather than four guards free to drift apart. If workout A runs
// in cycles A1, A2, A3 and A2 is the deload, A3 progresses from A1.
function progressionLogFor(cycle, workoutId) {
  const log = STATE.logs[logKey(cycle, workoutId)];
  if (!log || logIsDeload(log)) return null;
  return log;
}

// What the screen should show for a cycle's workout: the stamp if there is one, otherwise whether
// the day it'd be logged on falls in a trailing deload week. Unlike progression, display is allowed
// to guess ahead of the stamp -- that's how a deload week shows reduced targets before you log
// anything into it.
function workoutDeloadState(cycle, workoutId) {
  const log = STATE.logs[logKey(cycle, workoutId)];
  const workout = getWorkout(workoutId);
  if (log && typeof log.deload === 'boolean') {
    return { on: log.deload, style: Object.assign(deloadStyleForDate(log.date || todayStr()), rpDeloadStyle(workout, log.date || todayStr()), log.deloadStyle || {}), source: 'log' };
  }
  const dateStr = (log && log.date) || todayStr();
  const on = deloadDueFor(workout, dateStr);
  // deloadStyle here too: a lever moved before the first set is logged has to show.
  return { on, style: Object.assign(deloadStyleForDate(dateStr), rpDeloadStyle(workout, dateStr), (log && log.deloadStyle) || {}), source: on ? 'week' : null };
}

// Freezes what actually happened, the first time anything is written into a log. Called from the set
// writers so no separate "start session" step is needed, and so a log that was never touched never
// acquires a misleading stamp.
function stampDeloadOnLog(log, workoutId) {
  if (!log || typeof log.deload === 'boolean') return;
  const workout = getWorkout(workoutId);
  log.deload = deloadDueFor(workout, log.date || todayStr());
}

// Promote a single workout to a deload, or demote one inside a deload week to full volume. Both
// directions, because one lift can need backing off while the others carry on -- forcing that
// decision to the whole week is what makes it wrong. Progression follows for free: log.deload is the
// only thing progressionLogFor() reads.
function setWorkoutDeload(cycle, workoutId, on) {
  const log = getLog(cycle, workoutId), w = getWorkout(workoutId), keys = Object.keys(log.entries || {});
  const shown = () => keys.map(k => w && w.type !== 'cardio' ? shownWeightLb(w, log, k, cycle) : '');
  const was = shown();
  log.deload = !!on;
  if (!on) {
    delete log.deloadStyle;
    // Not a deload after all: sets saved at the deload's suggested weight move to the full one, or the
    // light weight would become what next session builds on.
    shown().forEach((lb, i) => {
      if (lb !== '' && was[i] !== '') (log.entries[keys[i]].sets || []).forEach(s => { if (s.weight === was[i]) s.weight = lb; });
    });
  }
  if (w) keys.forEach(k => syncResetMax(w, log, k));
  saveState();
  showToast(on ? 'Logged as a deload — it won’t count toward progression' : 'Back to full volume');
  render();
}
function setWorkoutDeloadLever(cycle, workoutId, key, value) {
  const log = getLog(cycle, workoutId);
  const n = Math.round(Number(value));
  if (!isFinite(n)) return;
  log.deloadStyle = Object.assign({}, log.deloadStyle || {});
  log.deloadStyle[key] = Math.max(DELOAD_PCT_MIN, Math.min(DELOAD_PCT_MAX, n));
  saveState();
  render();
}
function toggleWorkoutDeloadAccessories(cycle, workoutId) {
  const log = getLog(cycle, workoutId);
  const cur = workoutDeloadState(cycle, workoutId).style;
  log.deloadStyle = Object.assign({}, log.deloadStyle || {}, { accExercises: !cur.accExercises });
  saveState();
  render();
}

// ---- Applying a style ----
//
// Both counts floor at 1. 50% rounded down turns a 1-set exercise into 0 sets and a 1-rep target
// into 0 -- silently dropping work that "Acc Exercises: On" just promised would still be performed.
// The only thing that removes an exercise entirely is turning accessories off.
function deloadScaleCount(n, pct) {
  const v = Number(n);
  if (!isFinite(v) || v <= 0) return v;
  return Math.max(1, Math.floor(v * (Number(pct) || 100) / 100));
}
function deloadScaleWeightLb(lb, pct) {
  const v = Number(lb);
  if (!isFinite(v)) return lb;
  return v * (Number(pct) || 100) / 100;
}

// What counts as an accessory depends on the workout's shape, and one half is free: in P-Zero the
// TIER already says so. T3 is the accessory tier -- it's absent from the training-max config
// precisely BECAUSE it carries no TM, which is what makes it accessory work. All T3 = accessory, no
// marking and no ambiguity.
//
// Every other shape (RP-Style, Free Entry, Mobility, Warmup) is a flat exercises[] list with no
// tier, and inventing one isn't worth it: deriving it from `muscle` doesn't hold up (a leg extension
// is Quads, a cable flye is Chest -- both would read as main work), and a hand-marked flag is upkeep
// for something you settle in the moment. The toggle simply has no effect on these; the sets, reps
// and weight scalings still apply, and skipping something stays a decision you make while logging.
function deloadDropsEntry(isT3, style) {
  return !!isT3 && !style.accExercises;
}

// The deload control, shown on the workout log screen beside its date and notes -- where you already
// are when you decide. Works before you start and after you've finished.
function renderWorkoutDeloadControl(cycle, workoutId) {
  const dl = workoutDeloadState(cycle, workoutId);
  const st = dl.style;
  const easy = rpRestBar(cycle, getWorkout(workoutId));
  if (easy) return easy;
  if (!dl.on) {
    return `
      <div class="deload-bar">
        <div class="deload-bar-head">
          <span>Full volume${dl.source === null && dateIsDeloadWeek(todayStr()) ? ' · this is a deload week' : ''}</span>
          <button class="btn btn-sm" onclick="setWorkoutDeload(${cycle},'${workoutId}',true)">MAKE IT A DELOAD</button>
        </div>
      </div>`;
  }
  return `
    <div class="deload-bar deload-bar-on">
      <div class="deload-bar-head">
        <span><span class="deload-flag">DELOAD</span> ${dl.source === 'week' ? 'this is a deload week' : 'set on this workout'}</span>
        <button class="btn btn-sm" onclick="setWorkoutDeload(${cycle},'${workoutId}',false)">FULL VOLUME</button>
      </div>
      ${is531Workout(getWorkout(workoutId)) ? '<div class="phase-cal-note">Main lifts do their light week, accessories drop to 25–50 reps, and your plan picks up where it left off.</div></div>' : `<div class="deload-levers">
        ${DELOAD_LEVERS.map(l => `
          <label class="field"><span class="lbl">${l.label} %</span>
            <input type="number" min="${DELOAD_PCT_MIN}" max="${DELOAD_PCT_MAX}" step="5" value="${st[l.key]}"
                   onchange="setWorkoutDeloadLever(${cycle},'${workoutId}','${l.key}',this.value)"></label>`).join('')}
      </div>
      <button class="btn btn-sm" style="margin-top:8px;" onclick="toggleWorkoutDeloadAccessories(${cycle},'${workoutId}')">
        ACC EXERCISES: ${st.accExercises ? 'ON' : 'OFF'}
      </button>
      <div class="phase-cal-note">
        ${st.accExercises
          ? 'Accessories still performed, with the same scalings applied. In P-Zero that means all T3.'
          : 'Accessories dropped this week. In P-Zero that means all T3; other workout shapes carry no tier, so nothing is removed automatically.'}
        This session won’t count toward progression.
      </div>
    </div>`}`;
}

// ---- Calories ----
//
// A rate converts to calories by arithmetic: lb/week x 3500 / 7 = kcal/day, so -1.0 lb/wk IS
// -500 kcal/day. 3500 is the conventional figure for a pound of fat and it's an approximation --
// what keeps the result honest is that it's applied to the ROLLING TDEE, which is measured from
// your own weight trend against what you actually ate rather than guessed from a formula.
const CAL_PER_LB = 3500;
// The drift problem: as you lose weight your TDEE falls, so holding the same deficit means eating
// less over time. The app re-reads it weekly rather than moving the number under you day to day,
// and only speaks up when the change is bigger than the noise in the estimate itself. Below this a
// new figure would be a nag, not information.
const PHASE_CALORIE_DRIFT_MIN = 50;
const PHASE_CALORIE_RECHECK_DAYS = 7;

// What this phase's rate works out to in calories, against the rolling TDEE as it stands now.
// Null when there isn't enough logged to estimate a TDEE at all -- the same "not yet" posture as
// the rest of this feature, since a target seeded from a guess is worse than no target.
function phaseCalorieSeed(entry) {
  const rolling = rollingTdeeEstimate();
  if (!rolling) return null;
  // No start weight means no planned lb/wk, and null * CAL_PER_LB is 0 -- which would seed
  // maintenance for a phase that's actually cutting. Same "not yet" answer as no TDEE.
  if (entry.plannedLbPerWeek == null) return null;
  const deltaPerDay = Math.round(entry.plannedLbPerWeek * CAL_PER_LB / 7);
  return {
    tdee: rolling.estimate,
    deltaPerDay,
    target: rolling.estimate + deltaPerDay,
    weeksUsed: rolling.weeksUsed,
  };
}

// THE choke point for "what am I eating against on this day?". Everything that compares calories
// reads through here so the answer can never differ between two screens.
//
// Step 6 adds a rung above the phase target: a deload or active-rest week overrides to maintenance,
// because eating at a deficit through a deload defeats the point of taking one. The order below is
// already the order it will keep.
function calorieTargetForDate(dateStr) {
  // The one deliberate cross-goal effect in the whole design. A deload cuts training volume, which
  // the TRAINING goal owns -- but it also wants maintenance calories, which the WEIGHT goal owns.
  // Eating at a deficit through a deload defeats the point of taking one, so for its duration the
  // deficit is suspended and resumes after.
  //
  // With no weight goal running there is simply nothing to override: STATE.diet.tdee already IS
  // maintenance. The rule reads the same in both cases, it just has nothing to do in one of them.
  const offKcal = dayOffCalories(dateStr);
  if (offKcal) return offKcal;
  if (dateIsMaintenanceWeek(dateStr)) {
    const rolling = rollingTdeeEstimate();
    const maintenance = rolling ? rolling.estimate : STATE.diet.tdee;
    if (maintenance) {
      const rest = activeRestKindForDate(dateStr);
      return {
        calories: Math.round(maintenance),
        source: 'deload',
        label: rest === 'light' ? 'active rest' : rest === 'deload' ? 'active rest · deload week' : 'deload week',
        entry: null,
      };
    }
  }
  const entry = phaseForDate(dateStr);
  const kcal = entry ? blockCaloriesOn(entry, dateStr) : null;
  if (kcal != null) return { calories: kcal, source: 'phase', label: entry.phase.label, entry };
  // No phase, or a phase nobody set a target on: STATE.diet.tdee is maintenance, which is the right
  // thing to compare against when nothing has claimed the number.
  if (STATE.diet.tdee) return { calories: Math.round(STATE.diet.tdee), source: 'tdee', label: 'TDEE', entry: null };
  return null;
}

// Has the target drifted far enough, and long enough ago, to be worth re-offering? Returns null far
// more often than not, which is the point -- this must never feel like the app pestering you to
// eat less every time you weigh yourself.
function phaseCalorieDrift(entry) {
  const p = entry.phase;
  // Only the phase you're actually in. A future phase can't have drifted yet, and a past one is
  // history -- rewriting what it told you to eat after the fact would be rewriting the record.
  if (entry.state !== 'current' || p.calorieTarget == null) return null;
  if (p.calorieSetOn && daysBetween(p.calorieSetOn, todayStr()) < PHASE_CALORIE_RECHECK_DAYS) return null;
  const seed = phaseCalorieSeed(entry);
  if (!seed) return null;
  const diff = seed.target - p.calorieTarget;
  if (Math.abs(diff) < PHASE_CALORIE_DRIFT_MIN) return null;
  return { suggested: seed.target, stored: Math.round(p.calorieTarget), diff, tdee: seed.tdee, weeksUsed: seed.weeksUsed };
}

// ---- Mutations ----






// The shape of a phase, in one place, so a field added here can't be forgotten by one of the callers
// that makes one. Everything optional is left unset rather than defaulted to a number that would
// read as a decision someone made.
function newPhase(over) {
  return Object.assign({
    id: uid(),
    label: 'Phase',
    weeks: PHASE_DEFAULT_WEEKS,     // null == perpetual: runs until something replaces it
    // No weight goal until you set one. Defaulting to an explicit 'maintain' would be the app
    // deciding you're deliberately holding -- which turns on drift detection and would scold
    // someone who never asked it to watch anything. See app-weight-plan.js.
    weightGoal: null,
    // A calorie target is a number you'll eat against every day for weeks, so it gets an explicit
    // "use this" the same way the TDEE estimate does. Creating a phase shouldn't quietly change
    // what you're eating.
    calorieTarget: null,
    calorieSetOn: null,
    // A seven-day rotation with meals on the calendar week is the everyone-by-default state: it
    // is exactly the weekday grid the app has always had, expressed in the general model.
    workoutRotationDays: ROTATION_DAYS_DEFAULT,
    mealRotation: 'week',
    // Stamped so the one-time weekday -> slot re-index knows this plan was born slot-keyed.
    plansKeyedBy: 'slot',
    exercisePlan: EMPTY_WEEK_PLAN(),
    mealPlan: EMPTY_MEAL_PLAN(),
    createdAt: Date.now(),
  }, over || {});
}




function seedPhaseCalorieTarget(id) {
  const p = anyPhaseById(id);
  if (!p) return;
  const entry = phaseTimeline().find(s => s.phase.id === id);
  const seed = entry && phaseCalorieSeed(entry);
  if (!seed) { showToast('Not enough logged yet to estimate a TDEE'); return; }
  p.calorieTarget = seed.target;
  p.calorieSetOn = todayStr();
  saveState();
  showToast(`Target set to ${seed.target} cal/day`);
  render();
}

function updatePhaseCalorieTarget(id, value) {
  const p = anyPhaseById(id);
  if (!p) return;
  const n = Math.round(Number(value));
  p.calorieTarget = (value === '' || !isFinite(n) || n <= 0) ? null : n;
  // Stamped on every deliberate edit, so the weekly re-check counts from when YOU last decided --
  // not from when the app last offered.
  p.calorieSetOn = p.calorieTarget == null ? null : todayStr();
  saveState();
  render();
}

// "Keep mine." Resets the weekly clock without changing the number, so the same offer doesn't
// reappear tomorrow -- declining is an answer, and an app that asks again immediately isn't
// listening.
function dismissPhaseCalorieDrift(id) {
  const p = anyPhaseById(id);
  if (!p) return;
  p.calorieSetOn = todayStr();
  saveState();
  render();
}






// ---- Screen ----




// The extreme-cut flag, at the top of the screen rather than on a card -- it's a property of the
// SEQUENCE, not of any one phase, and the run it counts crosses phase boundaries by construction.
//
// Silent almost always, which is the point. It speaks twice: once while a run is BUILDING (so you
// can see the seventh hard week coming before you commit to it) and once when it has tripped. It
// never blocks anything.
function renderExtremeCutNotice() {
  const s = extremeCutState();
  if (!s.flagged && !s.building) return '';
  if (s.flagged) {
    // Renamed from "long cut" (2026-09-27) at the user's request: "I think we can make it clearer
    // what is not right with the long cut. I think it should also be called 'extreme cut' at that
    // point." Long describes the duration; EXTREME describes the problem, and the problem is what a
    // warning should be named after. The BUILDING state below keeps the quieter wording, because a
    // run that hasn't tripped yet genuinely isn't extreme yet.
    //
    // It was also "a bit small". It is a full notice now, in three parts: what you did, what that
    // costs, and what clears it -- rather than one 12px paragraph carrying all three.
    const what = s.planned
      ? `Your plan schedules <b>${EXTREME_CUT_WEEKS} weeks or more in a row</b> faster than
         ${fmt(EXTREME_CUT_PCT, 1)} %bw/wk, starting
         <b>${fmtGoalDate(s.flaggedSince)}</b>.`
      : `You have cut faster than ${fmt(EXTREME_CUT_PCT, 1)} %bw/wk for
         <b>${EXTREME_CUT_WEEKS} weeks or more in a row</b>.`;
    return `
      <div class="panel extreme-cut">
        <div class="extreme-cut-head">
          <span class="extreme-cut-mark" aria-hidden="true">!</span>
          <span>${s.planned ? 'An extreme cut ahead' : 'This is an extreme cut'}</span>
        </div>
        <div class="extreme-cut-what">${what}</div>
        <div class="extreme-cut-why">
          ${/* The part that was missing: WHAT is wrong, not just that something is. */''}
          Past about six weeks the usually-cited ceiling drops back toward
          ${fmt(EXTREME_CUT_PCT, 1)} %bw/wk. Beyond it, more of what you lose is lean mass rather
          than fat, training quality falls off, and the deficit gets harder to hold &mdash; so the
          weight keeps coming off while the body underneath gets worse.
        </div>
        <div class="extreme-cut-fix">
          <b>${s.creditNeeded} week${s.creditNeeded === 1 ? '' : 's'}</b> at maintenance or in a
          surplus ${s.planned ? 'would clear this' : 'clears this'}.
        </div>
      </div>`;
  }
  return `
    <div class="panel" style="margin-top:18px; border-color:var(--accent-dim);">
      <div style="font-size:12px; color:var(--text-dim);">
        <b style="color:var(--text)">${s.run} week${s.run === 1 ? '' : 's'}</b> running above
        ${fmt(EXTREME_CUT_PCT, 1)} %bw/wk. ${s.runNeeded} more makes it an extreme cut &mdash;
        a week at maintenance resets the count.
      </div>
    </div>`;
}




// Which card is expanded. Per view and never stored: what's open on your screen is no more a fact
// about the plan than a scroll position is.
//
// Nothing open falls back to the phase you're IN, so arriving at this screen lands you on the one
// you almost certainly came for, and a fresh install -- one perpetual phase -- is simply open.
// The editor is a MODAL now, so "open" means exactly one thing: you asked for this phase. It used
// to fall back to the phase you were IN when nothing was chosen, which was right for an inline
// card -- arriving landed you on the one you came for -- and is wrong for a popup, where it would
// throw a dialog in your face every time you opened the screen.
// Kept as a distinct value from null so closePhaseCard() reads as a deliberate "nothing open"
// rather than "no choice yet". Nothing falls back to it any more, but the two still mean
// different things to anyone reading VIEW.



function renderWeightPhaseBody(entry) {
  const p = entry.phase;
  const u = weightUnitLabel();
  const g = phaseWeightGoal(p);
  const dir = phaseDirection(g && g.direction);
  const maintain = !g || dir.key === 'maintain';
  const actual = phaseActualRate(entry);
  const signedLb = (n) => (n < 0 ? '&minus;' : '+') + fmt(Math.abs(Number(lbToDisplay(n))), 2);
  const varying = false;   // per-week rates are retired: a different rate is a different block
  return `
      <div class="phase-controls">
        ${renderNutritionKindSelect(p, false)}
        <label class="field"><span class="lbl">Rate %bw/wk</span>
          <input type="number" min="0" step="0.05"
                 value="${maintain || varying ? '' : fmt(Math.abs(Number(g.ratePctPerWeek) || 0), 2)}"
                 ${/* A rate needs a DIRECTION to be a rate at all, so the field waits for one --
                       but "—" never said that, and a disabled box with a dash in it reads as
                       broken rather than as waiting. It names what it wants now. */''}
                 ${!g ? 'disabled placeholder="pick a type first"'
                   : maintain ? 'disabled placeholder="holding"'
                   : varying ? 'disabled placeholder="varies"' : ''} inputmode="decimal"
                 onchange="updateWeightGoalRate('${p.id}',this.value)"></label>
      </div>

      ${!g ? `<div class="phase-cal-note" style="margin-top:2px;">No target — calories fall back to your TDEE and nothing is watched.</div>` : ''}

      ${!g ? '' : `<div class="goal-rows">
        <div class="goal-row">
          <span class="goal-row-k">Planned</span>
          <span class="goal-row-v mono">${maintain ? 'hold'
            // A perpetual phase, or one with no weigh-in to compound from, has no planned lb/wk --
            // and signedLb(null) would happily print "+0.00", which reads as a rate rather than as
            // the absence of one.
            : entry.plannedLbPerWeek == null ? '—'
            : signedLb(entry.plannedLbPerWeek) + ' ' + u + '/wk'}</span>
          <span class="goal-row-x">${maintain
            ? 'holding on purpose — drift is watched'
            : `${fmt(Math.abs(phaseSignedPct(p)), 2)} %bw/wk${entry.band ? ` · <span class="goal-band goal-band-${entry.band.key}">${entry.band.label}</span>` : ''}`}</span>
        </div>
        ${entry.state === 'future' ? '' : `
        <div class="goal-row">
          <span class="goal-row-k">Actual</span>
          ${actual
            ? `<span class="goal-row-v mono">${signedLb(actual.lbPerWeek)} ${u}/wk</span>
               <span class="goal-row-x">${weeklyRateBasisText(actual)}</span>`
            : `<span class="goal-row-v" style="color:var(--text-faint);">not yet</span>
               <span class="goal-row-x">needs two weeks with a weigh-in inside this block</span>`}
        </div>`}
      </div>
      ${renderBandNote(entry, g)}
      ${renderDriftNote(entry)}`}

      ${renderBlockCalories(entry)}`;
}

// The band's own advisory line, under the rate it describes. Reference points, never limits -- so
// this states what a rate costs and stops, rather than telling you to pick a different one.
function renderBandNote(entry, g) {
  if (!entry.band || !g || g.direction === 'maintain') return '';
  const cutting = g.direction === 'deficit';
  return `
      <div class="phase-cal-note" style="margin-top:8px;">
        ${escapeHtml(entry.band.note)}
        ${cutting ? ' ' + escapeHtml(leannessNote()) : ''}
      </div>`;
}

// Says so when an explicit Maintain isn't actually holding. This is the entire reason "no weight
// goal" and "deliberately maintaining" are separate states: the second is a claim worth checking.
function renderDriftNote(entry) {
  const d = maintenanceDrift(entry);
  if (!d) return '';
  const u = weightUnitLabel();
  return `
      <div class="panel" style="margin-top:10px; border-color:var(--accent-dim); background:var(--accent-soft);">
        <div style="font-size:12px;">
          You're set to maintain, but the trend is ${d.gaining ? 'up' : 'down'}
          <b style="color:var(--text)">${fmt(Math.abs(Number(lbToDisplay(d.lbPerWeek))), 2)} ${u}/wk</b>
          over ${d.spanDays} days. Adjust the rate, or change the goal to match what you're doing.
        </div>
      </div>`;
}


// The calorie target: what the phase's rate actually asks you to eat. Editable, because the seed is
// an estimate and you're allowed to disagree with it, and because a phase can run flat maintenance
// at a number the arithmetic wouldn't have picked.
function renderPhaseCalories(entry) {
  const p = entry.phase;
  const seed = phaseCalorieSeed(entry);
  const drift = phaseCalorieDrift(entry);
  const set = p.calorieTarget != null;
  return `
    <div class="phase-cal">
      <label class="field"><span class="lbl">Calories/day</span>
        <input type="number" step="10" min="0" inputmode="numeric"
               value="${set ? Math.round(p.calorieTarget) : ''}" placeholder="not set"
               onchange="updatePhaseCalorieTarget('${p.id}',this.value)"></label>
      <button class="btn btn-sm" onclick="seedPhaseCalorieTarget('${p.id}')" ${seed ? '' : 'disabled'}>
        ${set ? 'RE-SEED' : 'FROM TDEE'}
      </button>
    </div>
    <div class="phase-cal-note">
      ${seed
        ? `${seed.tdee} cal rolling TDEE ${seed.deltaPerDay < 0 ? '&minus;' : '+'} ${Math.abs(seed.deltaPerDay)} for this phase's rate = <b style="color:var(--text)">${seed.target}</b>`
        : 'Needs about two weeks of weights and calories logged before a TDEE can be estimated.'}
    </div>
    ${drift ? `
      <div class="phase-drift">
        <div class="sugtext">Your TDEE has moved &mdash; ${seed.weeksUsed} weeks of data now says ${drift.diff < 0 ? 'less' : 'more'}</div>
        <div class="sugval">${drift.stored} &rarr; ${drift.suggested} cal</div>
        <div class="phase-drift-actions">
          <button class="btn btn-good btn-sm" onclick="updatePhaseCalorieTarget('${p.id}',${drift.suggested})">USE THIS</button>
          <button class="btn btn-ghost btn-sm" onclick="dismissPhaseCalorieDrift('${p.id}')">KEEP MINE</button>
        </div>
      </div>` : ''}`;
}

// The line that makes the phases worth writing down: what they add up to, against what you asked
// for. Both halves can disagree with the goal independently -- landing on the weight but two weeks
// late is a different problem from finishing on time three pounds short.
// Reports where the plan LANDS, with no verdict attached -- there's no target to reach or miss any
// more, so the ending weight is simply the number your rates and lengths add up to.
function renderPhaseSummary(s) {
  if (!s) return '';
  const u = weightUnitLabel();
  // A perpetual tail has no end and nothing to project to. Saying so beats showing a figure that
  // would creep every day on its own.
  if (s.perpetualTail) {
    return `<div class="phase-sum"><div class="phase-sum-note">Runs until you change it — no end to project to.</div></div>`;
  }
  if (s.endWeightLb == null) {
    return `<div class="phase-sum"><div class="phase-sum-note">Log a weight to project where this plan lands.</div></div>`;
  }
  const deltaLb = s.endWeightLb - s.startWeightLb;
  const dir = Math.abs(deltaLb) < 0.5 ? 'holding' : deltaLb < 0 ? 'down' : 'up';
  return `
    <div class="phase-sum">
      <div class="row">
        <span class="goal-row-k">Plan lands</span>
        <span class="mono" style="font-size:13px;">${fmt(lbToDisplay(s.endWeightLb), 1)} ${u} · ${fmtGoalDate(s.endDate)}</span>
      </div>
      <div class="phase-sum-note">
        ${dir === 'holding'
          ? 'holding steady'
          : `${dir} ${fmt(Math.abs(Number(lbToDisplay(deltaLb))), 1)} ${u} across ${fmt(s.plannedWeeks, 0)} weeks`}
      </div>
    </div>`;
}



// ---------------- Migration to the one-timeline model ----------------
//
// Phases used to hang off a goal (STATE.goals, one 'weight' and one 'exercise' sequence). They are
// now a single top-level sequence anchored at STATE.phaseOrigin, and a goal is something a phase
// optionally carries rather than the thing that owns it.
//
// Nobody is running the old shape in anger, so this converts rather than preserving: the two
// sequences interleave by start date, and target weights -- unrepresentable in a model where the
// ending weight is an OUTPUT of your rates rather than an input -- are dropped. What survives is
// every phase's own rate, length, plan and calorie target, which is what was actually driving the
// plan the whole time.
function migratePhasesToOneTimeline() {
  if (!STATE.phases.some(p => p.goalId) && !Array.isArray(STATE.goals)) return;
  const goals = Array.isArray(STATE.goals) ? STATE.goals : [];
  if (goals.length) {
    // Rebuild each old sequence's dates so the merge can order by when things actually ran.
    const dated = [];
    goals.forEach(g => {
      let cursor = g.startDate || todayStr();
      STATE.phases.filter(p => p.goalId === g.id).forEach(p => {
        const weeks = Math.max(1, Number(p.weeks) || 1);
        dated.push({ phase: p, startDate: cursor });
        cursor = shiftDate(cursor, weeks * 7);
      });
    });
    dated.sort((a, b) => a.startDate.localeCompare(b.startDate));
    if (dated.length) {
      STATE.phaseOrigin = STATE.phaseOrigin || dated[0].startDate;
      STATE.phases = dated.map(d => d.phase);
    }
  }
  // A phase is a phase. The kind/goalId pair described a split that no longer exists, and leaving
  // them behind would let a later read resurrect it.
  STATE.phases.forEach(p => { delete p.kind; delete p.goalId; });
  migratePhaseWeightGoals();
  delete STATE.goals;
  // exTargets were keyed to a goal. Fitness targets become phase-owned in the next step; until then
  // there is nothing for them to hang off, and a target pointing at a deleted goal can never render.
  STATE.exTargets = [];
}

// Everything belongs to a phase, so there is always at least one. Auto-creating it is what lets the
// plan resolvers drop their "no phase covers this date" branch entirely -- and it costs nothing,
// because a phase with no goal and no end is exactly the state someone who never sets anything up is
// already in. They just get to see it named.
//
// It absorbs the two former global plans. STATE.exercisePlan and STATE.diet.mealPlan existed only as
// the pre-phase fallback; with a phase always present they have nothing left to be.
function ensurePerpetualPhase() {
  if (STATE.phases.length) {
    // A perpetual phase can only be last -- phaseTimeline() has nowhere to start whatever follows a
    // phase that never ends. Anything after one is unreachable, so it can't have been meant.
    const at = STATE.phases.findIndex(p => phaseIsPerpetual(p));
    if (at >= 0 && at < STATE.phases.length - 1) STATE.phases.length = at + 1;
    if (!STATE.phaseOrigin) STATE.phaseOrigin = earliestLoggedDate() || todayStr();
    return;
  }
  STATE.phaseOrigin = earliestLoggedDate() || todayStr();
  // Convert legacy entry shape BEFORE copying. copyWeekPlan() reads `refId`, which an old-shape
  // {id, workoutId} entry doesn't have -- copying first would silently blank every assignment.
  migrateWeekPlanEntries(STATE.exercisePlan);
  STATE.phases.push(newPhase({
    label: 'Current block',
    weeks: null,                       // perpetual: runs until something replaces it
    exercisePlan: copyWeekPlan(STATE.exercisePlan),
    mealPlan: copyMealPlan(STATE.diet && STATE.diet.mealPlan),
  }));
  delete STATE.exercisePlan;
  if (STATE.diet) delete STATE.diet.mealPlan;
}

// The first day this app has any record of. Used as the origin so the auto-created phase covers the
// history that already exists, rather than starting today and leaving every past date planless.
function earliestLoggedDate() {
  let best = null;
  const consider = d => { if (d && (!best || d < best)) best = d; };
  (STATE.weightLog || []).forEach(e => consider(e.date));
  Object.keys(STATE.logs || {}).forEach(k => consider((STATE.logs[k] || {}).date));
  return best;
}


// ---------------- Migration: weekday-keyed plans -> rotation slots ----------------
//
// A plan used to be keyed by absolute weekday. It's keyed by position in the rotation now, with
// slot 0 being the phase's first day -- so a phase that started on a Wednesday has its Monday
// entries at slot 5, not slot 1. This re-indexes once, then stamps the phase so it never runs again.
//
// Only the EXERCISE plan moves. The meal plan defaults to the calendar week (mealRotation 'week'),
// where absolute weekday IS the key, so it is already in the right shape.
//
// Runs after ensurePerpetualPhase(), because it needs each phase's start date and the auto-created
// perpetual phase -- whose plan is a copy of the old weekday-keyed global -- has to be included.
function migratePlansToRotationSlots() {
  // Runs only on a save that hasn't been converted to Phases & Blocks yet, so it walks the OLD phase
  // list itself (start = phaseOrigin + the lengths before it) -- phaseTimeline() reads programs now.
  let cursor = STATE.phaseOrigin || todayStr();
  (STATE.phases || []).forEach(p => {
    const startDate = cursor;
    cursor = p.weeks == null ? cursor : shiftDate(cursor, Math.max(1, Number(p.weeks) || 1) * 7);
    if (p.plansKeyedBy === 'slot') return;
    const startWd = new Date(startDate + 'T12:00:00').getDay();
    const old = p.exercisePlan || {};
    const fresh = emptyRotationPlan(7);
    for (let wd = 0; wd <= 6; wd++) fresh[(wd - startWd + 7) % 7] = Array.isArray(old[wd]) ? old[wd] : [];
    p.exercisePlan = fresh;
    if (p.workoutRotationDays == null) p.workoutRotationDays = ROTATION_DAYS_DEFAULT;
    if (p.mealRotation == null) p.mealRotation = 'week';
    p.plansKeyedBy = 'slot';
  });
}
