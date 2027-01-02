// ================= RP SET TYPES: GIANT SETS, MYOREPS, PRE-EXHAUST =================
//
// From RP's book and its training guides. On an RP-style exercise:
//   setType 'giant'   one weight, as many sets as it takes to reach `goalReps`. entry.feel is how it went, asked once you get
//                     there: 'easier' is the cue to add weight. `sets` is only a guess at how many it takes, for planned
//                     volume. Never given extra sets by an RP program.
//   setType 'myorep'  set 1 in repMin-repMax, then mini-sets of 5-10 after a few breaths. `sets` counts them all.
//                     A set under 5 reps ends the exercise: no more sets.
// Drop sets were a label only and are now myoreps (user's call): same effect, and the weight can be typed per set.
// Pre-exhaust isn't a set type: it's a superset of an isolation lift, then a compound for the same muscle.
//
// Weekly volume (RP's counts): a giant set is 2/3 of a set; the compound after a pre-exhaust lift for the same
// muscle is half, so the pair is 1.5. entry.volX holds it from the day you logged, so later edits don't move old weeks.
const GIANT_REPS = 50, GIANT_X = 2 / 3, PRE_EX_X = 0.5, MYO_MINI = [5, 10];
const SET_TYPE_NOTE = {
  giant: 'One weight, normal rest, as many sets as it takes to reach the total. Slow and controlled, 10 or more a set. Afterwards, say how it felt: if it was easier than expected, it’s time to add weight. Each set counts as ⅔ of a set.',
  myorep: 'One set close to failure, then a few breaths between sets of 5–10, however many reps you get. Under 5 and you’re done. Best on isolation lifts near the end, about once a workout.',
};
// A P-Zero T3 is 60 reps in 4 sets, so 15 a set: our guess at the sets a rep total takes.
const GIANT_PER_SET = 15;
function giantSetsFor(goal) { return Math.min(8, Math.max(1, Math.round(goal / GIANT_PER_SET))); }
// These types hang off the first set, so a weight typed there today carries to the rest.
function topWeight(ex, entry, lb) {
  const w = entry && entry.sets[0] && entry.sets[0].weight;
  return SET_TYPE_NOTE[ex.setType] && (ex.resType || 'weight') === 'weight' && typeof w === 'number' ? w : lb;
}
function hasReps(s) { return !!s && s.reps !== '' && s.reps !== undefined; }
// The row that ended a myorep exercise by coming in under 5, or -1.
function myoStop(ex, entry) {
  return ex.setType === 'myorep' ? ((entry && entry.sets) || []).findIndex(s => hasReps(s) && Number(s.reps) < MYO_MINI[0]) : -1;
}
function giantGoal(ex) { return Math.max(1, Math.round(Number(ex.goalReps) || GIANT_REPS)); }
function startSetType(ex) {   // sensible numbers when you first pick a type; yours are kept after that
  if (ex.setType === 'giant' && !ex.goalReps) { ex.goalReps = GIANT_REPS; ex.sets = giantSetsFor(GIANT_REPS); }
  if (ex.setType === 'myorep') { ex.repMin = Math.max(10, ex.repMin); ex.repMax = Math.max(20, ex.repMax); ex.targetRIR = Math.min(2, ex.targetRIR); }
}
function totalRepsOf(entry) { return ((entry && entry.sets) || []).reduce((n, s) => n + (Number(s.reps) || 0), 0); }
function dayTargets(workout, cycle, log, ex) {
  const dl = workoutDeloadState(cycle, workout.id), rp = rpTargets(workout, cycle, log, ex);
  return { sets: dl.on ? deloadScaleCount(rp.sets, dl.style.setsPct) : rp.sets,
    goal: dl.on ? deloadScaleCount(giantGoal(ex), dl.style.setsPct) : rp.light ? deloadScaleCount(giantGoal(ex), 50) : giantGoal(ex) };
}
// What the header counts: sets, or a giant set's reps. Stopping a myorep early is finishing it.
function blockTally(workout, cycle, log, ex, entry, sets) {
  if (ex.setType === 'giant') return [{ sets: Array.from({ length: totalRepsOf(entry) }, () => ({ reps: 1 })) }, dayTargets(workout, cycle, log, ex).goal];
  return [entry, myoStop(ex, entry) < 0 ? sets : Math.min(sets, countLoggedSets(entry))];
}
// A giant set always has a row waiting until the total is reached.
function giantRows(workout, cycle, log, ex, entry) {
  if (ex.setType === 'giant' && totalRepsOf(entry) < dayTargets(workout, cycle, log, ex).goal && entry.sets.length < 20 && entry.sets.every(hasReps)) entry.sets.push({ weight: '', reps: '', rir: '' });
}
function rowLabelRp(ex, i) {
  const text = ex.setType !== 'myorep' ? '' : i === 0 ? 'FIRST SET' : i === 1 ? 'MINI-SETS' : '';
  return text ? `<div class="set-kind">${text}</div>` : '';
}
// A row you can't use any more, because an earlier set came in under 5.
function closedRow(stop, i, s) { return stop >= 0 && i > stop && !hasReps(s); }
function renderClosedRow(i) {
  const box = '<input type="text" value="✕" disabled aria-label="Closed">';
  return `<div class="set-row-rp set-closed"><div class="setnum">${i + 1}</div>${box}${box}${box}<div></div></div>`;
}
function targetLineRp(ex, t, rir, goal, flags, was, load) {
  const tempo = ex.tempo ? ' &middot; tempo ' + tempoChip(ex.tempo) : '', more = t.sets - 1;
  const body = ex.setType === 'giant' ? `<span class="tv">${goal} total reps</span>, slow and controlled, 0–4 RIR each set`
    : `<span class="tv">1&times;${t.lo}-${t.hi}</span>${more > 0 ? `, then <span class="tv">${more}&times;${MYO_MINI.join('-')}</span>${changeMark(t.sets, was.sets)} after a few breaths each` : ''} @ RIR ${fmt(rir, 1)}${changeMark(rir, was.rir)}`;
  const stop = myoStop(ex, { sets: t.done });
  return `<div class="target-line">Target: ${load}${body}${tempo}${flags}</div>${stop < 0 ? '' : `<div class="myo-stop" role="status">Under 5 reps on set ${stop + 1}. Stop here${stop === 0 ? ' and go lighter next time' : ''}.</div>`}`;
}
function giantSuggestion(entry, ex, goal) {
  const left = goal - totalRepsOf(entry), harder = ex.resType === 'ring' ? 'move the rings a notch harder' : ex.resType === 'weight' || !ex.resType ? 'add weight' : 'try a harder version';
  const hold = { eligible: false, missed: false };
  if (left > 0) return Object.assign(hold, { note: countLoggedSets(entry) ? `${left} reps to go.` : `Log sets until you reach ${goal} reps.` });
  return entry.feel === 'easier' ? { eligible: true, missed: false, note: `Easier than expected. Time to ${harder}.` }
    : Object.assign(hold, { note: entry.feel ? 'Keep this weight next time.' : `If it was easier than expected, ${harder} next time.` });
}
function renderGiantFeel(workout, ex, entry, goal) {
  if (ex.setType !== 'giant' || totalRepsOf(entry) < goal) return '';
  return `<div class="giant-feel done-keep"><div class="subtle-label">HOW DID IT GO?</div><div class="rp-sore" role="group" aria-label="How did it go?">${RP_PERF.filter(o => o.key !== 'missed').map(o =>
    `<button aria-pressed="${entry.feel === o.key}" onclick="setGiantFeel('${workout.id}','${ex.id}','${o.key}')">${o.label}</button>`).join('')}</div></div>`;
}
function setGiantFeel(workoutId, exId, key) {
  const entry = getRpLog(trainCycle(), workoutId).entries[exId];
  entry.feel = entry.feel === key ? '' : key;
  if (entry.applied && entry.feel !== 'easier') return undoRpSuggestion(workoutId, exId);   // takes the queued weight back too
  saveState(); render();
}
// The next mini-set is only a few breaths away, so no rest timer until the last one.
function restsAfter(ex, entry, i) {
  return !ex || ex.setType !== 'myorep' || myoStop(ex, entry) >= 0 || entry.sets.slice(i + 1).every(hasReps);
}

// ---- Pre-exhaust ----
const COMPOUND_LIFT = /bench|press\b|push-?up|dip\b|squat|deadlift|lunge|step-up|\brow\b|pull-?up|chin-?up|muscle-up|pulldown|rack pull|hip thrust|good morning|swing|glute bridge/i;
const NOT_COMPOUND = /straight-arm|calf|pushdown|pallof|leg extension/i;
// The muscles a compound for the key muscle also works hard.
const COMPOUND_HELPERS = { Chest: ['Triceps', 'F Delts'], Triceps: ['Chest', 'F Delts'], 'F Delts': ['Triceps', 'S Delts'], Back: ['Biceps', 'R Delts'], Quads: ['Glutes'], Hams: ['Glutes'], Glutes: ['Quads', 'Hams'] };
// A guess from the name, unless you've said (ex.kind).
function isCompoundEx(ex) { return ex.kind ? ex.kind === 'compound' : COMPOUND_LIFT.test(ex.name || '') && !NOT_COMPOUND.test(ex.name || ''); }
function preExhausts(a, b) {
  return !!a.muscle && !!b.muscle && !isCompoundEx(a) && isCompoundEx(b) && (a.muscle === b.muscle || (COMPOUND_HELPERS[b.muscle] || []).includes(a.muscle));
}
function rpExsOf(w, line) {
  return w.type !== 'weights' ? [] : line.map(k => (w.exercises || []).find(e => e.id === k)).filter(ex => ex && !ex.ladderId && !ex.assist && !is531Main(ex) && !isGz(ex));
}
// 'PRE-EX', 'SUPER', or '' when it isn't an RP superset.
function pairTag(w, line, run) {
  const list = rpExsOf(w, line).map(e => rpEff(run && run.rp, e));
  return list.length < 2 || list.length < line.length ? '' : list.some((b, j) => list.slice(0, j).some(a => preExhausts(a, b))) ? 'PRE-EX' : 'SUPER';
}
// What one set of this counts for in a week.
function setVolX(w, ex, date) {
  if (ex.setType === 'giant') return GIANT_X;
  const line = (date ? rpOrder(w, date) : w.exerciseOrder || []).find(l => l.includes(ex.id)) || [], rp = date && line.length > 1 ? (rpRunFor(w, date) || {}).rp : null, list = rpExsOf(w, line).map(e => rpEff(rp, e)), j = list.findIndex(e => e.id === ex.id);
  return j > 0 && list.slice(0, j).some(a => a.muscle === ex.muscle && preExhausts(a, list[j])) ? PRE_EX_X : 1;
}
function stampVolX(w, ex, entry, date) {
  if (!ex || is531Main(ex) || isGz(ex)) return;
  const x = setVolX(w, ex, date);
  if (x !== 1) entry.volX = x; else delete entry.volX;
}
function tidySets(n) { return Math.round(n * 10) / 10; }

// ---- Builder ----
function renderSetTypeNote(ex) { return SET_TYPE_NOTE[ex.setType] ? `<div class="note-531">${SET_TYPE_NOTE[ex.setType]}</div>` : ''; }
