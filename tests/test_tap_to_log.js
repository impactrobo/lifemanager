// test_tap_to_log.js — T1/T2 sets log with one tap, and a set logged by reps alone keeps its weight.
//   1. The circle logs the target reps and the suggested weight; the AMRAP set has no button.
//   2. Typing reps alone saves the weight too, so the set reaches PR history. A typed weight wins.
//   3. A deload logs its reduced target.
//   4. A reset set can't be tapped until its weight is entered, and no suggestion is saved into it.
//   5. With no training max nothing is invented; a first-time T3 waits for its weight.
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
    Object.assign(ensureLiftMax('bb-bench', 't1'), { testType: '1RM', testWeightLb: 200, conv: 1 });
    onPickLift(`t3:${w.id}:0`, allLifts().find(l => l.muscle === 'Triceps' && !l.res).id);
    ensureTab('train'); NAV.fitnessSubtab = 'workouts'; openWorkoutLog(w.id);
    return w.id;
  });
  await settle(page);
  const sets = (key = 't1') => page.evaluate(([id, k]) => getLog(trainCycle(), id).entries[k].sets.map(s => [s.weight, s.reps]), [wid, key]);
  const reopen = (prep) => page.evaluate(([id, src]) => { STATE.logs = {}; new Function('id', src)(id); openWorkoutLog(id); }, [wid, prep || '']);
  const circles = page.locator('.tier-block').first().locator('button.hit-mark');

  // ---- 1 & 2 ----
  eq(await circles.count(), 3, 'every set but the AMRAP can be tapped');
  await circles.first().click(); await settle(page);
  eq((await sets())[0], [160, 4], 'a tap logs the target');
  eq(await circles.count(), 2, 'a logged set is no longer a button');
  await page.evaluate((id) => { updateSet(id, 't1', 1, 'reps', 3); updateSet(id, 't1', 2, 'weight', '150'); updateSet(id, 't1', 2, 'reps', 4); updateSet(id, 't1', 0, 'reps', 5); updateSet(id, 't3_0', 0, 'reps', 12); }, wid);
  eq((await sets()).slice(0, 3), [[160, 5], [160, 3], [150, 4]], 'typed sets, and a correction');
  eq(await page.evaluate(() => liftSetHistory('bb-bench').length), 3, 'they all count as history');
  eq((await sets('t3_0'))[0], ['', 12], 'a first-time T3 waits for its weight');

  // ---- 3. Deload ----
  await reopen("const l = getLog(1, id); l.date = todayStr(); l.deload = true; l.deloadStyle = { weightPct: 50, repsPct: 50, setsPct: 100 };");
  await settle(page);
  eq(await circles.count(), 4, 'no AMRAP on a deload');
  await circles.first().click(); await settle(page);
  eq((await sets())[0], [80, 2], 'the deload target');

  // ---- 4. Reset after missing stage 3 ----
  await reopen("[1, 2, 3].forEach(c => { STATE.logs[c + '_' + id] = { date: shiftDate(todayStr(), c * 7 - 28), notes: '', entries: { t1: { sets: [0, 0, 0, 0].map(() => ({ weight: 160, reps: 1 })) } } }; });");
  await settle(page);
  eq(await circles.count(), 0, 'a reset needs its weight first');
  await page.evaluate((id) => updateSet(id, 't1', 0, 'reps', 4), wid);
  eq((await sets())[0], ['', 4], 'no suggested weight goes into a reset');
  await page.evaluate((id) => { updateSet(id, 't1', 0, 'weight', '140'); }, wid); await settle(page);
  eq(await circles.count(), 2, 'then the rest can be tapped');
  await circles.first().click(); await settle(page);
  eq((await sets())[1], [140, 4], 'at the weight you entered');

  // ---- 5. No max ----
  await reopen("delete STATE.liftMaxes['bb-bench'];"); await settle(page);
  await circles.first().click(); await settle(page);
  eq((await sets())[0], ['', 4], 'no max, no weight');

  if (errors.length) throw new Error(errors.join('\n'));
  console.log('test_tap_to_log.js: PASS');
  await browser.close();
})().catch(e => { console.error('test_tap_to_log.js: FAIL\n' + e.message); process.exit(1); });
