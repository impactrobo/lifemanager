// test_free_entry.js — Free Entry holds any style of exercise (app-free-entry.js).
//
//   1. The builder asks for a style; each adds the right card, and GZCL's limits hold.
//   2. The GZCL and RP templates stay single-style; only mobility/warm-up keep their ladder button.
//   3. One log screen shows every style, in the shared order, and all of them count: completion,
//      weekly volume, and a superset that spans styles.
//   4. A Free Entry workout saved before this keeps its exercises, order and logs.
//   5. Removing one slot leaves the others' keys (and so their history) alone.
//   6. A duplicate keeps the order. Supersets hold the rest timer until the round is done.
//   7. Free Entry takes the deload week; hidden T3s don't leave it unfinished.
const { chromium } = require('playwright');
const { settle, installPhaseShim, pinClock } = require('./helpers');
const path = require('path');
const APP_PATH = 'file://' + path.resolve(__dirname, '..', 'index.html');
const eq = (got, want, why) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${why}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
};

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  await page.route('**/*', r => r.request().url().startsWith('file://') ? r.continue() : r.abort());
  await installPhaseShim(page);
  await pinClock(page);
  await page.goto(APP_PATH);
  await settle(page);

  // ---- 1. Build one, by tapping ----
  await page.evaluate(() => {
    ensureTab('train'); NAV.fitnessSubtab = 'builder'; NAV.setupPanel = 'workouts'; NAV.setupSubtab = 'builder';
    VIEW.builderType = 'weights'; finishNewWorkout('Free Entry');
  });
  await settle(page);
  const wid = await page.evaluate(() => STATE.workouts[STATE.workouts.length - 1].id);
  const add = async (label) => {
    await page.locator('button', { hasText: '+ ADD EXERCISE' }).click(); await settle(page);
    await page.locator(`button:has(b:text-is("${label}"))`).click(); await settle(page);
  };
  for (const s of ['T1', 'T2', 'T3', 'RP']) await add(s);
  await add('LADDER');
  await page.locator('.ladder-add select').selectOption('pushup'); await settle(page);
  eq(await page.evaluate((id) => { const w = getWorkout(id); return [w.t1.added, w.t2a.added, w.t3[0].added, w.exercises.length, w.exercises[1].ladderId]; }, wid),
    [true, true, true, 2, 'pushup'], 'each style lands in its own place');
  eq(await page.evaluate((id) => { UI.freeAddFor = id; const d = document.createElement('div'); d.innerHTML = renderFreeEntryEditor(getWorkout(id)); const r = [...d.querySelectorAll('button[onclick^="addFreeExercise"]')].map(b => b.disabled); closeFreeAdd(); return r; }, wid),
    [true, false, false, false, false, false], 'the single T1 is used up, the rest have room');
  await page.evaluate((id) => {
    const w = getWorkout(id);
    onPickLift(`tier:${id}:t1`, 'bb-bench');
    onPickLift(`tier:${id}:t2a`, liftByExactName('Barbell Row') ? liftByExactName('Barbell Row').id : allLifts().find(l => l.muscle === 'Back').id);
    onPickLift(`t3:${id}:0`, allLifts().find(l => l.muscle === 'Triceps').id);
    onPickLift(`ex:${id}:${w.exercises[0].id}`, allLifts().find(l => l.muscle === 'Biceps').id);
  }, wid);
  await settle(page);
  const order = () => page.evaluate((id) => { const w = getWorkout(id); reconcileExerciseOrder(w);
    return w.exerciseOrder.map(l => l.map(k => resolveExerciseInfo(w, k).tierLabel).join('+')); }, wid);
  eq(await page.locator('.exercise-chip').count(), 5, 'every style is in the order section');
  const before = await order();
  await page.evaluate((id) => moveFreeExercise(id, 't3_0', -1), wid);
  const after = await order();
  if (before.indexOf('T3A') - 1 !== after.indexOf('T3A')) throw new Error(`the arrow moves it up one: ${before} -> ${after}`);
  // T2 + RP superset
  await page.evaluate((id) => commitMergeAfter(id, 't2a', getWorkout(id).exercises[0].id), wid);
  if (!(await order()).includes('T2A+RP')) throw new Error('a T2 and an RP exercise should superset: ' + await order());

  // ---- 2. Templates ----
  const templates = await page.evaluate(() => {
    const html = (type, style) => { const w = createWorkout(type, style); VIEW.builderType = type; VIEW.builderSelected[type] = w.id; const h = renderWorkoutBuilder(); STATE.workouts.pop(); return h; };
    const rp = html('weights', 'Hypertrophy (RP Strength)'), gz = html('weights', 'P-Zero (GZCL)'), mob = html('mobility', null);
    VIEW.builderType = 'weights';
    return [/ADD LADDER/.test(rp), /openFreeAdd|ADD LADDER/.test(gz + rp), /ADD LADDER/.test(mob), createWorkout('weights', 'Hypertrophy (RP Strength)').t1 === undefined && !!STATE.workouts.pop()];
  });
  eq(templates, [false, false, true, true], 'GZCL and RP stay pure; mobility keeps ladders');

  // ---- 3. Log ----
  await page.evaluate((id) => { ensureLiftMax('bb-bench', 't1').testWeightLb = 200; switchTab('train'); NAV.fitnessSubtab = 'workouts'; openWorkoutLog(id); }, wid);
  await settle(page);
  eq(await page.locator('.superset-group').count(), 1, 'the superset shows in the log');
  const log = await page.evaluate((id) => {
    const w = getWorkout(id), l = getLog(trainCycle(), id), keys = enabledTierKeys(w);
    const shown = keys.filter(k => l.entries[k]).length;
    const st = () => sessionStatus(w, todayStr());
    const s = [st()];
    let started = 0; const real = startRestTimer; window.startRestTimer = () => { started++; };
    restTimerSettings().autoStart = true;
    updateSet(id, 't2a', 0, 'reps', 8); const half = started;
    updateRpSet(id, w.exercises[0].id, 0, 'reps', 10); const full = started;
    window.startRestTimer = real; restTimerSettings().autoStart = false;
    s.push(st());
    updateSet(id, 't1', 0, 'reps', 5); updateSet(id, 't3_0', 0, 'reps', 10); updateRpSet(id, w.exercises[1].id, 0, 'reps', 5);
    s.push(st());
    const vol = Object.fromEntries(computeVolumeForWeek(mondayOf(todayStr())).map(d => [d.muscle, d.sets]));
    return { n: keys.length, shown, s, half, full, vol: [vol.Chest >= 1, vol.Back, vol.Triceps >= 1, vol.Biceps] };
  }, wid);
  eq(log, { n: 5, shown: 5, s: ['empty', 'partial', 'done'], half: 0, full: 1, vol: [true, 1, true, 1] }, 'logging a mixed workout');

  // ---- 5 & 6. Slots and duplicate ----
  const slots = await page.evaluate((id) => {
    const w = getWorkout(id);
    addFreeExercise(id, 't2'); const second = ['t2a', 't2b', 't2c'].filter(k => w[k].added);
    w.t2b.liftId = 'bb-bench'; w.t2b.enabled = true;
    removeFreeExercise(id, 't2a');
    const kept = w.t2b.liftId;
    addFreeExercise(id, 't2');
    const reused = !!w.t2a.added;            // t2a has logged sets, so t2c goes first
    const d = duplicateWorkout(id);
    const label = x => x.exerciseOrder.map(l => l.map(k => resolveExerciseInfo(x, k).tierLabel).join('+'));
    reconcileExerciseOrder(w); reconcileExerciseOrder(d);
    return { second, kept, reused, sameOrder: JSON.stringify(label(w)) === JSON.stringify(label(d)), newIds: d.exercises.every(e => !w.exercises.some(x => x.id === e.id)) };
  }, wid);
  eq(slots, { second: ['t2a', 't2b'], kept: 'bb-bench', reused: false, sameOrder: true, newIds: true }, 'slots and duplicate');

  // ---- 7. Deload ----
  eq(await page.evaluate((id) => {
    const w = getWorkout(id), key = logKey(trainCycle(), id), l = STATE.logs[key];
    l.deload = true; l.deloadStyle = { accExercises: false };
    l.entries = {}; enabledTierKeys(w).filter(k => k !== 't3_0').forEach(k => { l.entries[k] = { sets: [{ weight: 50, reps: 5 }] }; });
    return [workoutOptsOutOfTrailingDeload(w), workoutCompletion(trainCycle(), w)];
  }, wid), [false, 'done'], 'deload');

  // ---- 4. A save from before ----
  await page.evaluate(() => {
    const w = { id: 'old1', name: 'Old', type: 'weights', style: 'Free Entry', programTag: null, programSlotIdx: null,
      exercises: [Object.assign(blankRpExercise(), { id: 'exa', name: 'Curl' }), Object.assign(blankRpExercise(), { id: 'exb', name: 'Dip' })] };
    STATE.workouts.push(w);
    STATE.logs['1_old1'] = { date: todayStr(), notes: '', entries: { exa: { sets: [{ weight: 20, reps: 8 }] }, exb: { sets: [{ weight: 0, reps: 8 }] } } };
    saveState();
  });
  await page.reload(); await settle(page);
  eq(await page.evaluate(() => {
    const w = getWorkout('old1'); switchTab('train'); NAV.fitnessSubtab = 'workouts'; openWorkoutLog('old1');
    return [w.exerciseOrder, sessionStatus(w, todayStr()), STATE.logs['1_old1'].entries.exa.sets[0].reps, !!rpWorkoutIcon];
  }), [[['exa'], ['exb']], 'done', 8, true], 'an older Free Entry workout');
  await settle(page);

  if (errors.length) throw new Error(errors.join('\n'));
  console.log('test_free_entry.js: PASS');
  await browser.close();
})().catch(e => { console.error('test_free_entry.js: FAIL\n' + e.message); process.exit(1); });
