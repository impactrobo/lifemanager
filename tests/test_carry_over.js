// test_carry_over.js — T3 and RP weights: what carries into the next session.
//   1. Logging reps saves the weight shown, on T3 and RP.
//   2. A confirmed change counts once, however many sessions follow (typed or not).
//   3. T3 set weights are fixed except on a first session or reset; any +/- can go in at the bottom.
//   4. A deload's lighter weight never carries over, even if the deload is switched off afterwards.
//   5. Saves from before this: reps-only sessions still add up.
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
  const ids = await page.evaluate(() => {
    const w = createWorkout('weights', 'P-Zero (GZCL)'), r = createWorkout('weights', 'Hypertrophy (RP Strength)');
    onPickLift(`t3:${w.id}:0`, allLifts().find(l => l.muscle === 'Triceps' && !l.res).id);
    addRpEx(r.id); onPickLift(`ex:${r.id}:${r.exercises[0].id}`, allLifts().find(l => l.muscle === 'Biceps' && !l.res).id);
    ensureTab('train'); NAV.fitnessSubtab = 'workouts';
    window.go = (id, n) => openWorkoutLog(id, shiftDate(todayStr(), n * 7 - 70));
    return { w: w.id, r: r.id, ex: r.exercises[0].id };
  });
  const open = async (id, n) => { await page.evaluate(([i, k]) => go(i, k), [id, n]); await settle(page); };
  const weights = () => page.locator('.tier-block .set-row input:first-of-type, .tier-block .set-row-rp input:first-of-type').evaluateAll(l => l.map(x => [x.value, x.readOnly]));
  const reps = (r) => page.evaluate(([i, v]) => { v.forEach((x, n) => updateSet(i, 't3_0', n, 'reps', x)); }, [ids.w, r]);
  const change = async (v) => { await page.locator('[id^=t3sugg_]').fill(String(v)); await page.locator('.suggestion-box button').click(); await settle(page); };

  // ---- 1-3. T3, through the screen ----
  await open(ids.w, 1);
  eq(await page.locator('.suggestion-box').count(), 0, 'nothing to change before a set is logged');
  await page.evaluate((i) => updateSet(i, 't3_0', 0, 'weight', '50'), ids.w); await reps([25, 20, 15]); await settle(page);
  eq((await weights())[0], ['50', false], 'the first session takes your weight');
  await change(15);   // more than the usual +5
  await open(ids.w, 2);
  eq(await weights(), [['65', true], ['65', true], ['65', true], ['65', true]], 'the change carries, and every set is fixed at it');
  await reps([20, 20, 20]);
  eq(await page.evaluate((i) => getLog(trainCycle(), i).entries.t3_0.sets.slice(0, 3).map(s => s.weight), ids.w), [65, 65, 65], 'reps save the weight');
  await open(ids.w, 3);
  eq((await weights())[0], ['65', true], 'the same change is not added again');
  await reps([10]); await settle(page);
  await change(-5);
  await open(ids.w, 4);
  eq((await weights())[0], ['60', true], 'a decrease, on a day the prompt was not earned');
  eq(await page.evaluate((i) => liftSetHistory(getWorkout(i).t3[0].liftId).length, ids.w), 7, 'every set is history');

  // ---- 4. Deload ----
  await page.evaluate((i) => { const l = getLog(trainCycle(), i); l.deload = true; l.deloadStyle = { weightPct: 50 }; }, ids.w);
  await reps([20]);
  eq(await page.evaluate((i) => getLog(trainCycle(), i).entries.t3_0.sets[0].weight, ids.w), 30, 'the deload weight is saved');
  await open(ids.w, 5);
  eq((await weights())[0][0], '60', 'and does not carry over');
  await open(ids.w, 4);
  await page.evaluate((i) => setWorkoutDeload(trainCycle(), i, false), ids.w);
  eq(await page.evaluate((i) => getLog(trainCycle(), i).entries.t3_0.sets[0].weight, ids.w), 60, 'switched off, the set is at full weight');
  await open(ids.w, 5);
  eq((await weights())[0][0], '60', 'so the next session still is');

  // ---- RP ----
  const rp = await page.evaluate(({ r, ex }) => {
    const shown = () => rpExEffectiveWeightLb(r, getWorkout(r).exercises[0], trainCycle());
    const out = [];
    go(r, 1); renderRpWorkoutLog(r); updateRpSet(r, ex, 0, 'weight', '30'); updateRpSet(r, ex, 0, 'reps', 10);
    getWorkout(r).exercises[0].adjustments.push({ id: 'a', fromCycle: 2, deltaLb: 5 });
    go(r, 2); renderRpWorkoutLog(r); out.push(shown()); updateRpSet(r, ex, 0, 'reps', 10); out.push(getLog(2, r).entries[ex].sets[0].weight);
    go(r, 3); renderRpWorkoutLog(r); out.push(shown()); updateRpSet(r, ex, 0, 'weight', '40'); updateRpSet(r, ex, 0, 'reps', 8); updateRpSet(r, ex, 1, 'weight', '35'); updateRpSet(r, ex, 1, 'reps', 8);
    out.push(getLog(3, r).entries[ex].sets.slice(0, 2).map(s => s.weight));
    go(r, 4); out.push(shown());
    return out;
  }, ids);
  eq(rp, [35, 35, 35, [40, 35], 40], 'RP: once, and a weight you type still carries');
  await settle(page);
  eq((await weights())[0], ['40', false], 'RP weights stay editable');

  // ---- 5. Before this ----
  eq(await page.evaluate(({ w }) => {
    STATE.logs = {}; const t = getWorkout(w).t3[0]; t.adjustments = [{ id: 'a', fromCycle: 2, deltaLb: 5 }, { id: 'b', fromCycle: 3, deltaLb: 5 }];
    [1, 2, 3].forEach(c => { STATE.logs[c + '_' + w] = { date: shiftDate(todayStr(), c - 9), notes: '', entries: { t3_0: { sets: [{ weight: c === 1 ? 50 : '', reps: 20 }] } } }; });
    return [1, 2, 3, 4].map(c => t3EffectiveWeightLb(getWorkout(w), 0, 't3_0', c));
  }, ids), [null, 55, 60, 60], 'reps-only sessions');

  if (errors.length) throw new Error(errors.join('\n'));
  console.log('test_carry_over.js: PASS');
  await browser.close();
})().catch(e => { console.error('test_carry_over.js: FAIL\n' + e.message); process.exit(1); });
