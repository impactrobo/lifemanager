// ================= TIMED REP TESTS: as many reps as you can in 10 (or 5) minutes =================
//
// An accessory with setType 'timed' and timeSec. Each burst of reps is an ordinary set in the movement's own
// entry, so volume and history work as usual; the score is their total. entry.timed = the seconds it ran under
// (stamped, so a later change of length doesn't rewrite old scores), entry.startedAt = when START was tapped.
// The countdown is always worked out from startedAt, so it survives a reload or a locked phone.
//
// It can sit in any 5/3/1 workout (Strength & Conditioning does this), or run alone from PROGRESS > TESTS, which
// makes a small workout for that movement the first time (w.repTest = its lift id).
const REP_TEST_SEC = 600;
// Forever's numbers for men, at 10 minutes.
const REP_TESTS = { 'push-up': 100, 'dip-chest': 75, 'pull-up': 50, 'chin-up': 50, 'hanging-leg-raise': 50 };
function repTarget(liftId, sec) { return sec === REP_TEST_SEC ? (liftId === 'dip-triceps' ? REP_TESTS['dip-chest'] : REP_TESTS[liftId]) || null : null; }
function timedSec(ex) { return Math.max(60, Number(ex && ex.timeSec) || REP_TEST_SEC); }

// Every finished test of a lift at one length, oldest first. skip: the log you're looking at.
function repTestHistory(liftId, sec, skip) {
  if (!liftId) return [];
  return Object.keys(STATE.logs).flatMap(k => {
    const log = STATE.logs[k], w = log && log !== skip && log.date ? getWorkout(k.slice(k.indexOf('_') + 1)) : null;
    if (!w || !Array.isArray(w.exercises)) return [];
    return w.exercises.filter(ex => ex.setType === 'timed' && ex.liftId === liftId).map(ex => (log.entries || {})[ex.id])
      .filter(e => e && e.timed === sec && hasReps531(e)).map(e => ({ date: log.date, reps: repSum531(e.sets) }));
  }).sort((a, b) => a.date.localeCompare(b.date));
}
function bestRepTest(list) { return list.reduce((b, x) => !b || x.reps > b.reps ? x : b, null); }

// ---- The countdown ----
let REP_TICK = null;
function repSecLeft(entry, sec) { return entry && entry.startedAt ? Math.max(0, Math.ceil((entry.startedAt + sec * 1000 - Date.now()) / 1000)) : sec; }
function runningRepTest(entry, sec) { return !!(entry && entry.startedAt) && repSecLeft(entry, sec) > 0; }
function fmtRepClock(s) { return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
function timedEntry(workoutId, exId) { const log = getRpLog(trainCycle(), workoutId); return log.entries[exId] || (log.entries[exId] = { sets: [], applied: false }); }
function startRepTest(workoutId, exId) {
  const log = getRpLog(trainCycle(), workoutId), entry = timedEntry(workoutId, exId), ex = getRpExercise(getWorkout(workoutId), exId);
  stampDeloadOnLog(log, workoutId);
  entry.startedAt = Date.now(); entry.timed = timedSec(ex);
  playLeadBeep();   // inside the tap, so iOS lets the finishing sound play
  saveState(); render();
}
function stopRepTest(workoutId, exId) {
  const entry = timedEntry(workoutId, exId);
  delete entry.startedAt;
  saveState(); render();
}
// Text only, never a render: you may be halfway through typing a number when it runs out.
function watchRepTest(entry, sec, clockId) {
  if (REP_TICK) clearInterval(REP_TICK);
  REP_TICK = setInterval(() => {
    const el = document.getElementById(clockId), left = repSecLeft(entry, sec), on = !!entry.startedAt;
    if (el && on) el.textContent = left ? fmtRepClock(left) : 'TIME';
    if (left && on) return;
    clearInterval(REP_TICK); REP_TICK = null;
    if (!on) return;
    playHoldDone();
    if (navigator.vibrate && restTimerSettings().vibrate) { try { navigator.vibrate([300, 100, 300]); } catch (e) {} }
  }, 250);
}
function addTimedReps(workoutId, exId, value) {
  const n = Math.round(Number(value)), log = getRpLog(trainCycle(), workoutId), entry = timedEntry(workoutId, exId);
  if (!(n > 0)) { showToast('Enter how many reps you just did'); return; }
  stampDeloadOnLog(log, workoutId);
  if (!entry.timed) entry.timed = timedSec(getRpExercise(getWorkout(workoutId), exId));
  entry.sets = entry.sets.filter(isLogged531);
  entry.sets.push({ weight: '', reps: Math.min(999, n), rir: '' });
  saveState(); render();
}
function undoTimedReps(workoutId, exId) {
  const entry = timedEntry(workoutId, exId);
  entry.sets.pop();
  if (!entry.sets.length && !entry.startedAt) delete entry.timed;
  saveState(); render();
}

// ---- On the log screen ----
function renderTimedMove(workout, cycle, log, ex) {
  const entry = log.entries[ex.id] || (log.entries[ex.id] = { sets: [], applied: false }), sec = entry.timed || timedSec(ex), ids = `'${workout.id}','${ex.id}'`;
  const light = !entry.startedAt && (workoutDeloadState(cycle, workout.id).on || mains531(workout).some(m => session531(workout, m, cycle).week.kind === 'light'));
  const sets = entry.sets.filter(isLogged531), total = repSum531(sets), past = repTestHistory(ex.liftId, sec, log), best = bestRepTest(past), last = past[past.length - 1], target = repTarget(ex.liftId, sec);
  const running = runningRepTest(entry, sec), over = !!entry.startedAt && !running, id = `timed_${ex.id}`;
  if (running) watchRepTest(entry, sec, 'repClock_' + ex.id);
  const facts = [best ? `Best <span class="tv">${best.reps}</span>` : 'No score yet', last && last !== best ? `last <span class="tv">${last.reps}</span>` : '', target ? `target <span class="tv">${target}</span>` : ''].filter(Boolean).join(' &middot; ');
  return `<div class="assist-move-531">
      <div class="row" style="margin-bottom:4px;"><b>${escapeHtml(ex.name || 'No movement picked')}</b>${sets.length ? '' : exSubButton(workout.id, ex.id, entry)}</div>
      ${light ? '<div class="note-531">Light week: skip the test and do 0–25 easy reps.</div>' : `<div class="target-line">${sec / 60} minutes, as many good reps as you can. ${facts}</div>`}
      <div class="rep-test"><div><span>REPS</span><b>${total}</b></div>${light ? '' : `<div><span>TIME</span><b id="repClock_${ex.id}" role="timer">${over ? 'TIME' : fmtRepClock(repSecLeft(entry, sec))}</b></div>`}</div>
      ${light || running || over ? '' : `<button class="btn btn-primary btn-block" style="margin-bottom:8px;" onclick="startRepTest(${ids})">${sets.length ? 'START THE CLOCK' : '&#9654; START'}</button>`}
      <div class="rep-test-add"><input type="number" inputmode="numeric" min="1" step="1" id="${id}" aria-label="Reps just done, ${escapeHtml(ex.name || 'test')}" placeholder="reps" value="${sets.length ? sets[sets.length - 1].reps : ''}">
        <button class="btn btn-good" onclick="addTimedReps(${ids}, inputVal('${id}'))">ADD</button>
        ${sets.length ? `<button class="btn btn-ghost btn-sm" onclick="undoTimedReps(${ids})">UNDO</button>` : ''}${entry.startedAt ? `<button class="btn btn-ghost btn-sm" onclick="stopRepTest(${ids})">RESET CLOCK</button>` : ''}</div>
      ${sets.length ? `<div class="note-531">${sets.map(s => s.reps).join(' + ')}</div>` : light ? '' : '<div class="note-531">Stop short of failure and add each set as you go. Short rests beat one long grind.</div>'}
    </div>`;
}

// ---- PROGRESS > TESTS ----
function openRepTest(liftId) {
  let w = STATE.workouts.find(x => x.repTest === liftId);
  if (!w) {
    const l = liftById(liftId);
    w = createWorkout('weights', STYLE_531);
    Object.assign(w, { name: '10-minute test: ' + l.name, repTest: liftId, exercises: [Object.assign(blankRpExercise(), { liftId, name: l.name, muscle: l.muscle, resType: l.res || 'bodyweight', assist: l.muscle === 'Back' ? 'pull' : l.muscle === 'Abs' ? 'core' : 'push', setType: 'timed', timeSec: REP_TEST_SEC })] });
    saveState();
  }
  ensureTab('train'); NAV.fitnessSubtab = 'workouts';
  openWorkoutLog(w.id);
}
function renderRepTestsPanel() {
  return `<div class="subtle-label" style="margin-bottom:6px;">10-MINUTE TESTS</div>
    <div class="panel">${Object.keys(REP_TESTS).filter(liftById).map(id => {
      const h = repTestHistory(id, REP_TEST_SEC), best = bestRepTest(h), t = REP_TESTS[id], name = escapeHtml(liftName(id));
      return `<div class="rep-row"><div><b>${name}</b><span>${best ? `best ${best.reps} of ${t}${h.length > 1 ? `, last ${h[h.length - 1].reps}` : ''}` : `target ${t}`}</span>
          <div class="rep-bar" aria-hidden="true"><i style="width:${Math.min(100, Math.round((best ? best.reps : 0) / t * 100))}%"></i></div></div>
        <button class="btn btn-sm" aria-label="Test ${name}" onclick="openRepTest('${id}')">TEST</button></div>`; }).join('')}
      <div class="note-531" style="margin:8px 0 0;">As many reps as you can in 10 minutes. One test a session, every couple of weeks, and not the day before you press heavy. Targets are 5/3/1 Forever’s, for men.</div></div>
    <div class="divider"></div>`;
}
