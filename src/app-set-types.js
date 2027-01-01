// ================= RP SET TYPES: GIANT SETS, MYOREPS, MYOREP MATCH, PRE-EXHAUST =================
//
// From RP's book and its training guides. On an RP-style exercise:
//   setType 'giant'   one weight, as many sets as it takes to reach `goalReps`. Reaching it in `sets` sets or fewer
//                     is the cue to add weight, like a P-Zero T3. Never given extra sets by an RP program.
//   setType 'myorep'  set 1 in repMin-repMax, then mini-sets of 5-10 after a few breaths. `sets` counts them all.
//   setType 'match'   set 1 in repMin-repMax, then reach set 1's reps again `sets` - 1 times. Each row is one go at it, so a
//                     match can take a few rows. Weekly volume counts the matches, not the rows.
// On both, a set under 5 reps ends the exercise: no more sets, unless those few reps were all a match had left.
// Drop sets were a label only and are now myoreps (user's call): same effect, and the weight can be typed per set.
// Pre-exhaust isn't a set type: it's a superset of an isolation lift, then a compound for the same muscle.
//
// Weekly volume (RP's counts): a giant set is 2/3 of a set; the compound after a pre-exhaust lift for the same
// muscle is half, so the pair is 1.5. entry.volX holds it from the day you logged, so later edits don't move old weeks.
const GIANT_REPS = 50, GIANT_X = 2 / 3, PRE_EX_X = 0.5, MYO_MINI = [5, 10];
const SET_TYPE_NOTE = {
  giant: 'One weight, normal rest, as many sets as it takes to reach the total. Slow and controlled, 10 or more a set. Do it in your goal sets or fewer and it’s time to add weight. Each set counts as ⅔ of a set.',
  myorep: 'One set close to failure, then a few breaths between sets of 5–10, however many reps you get. Under 5 and you’re done. Best on isolation lifts near the end, about once a workout.',
  match: 'Your first set picks the number, and every set after it reaches the same reps. Run out early and a few breaths later you do what’s left. Under 5 and you’re done. Full rest once a set is matched.',
};
// A P-Zero T3 is 60 reps in 4 sets, so 15 a set: a new rep total starts with that many goal sets.
const GIANT_PER_SET = 15;
function giantSetsFor(goal) { return Math.min(8, Math.max(1, Math.round(goal / GIANT_PER_SET))); }
// These types hang off the first set, so a weight typed there today carries to the rest.
function topWeight(ex, entry, lb) {
  const w = entry && entry.sets[0] && entry.sets[0].weight;
  return SET_TYPE_NOTE[ex.setType] && (ex.resType || 'weight') === 'weight' && typeof w === 'number' ? w : lb;
}
function hasReps(s) { return !!s && s.reps !== '' && s.reps !== undefined; }
// Walks a myorep or match entry. ask[i]: reps row i is after (match only). starts[i]: row i begins match n. ends[i]: row i
// finished a set. done: sets finished, a part-finished match counting as a part. stopAt: the row that ended it, or -1.
function myoState(ex, entry) {
  const rows = (entry && entry.sets) || [], out = { ask: [], starts: [], ends: [], done: 0, whole: 0, stopAt: -1 };
  const match = ex.setType === 'match', first = hasReps(rows[0]) ? Number(rows[0].reps) : 0;
  if (!match && ex.setType !== 'myorep') return out;
  let left = first, n = 0, part = 0;
  rows.forEach((s, i) => {
    const got = hasReps(s) ? Number(s.reps) : null;
    if (match && i > 0) { out.ask[i] = left; if (left === first) out.starts[i] = ++n; }
    if (match && i > 0 && first) left -= got === null ? left : got;
    const ended = !match || i === 0 || left <= 0;
    if (got !== null) {
      out.ends[i] = ended;
      part = ended || !first ? 0 : 1 - left / first;
      if (ended) out.whole++;
      if (got < MYO_MINI[0] && out.stopAt < 0 && !(match && i > 0 && ended)) out.stopAt = i;
    }
    if (ended) left = first;
  });
  out.done = out.whole + part;
  return out;
}
function giantGoal(ex) { return Math.max(1, Math.round(Number(ex.goalReps) || GIANT_REPS)); }
function startSetType(ex) {   // sensible numbers when you first pick a type; yours are kept after that
  if (ex.setType === 'giant' && !ex.goalReps) { ex.goalReps = GIANT_REPS; ex.sets = giantSetsFor(GIANT_REPS); }
  if (ex.setType === 'myorep' || ex.setType === 'match') { ex.repMin = Math.max(10, ex.repMin); ex.repMax = Math.max(20, ex.repMax); ex.targetRIR = Math.min(2, ex.targetRIR); }
}
function totalRepsOf(entry) { return ((entry && entry.sets) || []).reduce((n, s) => n + (Number(s.reps) || 0), 0); }
function dayTargets(workout, cycle, log, ex) {
  const dl = workoutDeloadState(cycle, workout.id), rp = rpTargets(workout, cycle, log, ex);
  return { sets: dl.on ? deloadScaleCount(rp.sets, dl.style.setsPct) : rp.sets,
    goal: dl.on ? deloadScaleCount(giantGoal(ex), dl.style.setsPct) : rp.light ? deloadScaleCount(giantGoal(ex), 50) : giantGoal(ex) };
}
// What the header counts: sets, a giant set's reps, or a match's finished sets. Stopping early is finishing.
function blockTally(workout, cycle, log, ex, entry, sets) {
  const units = n => ({ sets: Array.from({ length: n }, () => ({ reps: 1 })) });
  if (ex.setType === 'giant') return [units(totalRepsOf(entry)), dayTargets(workout, cycle, log, ex).goal];
  if (ex.setType !== 'myorep' && ex.setType !== 'match') return [entry, sets];
  const st = myoState(ex, entry);
  return [units(Math.max(st.whole, st.stopAt < 0 ? 0 : 1)), st.stopAt < 0 ? sets : Math.min(sets, Math.max(1, st.whole))];
}
// There's always a row waiting until a giant set's total, or a match's last set, is reached.
function autoRow(ex, entry, goal) {
  const st = myoState(ex, entry);
  const more = ex.setType === 'giant' ? totalRepsOf(entry) < goal : ex.setType === 'match' && st.stopAt < 0 && st.whole < goal;
  if (more && entry.sets.length < 20 && entry.sets.every(hasReps)) entry.sets.push({ weight: '', reps: '', rir: '' });
}
function rowLabelRp(ex, st, i) {
  const text = ex.setType === 'myorep' ? (i === 0 ? 'FIRST SET' : i === 1 ? 'MINI-SETS' : '') : ex.setType === 'match' ? (i === 0 ? 'FIRST SET' : st.starts[i] ? 'MATCH ' + st.starts[i] : '') : '';
  return text ? `<div class="set-kind">${text}</div>` : '';
}
// A row you can't use any more, because an earlier set came in under 5.
function closedRow(st, i, s) { return st.stopAt >= 0 && i > st.stopAt && !hasReps(s); }
function renderClosedRow(i) {
  const box = '<input type="text" value="✕" disabled aria-label="Closed">';
  return `<div class="set-row-rp set-closed"><div class="setnum">${i + 1}</div>${box}${box}${box}<div></div></div>`;
}
function targetLineRp(ex, t, rir, goal, flags) {
  const tempo = ex.tempo ? ' &middot; tempo ' + tempoChip(ex.tempo) : '', more = t.sets - 1, first = hasReps(t.done[0]) ? t.done[0].reps : 0;
  const body = ex.setType === 'giant' ? `<span class="tv">${goal} total reps</span>, slow and controlled, 0–4 RIR each set`
    : ex.setType === 'myorep' ? `<span class="tv">1&times;${t.lo}-${t.hi}</span>${more > 0 ? `, then <span class="tv">${more}&times;${MYO_MINI.join('-')}</span> after a few breaths each` : ''} @ RIR ${fmt(rir, 1)}`
    : `<span class="tv">1&times;${t.lo}-${t.hi}</span> @ RIR ${fmt(rir, 1)}${more > 0 ? `, then match it <span class="tv">${more}&times;${first || ''}</span>` : ''}`;
  const stop = myoState(ex, { sets: t.done }).stopAt;
  return `<div class="target-line">Target: ${body}${tempo}${flags}</div>${stop < 0 ? '' : `<div class="myo-stop" role="status">Under 5 reps on set ${stop + 1}. Stop here${stop === 0 ? ' and go lighter next time' : ''}.</div>`}`;
}
function giantSuggestion(entry, ex, goal) {
  const reps = totalRepsOf(entry), n = countLoggedSets(entry), harder = ex.resType === 'ring' ? 'move the rings a notch harder' : ex.resType === 'weight' || !ex.resType ? 'add weight' : 'try a harder version';
  if (reps < goal) return { eligible: false, missed: false, note: n ? `${goal - reps} reps to go.` : `Log sets until you reach ${goal} reps.` };
  return n <= ex.sets ? { eligible: true, missed: false, note: `${reps} reps in ${n} set${n === 1 ? '' : 's'}. Time to ${harder}.` }
    : { eligible: false, missed: false, note: `${reps} reps in ${n} sets. Keep this weight and aim for fewer: ${harder} once it takes ${ex.sets} or fewer.` };
}
// The next mini-set is only a few breaths away, so no rest timer until the last one, or until a match is finished.
function restsAfter(ex, entry, i) {
  if (!ex || (ex.setType !== 'myorep' && ex.setType !== 'match')) return true;
  const st = myoState(ex, entry);
  return st.stopAt >= 0 || (ex.setType === 'match' ? !!st.ends[i] : entry.sets.slice(i + 1).every(hasReps));
}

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
function stampVolX(w, ex, entry) {
  if (!ex || is531Main(ex) || isGz(ex)) return;
  const rows = countLoggedSets(entry), x = setVolX(w, ex) * (ex.setType === 'match' && rows ? myoState(ex, entry).done / rows : 1);
  if (x !== 1) entry.volX = x; else delete entry.volX;
}
function tidySets(n) { return Math.round(n * 10) / 10; }

// ---- Builder ----
function renderSetTypeNote(ex) { return SET_TYPE_NOTE[ex.setType] ? `<div class="note-531">${SET_TYPE_NOTE[ex.setType]}</div>` : ''; }
