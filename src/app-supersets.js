// ================= SUPERSETS IN EXERCISE-LIST WORKOUTS =================
//
// P-Zero's EXERCISE ORDER / SUPERSETS (app-train-setup.js) for RP, mobility, warm-up and 5/3/1. The same
// workout.exerciseOrder holds it: [[id], [id, id], ...]. Here w.exercises is kept in that order too, so
// everything that just walks the exercises stays right without knowing about lines.
//
// 5/3/1 pairs main lifts with each other and accessories with each other. An accessory after every main set is the
// block's own "Between sets" (app-531-pairs.js). A Krypteia program's layout, and a circuit's rounds, can't be changed.
// RP sessions are compared with earlier ones as usual, superset or not (user's call).
function isListWorkout(w) { return !!w && Array.isArray(w.exercises) && !w.t1 && !isGzWorkout(w); }
function lockedLayout531(w) {
  return is531Workout(w) && (!!w.circuit || allWorkoutPrograms().some(p => String(p.tpl || '').startsWith('kry') && wpWorkouts(p).includes(w)));
}
function sortLinesList(w) {
  const at = {};
  w.exercises.forEach(e => { at[e.id] = e; });
  if (is531Workout(w)) {
    const cats = Object.keys(ASSIST_531), rank = line => is531Main(at[line[0]]) ? 0 : line.length > 1 ? 1 : 2 + cats.indexOf(at[line[0]].assist);
    w.exerciseOrder = w.exerciseOrder.map((line, i) => ({ line, i, r: rank(line) })).sort((a, b) => a.r - b.r || a.i - b.i).map(x => x.line);
  }
  w.exercises = w.exerciseOrder.flatMap(line => line.map(k => at[k]));
}
// Why two exercises can't go together, or ''.
function supersetBlocked(w, a, b) {
  if (!is531Workout(w)) return '';
  const x = getRpExercise(w, a), y = getRpExercise(w, b);
  return !!x && !!y && is531Main(x) !== is531Main(y) ? 'To pair an accessory with a main lift, set its Accessories to Between sets' : '';
}
// The lines on show in Builder: in 5/3/1, the main lifts and the open cycle's accessories.
function shownLines(w) {
  if (!is531Workout(w)) return w.exerciseOrder;
  const slots = slots531(w), at = slots.includes(VIEW.assistTab531[w.id]) ? VIEW.assistTab531[w.id] : slots[0], src = assistSrc531(w, at), between = betweenIn531(w, at);
  return w.exerciseOrder.filter(line => { const ex = getRpExercise(w, line[0]); return is531Main(ex) || (!between && (ex.slot || 'L1') === src); });
}
function renderOrder531(w) {
  if (lockedLayout531(w)) return `<div class="panel"><div class="subtle-label">EXERCISE ORDER / SUPERSETS</div>
    <div class="note-531">Set by the program. ${w.circuit ? 'One set of each, then round again.' : 'The accessories go between the main sets, in the order above.'}</div></div>`;
  reconcileExerciseOrder(w);
  return shownLines(w).reduce((n, line) => n + line.length, 0) > 1 ? renderSupersetsSection(w) : '';
}
function splitSupersets(workoutId) {
  const w = getWorkout(workoutId), shown = shownLines(w);
  w.exerciseOrder = w.exerciseOrder.flatMap(line => shown.includes(line) ? line.map(k => [k]) : [line]);
  reconcileExerciseOrder(w);
  saveState(); render();
}

// ---- Logging ----
function renderListLines(w, cycle, log, lines) {
  let n = 0;
  return lines.map(line => line.length > 1 ? renderSupersetGroup(w, cycle, log, line, ++n) : renderSingleExerciseBlock(w, cycle, log, line[0])).join('');
}
function mainLines531(w) { reconcileExerciseOrder(w); return w.exerciseOrder.filter(line => is531Main(getRpExercise(w, line[0]))); }
// This session's accessory supersets. None when the accessories go between main sets.
function assistLines531(w, cycle) {
  if (between531(w, cycle)) return [];
  reconcileExerciseOrder(w);
  const today = pairMoves531(w, cycle).map(e => e.id);
  return w.exerciseOrder.map(line => line.filter(k => today.includes(k))).filter(line => line.length > 1);
}
function renderAssistLine531(w, cycle, log, line, n) {
  const members = line.map(k => {
    const ex = getRpExercise(w, k), body = renderAssistMove531(w, cycle, log, ex);   // first: it makes the entry
    const entry = exSubOf(log, k) || log.entries[k] || { sets: [] }, want = ex.setType === 'timed' ? 1 : assistSets531(w, ex, cycle), t = assistTarget531(w, ex.assist, cycle);
    return `<div class="superset-member"><div class="tier-block block-531${exBlockClass(w.id, k, entry, want)}">
      <div class="tier-head done-keep">${exBlockHead(w.id, k, `<div><div class="tname">${ASSIST_531[ex.assist].label}</div>
        <div class="tmove">${assistReps531(w, log, ex.assist)} of ${t.lo === t.hi ? t.lo : t.lo ? t.lo + '–' + t.hi : 'up to ' + t.hi} total reps</div></div>`, entry, want, { sub: true })}</div>
      ${exBlockCollapsed(w.id, k) ? '' : `<div class="tier-body">${body}</div>`}</div></div>`;
  }).join('');
  const done = isSupersetComplete(w, cycle, log, line);
  return `<div class="superset-group ${done ? 'superset-complete' : ''}"><div class="superset-label">SUPERSET ${n}${done ? ' <span class="superset-done-tag">&#10003; DONE</span>' : ''}</div>${members}</div>`;
}

// ---- Pre-fatigue: a pairing that tires the second lift's muscle first. Allowed, just pointed out. ----
const PREFATIGUE_HELPERS = { Chest: ['Triceps', 'F Delts'], Back: ['Biceps', 'R Delts', 'Forearms'], Quads: ['Glutes'], Hams: ['Glutes'], Glutes: ['Quads', 'Hams'] };
function prefatigueNote(w, line) {
  if (w.type !== 'weights') return '';
  const list = line.map(k => (w.exercises || []).find(e => e.id === k)).filter(ex => ex && !ex.ladderId && !ex.assist && !is531Main(ex) && !isGz(ex) && ex.muscle);
  for (let j = 1; j < list.length; j++) for (let i = 0; i < j; i++) {
    const a = list[i].muscle, b = list[j].muscle;
    if (a !== b && !(PREFATIGUE_HELPERS[b] || []).includes(a)) continue;
    return `<div class="prefatigue-note"><b>Pre-fatigue:</b> ${escapeHtml(list[i].name || a)} tires your ${MUSCLE_WORDS[a] || a.toLowerCase()} first, so expect fewer reps on ${escapeHtml(list[j].name || b)}. It hasn’t been shown to build more muscle.</div>`;
  }
  return '';
}
const MUSCLE_WORDS = { 'F Delts': 'front delts', 'S Delts': 'side delts', 'R Delts': 'rear delts', Hams: 'hamstrings' };
