// test_last_at_weight.js — the grey "last time at this weight" numbers on the log screen.
//   1. T3: the same workout at the same weight, per set plus a total; blank at a new weight or in a new
//      workout; a deload neither counts nor shows them; a later session isn't "last time".
//   2. T1 AMRAP: follows the lift across workouts and into 5/3/1, and only from AMRAP sets.
//   3. RP, bodyweight, and 5/3/1 accessories.
//   4. The number sits in the reps box, and fits, for every row shape on a narrow phone.
const { chromium } = require('playwright');
const { settle, installPhaseShim, pinClock } = require('./helpers');
const path = require('path');
const APP_PATH = 'file://' + path.resolve(__dirname, '..', 'index.html');
const eq = (got, want, why) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${why}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
};

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 360, height: 1400 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  await page.route('**/*', r => r.request().url().startsWith('file://') ? r.continue() : r.abort());
  await installPhaseShim(page);
  await pinClock(page);
  await page.goto(APP_PATH);
  await settle(page);
  const ids = await page.evaluate(() => {
    const mk = () => { const w = createWorkout('weights', 'P-Zero (GZCL)'); onPickLift(`tier:${w.id}:t1`, 'bb-bench'); onPickLift(`t3:${w.id}:0`, 'bb-row'); return w.id; };
    ensureTab('train'); NAV.fitnessSubtab = 'workouts';
    Object.assign(ensureLiftMax('bb-bench', 't1'), { testType: '1RM', testWeightLb: 200, conv: 1 });
    window.day = n => shiftDate(todayStr(), n * 7 - 70);
    window.put = (id, c, n, key, wt, reps, extra) => {
      const log = STATE.logs[c + '_' + id] || (STATE.logs[c + '_' + id] = { date: day(n), notes: '', entries: {} });
      log.entries[key] = Object.assign({ sets: reps.map(r => ({ weight: wt, reps: r })) }, extra);
      return log;
    };
    return [mk(), mk()];
  });
  const [a, b] = ids;
  const put = (...args) => page.evaluate(x => { put(...x); }, args);
  const open = async (id, n) => { await page.evaluate(([i, k]) => openWorkoutLog(i, day(k)), [id, n]); await settle(page); };
  const seen = async (name) => {
    const el = page.locator('.tier-block', { hasText: name }).first();
    return [await el.locator('.last-reps').allTextContents(), (await el.locator('.last-total').allTextContents())[0] || ''];
  };
  const T3 = await page.evaluate(() => liftName('bb-row')), T1 = await page.evaluate(() => liftName('bb-bench'));

  // ---- 1 ----
  await put(a, 1, 1, 't3_0', 50, [15, 13, 11, 5]);
  await put(a, 2, 2, 't3_0', 60, [9, 8, 7, 6]);
  await page.evaluate((id) => { getWorkout(id).t3[0].adjustments = [{ id: 'x', fromCycle: 3, deltaLb: -10 }]; }, a);
  await open(a, 3);
  eq(await seen(T3), [['15', '13', '11', '5'], 'Last time at 50 lb: 44 reps total'], 'skips back past the heavier week');
  await page.evaluate((id) => { updateSet(id, 't3_0', 0, 'reps', '16'); }, a); await settle(page);
  eq((await seen(T3))[1], 'Last time at 50 lb: 44 reps total · today 16', 'a running total to compare');
  await open(a, 2);
  eq(await seen(T3), [[], ''], 'nothing at a new weight, and not the later session');
  await open(b, 4);
  eq(await seen(T3), [[], ''], 'a new workout starts blank');
  await page.evaluate((id) => { STATE.logs['1_' + id].deload = { on: true }; }, a);
  await open(a, 3);
  eq(await seen(T3), [[], ''], 'a deload is not last time');
  await page.evaluate((id) => { delete STATE.logs['1_' + id].deload; setWorkoutDeload(trainCycle(), id, true); }, a); await settle(page);
  eq(await seen(T3), [[], ''], 'nor is one compared');

  // ---- 2 ----
  await page.evaluate(() => { STATE.logs = {}; });
  await put(a, 1, 1, 't1', 160, [4, 4, 4, 7], { stage: 0 });
  await put(a, 2, 2, 't1', 165, [4, 4, 4, 5], { stage: 0 });
  await open(b, 5);
  eq((await seen(T1))[0], ['7'], 'a new plan, back at 160: the last AMRAP there');
  eq((await seen(T1))[1], 'Last time at 160 lb: 7 reps', 'said in words under the set');
  await page.evaluate((id) => { STATE.logs['1_' + id].entries.t1.sets[3].reps = ''; }, a); await open(b, 5);
  eq((await seen(T1))[0], [], 'an ordinary set is not an AMRAP');
  await page.evaluate((id) => { STATE.logs['1_' + id].entries.t1.sets[3].reps = 7; }, a);
  const five = await page.evaluate(() => {
    const w = createWorkout('weights', '5/3/1'); onPickLift(`ex:${w.id}:${w.exercises[0].id}`, 'bb-bench');
    w.exercises[0].plan531.type = 'classic'; STATE.tm531['bb-bench'] = { weightLb: 188, reps: 1, pct: 100, adjustments: [] };
    add531Assist(w.id, 'pull'); const ex = w.exercises[w.exercises.length - 1]; onPickLift(`ex:${w.id}:${ex.id}`, 'bb-row');
    window.acc = ex.id; return w.id;
  });
  await open(five, 6);
  eq((await seen(T1))[0], ['7'], 'and into 5/3/1, on the PR set only');
  eq(await page.getByText('beats your best').count(), 0, 'one comparison, not two');

  // ---- 3 ----
  await page.evaluate((id) => { STATE.logs = {}; put(id, 1, 5, acc, 50, [12, 10]); }, five);
  await open(five, 6);
  await page.evaluate((id) => { addAssistSet531(id, acc, false); updateAssist531(id, acc, 0, 'reps', '12'); addAssistSet531(id, acc, false); }, five); await settle(page);
  eq(await page.locator('.assist-move-531').evaluate(e => [[...e.querySelectorAll('.last-reps')].map(x => x.textContent), e.querySelector('.last-total').textContent]),
    [['12', '10'], 'Last time at 50 lb: 22 reps total · today 12'], 'accessories');
  const rp = await page.evaluate(() => {
    const w = createWorkout('weights', 'Hypertrophy (RP Strength)'); while (w.exercises.length < 2) w.exercises.push(blankRpExercise());
    const [x, y] = w.exercises; onPickLift(`ex:${w.id}:${x.id}`, 'bb-row'); onPickLift(`ex:${w.id}:${y.id}`, 'bb-bench');
    y.resType = 'bodyweight'; x.sets = y.sets = 3;
    put(w.id, 1, 5, x.id, 50, [12, 11, 10]); put(w.id, 1, 5, y.id, '', [20, 18, 15]);
    return w.id;
  });
  await open(rp, 6);
  eq(await seen(T3), [['12', '11', '10'], 'Last time at 50 lb: 33 reps total'], 'RP');
  eq(await seen(T1), [['20', '18', '15'], 'Last time at bodyweight: 53 reps total'], 'bodyweight');

  // ---- 4 ----
  await put(a, 1, 1, 't3_0', 50, [15, 13, 11, 5]); await put(a, 1, 1, 't1', 160, [4, 4, 4, 17], { stage: 0 });
  for (const [id, n] of [[a, 3], [five, 6], [rp, 6]]) {
    await open(id, n);
    const bad = await page.evaluate(() => [...document.querySelectorAll('.last-reps')].filter(m => {
      const i = m.parentElement.querySelector(':scope > input[aria-label^="Reps"], :scope > input[onchange*="\'reps\'"]');
      const r = i.getBoundingClientRect(), q = m.getBoundingClientRect();
      return !(q.left > r.left + r.width / 2 + 6 && q.right < r.right && q.top > r.top && q.bottom < r.bottom);
    }).map(m => m.textContent));
    eq(bad, [], 'inside the reps box, clear of its middle');
  }

  if (errors.length) throw new Error(errors.join('\n'));
  console.log('test_last_at_weight.js: PASS');
  await browser.close();
})().catch(e => { console.error('test_last_at_weight.js: FAIL\n' + e.message); process.exit(1); });
