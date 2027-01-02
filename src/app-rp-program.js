// ================= RP PROGRAMS (docs/PROGRAMS_SPEC.md, part 2) =================
//
// A Program with `rp` set builds over its weeks: target RIR drops on a fixed plan, and sets go up per
// MUSCLE from a soreness check before each workout and how the last one went. Only its plain RP-style
// workouts change; GZCL and 5/3/1 workouts in the same program never do.
//
//   program.rp  { goal: 'cut'|'maintain'|'bulk', comeback }       what the template was built for
//   run.rp      { goal, comeback, pushes, deloadFrom, start }     start: { exId: sets added for this goal }
//               plus its block and supersets: app-rp-blocks.js
//   log.rp      { done, sore: {muscle: key}, adj: {exId: n}, light: [muscle], perf: {muscle: key}, off }
//
// Set changes live on the session that made them, and a session's target is the saved workout plus
// every earlier change in that run. So the workout itself is never edited, clearing a session takes its
// changes with it, and RUN AGAIN starts from the beginning with nothing to reset.
const RP_WEEKS_MIN = 4, RP_WEEKS_MAX = 10, RP_PUSH_MAX = 2;
const RP_MUSCLE_WEEK_ADD = 2, RP_MUSCLE_SESSION_MAX = 12, RP_SESSION_MAX = 25;
const RP_GOALS = [
  { key: 'cut',      label: 'Cut',      mev: 7 / 6, mrv: 0.9 },
  { key: 'maintain', label: 'Maintain', mev: 1,     mrv: 1 },
  { key: 'bulk',     label: 'Bulk',     mev: 5 / 6, mrv: 1.1 },
];
// Target RIR for each hard week, by how many hard weeks there are. A pushed week is 0.
const RP_RIR = {
  3: [3, 2, 1], 4: [3, 2, 2, 1], 5: [3, 3, 2, 2, 1], 6: [4, 3, 3, 2, 2, 1], 7: [4, 3, 3, 2, 2, 1, 1],
  8: [4, 3, 3, 3, 2, 2, 1, 1], 9: [4, 4, 3, 3, 2, 2, 2, 1, 1],
};
const RP_COMEBACK_RIR = 2;
const RP_SORE = [
  { key: 'none',  label: 'Not sore' },
  { key: 'early', label: 'Healed early' },
  { key: 'just',  label: 'Just in time' },
  { key: 'still', label: 'Still sore' },
];
const RP_PERF = [
  { key: 'easier',  label: 'Easier' },
  { key: 'planned', label: 'As planned' },
  { key: 'harder',  label: 'Harder' },
  { key: 'missed',  label: 'Couldn\u2019t match last week' },
];
function rpGoal(key) { return RP_GOALS.find(g => g.key === key) || RP_GOALS[1]; }
function rpGoalOptions(sel) { return RP_GOALS.map(g => `<option value="${g.key}" ${g.key === sel ? 'selected' : ''}>${g.label}</option>`).join(''); }
function rpGoalFromDiet() { const b = currentNutritionBlock(todayStr()); return b && RP_GOALS.some(g => g.key === b.kind) ? b.kind : 'maintain'; }
function rpIsLift(w) { return !!w && w.type === 'weights' && Array.isArray(w.exercises) && !w.t1 && !is531Workout(w) && !isGzWorkout(w); }
// Your landmarks are the Maintain numbers; a Cut starts higher and tops out lower, a Bulk the reverse.
function rpLandmark(muscle, goal) {
  const lm = (STATE.muscleLandmarks || {})[muscle], g = rpGoal(goal);
  return lm ? { mev: Math.round(lm.mev * g.mev), mrv: Math.round(lm.mrv * g.mrv), freq: lm.freq || 0 } : null;
}

// A run's goal for limits. If your diet changes partway, the looser of the two applies: no prompt, no
// warning, and the starting sets stay as they were.
function rpGoalNow(run, dateStr) {
  const b = currentNutritionBlock(dateStr), diet = b && RP_GOALS.find(g => g.key === b.kind);
  return diet && diet.mrv > rpGoal(run.rp.goal).mrv ? diet.key : run.rp.goal;
}

// ---- Where a session sits in its run ----
function rpRunFor(workout, dateStr) {
  if (!rpIsLift(workout) || !allProgramRuns().some(r => r.rp)) return null;
  return liveRuns(dateStr).find(r => r.rp && runWorkoutIds(r).includes(workout.id)) || null;
}
// Hard week number: calendar weeks, less any deload week already taken.
function rpWeek(run, dateStr) {
  const sat = runTimeline().byRun.get(run.id).sat.filter(f => shiftDate(f, 6) < dateStr).length;
  const hard = Math.max(1, Math.floor(daysBetween(run.startDate, dateStr) / 7) + 1 - sat), planned = run.weeks - 1;
  const plan = rpBlock(run).rir[planned] || RP_RIR[7];
  const rir = hard > planned ? 0 : plan[Math.min(hard, plan.length) - 1];
  return { hard, total: planned + (run.rp.pushes || 0), rir: run.rp.comeback ? Math.max(RP_COMEBACK_RIR, rir) : rir };
}
// The deload covering a date, when lifting is deloading.
function runDeloadOn(dateStr) { return runTimeline().deloads.find(d => d.from <= dateStr && dateStr <= d.to) || null; }
// RP deload: half sets and reps all week, and half the weight too from the fourth day.
function rpDeloadStyle(workout, dateStr) {
  const d = rpRunFor(workout, dateStr) && runDeloadOn(dateStr);
  if (d && rpBlockKey(rpRunFor(workout, dateStr)) === 'rest') return { setsPct: 100, repsPct: 100, weightPct: 50 };   // rpTargets has the sets
  return d ? { setsPct: 50, repsPct: 50, weightPct: daysBetween(d.from, dateStr) >= 3 ? 50 : 100 } : {};
}
// Sessions of a run so far, newest first, leaving out deloads and ones with nothing logged.
function rpSessions(run, before) {
  const end = runEnd(run);
  return runWorkoutIds(run).map(getWorkout).filter(rpIsLift).flatMap(w => logsForWorkout(w.id).map(s => ({ w, log: s.log, cycle: s.cycle })))
    .filter(s => s.log.date >= run.startDate && s.log.date <= end && (!before || s.log.date < before) && !logIsDeload(s.log)
      && s.w.exercises.some(ex => entryOrSubHasReps(s.log, ex.id)))
    .sort((a, b) => b.log.date.localeCompare(a.log.date));
}
// THE target for an exercise today. Outside an RP program it's simply what the workout says.
function rpTargets(workout, cycle, log, ex) {
  const date = (log && log.date) || todayStr(), run = rpRunFor(workout, date);
  const out = { sets: ex.sets, repMin: ex.repMin, repMax: ex.repMax, rir: ex.targetRIR, light: false, run, fullMin: ex.repMin, fullMax: ex.repMax };
  if (!run) return out;
  const key = rpBlockKey(run);
  [out.repMin, out.repMax] = [out.fullMin, out.fullMax] = rpBlockReps(run.rp, ex);
  const before = rpSessions(run, date).filter(s => s.w === workout).reduce((n, s) => n + (((s.log.rp || {}).adj || {})[ex.id] || 0), 0);
  const mine = (log && log.rp) || {};
  out.sets = Math.max(1, rpBlockSets(run, workout, ex, ex.sets + ((run.rp.start || {})[ex.id] || 0), date) + before + ((mine.adj || {})[ex.id] || 0));
  if ((rpOwn(run.rp, ex.id) || {}).sets === 0) out.sets = 0;   // left out of this block
  if (key === 'rest') { out.sets = rpBlockSets(run, workout, ex, 0, date); out.rir = 5; return out; }
  if (!ex.rirFixed) out.rir = rpWeek(run, date).rir;
  if (ex.setType === 'myorep') out.rir = Math.min(2, out.rir);   // the mini-sets only work close to failure
  if (ex.setType === 'giant') out.sets = ex.sets;   // goes up in weight, not sets
  if ((mine.light || []).includes(ex.muscle)) {
    out.light = true;
    out.sets = deloadScaleCount(out.sets, 50); out.repMin = deloadScaleCount(out.repMin, 50); out.repMax = deloadScaleCount(out.repMax, 50);
  }
  return out;
}
// What the last full session of this exercise asked for and lifted, for the arrows. Deloads, light sessions and days it
// was swapped for something else don't count. Empty on a deload or light session: those are meant to be different.
function rpLastTargets(workout, cycle, log, ex) {
  const none = { lb: null, sets: null, rir: null };
  const lift = run => (rpOwn(run && run.rp, ex.id) || {}).swap || ex.liftId;
  if (workoutDeloadState(cycle, workout.id).on || ((log.rp || {}).light || []).includes(ex.muscle)) return none;
  const now = lift(rpRunFor(workout, log.date || todayStr()));
  for (let c = cycle - 1; c >= 1; c--) {
    const was = progressionLogFor(c, workout.id);
    if (!was || ((was.rp || {}).light || []).includes(ex.muscle)) continue;
    const run = rpRunFor(workout, was.date), entry = lift(run) === now ? rpEntryOf(run, was, ex) : null;
    if (!entry || !countLoggedSets(entry)) continue;
    const t = rpTargets(workout, c, was, ex);
    return { lb: rpFirstLoad(entry) || null, sets: t.sets, rir: t.rir };
  }
  return none;
}
function rpMuscles(workout) { return [...new Set(workout.exercises.map(e => e.muscle).filter(Boolean))]; }

// ---- How it went: filled in from your sets, yours to change ----
// "Couldn't match" needs both the weight x reps AND what you had left to be down, so adding weight and
// losing a rep, or stopping further from failure, doesn't count against you.
function rpExPerf(workout, log, cycle, ex) {
  if (ex.setType === 'giant') return null;   // sets there aren't comparable week to week; the muscle's other lifts decide
  const run = rpRunFor(workout, log.date), entry = rpEntryOf(run, log, ex), done = ((entry && entry.sets) || []).filter(s => s.reps !== '' && s.reps !== undefined);
  if (!done.length) return null;
  const rirs = done.filter(s => s.rir !== '' && s.rir !== undefined && s.rir !== null).map(s => Number(s.rir));
  const target = Number(rpTargets(workout, cycle, log, ex).rir) || 0;
  const prev = run && rpSessions(run, log.date).find(s => s.w === workout && countLoggedSets(rpEntryOf(run, s.log, ex)) && !((s.log.rp || {}).light || []).includes(ex.muscle));
  if (prev) {
    const load = (rpEff(run.rp, ex).resType || 'weight') === 'weight', was = rpEntryOf(run, prev.log, ex).sets, prevTarget = Number(rpTargets(workout, prev.cycle, prev.log, ex).rir) || 0;
    const left = (s, t) => s.rir !== '' && s.rir !== undefined && s.rir !== null ? Number(s.rir) : t;
    let now = 0, then = 0, nowAll = 0, thenAll = 0;
    entry.sets.forEach((s, i) => {
      const p = was[i];
      if (!p || !(Number(s.reps) >= 0) || s.reps === '' || !(Number(p.reps) > 0) || (!load && String(s.weight || '') !== String(p.weight || ''))) return;
      const v = (x, r) => load && Number(x.weight) > 0 ? est531(x.weight, r) : r;
      now += v(s, Number(s.reps)); then += v(p, Number(p.reps));
      nowAll += v(s, Number(s.reps) + left(s, target)); thenAll += v(p, Number(p.reps) + left(p, prevTarget));
    });
    if (then && now < then * 0.98 && nowAll < thenAll * 0.98) return 'missed';
  }
  if (!rirs.length) return 'planned';
  const diff = rirs.reduce((a, b) => a + b, 0) / rirs.length - target;
  return diff >= 1.5 ? 'easier' : diff <= -1 ? 'harder' : 'planned';
}
function rpPerf(workout, log, cycle, muscle) {
  const set = ((log.rp || {}).perf || {})[muscle];
  if (set) return set;
  const all = workout.exercises.filter(e => e.muscle === muscle).map(e => rpExPerf(workout, log, cycle, e)).filter(Boolean);
  if (!all.length) return null;
  if (all.filter(p => p === 'missed').length * 2 >= all.length) return 'missed';
  const avg = all.reduce((n, p) => n + (p === 'easier' ? 1 : p === 'planned' ? 0 : -1), 0) / all.length;
  return avg >= 0.5 ? 'easier' : avg <= -0.5 ? 'harder' : 'planned';
}

// ---- Weekly sets ----
function rpLoopFactor(p) { return 7 / p.days.length; }
// A program's weekly sets per muscle: { sets, days, dayMax }, loops of any length averaged to a week.
function rpProgramVolume(p, setsOf, date) {
  const out = {}, k = rpLoopFactor(p);
  p.days.forEach(day => {
    const today = {};
    expandStackPlanEntries(day).forEach(e => { const w = getWorkout(e.refId); if (rpIsLift(w)) w.exercises.forEach(ex => { if (ex.muscle) today[ex.muscle] = (today[ex.muscle] || 0) + setsOf(w, ex) * setVolX(w, ex, date); }); });
    Object.keys(today).forEach(m => {
      const o = out[m] || (out[m] = { sets: 0, days: 0, dayMax: 0 });
      o.sets += today[m] * k; o.days += k; o.dayMax = Math.max(o.dayMax, tidySets(today[m]));
    });
  });
  return out;
}
// Running a template with another goal moves its starting sets by how far that goal's start moves:
// Back built at 12 for a Cut starts at 8 on a Bulk. Spread over the muscle's exercises, never below 1,
// and never lowered past the new goal's start (a muscle already under it stays put).
function rpStartShift(p, goal) {
  const start = {}, k = rpLoopFactor(p), exs = [...new Set(wpWorkouts(p).filter(rpIsLift))].flatMap(w => w.exercises);
  const vol = rpProgramVolume(p, (w, ex) => ex.sets);
  Object.keys(vol).forEach(m => {
    const to = rpLandmark(m, goal), from = rpLandmark(m, p.rp.goal), mine = exs.filter(e => e.muscle === m && e.setType !== 'giant');
    if (!to || !mine.length) return;
    const now = e => e.sets + (start[e.id] || 0);
    const by = to.mev - from.mev, move = by < 0 ? Math.min(0, Math.max(by, to.mev - vol[m].sets)) : by;
    for (let n = Math.round(move / k); n; n -= Math.sign(n)) {
      const pick = mine.slice().sort((a, b) => n > 0 ? now(a) - now(b) : now(b) - now(a))[0];
      if (n < 0 && now(pick) <= 1) break;
      start[pick.id] = (start[pick.id] || 0) + Math.sign(n);
    }
  });
  return start;
}
// Sets this muscle is on course for this week: the run's own plan, plus what other workouts really did.
function rpWeekPlan(run, dateStr) {
  const p = workoutProgramById(run.programId), ids = new Set(runWorkoutIds(run));
  const own = p ? rpProgramVolume(p, (w, ex) => rpTargets(w, sessionCycleFor(w.id, dateStr), { date: dateStr }, ex).sets, dateStr) : {};
  const other = {};
  computeVolumeForWeek(shiftDate(dateStr, -7), { skip: w => ids.has(w.id) && rpIsLift(w) }).forEach(v => { other[v.muscle] = v.sets; });
  return m => Math.round((own[m] ? own[m].sets : 0) + (other[m] || 0));
}

// ---- CHECK-IN: before the workout ----
function rpCheckDue(workout, log) {
  const date = log.date || todayStr(), run = rpRunFor(workout, date);
  if (!run || (log.rp && log.rp.done && !(VIEW.rpCheck && VIEW.rpCheck.log === log)) || !rpMuscles(workout).length) return false;
  if (workout.exercises.some(ex => entryOrSubHasReps(log, ex.id))) return false;
  return rpBlockKey(run) !== 'rest' && rpWeek(run, date).hard > 1 && !workoutDeloadState(NAV.trainView.cycle, workout.id).on;
}
// { add, light, why } for one muscle, from today's soreness and how it went last time.
function rpSuggest(run, workout, log, muscle, sore) {
  const date = log.date || todayStr(), past = rpSessions(run, date);
  const last = past.find(s => s.w.exercises.some(e => e.muscle === muscle && countLoggedSets(rpEntryOf(run, s.log, e))));
  if (!last) return { add: 0, light: false, why: 'First time this program' };
  const info = last.log.rp || {};
  if ((info.light || []).includes(muscle)) return { add: 0, light: false, why: 'Back to your normal sets after a light session' };
  const perf = info.off ? 'harder' : rpPerf(last.w, last.log, last.cycle, muscle);
  // Resensitization: sets only ever come down, and only when you're not recovering.
  if (rpBlockKey(run) === 'resens') {
    if (perf !== 'missed' && sore !== 'still') return { add: 0, light: false, why: sore ? 'Keep the same sets' : '' };
    return workout.exercises.some(e => e.muscle === muscle && e.setType !== 'giant' && rpTargets(workout, 0, { date }, e).sets > 1) ? { add: -1, light: false, why: 'You\u2019re not recovering, so one set fewer' } : { add: 0, light: false, why: 'Already at 1 set' };
  }
  if (perf === 'missed') return { add: 0, light: true, why: 'You couldn\u2019t match last week, so a light session today' };
  if (!sore) return { add: 0, light: false, why: '' };
  let add = sore === 'none' ? (perf === 'easier' ? 2 : perf === 'planned' ? 1 : 0)
    : sore === 'early' ? (perf === 'easier' || (perf === 'planned' && rpGoalNow(run, date) !== 'cut') ? 1 : 0) : 0;
  add = Math.min(add, rpBlock(run).add);
  if (!add) return { add: 0, light: false, why: 'Keep the same sets' };
  // No more than 2 a week per muscle, and never past a limit.
  const mine = workout.exercises.filter(e => e.muscle === muscle), sets = list => list.reduce((n, e) => n + rpTargets(workout, 0, { date }, e).sets * setVolX(workout, e, date), 0);
  if (mine.every(e => e.setType === 'giant')) return { add: 0, light: false, why: 'Giant sets go up in weight, not sets' };
  const added = past.filter(s => daysBetween(s.log.date, date) < 7).reduce((n, s) => n + s.w.exercises.reduce((k, e) => k + (e.muscle === muscle ? Math.max(0, ((s.log.rp || {}).adj || {})[e.id] || 0) : 0), 0), 0);
  const lm = rpLandmark(muscle, rpGoalNow(run, date));
  /** @type {any[]} */
  const limits = [
    [RP_MUSCLE_WEEK_ADD - added, 'Already added 2 this week'],
    [lm ? Math.floor((lm.mrv - rpWeekPlan(run, date)(muscle)) / rpLoopFactor(workoutProgramById(run.programId))) : 99, 'You\u2019re at your weekly limit'],
    [Math.floor(RP_MUSCLE_SESSION_MAX - sets(mine)), `${RP_MUSCLE_SESSION_MAX} sets is plenty for one session`],
  ], room = limits.sort((a, b) => a[0] - b[0])[0];
  if (room[0] < add) add = Math.max(0, room[0]);
  return { add, light: false, why: add ? '' : room[1] };
}
// Where the sets go: the exercise with the fewest, one at a time.
function rpSpread(workout, date, muscle, add) {
  const adj = {}, mine = workout.exercises.filter(e => e.muscle === muscle && e.setType !== 'giant').map(e => ({ id: e.id, n: rpTargets(workout, 0, { date }, e).sets }));
  if (add < 0) { const x = mine.sort((a, b) => b.n - a.n)[0]; return x && x.n > 1 ? { [x.id]: add } : adj; }
  if (mine.length) for (let i = 0; i < add; i++) { const x = mine.slice().sort((a, b) => a.n - b.n)[0]; x.n++; adj[x.id] = (adj[x.id] || 0) + 1; }
  return adj;
}
function rpDraft(workout, log, run) {
  const d = VIEW.rpCheck;
  if (d && d.log === log) return d;
  const was = log.rp || {}, light = rpMuscles(workout).filter(m => rpSuggest(run, workout, log, m, null).light);
  // A muscle that couldn't match last time comes down in Resensitization without waiting to be asked.
  const down = was.done || rpBlockKey(run) !== 'resens' ? was.adj : Object.assign({}, ...rpMuscles(workout).map(m => rpSpread(workout, log.date || todayStr(), m, rpSuggest(run, workout, log, m, null).add)));
  return (VIEW.rpCheck = { log, sore: Object.assign({}, was.sore), adj: Object.assign({}, down), light: was.done ? (was.light || []).slice() : light, open: {} });
}
function rpCheckNow() {
  const workout = getRpWorkout(NAV.trainView.workoutId), log = getRpLog(trainCycle(), workout.id), run = rpRunFor(workout, log.date || todayStr());
  return { workout, log, run, d: rpDraft(workout, log, run) };
}
function setRpSore(muscle, key) {
  const { workout, log, run, d } = rpCheckNow();
  d.sore[muscle] = d.sore[muscle] === key ? undefined : key;
  const s = rpSuggest(run, workout, log, muscle, d.sore[muscle]);
  workout.exercises.filter(e => e.muscle === muscle).forEach(e => { delete d.adj[e.id]; });
  Object.assign(d.adj, rpSpread(workout, log.date || todayStr(), muscle, s.add));
  render();
}
function bumpRpSet(exId, by) {
  const { workout, log, d } = rpCheckNow(), ex = getRpExercise(workout, exId);
  const now = rpTargets(workout, 0, { date: log.date || todayStr() }, ex).sets + (d.adj[exId] || 0);
  if (now + by < 1) return;
  d.adj[exId] = (d.adj[exId] || 0) + by;
  d.open[ex.muscle] = true;
  render();
}
function toggleRpLight(muscle, on) { const { d } = rpCheckNow(); d.light = d.light.filter(m => m !== muscle).concat(on ? [muscle] : []); render(); }
function toggleRpOpen(muscle, open) { rpCheckNow().d.open[muscle] = open; render(); }
function saveRpCheck() {
  const { log, d } = rpCheckNow(), adj = {}, sore = {};
  Object.keys(d.adj).forEach(k => { if (d.adj[k]) adj[k] = d.adj[k]; });
  Object.keys(d.sore).forEach(k => { if (d.sore[k]) sore[k] = d.sore[k]; });
  log.rp = Object.assign({}, log.rp, { done: true, sore, adj, light: d.light });
  // Set rows already drawn for the old numbers are empty, so let them be drawn again.
  Object.keys(log.entries).forEach(k => { if (!(log.entries[k].sets || []).some(s => s.reps !== '' && s.reps !== undefined || s.weight !== '' && s.weight !== undefined)) delete log.entries[k]; });
  Object.keys(log.subs || {}).forEach(k => { if (log.subs[k].block && !countLoggedSets(log.subs[k])) delete log.subs[k]; });   // a swapped-in lift too
  VIEW.rpCheck = null;
  saveState(); render(); window.scrollTo(0, 0);
}
function reopenRpCheck() {
  rpCheckNow();   // opens the draft, which is what puts the check-in back on screen
  render();
}
function renderRpCheckin(workout, log) {
  const date = log.date || todayStr(), run = rpRunFor(workout, date), d = rpDraft(workout, log, run), wk = rpWeek(run, date), plan = rpWeekPlan(run, date), k = rpLoopFactor(workoutProgramById(run.programId));
  let total = 0;
  const fixed = rpBlockKey(run) === 'resens', nameOf = e => escapeHtml(rpEff(run.rp, e).name || 'Untitled exercise');
  const cards = rpMuscles(workout).filter(m => workout.exercises.some(e => e.muscle === m && rpTargets(workout, 0, { date }, e).sets > 0)).map(m => {
    const s = rpSuggest(run, workout, log, m, d.sore[m]), exs = workout.exercises.filter(e => e.muscle === m && rpTargets(workout, 0, { date }, e).sets > 0), light = d.light.includes(m);
    const base = e => rpTargets(workout, 0, { date }, e).sets, net = exs.reduce((n, e) => n + (d.adj[e.id] || 0), 0);
    const today = tidySets(exs.reduce((n, e) => n + (base(e) + (d.adj[e.id] || 0)) * setVolX(workout, e, date), 0)), week = Math.round(plan(m) + net * k), lm = rpLandmark(m, rpGoalNow(run, date));
    total = tidySets(total + (light ? 0 : today));
    const open = d.open[m] !== undefined ? d.open[m] : net !== 0;
    const over = lm && net > 0 && week > lm.mrv ? `That\u2019s ${week} this week, over your limit of ${lm.mrv}.` : net > 0 && today > RP_MUSCLE_SESSION_MAX ? `${today} sets is a lot for one session.` : '';
    const say = light ? 'Light session: half the sets and reps, today only' : s.add > 0 ? `+${s.add} set${s.add === 1 ? '' : 's'} suggested` : s.why;
    return `<div class="panel rp-check">
      <div class="row"><b>${m}</b><span class="mono">${light ? 'light' : `${today} sets${net ? ` (${net > 0 ? '+' : '\u2212'}${Math.abs(net)})` : ''}`}</span></div>
      <div class="rp-sore" role="group" aria-label="${m} soreness">${RP_SORE.map(o => `<button aria-pressed="${d.sore[m] === o.key}" onclick="setRpSore(${jsArg(m)},'${o.key}')">${o.label}</button>`).join('')}</div>
      ${say ? `<div class="phase-cal-note">${say}</div>` : ''}
      ${light || s.light ? `<label class="run-check"><input type="checkbox" ${light ? 'checked' : ''} onchange="toggleRpLight(${jsArg(m)},this.checked)"> Light session for ${m}</label>` : ''}
      ${light ? '' : `<button class="rp-drop" aria-expanded="${open}" onclick="toggleRpOpen(${jsArg(m)},${!open})">Sets by exercise <i>${open ? '&#9650;' : '&#9660;'}</i></button>
      ${open ? exs.map(e => e.setType === 'giant' ? `<div class="rp-ex"><span>${escapeHtml(e.name || 'Untitled exercise')}</span><b class="mono">${giantGoal(e)} reps</b></div>` : `<div class="rp-ex"><span>${nameOf(e)}</span>
        <button class="icon-btn" ${base(e) + (d.adj[e.id] || 0) <= 1 ? 'disabled' : ''} onclick="bumpRpSet('${e.id}',-1)" aria-label="One set fewer of ${escapeHtml(e.name || 'this exercise')}">&minus;</button>
        <b class="mono${d.adj[e.id] ? ' on' : ''}">${base(e) + (d.adj[e.id] || 0)}</b>
        <button class="icon-btn" ${fixed && (d.adj[e.id] || 0) >= 0 ? 'disabled' : ''} onclick="bumpRpSet('${e.id}',1)" aria-label="One more set of ${escapeHtml(e.name || 'this exercise')}">+</button></div>`).join('') : ''}`}
      ${over ? `<div class="phase-cal-note rp-over">${over}</div>` : ''}
    </div>`;
  }).join('');
  return `<div class="screen">
      ${inStackView() ? '' : `<div class="row" style="margin-bottom:6px;"><button class="btn btn-ghost btn-sm" onclick="VIEW.rpCheck=null; backToGrid()">&#8249; BACK</button></div>
      <div class="section-title" style="margin-top:6px;">${escapeHtml(workout.name)}</div>`}
      <div class="subtle-label">CHECK-IN \u00b7 WEEK ${wk.hard} \u00b7 AIM FOR ${wk.rir} RIR</div>
      <div class="phase-cal-note" style="margin:6px 0 10px;">How did each muscle recover since you last trained it? Leave any blank to keep the same sets.${fixed ? ' In this block sets never go up, and come down if you\u2019re still sore or couldn\u2019t match last week.' : ''}</div>
      ${rpTired(run, date) ? `<div class="panel out-of-phase"><div class="out-of-phase-body">Over half your muscles have needed a light session in the last two weeks. A deload now would help.</div>
        <div class="out-of-phase-actions"><button class="btn btn-sm btn-primary" onclick="startRpDeload('${run.id}')">DELOAD EARLY</button></div></div>` : ''}
      <div class="stack">${cards}</div>
      ${total > RP_SESSION_MAX ? `<div class="phase-cal-note rp-over" style="margin-top:8px;">${total} sets is a long workout. About ${RP_SESSION_MAX} is the most that usually pays off.</div>` : ''}
      <button class="btn btn-primary" style="width:100%; margin-top:14px;" onclick="saveRpCheck()">SAVE &amp; CONTINUE</button>
    </div>`;
}

// ---- On the workout screen ----
function renderRpSessionBar(workout, log) {
  const date = log.date || todayStr(), run = rpRunFor(workout, date), p = run && workoutProgramById(run.programId);
  if (!run || workoutDeloadState(trainCycle(), workout.id).on) return '';
  const wk = rpWeek(run, date), fresh = log.rp && log.rp.done && !workout.exercises.some(ex => entryOrSubHasReps(log, ex.id));
  return `<div class="deload-bar" style="margin-top:6px;"><div class="deload-bar-head"><span>${escapeHtml(p.name)} \u00b7 ${rpBlockName(p, rpBlockKey(run))} week ${wk.hard}, aim for ${wk.rir} RIR</span>
    ${fresh ? '<button class="btn btn-sm" onclick="reopenRpCheck()">CHECK-IN</button>' : ''}</div></div>`;
}
function setRpPerf(workoutId, muscle, key) {
  const log = getRpLog(trainCycle(), workoutId), rp = log.rp || (log.rp = {});
  rp.perf = Object.assign({}, rp.perf, { [muscle]: key });
  saveState(); render();
}
function setRpOff(workoutId, on) {
  const log = getRpLog(trainCycle(), workoutId);
  log.rp = Object.assign({}, log.rp, { off: on });
  saveState(); render();
}
function renderRpFinish(workout, log) {
  const run = rpRunFor(workout, log.date || todayStr());
  if (!run || workoutDeloadState(trainCycle(), workout.id).on) return '';
  const rows = rpMuscles(workout).filter(m => !((log.rp || {}).light || []).includes(m)).map(m => {
    const now = rpPerf(workout, log, trainCycle(), m);
    return now ? `<label class="run-day"><span><b>${m}</b></span><select aria-label="How ${m} went" onchange="setRpPerf('${workout.id}',${jsArg(m)},this.value)">${RP_PERF.map(o => `<option value="${o.key}" ${o.key === now ? 'selected' : ''}>${o.label}</option>`).join('')}</select></label>` : '';
  }).join('');
  return rows ? `<div class="panel rp-finish"><div class="subtle-label">HOW DID IT GO?</div>
      <div class="phase-cal-note">Filled in from your sets. Change any that are wrong: it decides next time\u2019s sets.</div>${rows}
      <label class="run-check"><input type="checkbox" ${(log.rp || {}).off ? 'checked' : ''} onchange="setRpOff('${workout.id}',this.checked)"> Off day (sick, bad sleep): don\u2019t count it</label></div>` : '';
}

// ---- PUSH A WEEK, deload early ----
function rpTired(run, dateStr) {
  const light = new Set(), all = new Set();
  rpSessions(run, shiftDate(dateStr, 1)).forEach(s => { rpMuscles(s.w).forEach(m => all.add(m)); if (daysBetween(s.log.date, dateStr) < 14) ((s.log.rp || {}).light || []).forEach(m => light.add(m)); });
  return light.size * 2 > all.size;
}
function rpDropping(run) {
  const seen = rpSessions(run, null).filter(s => daysBetween(s.log.date, todayStr()) < 7 && !(s.log.rp || {}).off).flatMap(s => rpMuscles(s.w).filter(m => rpPerf(s.w, s.log, s.cycle, m) === 'missed'));
  return [...new Set(seen)];
}
function pushRpWeek(id) {
  const r = runById(id), down = rpDropping(r);
  const go = () => { r.rp.pushes = (r.rp.pushes || 0) + 1; saveState(); render(); showToast('One more hard week added, at ' + (r.rp.comeback ? RP_COMEBACK_RIR : 0) + ' RIR'); };
  if (down.length) showConfirm(`Your reps are dropping on ${down.join(', ')}. A deload usually helps more now. Push another week anyway?`, go);
  else go();
}
function undoRpPush(id) { const r = runById(id); r.rp.pushes = Math.max(0, (r.rp.pushes || 0) - 1); saveState(); render(); }
function startRpDeload(id) {
  const r = runById(id), today = todayStr();
  const lifted = workoutsByType('weights').some(w => logsForWorkoutBetween(w.id, today, today).some(l => Object.keys(l.entries || {}).some(k => entryOrSubHasReps(l, k))));
  const from = lifted ? shiftDate(today, 1) : today;
  showConfirm(`Start your deload ${lifted ? 'tomorrow' : 'today'}? It lasts 7 days, covers your other lifting programs too, and then this run is finished.`, () => {
    r.rp.deloadFrom = from; VIEW.rpCheck = null; saveState(); render();
  });
}
function cancelRpDeload(id) { const r = runById(id); r.rp.deloadFrom = null; saveState(); render(); }
function rpRunText(run, dateStr) {
  const d = runDeloadOn(dateStr), wk = rpWeek(run, dateStr), key = rpBlockKey(run), name = rpBlockName(workoutProgramById(run.programId), key);
  if (key === 'rest') return `${name} \u00b7 2 easy sets a muscle, once a week`;
  return `${name} \u00b7 ${rpGoal(run.rp.goal).label} \u00b7 ${d ? 'deload, half sets and reps' : `${wk.rir} RIR${wk.hard === wk.total ? ' \u00b7 last hard week' : ''}`}`;
}
function renderRpRunButtons(run, full) {
  const today = todayStr();
  if (!run.rp || !runLiveOn(run, today)) return '';
  if (rpBlockKey(run) === 'rest') return run.startDate < today ? `<div class="run-btns" style="margin:0 0 8px;"><button class="btn btn-sm" onclick="endRpRest('${run.id}')">END ACTIVE REST</button></div>` : '';
  const wk = rpWeek(run, today), early = run.rp.deloadFrom, planned = run.weeks - 1, out = [];
  if (early) { if (full && early >= today) out.push(`<button class="btn btn-sm" onclick="cancelRpDeload('${run.id}')">CANCEL THE EARLY DELOAD</button>`); }
  else if (!runDeloadOn(today)) {
    const lastWeek = wk.hard >= wk.total;
    if (lastWeek && rpBlock(run) === RP_BLOCKS.basic && (run.rp.pushes || 0) < RP_PUSH_MAX) out.push(`<button class="btn btn-sm btn-primary" onclick="pushRpWeek('${run.id}')">PUSH A WEEK</button>`);
    if (lastWeek || full) out.push(`<button class="btn btn-sm" onclick="startRpDeload('${run.id}')">${lastWeek ? 'START DELOAD NOW' : 'DELOAD EARLY'}</button>`);
    if (full && run.rp.pushes && wk.hard < planned + run.rp.pushes) out.push(`<button class="btn btn-sm" onclick="undoRpPush('${run.id}')">UNDO PUSH</button>`);
  }
  return out.length ? `<div class="run-btns" style="margin:0 0 8px;">${out.join('')}</div>` : '';
}

// ---- Learning your limit ----
// The weekly sets you were at when a muscle first couldn't match the week before (sets of 5+ reps, from
// any program), in each finished run. Two runs or more and the app offers the average. Never by itself.
function rpLearned() {
  const today = todayStr(), found = {};
  allProgramRuns().filter(r => r.rp && rpBlock(r) === RP_BLOCKS.basic && runEnd(r) < today).forEach(r => {
    const seen = new Set();
    rpSessions(r, null).reverse().forEach(s => rpMuscles(s.w).forEach(m => {
      const lm = STATE.muscleLandmarks[m];
      if (!lm || seen.has(m) || (s.log.rp || {}).off || s.log.date <= (lm.learnedOn || '') || rpPerf(s.w, s.log, s.cycle, m) !== 'missed') return;
      seen.add(m);
      const v = computeVolumeForWeek(shiftDate(s.log.date, -6), { minReps: 5 }).find(x => x.muscle === m);
      (found[m] || (found[m] = [])).push(v.sets / rpGoal(rpGoalNow(r, s.log.date)).mrv);
    }));
  });
  return Object.keys(found).filter(m => found[m].length >= 2).map(m => {
    const lm = STATE.muscleLandmarks[m], avg = Math.round(found[m].reduce((a, b) => a + b, 0) / found[m].length);
    return { muscle: m, runs: found[m].length, was: lm.mrv, mrv: Math.max(lm.mev + 2, Math.min(lm.mrvMax || 99, avg)) };
  }).filter(x => x.mrv !== x.was);
}
function setRpLearned(muscle, mrv) {
  const lm = STATE.muscleLandmarks[muscle];
  if (mrv) { lm.mrv = mrv; lm.mavHi = Math.min(lm.mavHi, mrv); lm.mavLo = Math.min(lm.mavLo, lm.mavHi); }
  lm.learnedOn = todayStr();
  saveState(); render();
}
function renderRpLearned() {
  const all = allProgramRuns().some(r => r.rp) ? rpLearned() : [];
  return all.length ? `<div class="panel run-done"><b>Your own limits</b>${all.map(x => `<div style="margin-top:8px;">${x.muscle} started slipping at about ${x.mrv} sets a week, over ${x.runs} programs. Your limit is set to ${x.was}.
      <div class="run-btns"><button class="btn btn-sm btn-primary" onclick="setRpLearned(${jsArg(x.muscle)},${x.mrv})">CHANGE TO ${x.mrv}</button><button class="btn btn-sm btn-ghost" onclick="setRpLearned(${jsArg(x.muscle)},0)">KEEP ${x.was}</button></div></div>`).join('')}</div>` : '';
}

// ---- Builder: type, goal, and a tip per muscle ----
function setWpRp(id, field, value) {
  const p = workoutProgramById(id);
  if (!p) return;
  if (field === 'type') {
    if (!wpUnlocked(p)) return;
    p.rp = value === 'rp' ? { goal: rpGoalFromDiet(), comeback: false } : null;
    if (p.rp) p.weeks = p.weeks ? rpClampWeeks(p.weeks) : 8;
  } else p.rp[field] = value;
  saveState(); render();
}
function rpWeeksSelect(weeks, onchange, key) {
  const [lo, hi] = rpBlockDef(key).weeks;
  return `<select aria-label="Weeks" onchange="${onchange}">${Array.from({ length: hi - lo + 1 }, (_, i) => i + lo).map(n => `<option value="${n}" ${n === weeks ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
}
function rpTip(m, v, goal, hardWeeks) {
  const lm = rpLandmark(m, goal), s = Math.round(v.sets), days = Math.round(v.days * 10) / 10, tips = [];
  if (!lm) return null;
  const at = 1 + Math.floor((lm.mrv - s) / RP_MUSCLE_WEEK_ADD), good = lm.mev + Math.max(4, Math.round((lm.mrv - lm.mev) * 0.4));
  if (s < lm.mev) tips.push(`Low: start at ${lm.mev} or more.`);
  else if (s > lm.mrv) tips.push(`Over your limit of ${lm.mrv}.`);
  else if (s > good) tips.push(`High start, little room to add before your limit of ${lm.mrv}.`);
  else tips.push(at <= hardWeeks ? `Good start. At +2 a week you\u2019d reach your limit of ${lm.mrv} in week ${at}.` : `Good start, with room to add all program (limit ${lm.mrv}).`);
  if (v.dayMax > RP_MUSCLE_SESSION_MAX) tips.push(`${v.dayMax} in one day is a lot; spread it out.`);
  if (lm.freq && days < lm.freq) tips.push(`Usually trained ${lm.freq}+ days a week.`);
  return { head: `${s} set${s === 1 ? '' : 's'} over ${days} day${days === 1 ? '' : 's'}`, text: tips.join(' '), ok: s >= lm.mev && s <= good && tips.length === 1 };
}
function renderRpTips(p, goal, weeks, start) {
  const vol = rpProgramVolume(p, (w, ex) => Math.max(1, ex.sets + ((start || {})[ex.id] || 0)));
  const rows = MUSCLE_GROUPS.filter(m => vol[m]).map(m => { const t = rpTip(m, vol[m], goal, weeks - 1); return t ? `<div class="rp-tip${t.ok ? '' : ' warn'}"><b>${m}</b> ${t.head}. <span>${t.text}</span></div>` : ''; }).join('');
  return rows ? `<div class="rp-tips"><div class="subtle-label">STARTING SETS A WEEK \u00b7 ${rpGoal(goal).label.toUpperCase()}</div>${rows}</div>`
    : '<div class="phase-cal-note" style="margin-bottom:10px;">Add RP-style workouts with a muscle on each exercise to see tips here.</div>';
}
function renderRpSettings(p) {
  return `<div class="field-row">
      <label class="field" style="flex:1;"><span class="lbl">Type</span><select onchange="setWpRp('${p.id}','type',this.value)"><option value="">Standard</option><option value="rp" ${p.rp ? 'selected' : ''}>RP program</option></select></label>
      ${p.rp ? `<label class="field" style="flex:1;"><span class="lbl">Built for</span><select onchange="setWpRp('${p.id}','goal',this.value)">${rpGoalOptions(p.rp.goal)}</select></label>` : ''}</div>
    ${p.rp ? `<div class="phase-cal-note">Sets, effort and weight build each week, then the last week is a deload. 8 weeks suits most lifters, 4 or 5 is for advanced ones, and 10 suits newer ones.</div>
    <label class="run-check"><input type="checkbox" ${p.rp.comeback ? 'checked' : ''} onchange="setWpRp('${p.id}','comeback',this.checked)"> Coming back or new: never closer than ${RP_COMEBACK_RIR} RIR</label>
    ${renderRpTips(p, p.rp.goal, p.weeks || 8, null)}${renderRpMix(p, null)}${renderRpPlan(p)}` : ''}`;
}
// START / RUN AGAIN: the goal for this run.
function renderRpRunFields(p, f) {
  if (f.block === 'rest') return '';
  const setup = rpSetsUp(f.block);
  const start = rpStartShift(p, f.goal), a = rpProgramVolume(p, (w, ex) => ex.sets), b = rpProgramVolume(p, (w, ex) => Math.max(1, ex.sets + (start[ex.id] || 0)));
  const moved = Object.keys(a).filter(m => Math.round(a[m].sets) !== Math.round(b[m].sets)).map(m => `${m} ${Math.round(a[m].sets)} \u2192 ${Math.round(b[m].sets)}`);
  return `<label class="field"><span class="lbl">Goal for this run</span><select onchange="setRunForm('goal',this.value)">${rpGoalOptions(f.goal)}</select></label>
    ${moved.length && !setup ? `<div class="phase-cal-note" style="margin-bottom:6px;">Built for a ${rpGoal(p.rp.goal).label}, so starting sets change for this run: ${moved.join(', ')}.</div>` : ''}
    <label class="run-check"><input type="checkbox" ${f.comeback ? 'checked' : ''} onchange="setRunForm('comeback',this.checked)"> Coming back or new: never closer than ${RP_COMEBACK_RIR} RIR</label>
    ${setup ? renderRpSetup(p, f) : renderRpTips(p, f.goal, f.weeks || 8, start) + renderRpMix(p, null)}`;
}
// In the workout editor, for a workout an RP program uses.
function renderRirFollow(w, ex) {
  if (!programsUsingWorkout(w.id).some(p => p.rp) || ex.setType === 'hold' || ex.setType === 'negative' || ex.setType === 'giant') return '';
  return `<label class="run-check" style="font-size:12px;"><input type="checkbox" ${ex.rirFixed ? '' : 'checked'} onchange="updateRpExField('${w.id}','${ex.id}','rirFixed',!this.checked)"> Follow the RP program\u2019s RIR each week</label>`;
}
