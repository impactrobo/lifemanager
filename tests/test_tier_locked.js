// test_tier_locked.js — T1/T2 set weights are fixed at the training max's weight.
//   1. Read-only with a max; editable without one.
//   2. A missed day offers any +/- change at the bottom; it applies next time, and undoes.
//   3. A reset takes your weight, and the next session starts from it. Editing it, clearing the log
//      or calling the session a deload never leaves a stale or second change behind.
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
  const wid = await page.evaluate(() => {
    const w = createWorkout('weights', 'P-Zero (GZCL)');
    onPickLift(`tier:${w.id}:t1`, 'bb-bench');
    ensureTab('train'); NAV.fitnessSubtab = 'workouts';
    window.go = (id, n) => openWorkoutLog(id, shiftDate(todayStr(), n * 7 - 70));
    return w.id;
  });
  const open = async (n) => { await page.evaluate(([i, k]) => go(i, k), [wid, n]); await settle(page); };
  const boxes = () => page.locator('.tier-block .set-row input:first-of-type').evaluateAll(l => l.map(x => x.value + (x.readOnly ? ' fixed' : '')));
  const set = async (i, f, v) => { await page.evaluate(([id, a, b, c]) => updateSet(id, 't1', a, b, c), [wid, i, f, v]); await settle(page); };
  const adj = () => page.evaluate(() => liftMax('bb-bench', 't1').adjustments.length);
  const change = page.locator('input[id^=sugg_]');

  // ---- 1 ----
  await open(1);
  if ((await boxes()).some(b => /fixed/.test(b))) throw new Error('with no max you type the weight');
  await page.evaluate(() => { STATE.logs = {}; Object.assign(ensureLiftMax('bb-bench', 't1'), { testType: '1RM', testWeightLb: 200, conv: 1 }); });
  await open(1);
  eq(await boxes(), ['160 fixed', '160 fixed', '160 fixed', '160 fixed'], 'fixed at the training weight');

  // ---- 2 ----
  await set(0, 'reps', 4);
  eq(await change.count(), 0, 'not before the work is done');
  await set(1, 'reps', 2);
  eq(await change.count(), 1, 'a missed set offers a change');
  await change.fill('-25'); await page.locator('.suggestion-box button').click(); await settle(page);
  await open(2);
  eq((await boxes())[0], '140 fixed', 'it applies next time');
  await open(1);
  await page.locator('.suggestion-box button').click(); await settle(page);
  eq(await adj(), 0, 'and undoes');

  // ---- 3. Three missed stages, then a reset ----
  await page.evaluate((id) => { STATE.logs = {}; [1, 2, 3].forEach(c => { STATE.logs[c + '_' + id] = { date: shiftDate(todayStr(), c * 7 - 70), notes: '', entries: { t1: { sets: [0, 0, 0, 0].map(() => ({ weight: 160, reps: 1 })) } } }; }); }, wid);
  await open(4);
  eq(await boxes(), ['', ' fixed', ' fixed', ' fixed'], 'a reset asks for a weight');
  await set(0, 'weight', '130'); await set(0, 'weight', '120');
  eq([await boxes(), await adj()], [['120', '120 fixed', '120 fixed', '120 fixed'], 1], 'changing your mind queues one change');
  for (const i of [0, 1, 2, 3]) await set(i, 'reps', 4);
  await open(5);
  eq((await boxes())[0], '120 fixed', 'the next session starts from the reset weight');
  await open(4);
  await page.evaluate((id) => setWorkoutDeload(trainCycle(), id, true), wid);
  eq(await adj(), 0, 'a deload is not a new starting point');
  await page.evaluate((id) => setWorkoutDeload(trainCycle(), id, false), wid);
  eq(await adj(), 1, 'switched back');
  await page.evaluate((id) => { clearWorkoutLog(id); confirmYes(); }, wid);
  eq(await adj(), 0, 'clearing the session clears it');

  if (errors.length) throw new Error(errors.join('\n'));
  console.log('test_tier_locked.js: PASS');
  await browser.close();
})().catch(e => { console.error('test_tier_locked.js: FAIL\n' + e.message); process.exit(1); });
