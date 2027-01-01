// test_program_runs.js — Programs on the calendar (src/app-program-runs.js), plus the muscle frequency bar.
//   1. START: days land by weekday, an 8-day loop rolls, the order locks, weekdays still move (from today on).
//   2. Several at once, alongside the Phase; a shared workout shows once; clashes are a heads-up.
//   3. Shared deloads: covered within two weeks, otherwise a week later; cardio carries on; GZCL joins in.
//   4. RUN AGAIN: C25K, 5/3/1 and GZCL stages start over; weights suggested (lower too), typed or accepted.
//   5. Stop, delete, finish, reload.
//   6. Landmarks: unedited ones update, edited ones stay. Days per muscle counted once per day.
const { chromium } = require('playwright');
const { settle, installPhaseShim, pinClock } = require('./helpers');
const path = require('path');
const APP_PATH = 'file://' + path.resolve(__dirname, '..', 'index.html');
const eq = (got, want, why) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${why}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
};

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 360, height: 1800 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  await page.route('**/*', r => r.request().url().startsWith('file://') ? r.continue() : r.abort());
  await installPhaseShim(page);
  await pinClock(page);   // Monday 2026-06-15
  await page.goto(APP_PATH);
  await settle(page);
  await page.evaluate(() => {
    window.mk = (t, s, n) => { const w = createWorkout(t, s); w.name = n; return w; };
    window.prog = (id, days, weeks) => { STATE.workoutPrograms.push({ id, name: id, weeks: weeks || null, createdAt: 1, days: days.map(d => d.map(w => ({ id: uid(), kind: 'workout', refId: w.id }))) }); };
    window.run = (programId, startDate, weeks, o) => { const r = Object.assign({ id: 'r' + STATE.programRuns.length, programId, startDate, weeks, deload: false, fresh: true, replacesPhase: false, orders: [], endedOn: null, closed: false }, o); STATE.programRuns.push(r); return r; };
    window.on = d => plannedWorkoutsOn(d).map(e => getWorkout(e.refId).name);
    window.reset = () => { STATE.programRuns = []; STATE.workoutPrograms = []; STATE.logs = {}; VIEW.runForm = null; freshPhase(); };
    window.A = mk('weights', 'Hypertrophy', 'A'); window.B = mk('weights', 'Hypertrophy', 'B'); window.R = mk('cardio', 'Time/Dist/Cal', 'Run');
    window.G = mk('weights', 'P-Zero (GZCL)', 'G');
    prog('P', [[A, R], [], [B], [], [], [], []], 8); prog('Loop', [[G], [], [], [], [], [], [], []]);
    openWorkoutProgram('P');
  });
  await settle(page);
  const click = async (n) => { await page.getByRole('button', { name: n, exact: true }).first().click(); await settle(page); };

  // ---- 1 ----
  await click('START THIS PROGRAM');
  await page.getByLabel('Weekday for Day 3').selectOption({ label: 'Friday' }); await settle(page);
  await click('START');
  eq(await page.evaluate(() => ['2026-06-15', '2026-06-17', '2026-06-19', '2026-06-22', '2026-08-03', '2026-08-10'].map(on)), [['A', 'Run'], [], ['B'], ['A', 'Run'], ['A', 'Run'], []], 'eight weeks, B on Friday');
  eq(await page.getByText('Running · Week 1 of 8 · ends Aug 9').count(), 1, 'status');
  eq([await page.getByLabel('Move Day 1 later').count(), await page.getByLabel('Add to Day 1').count()], [0, 0], 'order locked');
  eq(await page.evaluate(() => { addWpDay('P'); return workoutProgramById('P').days.length; }), 7, 'and refused underneath');
  await page.clock.setFixedTime(new Date('2026-06-24T13:30:00'));
  await page.evaluate(() => render()); await settle(page);
  await page.getByLabel('Weekday for Day 3').selectOption({ label: 'Saturday' }); await settle(page);
  eq(await page.evaluate(() => ['2026-06-19', '2026-06-26', '2026-06-27'].map(on)), [['B'], [], ['B']], 'a weekday moves from today on');
  await pinClock(page);
  eq(await page.evaluate(() => { run('Loop', '2026-06-16', null); return ['2026-06-16', '2026-06-23', '2026-06-24', '2027-01-26'].map(d => on(d).includes('G')); }), [true, false, true, true], '8-day loop');

  // ---- 2 ----
  eq(await page.evaluate(() => {
    STATE.programRuns.pop();
    const plan = exercisePlanInEffect('2026-06-15').plan, s = workoutSlotFor(exercisePlanInEffect('2026-06-15').slotEntry, '2026-06-15');
    plan[s] = [planEntry('workout', A.id), planEntry('workout', G.id)];
    const both = on('2026-06-15'); STATE.programRuns[0].replacesPhase = true; const hid = on('2026-06-15'); STATE.programRuns[0].replacesPhase = false;
    openRunForm('Loop');
    return [both, hid, VIEW.runForm.replacesPhase, runClashes(workoutProgramById('Loop'), Object.assign({}, VIEW.runForm, { replacesPhase: false })).length > 0];
  }), [['G', 'A', 'Run'], ['A', 'Run'], true, true], 'together, once each');

  // ---- 3 ----
  eq(await page.evaluate(() => {
    reset(); prog('P', [[A, R], [], [], [], [], [], []]); prog('Q', [[B], [], [], [], [], [], []]); prog('Z', [[G], [], [], [], [], [], []]); prog('C', [[R], [], [], [], [], [], []]);
    run('P', '2026-06-15', 4, { deload: true }); run('Q', '2026-06-15', 6, { deload: true }); run('Z', '2026-06-15', 10, { deload: true }); run('C', '2026-06-15', 9);
    const t = runTimeline(), w = d => [A, B, G, R].map(x => deloadDueFor(x, d));
    return [t.deloads.map(d => d.from), ['r0', 'r1', 'r2', 'r3'].map(k => t.byRun.get(k).end), w('2026-07-06'), w('2026-07-13')];
  }), [['2026-07-06', '2026-08-24'], ['2026-07-12', '2026-07-26', '2026-08-30', '2026-08-16'], [true, true, true, false], [false, false, false, false]], 'shared deloads');
  eq(await page.evaluate(() => {
    const log = (w, d) => { const c = sessionCycleFor(w.id, d), l = getLog(c, w.id); l.date = d; stampDeloadOnLog(l, w.id); return l.deload; };
    return [log(G, '2026-07-06'), log(R, '2026-07-06'), log(G, '2026-07-13')];
  }), [true, false, false], 'stamped');

  // ---- 4 ----
  const again = await page.evaluate(() => {
    reset();
    const lift = allLifts().find(l => /bench press/i.test(l.name)), sq = allLifts().find(l => /squat/i.test(l.name));
    const ex = blankRpExercise(); Object.assign(ex, { name: lift.name, liftId: lift.id, muscle: 'Chest' }); A.exercises = [ex];
    const F = mk('weights', '5/3/1', 'F'); const main = mains531(F)[0] || (F.exercises.push(Object.assign(blankRpExercise(), { scheme: '531' })), mains531(F)[0]); main.liftId = sq.id;
    Object.assign(ensureTm531(sq.id), { weightLb: 300, reps: 1, pct: 85, adjustments: [] });
    G.t1.enabled = true; G.t1.liftId = lift.id; ensureLiftMax(lift.id, 't1').testWeightLb = 200;
    generateProgramWorkouts('C25K'); const c = programWorkouts('C25K')[0];
    prog('P', [[A, F], [G, c], [], [], [], [], []], 3);
    run('P', '2026-04-06', 3);
    const put = (w, d, key, sets, more) => { const l = getLog(sessionCycleFor(w.id, d), w.id); l.date = d; l.deload = false; if (key) l.entries[key] = Object.assign({ sets }, more); };
    ['2026-04-06', '2026-04-13', '2026-04-20'].forEach((d, i) => {
      put(A, d, ex.id, [{ weight: 200, reps: 8, rir: 2 }]); put(c, d);
      put(F, d, main.id, [{ k: 'm', weight: 200, reps: 5 }], { pos531: i }); put(G, d, 't1', [{ weight: 170, reps: 1 }]);
    });
    put(B, '2026-06-10', null); B.exercises = [Object.assign(blankRpExercise(), { name: lift.name, liftId: lift.id })];
    put(B, '2026-06-10', B.exercises[0].id, [{ weight: 180, reps: 8 }]);
    window.T = { ex, F, main, c, sq, lift };
    openWorkoutProgram('P');
    return { before: [pos531(F.id, main, 4), freshBase(c.id, 4), computeStageState(G.id, 't1', 4).stage || computeStageState(G.id, 't1', 4).needsReset], done: [runEnd(STATE.programRuns[0])] };
  });
  await settle(page);
  eq([again.before[0], again.before[1], !!again.before[2], again.done], [3, 0, true, ['2026-04-26']], 'the first run, over');
  eq(await page.evaluate(() => { ensureTab('train'); NAV.fitnessSubtab = 'workouts'; NAV.trainView = GRID_VIEW(); render(); }), undefined, '');
  await settle(page);
  eq(await page.getByText('P is finished.').count(), 1, 'asks what is next');
  await click('RUN AGAIN');
  const box = (n) => page.locator('.run-wt', { hasText: n }).locator('input');
  const bench = await page.evaluate(() => T.lift.name), rows = await page.evaluate(() => runWeightRows(workoutProgramById('P'), STATE.programRuns[0]).map(r => [r.sub, r.cur, r.ended, r.suggested]));
  eq(rows.map(r => r[0]), ['A', '5/3/1 training max', 'GZCL T1'], 'a row per weight');
  eq(rows[0], ['A', 200, 200, 180], 'lower since, so lower suggested');
  eq(await box('ended at 200').getAttribute('placeholder'), '180', 'in grey');
  await box('5/3/1 training max').fill('240'); await box('5/3/1 training max').blur();
  await page.locator('.run-form').getByRole('button', { name: 'RUN AGAIN' }).click(); await settle(page);
  eq(await page.evaluate(() => [rpExEffectiveWeightLb(A.id, T.ex, 4), Math.round(tm531Lb(T.sq.id)), Math.round(targetWeightLb('t1', T.lift.id, todayStr())),
    pos531(T.F.id, T.main, 4), freshBase(T.c.id, 4), computeStageState(G.id, 't1', 4), tmLock531(T.sq.id)]),
    [180, 240, Math.round(rows[2][3]), 0, 3, { stage: 0, needsReset: false }, null], 'weights carried, weeks start over');
  eq(await page.evaluate(() => { NAV.fitnessSubtab = 'workouts'; openCardioLog(T.c.id); return new Promise(r => setTimeout(() => r(/C25K WEEK 1/.test(document.getElementById('app').innerText)), 100)); }), true, 'C25K week 1');
  eq(await page.evaluate(() => pos531(T.F.id, T.main, 3)), 2, 'past sessions keep their week');

  // ---- 5 ----
  eq(await page.evaluate(() => {
    const r = latestRun('P'); saveState(); const back = loadState().programRuns.length;
    r.startDate = '2026-06-08'; r.orders = []; stopRun(r.id); confirmYes();
    const stopped = [runEnd(r), on('2026-06-15')];
    deleteWorkoutProgram('P'); confirmYes();
    return [back, stopped, STATE.workoutPrograms.length, freshBase(T.c.id, 4), liveRuns(todayStr()).length];
  }), [2, ['2026-06-14', []], 0, 3, 0], 'stop, delete, and the fresh start survives');

  // ---- 6 ----
  eq(await page.evaluate(() => {
    const old = JSON.parse(JSON.stringify(OLD_MUSCLE_LANDMARKS)); old.Back.mrv = 30;
    upgradeMuscleLandmarks(old); const once = JSON.stringify(old); old.Chest.mrv = 24; upgradeMuscleLandmarks(old);
    const c = JSON.parse(once).Chest;
    return [c.mev, c.mrv, c.mrvMax, old.Back.mev, old.Back.mrv, old.Back.freqMax, old.Chest.mrv, old.Calves.mev, old.Abs.mev, old.Forearms.mev];
  }), [6, 20, 35, 10, 30, 4, 24, 4, 2, 2], 'landmarks');
  eq(await page.evaluate(() => {
    STATE.logs = {}; B.exercises = [Object.assign(blankRpExercise(), { muscle: 'Back' }), Object.assign(blankRpExercise(), { muscle: 'Back' })];
    ['2026-06-15', '2026-06-16'].forEach((d, i) => { const l = getLog(i + 1, B.id); l.date = d; B.exercises.forEach(e => { l.entries[e.id] = { sets: [{ weight: 50, reps: 8 }] }; }); });
    const r = computeVolumeForWeek('2026-06-15').find(x => x.muscle === 'Back');
    const el = document.createElement('div'); el.innerHTML = renderFreqBar(r.days, STATE.muscleLandmarks.Back);
    return [r.sets, r.days, el.querySelectorAll('i').length, el.querySelectorAll('i.on').length, el.querySelectorAll('i.goal').length];
  }), [4, 2, 7, 2, 3], 'days per week');

  if (errors.length) throw new Error(errors.join('\n'));
  console.log('test_program_runs.js: PASS');
  await browser.close();
})().catch(e => { console.error('test_program_runs.js: FAIL\n' + e.message); process.exit(1); });
