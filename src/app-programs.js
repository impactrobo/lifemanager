// app-programs.js -- Phases & Blocks (docs/PHASE_BLOCKS_SPEC.md). STAGE 2: the model, the converter
// from today's timeline, and the date resolvers. NOT wired in yet: STATE.programs is not persisted and
// nothing on screen reads these functions. Stage 3 switches the app over (and deletes the old editors);
// until then test_programs_equivalence.js proves, date by date, that these resolvers answer exactly
// what app-phases.js answers for the same plan.
//
// ---- Words ----
// In code a "program" is what the screen will call a PHASE: the overall plan, with a start date. The
// code name avoids a clash with STATE.phases, which is still today's record until stage 3. Inside a
// program are two TRACKS -- nutrition and training -- each a row of BLOCKS running back to back from
// the program start (+ the track's offsetDays). Dates are derived from lengths, never stored, exactly
// as phaseTimeline() does it.
//
// ---- What today's timeline becomes ----
// Today one phase holds BOTH the diet (weightGoal, calorieTarget, mealPlan) and the training plan
// (exercisePlan, rotation, deload settings). Each one splits into a nutrition block and training
// block(s) covering the same dates:
//
//   nutrition: one block, same weeks. kind from weightGoal.direction (cut / maintain / bulk), or
//              'open' when the phase had no weight goal. A calorie target you'd set is PINNED.
//   training:  [Active rest: deload week][Active rest: light weeks][Training][Deload week]
//              -- activeRestWeeks (leading) and deloadTrailing (last week) become blocks of their
//              own, so there are no flags. The Training block keeps the rotation anchored where it
//              was (rotationAnchorDays), so an 8-day split lands on the same days it always did.
//
// A Deload block normally has no plan of its own: it runs the plan before it, scaled by its
// deloadStyle, on that plan's rotation (planSource()). That's both the trailing deload ("this block,
// last week, lighter") and active rest's week 1 ("the OUTGOING plan, lighter") in one rule.

const NUTRITION_BLOCK_KINDS = [
  { key: 'cut',       label: 'Cut',        direction: 'deficit' },
  { key: 'maintain',  label: 'Maintain',   direction: 'maintain' },
  { key: 'bulk',      label: 'Bulk',       direction: 'surplus' },
  { key: 'dietBreak', label: 'Diet break', direction: 'maintain' },
  { key: 'reverse',   label: 'Reverse',    direction: 'maintain' },
  { key: 'open',      label: 'No target',  direction: null },
];
const TRAINING_BLOCK_KINDS = [
  { key: 'training',   label: 'Training' },
  { key: 'deload',     label: 'Deload' },
  { key: 'retest',     label: 'Retest' },
  { key: 'activeRest', label: 'Active rest' },
];
const DIRECTION_TO_NUTRITION_KIND = { deficit: 'cut', maintain: 'maintain', surplus: 'bulk' };

function deepCopy(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }

// ---------------- Converter: today's timeline -> one program ----------------
// Pure: reads its arguments, writes nothing. Returns { programs, savedBlocks }.
function programsFromLegacy(phases, origin, shelf) {
  const list = Array.isArray(phases) ? phases : [];
  const out = { programs: [], savedBlocks: [] };
  (Array.isArray(shelf) ? shelf : []).forEach(p => {
    const pair = splitLegacyPhase(p, null);
    out.savedBlocks.push({ id: uid(), label: p.label || 'Saved block', nutrition: pair.nutrition, training: pair.training });
  });
  if (!list.length) return out;
  const program = {
    id: uid(),
    name: 'My plan',
    startDate: origin || todayStr(),
    status: 'active',
    targetWeightLb: null,
    targetDate: null,
    nutrition: { offsetDays: 0, blocks: [] },
    training: { offsetDays: 0, blocks: [] },
    migratedFrom: 'phases',
    createdAt: Date.now(),
  };
  list.forEach((p, i) => {
    const pair = splitLegacyPhase(p, i);
    program.nutrition.blocks.push(pair.nutrition);
    pair.training.forEach(b => program.training.blocks.push(b));
  });
  out.programs.push(program);
  return out;
}

// One legacy phase -> { nutrition: block, training: [blocks] } covering the same weeks.
function splitLegacyPhase(p, index) {
  const perpetual = p.weeks == null;
  const W = perpetual ? null : Math.max(1, Number(p.weeks) || 1);
  const g = p.weightGoal || null;
  const label = p.label || 'Phase';
  const nutrition = {
    id: uid(),
    kind: g ? (DIRECTION_TO_NUTRITION_KIND[g.direction] || 'maintain') : 'open',
    label,
    weeks: W,
    weightGoal: deepCopy(g),
    calorieTarget: p.calorieTarget == null ? null : p.calorieTarget,
    calorieSetOn: p.calorieSetOn || null,
    pinned: p.calorieTarget != null,
    mealPlan: deepCopy(p.mealPlan || null),
    mealRotation: p.mealRotation === 'workout' ? 'workout' : 'week',
    mealRotationDays: rotationDaysOf(p),
    legacyPhaseId: p.id,
  };
  const style = deepCopy(p.deloadStyle || null);
  const rot = rotationDaysOf(p);
  // The same windows phaseActiveRestWindow() / phaseDeloadWindow() compute, from the same rules.
  const rest = perpetual ? 0 : Math.min(Math.max(0, Math.round(Number(p.activeRestWeeks) || 0)), Math.max(0, W - 1));
  const trailing = !perpetual && p.deloadTrailing !== false && W >= 2;
  const training = [];
  if (rest > 0) {
    training.push({ id: uid(), kind: 'deload', label: label + ' · active rest (deload)', weeks: 1, deloadStyle: style, planFrom: 'previous', restLead: true, legacyPhaseId: p.id });
    if (rest > 1) training.push({ id: uid(), kind: 'activeRest', label: label + ' · active rest', weeks: rest - 1, deloadStyle: style, legacyPhaseId: p.id });
  }
  const mainWeeks = perpetual ? null : W - rest - (trailing ? 1 : 0);
  const main = {
    id: uid(), kind: 'training', label, weeks: mainWeeks,
    exercisePlan: deepCopy(p.exercisePlan || null),
    workoutRotationDays: rot,
    rotationAnchorDays: -rest * 7,
    deloadStyle: style,
    plansKeyedBy: p.plansKeyedBy || 'slot',
    legacyPhaseId: p.id,
  };
  if (mainWeeks == null || mainWeeks > 0) training.push(main);
  if (trailing) {
    const d = { id: uid(), kind: 'deload', label: label + ' · deload', weeks: 1, deloadStyle: style, planFrom: 'previous', legacyPhaseId: p.id };
    // Active rest filled every week but the last: there's no Training block for the deload to read,
    // so it carries the phase's plan itself, on the rotation anchored where the phase began.
    if (mainWeeks === 0) {
      d.planFrom = 'own';
      d.exercisePlan = deepCopy(p.exercisePlan || null);
      d.workoutRotationDays = rot;
      d.rotationAnchorDays = -(W - 1) * 7;
    }
    training.push(d);
  }
  return { nutrition, training };
}

// ---------------- Timelines ----------------
function programStatusOf(p) { return (p && p.status) || 'active'; }
// The program that governs today's resolvers: the active one. (Planned / ended / archived programs
// are for stage 3's screens.)
function activeProgram(programs) {
  const list = programs || STATE.programs || [];
  return list.find(p => programStatusOf(p) === 'active') || null;
}
// Every block of one track with its dates. Same rules as phaseTimeline(): inclusive end, a perpetual
// (weeks == null) block has no end and must be last.
function programTrackTimeline(program, trackKey) {
  if (!program) return [];
  const track = program[trackKey] || { blocks: [] };
  let cursor = shiftDate(program.startDate, Math.max(0, Number(track.offsetDays) || 0));
  const today = todayStr();
  return (track.blocks || []).map((block, index) => {
    const perpetual = block.weeks == null;
    const weeks = perpetual ? null : Math.max(1, Number(block.weeks) || 1);
    const startDate = cursor;
    const endDate = perpetual ? null : shiftDate(startDate, weeks * 7 - 1);
    cursor = endDate ? shiftDate(endDate, 1) : null;
    return { program, track: trackKey, block, index, weeks, startDate, endDate, perpetual,
      state: today < startDate ? 'future' : (endDate && today > endDate) ? 'past' : 'current' };
  });
}
// The block covering a date (no carry), or null.
function programBlockForDate(trackKey, dateStr, programs) {
  return programTrackTimeline(activeProgram(programs), trackKey)
    .find(e => dateStr >= e.startDate && (e.endDate == null || dateStr <= e.endDate)) || null;
}
// As above, but past the end of a finite track the last block carries on -- the same answer
// phaseOrCarriedForDate() gives. Null only before the track starts.
function programBlockOrCarried(trackKey, dateStr, programs) {
  const tl = programTrackTimeline(activeProgram(programs), trackKey);
  if (!tl.length) return null;
  const hit = tl.find(e => dateStr >= e.startDate && (e.endDate == null || dateStr <= e.endDate));
  if (hit) return { entry: hit, carried: false };
  const last = tl[tl.length - 1];
  if (last.endDate && dateStr > last.endDate) return { entry: last, carried: true };
  return null;
}

// ---------------- Training resolvers ----------------
// Where a training block's plan comes from: its own, or (a Deload with planFrom 'previous') the block
// before it, followed back. Active rest has none. Returns { block entry that owns the plan } or null.
function planSourceEntry(timeline, index) {
  for (let i = index; i >= 0; i--) {
    const e = timeline[i];
    const b = e.block;
    if (b.kind === 'activeRest') return null;
    if (b.kind === 'deload' && b.planFrom !== 'own') continue;
    return e;
  }
  return null;
}
function trainingSlotFor(sourceEntry, dateStr) {
  const n = rotationDaysOf(sourceEntry.block);
  const anchor = shiftDate(sourceEntry.startDate, Number(sourceEntry.block.rotationAnchorDays) || 0);
  return ((daysBetween(anchor, dateStr) % n) + n) % n;
}
function pgExercisePlanInEffect(dateStr, programs) {
  const res = programBlockOrCarried('training', dateStr, programs);
  const none = { plan: EMPTY_WEEK_PLAN(), source: 'none', label: null, entry: null, sourceEntry: null };
  if (!res) return none;
  const tl = programTrackTimeline(activeProgram(programs), 'training');
  const src = planSourceEntry(tl, res.entry.index);
  if (!src) {
    return Object.assign(none, { source: res.entry.block.kind === 'activeRest' ? 'activeRest' : 'none', entry: res.entry });
  }
  if (!src.block.exercisePlan) return Object.assign(none, { entry: res.entry });
  return {
    plan: src.block.exercisePlan,
    source: res.carried ? 'carried' : (res.entry.block.kind === 'deload' ? 'deload' : 'block'),
    label: src.block.label,
    entry: res.entry,
    sourceEntry: src,
  };
}
function pgPlannedWorkoutsOn(dateStr, programs) {
  const eff = pgExercisePlanInEffect(dateStr, programs);
  if (!eff.sourceEntry) return [];
  return eff.plan[trainingSlotFor(eff.sourceEntry, dateStr)] || [];
}
// Deload / active rest only count INSIDE their block -- a date carried past the end of the track is
// running the last plan, not deloading it.
function pgTrainingKindForDate(dateStr, programs) {
  const e = programBlockForDate('training', dateStr, programs);
  return e ? e.block.kind : null;
}
function pgDateIsDeloadWeek(dateStr, programs) { return pgTrainingKindForDate(dateStr, programs) === 'deload'; }
function pgActiveRestKindForDate(dateStr, programs) {
  const e = programBlockForDate('training', dateStr, programs);
  if (!e) return null;
  if (e.block.kind === 'activeRest') return 'light';
  // Active rest's week 1 is a Deload block marked restLead (the outgoing plan, lighter), followed by
  // the activeRest block for any further weeks.
  if (e.block.kind === 'deload' && e.block.restLead) return 'deload';
  return null;
}
function pgDateIsMaintenanceWeek(dateStr, programs) {
  const e = programBlockForDate('training', dateStr, programs);
  if (!e || e.block.keepNutrition) return false;
  return e.block.kind === 'deload' || e.block.kind === 'activeRest';
}
function pgDeloadStyleForDate(dateStr, programs) {
  const e = programBlockForDate('training', dateStr, programs);
  return Object.assign({}, DELOAD_STYLE_DEFAULT, (e && e.block.deloadStyle) || {});
}

// ---------------- Nutrition resolvers ----------------
function pgMealPlanInEffect(dateStr, programs) {
  const res = programBlockOrCarried('nutrition', dateStr, programs);
  if (!res || !res.entry.block.mealPlan) return { plan: EMPTY_MEAL_PLAN(), source: 'none', label: null, entry: null };
  return { plan: res.entry.block.mealPlan, source: res.carried ? 'carried' : 'block', label: res.entry.block.label, entry: res.entry };
}
function pgMealSlotFor(entry, dateStr) {
  if (entry.block.mealRotation === 'workout') {
    const n = Math.round(Number(entry.block.mealRotationDays)) || ROTATION_DAYS_DEFAULT;
    return ((daysBetween(entry.startDate, dateStr) % n) + n) % n;
  }
  return new Date(dateStr + 'T12:00:00').getDay();
}
function pgPlannedMealsOn(dateStr, programs) {
  const eff = pgMealPlanInEffect(dateStr, programs);
  if (!eff.entry) return [];
  return eff.plan[pgMealSlotFor(eff.entry, dateStr)] || [];
}
// The signed %bw/wk planned for a date: the nutrition block's rate for that week of it.
function pgRateForDate(dateStr, programs) {
  const e = programBlockForDate('nutrition', dateStr, programs);
  if (!e) return 0;
  return phaseRateForWeek(e.block, Math.floor(daysBetween(e.startDate, dateStr) / 7));
}
// Same rungs as calorieTargetForDate(): a deload / active-rest week eats at maintenance, then the
// nutrition block's target, then TDEE. (Stage 4 adds auto targets for Cut / Bulk / Diet break /
// Reverse; a converted block is pinned, so it reads exactly its old number.)
function pgCalorieTargetForDate(dateStr, programs) {
  if (pgDateIsMaintenanceWeek(dateStr, programs)) {
    const rolling = rollingTdeeEstimate();
    const maintenance = rolling ? rolling.estimate : STATE.diet.tdee;
    if (maintenance) return { calories: Math.round(maintenance), source: 'deload', entry: null };
  }
  const e = programBlockForDate('nutrition', dateStr, programs);
  if (e && e.block.calorieTarget != null) return { calories: Math.round(e.block.calorieTarget), source: 'block', entry: e };
  if (STATE.diet.tdee) return { calories: Math.round(STATE.diet.tdee), source: 'tdee', entry: null };
  return null;
}
