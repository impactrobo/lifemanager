// ================= FREE ENTRY: any style of exercise in one workout (2027-01-01) =================
// Asked for as "combine GZCL tier exercises and RP style exercises in the same workout", and placed
// here on purpose: the GZCL and RP templates stay pure, and Free Entry is where styles mix. Ladders
// are a style here too, which is why the RP template no longer offers them.
//
// ---- Shape ----
// A Free Entry workout is BOTH existing shapes at once: the GZCL slots (t1 / t2a-c / t3[]) and the
// flat exercises[] list (RP exercises and ladders). Each exercise therefore keeps the log entry key,
// progression and history its own style already has, and nothing about a log changes. `w.t1` is what
// sends it to the tiered log screen, where exerciseOrder lists every key, whatever its style.
//
// Slots are shown by their own `added` flag rather than the template's "first N are revealed"
// counters, because here any one can be removed. The counters are held at their maximum.
//
// ---- Adding a style ----
// FREE_EX_STYLES is the picker. 5/3/1 main lifts live in exercises[] too (app-531.js).
function isFreeEntry(w) { return !!w && w.type === 'weights' && w.style === 'Free Entry' && Array.isArray(w.exercises); }
function blankFreeEntryTiers() {
  return Object.assign(blankGzclShape(), { t1Revealed: 1, t2Revealed: 3, t3Revealed: 6 });
}
// Old Free Entry workouts had exercises[] only. Runs on every load, before anything reads `w.t1`.
function migrateFreeEntryWorkouts() {
  (STATE.workouts || []).forEach(w => {
    if (isFreeEntry(w) && !w.t1) Object.assign(w, blankFreeEntryTiers());
  });
}

const FREE_T2_KEYS = ['t2a', 't2b', 't2c'];
const FREE_T3_KEYS = ['t3_0', 't3_1', 't3_2', 't3_3', 't3_4', 't3_5'];
function freeSlot(w, key) { return key.indexOf('t3_') === 0 ? w.t3[Number(key.slice(3))] : w[key]; }
function freeSlotAdded(w, key) {
  const s = freeSlot(w, key);
  return !!s && !!(s.added || s.liftId || s.name);
}
// Logs are keyed by slot, so a slot that was used and removed still has sessions under its key. A
// never-logged slot is taken first, so a new exercise doesn't inherit another one's history.
function freeNextSlot(w, keys) {
  const open = keys.filter(k => !freeSlotAdded(w, k));
  const logged = k => Object.keys(STATE.logs).some(lk => lk.slice(lk.indexOf('_') + 1) === w.id
    && entryOrSubHasReps(STATE.logs[lk], exSubEntryKey(w, k)));
  return open.find(k => !logged(k)) || open[0] || null;
}
const FREE_EX_STYLES = [
  { key: 't1', label: 'T1', note: 'GZCL main lift, off your training max', slots: ['t1'] },
  { key: 't2', label: 'T2', note: 'GZCL support lift, off your training max', slots: FREE_T2_KEYS },
  { key: 't3', label: 'T3', note: 'GZCL accessory, rep total', slots: FREE_T3_KEYS },
  { key: 'rp', label: 'RP', note: 'Sets, rep range and reps in reserve' },
  { key: '531', label: '5/3/1', note: 'Main lift in 3-week cycles, its own training max' },
  { key: 'ladder', label: 'LADDER', note: 'A bodyweight skill, one step at a time' },
];
function freeStyleFull(w, style) {
  if (style.key === '531' && mains531(w).length >= MAX_531_MAINS) return true;
  return style.slots ? !freeNextSlot(w, style.slots) : w.exercises.length >= maxRpExercises(w);
}
function openFreeAdd(workoutId) { UI.freeAddFor = workoutId; UI.ladderAddFor = null; render(); }
function closeFreeAdd() { UI.freeAddFor = null; UI.ladderAddFor = null; render(); }
function addFreeExercise(workoutId, styleKey) {
  const w = getWorkout(workoutId);
  const style = FREE_EX_STYLES.find(s => s.key === styleKey);
  if (!isFreeEntry(w) || !style || freeStyleFull(w, style)) return;
  UI.freeAddFor = null;
  if (styleKey === 'ladder') { openLadderAdd(workoutId); return; }   // it needs to know which one
  if (styleKey === '531') { add531Main(workoutId); return; }
  if (styleKey === 'rp') { addRpEx(workoutId); return; }
  freeSlot(w, freeNextSlot(w, style.slots)).added = true;
  saveState(); render();
}
function removeFreeExercise(workoutId, key) {
  const w = getWorkout(workoutId);
  if (!w) return;
  const blank = blankGzclShape();
  if (key.indexOf('t3_') === 0) w.t3[Number(key.slice(3))] = blank.t3[0];
  else if (key === 't1' || FREE_T2_KEYS.includes(key)) w[key] = blank[key];
  else w.exercises = w.exercises.filter(e => e.id !== key);
  reconcileExerciseOrder(w);
  saveState(); render();
}
// The arrows move a whole line, so a superset travels together.
function moveFreeExercise(workoutId, key, dir) {
  const w = getWorkout(workoutId);
  if (!w) return;
  reconcileExerciseOrder(w);
  const i = w.exerciseOrder.findIndex(line => line.includes(key));
  const j = i + dir;
  if (i < 0 || j < 0 || j >= w.exerciseOrder.length) return;
  [w.exerciseOrder[i], w.exerciseOrder[j]] = [w.exerciseOrder[j], w.exerciseOrder[i]];
  saveState(); render();
}

// ---- Builder ----
// Move / remove, for any exercise card. In a flat list they act on the list itself; in Free Entry on
// the shared order. A slot with no lift yet isn't in the order, so it can only be removed.
function exCardButtons(w, key) {
  const free = isFreeEntry(w);
  if (free) reconcileExerciseOrder(w);
  const list = free ? w.exerciseOrder : (is531Workout(w) ? mains531(w) : w.exercises).map(e => [e.id]);
  const i = list.findIndex(line => line.includes(key));
  const move = free ? 'moveFreeExercise' : 'moveRpEx';
  const remove = free ? 'removeFreeExercise' : 'removeRpEx';
  const arrow = (dir, off) => `<button class="icon-btn" aria-label="Move ${dir < 0 ? 'up' : 'down'}" ${off ? 'disabled style="opacity:.3"' : ''} onclick="${move}('${w.id}','${key}',${dir})">${icon(dir < 0 ? 'up' : 'down')}</button>`;
  return `<div style="display:flex; gap:4px; margin-left:6px;">
    ${i < 0 ? '' : arrow(-1, i === 0) + arrow(1, i === list.length - 1)}
    <button class="icon-btn" aria-label="Remove" style="color:var(--bad)" onclick="${remove}('${w.id}','${key}')">${icon('close')}</button>
  </div>`;
}
function renderFreeTierCard(w, key) {
  const t3 = key.indexOf('t3_') === 0;
  const info = resolveExerciseInfo(w, key);
  return `<div class="panel" data-free-key="${key}">
      <div class="row" style="margin-bottom:8px;">
        <div class="subtle-label" style="margin-bottom:0;">${info.tierLabel} <span style="color:var(--text-faint);">&middot; GZCL</span></div>
        ${exCardButtons(w, key)}
      </div>
      ${t3 ? renderT3SlotFields(w, Number(key.slice(3))) : renderTierSlotFields(w, key)}
    </div>`;
}
function renderFreeEntryEditor(w) {
  reconcileExerciseOrder(w);
  const inOrder = w.exerciseOrder.reduce((a, line) => a.concat(line), []);
  // Added but still empty: last, until a lift gives them a place in the order.
  const waiting = ['t1'].concat(FREE_T2_KEYS, FREE_T3_KEYS).filter(k => freeSlotAdded(w, k) && !inOrder.includes(k));
  const cards = inOrder.concat(waiting).map(key => {
    const ex = w.exercises.find(e => e.id === key);
    if (!ex) return renderFreeTierCard(w, key);
    return ex.ladderId ? renderLadderBuilderCard(w, ex) : renderRpExerciseCard(w, ex);
  }).join('');
  let add;
  if (UI.ladderAddFor === w.id) add = renderLadderAddRow(w);
  else if (UI.freeAddFor === w.id) {
    add = `<div class="panel" style="flex:1;">
      <div class="subtle-label" style="margin-bottom:10px;">CHOOSE A STYLE</div>
      <div class="stack">
        ${FREE_EX_STYLES.map(s => {
          const full = freeStyleFull(w, s);
          return `<button class="btn btn-block" ${full ? 'disabled style="opacity:.4;"' : ''} onclick="addFreeExercise('${w.id}','${s.key}')">
            <b>${s.label}</b> <span style="font-size:11px; font-weight:500;">&middot; ${full ? (s.key === '531' && mains531(w).length >= MAX_531_MAINS ? `${MAX_531_MAINS} of ${MAX_531_MAINS} used` : s.slots ? `${s.slots.length} of ${s.slots.length} used` : 'no room for more') : s.note}</span></button>`;
        }).join('')}
      </div>
      <button class="btn btn-ghost btn-sm" style="margin-top:10px;" onclick="closeFreeAdd()">CANCEL</button>
    </div>`;
  } else add = `<button class="btn btn-ghost btn-sm" onclick="openFreeAdd('${w.id}')">+ ADD EXERCISE</button>`;
  return `
    ${renderWorkoutNamePanel(w, 'updateWorkoutField')}
    ${cards || `<div class="empty-state" style="padding:20px 10px;"><div style="font-size:12px;">No exercises yet. Mix T1, T2, T3, RP, 5/3/1 and ladder exercises in any order.</div></div>`}
    <div style="display:flex; gap:8px; margin-bottom:12px;">${add}</div>
    ${inOrder.length > 1 ? renderSupersetsSection(w) : ''}`;
}
