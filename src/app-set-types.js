// ================= RP SET TYPES: DOWN SETS, GIANT SETS, MYOREPS, PRE-EXHAUST =================
//
// From RP's book and its training guides. On an RP-style exercise:
//   setType 'down'    the last `downSets` sets each go `downPct` lighter than the one before (pyramid down)
//   setType 'giant'   one weight, as many sets as it takes to reach `goalReps`. Reaching it in `sets` sets or fewer
//                     is the cue to add weight, like a P-Zero T3. Never given extra sets by an RP program.
//   setType 'myorep'  set 1 in repMin-repMax, then mini-sets of 5-10 after a few breaths. `sets` counts them all.
//   setType 'match'   set 1 in repMin-repMax, then every later set reaches set 1's reps, pausing a few breaths as needed
// Drop sets were a label only and are now myoreps (user's call): same effect, and the weight can be typed per set.
// Pre-exhaust isn't a set type: it's a superset of an isolation lift, then a compound for the same muscle.
//
// Weekly volume (RP's counts): a giant set is 2/3 of a set; the compound after a pre-exhaust lift for the same
// muscle is half, so the pair is 1.5. entry.volX holds it from the day you logged, so later edits don't move old weeks.
const GIANT_REPS = 50, GIANT_X = 2 / 3, PRE_EX_X = 0.5, MYO_MINI = [5, 10];
const SET_TYPE_NOTE = {
  down: 'Straight sets, then lighter ones to stay in your rep range. Full rest between all of them. RP suggests 10–20% lighter.',
  giant: 'One weight, normal rest, as many sets as it takes to reach the total. Do it in your goal sets or fewer and it’s time to add weight. Each set counts as ⅔ of a set.',
  myorep: 'One set close to failure, then a few breaths between sets of 5–10, however many reps you get. Best on isolation lifts near the end, about once a workout.',
  match: 'Your first set picks the number. Every set after it reaches the same reps: when you run out, take a few breaths and carry on. Full rest between sets.',
};
// A P-Zero T3 is 60 reps in 4 sets, so 15 a set: a new rep total starts with that many goal sets.
const GIANT_PER_SET = 15;
function giantSetsFor(goal) { return Math.min(8, Math.max(1, Math.round(goal / GIANT_PER_SET))); }
// These types hang off the first set, so a weight typed there today carries to the rest.
function topWeight(ex, entry, lb) {
  const w = entry && entry.sets[0] && entry.sets[0].weight;
  return SET_TYPE_NOTE[ex.setType] && (ex.resType || 'weight') === 'weight' && typeof w === 'number' ? w : lb;
}
// The reps set 1 got, for the later sets of a myorep match.
function matchReps(ex, entry, i) { return ex.setType === 'match' && i > 0 ? Number(entry.sets[0] && entry.sets[0].reps) || 0 : 0; }
function giantGoal(ex) { return Math.max(1, Math.round(Number(ex.goalReps) || GIANT_REPS)); }
function downSetsOf(ex) { return Math.max(1, Math.round(Number(ex.downSets) || 2)); }
function downPctOf(ex) { return Math.min(50, Math.max(1, Number(ex.downPct) || 10)); }
function startSetType(ex) {   // sensible numbers when you first pick a type; yours are kept after that
  if (ex.setType === 'giant' && !ex.goalReps) { ex.goalReps = GIANT_REPS; ex.sets = giantSetsFor(GIANT_REPS); }
  if (ex.setType === 'down') { ex.downSets = downSetsOf(ex); ex.downPct = downPctOf(ex); if (ex.sets < 2) ex.sets = 2; }
  if (ex.setType === 'myorep' || ex.setType === 'match') { ex.repMin = Math.max(10, ex.repMin); ex.repMax = Math.max(20, ex.repMax); ex.targetRIR = Math.min(2, ex.targetRIR); }
}
function totalRepsOf(entry) { return ((entry && entry.sets) || []).reduce((n, s) => n + (Number(s.reps) || 0), 0); }
// How far down the weight steps row i is, of `target` planned rows. 0 for everything but a down set.
function downStep(ex, i, target) {
  return ex.setType === 'down' ? Math.max(0, i - Math.max(1, target - downSetsOf(ex)) + 1) : 0;
}
function downWeight(ex, lb, i, target) {
  const n = downStep(ex, Math.min(i, target - 1), target);
  return n && typeof lb === 'number' ? lb * Math.pow(1 - downPctOf(ex) / 100, n) : lb;
}
function dayTargets(workout, cycle, log, ex) {
  const dl = workoutDeloadState(cycle, workout.id), rp = rpTargets(workout, cycle, log, ex);
  return { sets: dl.on ? deloadScaleCount(rp.sets, dl.style.setsPct) : rp.sets,
    goal: dl.on ? deloadScaleCount(giantGoal(ex), dl.style.setsPct) : rp.light ? deloadScaleCount(giantGoal(ex), 50) : giantGoal(ex) };
}
// What the header counts: sets, or a giant set's reps.
function blockTally(workout, cycle, log, ex, entry, sets) {
  return ex.setType === 'giant' ? [{ sets: Array.from({ length: totalRepsOf(entry) }, () => ({ reps: 1 })) }, dayTargets(workout, cycle, log, ex).goal] : [entry, sets];
}
// A giant set always has a row waiting until the total is reached.
function giantRows(entry, goal) {
  if (totalRepsOf(entry) < goal && entry.sets.length < 20 && !entry.sets.some(s => s.reps === '' || s.reps === undefined)) entry.sets.push({ weight: '', reps: '', rir: '' });
}
function rowLabelRp(ex, i, target) {
  const text = ex.setType === 'myorep' ? (i === 0 ? 'FIRST SET' : i === 1 ? 'MINI-SETS' : '') : ex.setType === 'match' ? (i === 0 ? 'FIRST SET' : i === 1 ? 'MATCH IT' : '') : downStep(ex, i, target) === 1 ? 'LIGHTER' : '';
  return text ? `<div class="set-kind">${text}</div>` : '';
}
function targetLineRp(ex, t, rir, goal, flags) {
  const tempo = ex.tempo ? ' &middot; tempo ' + tempoChip(ex.tempo) : '';
  const body = ex.setType === 'giant' ? `<span class="tv">${goal} total reps</span>, 0–4 RIR each set`
    : ex.setType === 'myorep' ? `<span class="tv">1&times;${t.lo}-${t.hi}</span>${t.sets > 1 ? `, then <span class="tv">${t.sets - 1}&times;${MYO_MINI.join('-')}</span> after a few breaths each` : ''} @ RIR ${fmt(rir, 1)}`
    : ex.setType === 'match' ? `<span class="tv">1&times;${t.lo}-${t.hi}</span> @ RIR ${fmt(rir, 1)}${t.sets > 1 ? `, then <span class="tv">${t.sets - 1}&times;${matchReps(ex, { sets: t.done }, 1) || 'the same reps'}</span>, pausing a few breaths when you need to` : ''}`
    : `<span class="tv">${t.sets}&times;${t.lo}-${t.hi}</span> @ RIR ${fmt(rir, 1)}, last ${Math.min(downSetsOf(ex), Math.max(1, t.sets - 1))} lighter`;
  const mini = ex.setType === 'myorep' ? t.done.slice(1).filter(s => s.reps !== '' && s.reps !== undefined) : [];
  return `<div class="target-line">Target: ${body}${tempo}${flags}</div>${mini.length && Number(mini[mini.length - 1].reps) < MYO_MINI[0] ? '<div class="note-531">Under 5 reps. A good place to stop.</div>' : ''}`;
}
function giantSuggestion(entry, ex, goal) {
  const reps = totalRepsOf(entry), n = countLoggedSets(entry), harder = ex.resType === 'ring' ? 'move the rings a notch harder' : ex.resType === 'weight' || !ex.resType ? 'add weight' : 'try a harder version';
  if (reps < goal) return { eligible: false, missed: false, note: n ? `${goal - reps} reps to go.` : `Log sets until you reach ${goal} reps.` };
  return n <= ex.sets ? { eligible: true, missed: false, note: `${reps} reps in ${n} set${n === 1 ? '' : 's'}. Time to ${harder}.` }
    : { eligible: false, missed: false, note: `${reps} reps in ${n} sets. Keep this weight and aim for fewer: ${harder} once it takes ${ex.sets} or fewer.` };
}
// The next myorep mini-set is only a few breaths away, so no rest timer until the last one.
function restsAfter(ex, entry, i) { return !ex || ex.setType !== 'myorep' || !entry.sets.slice(i + 1).some(s => s.reps === '' || s.reps === undefined); }

// ---- Pre-exhaust ----
const COMPOUND_LIFT = /bench|press\b|push-?up|dip\b|squat|deadlift|lunge|step-up|\brow\b|pull-?up|chin-?up|muscle-up|pulldown|rack pull|hip thrust|good morning|swing/i;
const NOT_COMPOUND = /straight-arm|calf|pushdown|leg extension/i;
// The muscles a compound for the key muscle also works hard.
const COMPOUND_HELPERS = { Chest: ['Triceps', 'F Delts'], Triceps: ['Chest', 'F Delts'], 'F Delts': ['Triceps', 'S Delts'], Back: ['Biceps', 'R Delts'], Quads: ['Glutes'], Hams: ['Glutes'], Glutes: ['Quads', 'Hams'] };
function isCompoundEx(ex) { return COMPOUND_LIFT.test(ex.name || '') && !NOT_COMPOUND.test(ex.name || ''); }
function preExhausts(a, b) {
  return !!a.muscle && !!b.muscle && !isCompoundEx(a) && isCompoundEx(b) && (a.muscle === b.muscle || (COMPOUND_HELPERS[b.muscle] || []).includes(a.muscle));
}
function rpExsOf(w, line) {
  return w.type !== 'weights' ? [] : line.map(k => (w.exercises || []).find(e => e.id === k)).filter(ex => ex && !ex.ladderId && !ex.assist && !is531Main(ex) && !isGz(ex));
}
// 'PRE-EX', 'SUPER', or '' when it isn't an RP superset.
function pairTag(w, line) {
  const list = rpExsOf(w, line);
  return list.length < 2 || list.length < line.length ? '' : list.some((b, j) => list.slice(0, j).some(a => preExhausts(a, b))) ? 'PRE-EX' : 'SUPER';
}
// What one set of this counts for in a week.
function setVolX(w, ex) {
  if (ex.setType === 'giant') return GIANT_X;
  const line = (w.exerciseOrder || []).find(l => l.includes(ex.id)) || [], list = rpExsOf(w, line), j = list.indexOf(ex);
  return j > 0 && list.slice(0, j).some(a => a.muscle === ex.muscle && preExhausts(a, ex)) ? PRE_EX_X : 1;
}
function stampVolX(w, ex, entry) { const x = setVolX(w, ex); if (x !== 1) entry.volX = x; else delete entry.volX; }
function tidySets(n) { return Math.round(n * 10) / 10; }

// ---- Builder ----
function renderSetTypeFields(w, ex) {
  const num = (lbl, f, v, max) => `<div><div class="mini-lbl">${lbl}</div><input type="number" inputmode="numeric" min="1" max="${max}" step="1" aria-label="${lbl}" value="${v}" onchange="updateRpExField('${w.id}','${ex.id}','${f}',this.value)"></div>`;
  return (ex.setType === 'down' ? `<div class="grid-531" style="margin-top:6px;">${num('LIGHTER SETS', 'downSets', downSetsOf(ex), 7)}${num('% LIGHTER EACH', 'downPct', downPctOf(ex), 50)}</div>` : '')
    + (SET_TYPE_NOTE[ex.setType] ? `<div class="note-531">${SET_TYPE_NOTE[ex.setType]}</div>` : '');
}
