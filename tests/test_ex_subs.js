// test_ex_subs.js — swap one exercise for one session (app-ex-subs.js).
//
// SUB on an exercise opens a same-muscle-first search; picking one replaces the block for THIS
// session only (log.subs), the workout itself untouched. The original HOLDS: no stage move, and
// its next session prefills from its last real session. The sub keeps its own history (PRs,
// "last time", weekly volume) and counts toward completion. UNDO SUB works while nothing's logged.
const { chromium } = require('playwright');
const { settle, installPhaseShim } = require('./helpers');
const path = require('path');

const APP_PATH = 'file://' + path.resolve(__dirname, '..', 'index.html');
function check(cond, msg, failures) { if (!cond) failures.push(msg); }

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  const failures = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  await page.route('**/*', route => route.request().url().startsWith('file://') ? route.continue() : route.abort());
  await installPhaseShim(page);
  await page.goto(APP_PATH);
  await settle(page);

  // ---- An accessory-style workout: Bench, logged once a week ago at 135 lb ----
  const ids = await page.evaluate(() => {
    STATE.logs = {};
    STATE.unit = 'lb';
    const w = createWorkout('weights', 'Hypertrophy'); w.name = 'Push';
    const bench = Object.assign(blankRpExercise(), { name: 'Barbell Bench Press', liftId: 'bb-bench', muscle: 'Chest', sets: 3, repMin: 8, repMax: 12 });
    w.exercises = [bench];
    const last = shiftDate(todayStr(), -7);
    STATE.logs[logKey(1, w.id)] = { date: last, entries: { [bench.id]: { sets: [1, 2, 3].map(() => ({ weight: 135, reps: 10, rir: 2 })) } }, notes: '', complete: false };
    saveState();
    switchTab('train'); NAV.fitnessSubtab = 'workouts';
    openWorkoutLog(w.id);
    return { w: w.id, bench: bench.id };
  });
  await settle(page);
  const cyc = await page.evaluate(() => trainCycle());
  check(cyc === 2, 'today opens session 2: ' + cyc, failures);
  check(await page.locator('.ex-sub-btn').count() === 1, 'an unlogged exercise offers SUB', failures);

  // ---- The picker: same muscle first ----
  await page.locator('.ex-sub-btn').click();
  await settle(page);
  const list = await page.evaluate(() => [...document.querySelectorAll('.ex-sub-picker .ex-search-hit span')].map(s => s.textContent.trim()));
  check(list.includes('Push-Up') && !list.includes('Barbell Bench Press'), 'picker lists same-muscle exercises, original left out: ' + list.slice(0, 6), failures);
  const ranked = await page.evaluate((w) => exerciseSearchMatches('ring', 'sub:' + w + ':x'), ids.w);
  check(ranked.length > 0, 'search returns hits', failures);
  const rankedChest = await page.evaluate((args) => exerciseSearchMatches('ring', 'sub:' + args.w + ':' + args.bench).map(l => l.muscle), ids);
  check(rankedChest[0] === 'Chest', 'typed search puts the same muscle first: ' + rankedChest, failures);

  await page.locator('.ex-sub-picker .ex-search-hit:has(span:text-is("Push-Up"))').first().click();
  await settle(page);
  const after = await page.evaluate((ids) => {
    const log = STATE.logs[logKey(2, ids.w)];
    return { sub: log.subs && log.subs[ids.bench], entry: log.entries[ids.bench], exName: getWorkout(ids.w).exercises[0].name,
      block: !!document.querySelector('.ex-sub-block'), tag: (document.querySelector('.ex-sub-block .tmove') || {}).textContent };
  }, ids);
  check(after.sub && after.sub.liftId === 'push-up' && after.sub.sets.length === 3 && after.sub.forName === 'Barbell Bench Press',
    'picking stores the sub on this session\'s log: ' + JSON.stringify(after.sub), failures);
  check(!after.entry, 'the original\'s blank entry is dropped', failures);
  check(after.exName === 'Barbell Bench Press', 'the workout itself is untouched', failures);
  check(after.block && /for Barbell Bench Press/.test(after.tag || ''), 'sub block shows what it replaced', failures);
  check(await page.locator('.ex-sub-btn').count() === 0, 'no SUB button on a sub', failures);

  // ---- UNDO while nothing is logged, then sub again ----
  await page.getByRole('button', { name: 'UNDO SUB' }).click();
  await settle(page);
  check(await page.evaluate((ids) => !STATE.logs[logKey(2, ids.w)].subs, ids), 'UNDO SUB removes it', failures);
  check(await page.locator('.ex-sub-block').count() === 0 && await page.locator('.ex-sub-btn').count() === 1, 'original block is back', failures);
  await page.evaluate((ids) => applyExerciseSub('sub:' + ids.w + ':' + ids.bench, 'push-up'), ids);
  await settle(page);

  check(await page.evaluate((ids) => STATE.logs[logKey(2, ids.w)].subs[ids.bench].resType, ids) === 'bodyweight', 'a Push-Up sub starts on Bodyweight', failures);

  // Builder picks follow the lift's default, and a non-bodyweight pick goes back to weight.
  const builder = await page.evaluate(() => {
    const w = createWorkout('weights', 'Free Entry');
    const e = blankRpExercise(); w.exercises.push(e);
    pickExerciseSearch(`ex:${w.id}:${e.id}`, 'pull-up');
    const a = e.resType;
    pickExerciseSearch(`ex:${w.id}:${e.id}`, 'bb-bench');
    const b = e.resType;
    e.resType = 'band';
    pickExerciseSearch(`ex:${w.id}:${e.id}`, 'bb-incline-bench');
    STATE.workouts = STATE.workouts.filter(x => x !== w);
    return { a, b, c: e.resType };
  });
  const holds = await page.evaluate((ids) => {
    const w = createWorkout('weights', 'Free Entry');
    const e = blankRpExercise(); w.exercises.push(e);
    pickExerciseSearch(`ex:${w.id}:${e.id}`, 'plank');
    const a = e.setType;
    pickExerciseSearch(`ex:${w.id}:${e.id}`, 'ab-wheel');
    const b = e.setType;
    STATE.workouts = STATE.workouts.filter(x => x !== w);
    const pw = getWorkout(ids.w);
    const t = Object.assign(blankRpExercise(), { name: 'Hang', sets: 2 }); t.id = 'hangx'; pw.exercises.push(t);
    const prevView = NAV.trainView;
    NAV.trainView = { mode: 'rpLog', workoutId: ids.w, cardioId: null, date: todayStr(), cycle: 2 };
    applyExerciseSub('sub:' + ids.w + ':hangx', 'dead-hang');
    const sub = STATE.logs[logKey(2, ids.w)].subs.hangx;
    const c = { hold: sub.hold, res: sub.resType };
    delete STATE.logs[logKey(2, ids.w)].subs.hangx; pw.exercises = pw.exercises.filter(x => x !== t);
    NAV.trainView = prevView; saveState();
    return { a, b, c, lib: [liftById('plank').hold, liftById('dead-hang').hold] };
  }, ids);
  check(holds.lib.every(Boolean) && holds.a === 'hold' && holds.b === 'straight' && holds.c.hold && holds.c.res === 'bodyweight',
    'Plank and Dead Hang are timed holds (builder + sub), and leaving one drops the hold: ' + JSON.stringify(holds), failures);
  await settle(page);
  check(builder.a === 'bodyweight' && builder.b === 'weight' && builder.c === 'band',
    'builder: Pull-Up -> bodyweight, then Bench -> weight, a chosen band is kept: ' + JSON.stringify(builder), failures);
  await settle(page);

  // ---- Bodyweight resistance; log three sets ----
  await page.locator('.ex-sub-res select').selectOption('bodyweight');
  await settle(page);
  for (let i = 0; i < 3; i++) {
    await page.evaluate(({ ids, i }) => updateSubSet(ids.w, ids.bench, i, 'reps', '20'), { ids, i });
  }
  await settle(page);
  const logged = await page.evaluate((ids) => {
    const w = getWorkout(ids.w);
    const log = STATE.logs[logKey(2, ids.w)];
    return { sets: log.subs[ids.bench].sets.map(s => s.reps), res: log.subs[ids.bench].resType,
      completion: rpWorkoutCompletion(2, w), status: sessionStatus(w, todayStr()),
      undo: [...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'UNDO SUB') };
  }, ids);
  check(logged.res === 'bodyweight' && logged.sets.join() === '20,20,20', 'sets log into the sub: ' + JSON.stringify(logged), failures);
  check(logged.completion === 'done' && logged.status === 'done', 'a subbed exercise with its sets logged completes the workout', failures);
  check(!logged.undo, 'UNDO SUB is gone once sets are logged', failures);

  // ---- The original HOLDS: session 3 prefills bench from session 1 ----
  const held = await page.evaluate((ids) => {
    const w = getWorkout(ids.w);
    return { base: rpExHistoryBaseWeightLb(ids.w, ids.bench, 3), bench: rpExEffectiveWeightLb(ids.w, w.exercises[0], 3) };
  }, ids);
  check(held.base === 135 && held.bench === 135, 'next bench prefills from the last REAL bench: ' + JSON.stringify(held), failures);

  // ---- The sub's own history: weighted push-ups show in liftSetHistory, not bench's ----
  const hist = await page.evaluate((ids) => {
    const log = STATE.logs[logKey(2, ids.w)];
    log.subs[ids.bench].resType = 'weight';
    log.subs[ids.bench].sets.forEach(s => { s.weight = 25; });
    saveState();
    return { push: liftSetHistory('push-up').length, bench: liftSetHistory('bb-bench').filter(s => s.date === todayStr()).length,
      vol: (computeVolumeForWeek(mondayOf(todayStr())).find(v => v.muscle === 'Chest') || {}).sets };
  }, ids);
  check(hist.push === 3 && hist.bench === 0, 'sub sets are push-up history, not bench: ' + JSON.stringify(hist), failures);
  check(hist.vol >= 3, 'weekly volume counts the sub for its muscle: ' + hist.vol, failures);

  // "Last time" reads the previous push-up session wherever it was.
  const lastLine = await page.evaluate((ids) => {
    const prev = STATE.logs[logKey(2, ids.w)];
    const fake = { date: shiftDate(todayStr(), 7), subs: {} };
    return subLastLine(Object.assign({}, prev.subs[ids.bench]), fake);
  }, ids);
  check(/20, 20, 20/.test(lastLine) && /25/.test(lastLine), 'last-time line reads the earlier push-ups: ' + lastLine, failures);

  // ---- A timed-hold sub runs the hold timer and logs its seconds into the sub ----
  const hold = await page.evaluate((ids) => {
    const log = STATE.logs[logKey(2, ids.w)];
    const k = 'holdx';
    const w = getWorkout(ids.w);
    const ex = Object.assign(blankRpExercise(), { name: 'Front Lever Hold', muscle: 'Back', setType: 'hold', holdSec: 15, sets: 2 });
    ex.id = k; w.exercises.push(ex);
    NAV.trainView = { mode: 'rpLog', workoutId: ids.w, cardioId: null, date: todayStr(), cycle: 2 };
    applyExerciseSub('sub:' + ids.w + ':' + k, 'ring-l-sit');
    const sub = log.subs[k];
    const started = { hold: sub.hold, holdSec: sub.holdSec };
    startHoldTimer(ids.w, k, 0);
    const timer = { sub: HOLD_TIMER.sub, target: HOLD_TIMER.target, name: HOLD_TIMER.name };
    HOLD_TIMER.holdStartsAt = Date.now() - 16000; HOLD_TIMER.endsAt = Date.now() - 1000;
    holdTimerTick();
    const logged = sub.sets[0].reps;
    // Switching a reps sub to a hold, and setting its target.
    setSubHold(ids.w, k, false); const off = sub.hold;
    setSubHold(ids.w, k, true); setSubHoldSec(ids.w, k, '30');
    const noNewLog = !STATE.logs[logKey(null, ids.w)];
    w.exercises = w.exercises.filter(e => e.id !== k); delete log.subs[k]; saveState();
    return { started, timer, logged, off, holdSec: sub.holdSec, noNewLog };
  }, ids);
  check(hold.started.hold && hold.started.holdSec === 15, 'a sub for a timed hold is a hold with the original\'s target: ' + JSON.stringify(hold.started), failures);
  check(hold.timer.sub && hold.timer.target === 15 && hold.timer.name === 'Ring L-Sit', 'the hold timer runs for the sub: ' + JSON.stringify(hold.timer), failures);
  check(hold.logged === 15, 'a finished hold logs its seconds into the sub: ' + hold.logged, failures);
  check(hold.off === false && hold.holdSec === 30, 'Sets of / Hold target controls work: ' + JSON.stringify(hold), failures);
  check(hold.noNewLog, 'starting a hold timer creates no stray log', failures);
  await settle(page);

  // ---- GZCL T1: stage held, completion via the sub ----
  const gz = await page.evaluate(() => {
    const w = createWorkout('weights', 'P-Zero (GZCL)'); w.name = 'Lower';
    w.t1.liftId = 'bb-back-squat';
    w.t1.enabled = true;
    // Session 1: failed the stage (reps below target) -> session 2 would be stage 2.
    const scheme = TIER_SCHEMES.t1;
    STATE.logs[logKey(1, w.id)] = { date: shiftDate(todayStr(), -14), entries: { t1: { sets: scheme.stages[0].sets ? Array.from({ length: scheme.stages[0].sets }, () => ({ weight: 200, reps: 1 })) : [] } }, notes: '' };
    const before = computeStageState(w.id, 't1', 3).stage;
    // Session 2: subbed -- leaves t1 empty.
    const log2 = STATE.logs[logKey(2, w.id)] = { date: shiftDate(todayStr(), -7), entries: {}, notes: '',
      subs: { t1: { liftId: 'goblet-squat', name: 'Goblet', muscle: 'Quads', resType: 'weight', forName: 'Squat', target: 3, sets: [1, 2, 3].map(() => ({ weight: 50, reps: 12, rir: '' })) } } };
    const afterStage = computeStageState(w.id, 't1', 3).stage;
    saveState();
    return { before, afterStage, done: workoutCompletion(2, w), complete: isExerciseComplete(w, 2, log2, 't1') };
  });
  check(gz.before === gz.afterStage, 'a subbed T1 session leaves the GZCL stage where it was: ' + JSON.stringify(gz), failures);
  check(gz.done === 'done' && gz.complete, 'a T1 sub completes the workout: ' + JSON.stringify(gz), failures);

  // ---- GZCL screen renders the sub block and the SUB buttons ----
  await page.evaluate(() => {
    const w = STATE.workouts.find(x => x.name === 'Lower');
    NAV.trainView = { mode: 'log', workoutId: w.id, cardioId: null, date: shiftDate(todayStr(), -7), cycle: 2 };
    render();
  });
  await settle(page);
  check(await page.locator('.ex-sub-block .tname', { hasText: 'Goblet' }).count() === 1, 'GZCL log renders the T1 sub', failures);

  await browser.close();
  const all = [...errors, ...failures];
  if (all.length) { console.error('FAIL test_ex_subs:\n  ' + all.join('\n  ')); process.exit(1); }
  console.log('PASS test_ex_subs');
})().catch(e => { console.error(e); process.exit(1); });
