// test_set_types.js — down sets, giant sets, myoreps and the weekly count of each (src/app-set-types.js).
const { chromium } = require('playwright');
const { settle, installPhaseShim, pinClock } = require('./helpers');
const path = require('path');
const eq = (got, want, why) => { if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${why}:\nexpected ${JSON.stringify(want)}\n     got ${JSON.stringify(got)}`); };
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 390, height: 1600 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  await page.route('**/*', r => r.request().url().startsWith('file://') ? r.continue() : r.abort());
  await installPhaseShim(page);
  await pinClock(page);
  await page.goto('file://' + path.resolve(__dirname, '..', 'index.html'));
  await settle(page);
  const shot = async n => { if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + n + '.png', fullPage: true }); };
  const run = async (fn, a) => { const r = await page.evaluate(fn, a); await settle(page); return r; };
  const text = async s => (await page.locator(s).first().innerText()).replace(/\s+/g, ' ').trim();
  // A one-exercise workout of this type, last time's first set at 100 lb when `before`.
  const make = (type, o, before) => run(([type, o, before]) => {
    if (NAV.trainView.mode !== 'grid') backToGrid();
    STATE.workouts = []; STATE.logs = {};
    window.W = createWorkout('weights', 'Hypertrophy (RP Strength)'); window.X = Object.assign(blankRpExercise(), { name: 'Cable Curl', muscle: 'Biceps' }); W.exercises.push(X);
    updateRpExField(W.id, X.id, 'setType', type); Object.assign(X, o);
    if (before) { const l = getRpLog(1, W.id); l.date = '2026-06-08'; l.entries[X.id] = { sets: [{ weight: 100, reps: 10, rir: 2 }] }; }
    ensureTab('train'); NAV.fitnessSubtab = 'workouts'; openWorkoutLog(W.id);
  }, [type, o || {}, before]);
  const weights = () => page.locator('.set-row-rp input[placeholder="wt"]').evaluateAll(l => l.map(x => x.value));
  const reps = (i, n) => run(([i, n]) => updateRpSet(W.id, X.id, i, 'reps', n), [i, n]);
  const entry = () => page.evaluate(() => { const e = getRpLog(trainCycle(), W.id).entries[X.id]; return { w: e.sets.map(s => s.weight), x: e.volX || 1 }; });
  const week = () => page.evaluate(() => computeVolumeForWeek('2026-06-15').find(v => v.muscle === 'Biceps').sets);

  // ---- Down sets ----
  await make('down', { sets: 4, downSets: 2, downPct: 10 }, true);
  eq(await weights(), ['100', '100', '90', '81'], 'each lighter set is 10% under the one before');
  eq([await page.locator('.set-kind').allInnerTexts(), (await text('.target-line')).includes('last 2 lighter')], [['LIGHTER'], true], 'labelled');
  await shot('st-down');
  await reps(0, 10); await reps(2, 12);
  eq((await entry()).w, [100, '', 90, ''], 'reps save the weight shown for that set');
  await run(() => { const e = getRpLog(trainCycle(), W.id).entries[X.id]; e.sets[1] = { weight: 100, reps: 9, rir: 2 }; e.sets[2] = { weight: '', reps: '', rir: '' }; repeatLastRpSet(W.id, X.id); });
  eq((await entry()).w, [100, 100, 90, ''], 'REPEAT LAST SET steps down too');
  eq(await week(), 3, 'each is a full set');
  await make('down', { sets: 3, downSets: 2, downPct: 20 });
  await run(() => updateRpSet(W.id, X.id, 0, 'weight', 100));
  eq(await weights(), ['100', '80', '64'], 'first time too');

  // Today's top set moves the lighter ones with it, and next time starts from it.
  await make('down', { sets: 4, downSets: 2, downPct: 10 }, true);
  await run(() => updateRpSet(W.id, X.id, 0, 'weight', 110));
  eq(await weights(), ['110', '110', '99', '89.1'], 'the drops come off the top set');
  await reps(0, 10); await reps(3, 12);
  eq((await entry()).w.map(w => typeof w === 'number' ? Math.round(w * 10) / 10 : w), [110, '', '', 89.1], 'and are saved that way');
  eq(await page.evaluate(() => rpExEffectiveWeightLb(W.id, X, trainCycle() + 1)), 110, 'next time starts at the top weight');
  await make('down', { sets: 3, downSets: 7, downPct: 10 }, true);
  eq(await weights(), ['100', '90', '81'], 'always at least one top set');

  // ---- Giant sets ----
  eq(await page.evaluate(() => [30, 50, 60, 100].map(giantSetsFor)), [2, 3, 4, 7], 'goal sets follow the total, 15 a set like a T3');
  await make('giant', { sets: 3 }, true);
  eq([await text('.target-line'), await text('.ex-fold-sum')], ['Target: 50 total reps, 0–4 RIR each set', '0 / 50'], 'counts reps, 50 to start');
  await reps(0, 18); await reps(1, 14); await reps(2, 10);
  eq([await weights().then(w => w.length), await text('.ex-fold-sum'), await week(), await page.getByText('8 reps to go.').count()], [4, '42 / 50', 2, 1], 'another row until it gets there; 3 sets count as 2');
  await shot('st-giant');
  await reps(3, 8);
  eq([await weights().then(w => w.length), await page.locator('.tier-block.is-done').count(), await page.getByText('Keep this weight and aim for fewer').count()], [4, 1, 1], 'done, but not in 3 sets');
  await run(() => { getRpLog(trainCycle(), W.id).entries[X.id].sets = [20, 17, 13].map(reps => ({ weight: 100, reps, rir: 1 })); render(); });
  eq([await text('.suggestion-box .sugtext'), await page.getByRole('button', { name: 'APPLY' }).count()], ['50 reps in 3 sets. Time to add weight.', 1], 'weight goes up');
  await run(() => { updateRpExField(W.id, X.id, 'setType', 'straight'); });
  eq(await week(), 2, 'changing the type later leaves logged weeks alone');

  // ---- Myoreps ----
  await run(() => { STATE.settings = STATE.settings || {}; window.RESTS = 0; window.startRestTimer = () => { RESTS++; }; window.restTimerSettings = () => ({ autoStart: true }); });
  await make('myorep', { sets: 4 }, true);
  eq([await text('.target-line'), await page.locator('.set-kind').allInnerTexts()], ['Target: 1×10-20, then 3×5-10 after a few breaths each @ RIR 2', ['FIRST SET', 'MINI-SETS']], 'one set, then mini-sets');
  await reps(0, 16); await reps(1, 7); await reps(2, 4);
  eq([await page.getByText('Under 5 reps. A good place to stop.').count(), await page.evaluate(() => RESTS)], [1, 0], 'under 5, and no rest timer between mini-sets');
  await shot('st-myo');
  await reps(3, 4);
  eq([await page.evaluate(() => RESTS), await week()], [1, 4], 'rest after the last; each counts');

  await run(() => { RESTS = 0; });
  await make('match', { sets: 3 }, true);
  const ph = () => page.locator('.set-row-rp input[onchange*="\'reps\'"]').evaluateAll(l => l.map(x => x.placeholder));
  eq([await text('.target-line'), await ph()], ['Target: 1×10-20 @ RIR 2, then 2×the same reps, pausing a few breaths when you need to', ['reps', 'reps', 'reps']], 'before the first set');
  await reps(0, 16);
  eq([await text('.target-line').then(t => t.includes('then 2×16')), await ph(), await page.evaluate(() => RESTS)], [true, ['reps', '16', '16'], 1], 'the first set is the target, with full rest after it');
  await shot('st-match');
  await reps(1, 16); await reps(2, 16);
  eq([await week(), await page.locator('.tier-block.is-done').count()], [3, 1], 'each counts');

  // ---- Pre-exhaust counts 1.5 ----
  await run(() => {
    backToGrid(); STATE.workouts = []; STATE.logs = {}; window.W = createWorkout('weights', 'Hypertrophy (RP Strength)');
    ['Dumbbell Flye', 'Barbell Bench Press'].forEach(name => W.exercises.push(Object.assign(blankRpExercise(), { name, muscle: 'Chest', sets: 2 })));
    W.exerciseOrder = [W.exercises.map(e => e.id)]; openWorkoutLog(W.id);
  });
  await run(() => W.exercises.forEach(e => [0, 1].forEach(i => updateRpSet(W.id, e.id, i, 'reps', 10))));
  eq([await page.evaluate(() => computeVolumeForWeek('2026-06-15').find(v => v.muscle === 'Chest').sets), await text('.superset-label'), await page.evaluate(() => startingSets(W).map(s => s.sets))], [3, 'SUPERSET 1 · PRE-EXHAUST ✓ DONE', [2, 1]], 'two pairs are three sets');

  // ---- Builder, and old drop sets ----
  await make('giant', {}); await run(() => editWorkout(W.id));
  eq([await page.getByLabel('Total reps').inputValue(), await page.locator('select option').allInnerTexts().then(l => l.filter(t => /set|Myorep/i.test(t)))], ['50', ['Down sets', 'Giant set', 'Myorep', 'Myorep match']], 'fields, and no Drop Set');
  await shot('st-builder');
  await run(() => { X.setType = 'drop'; saveState(); });
  await page.reload(); await settle(page);
  eq(await page.evaluate(() => STATE.workouts[0].exercises[0].setType), 'myorep', 'a saved drop set becomes myoreps');

  // ---- RP program: never given sets, and no rating of its own ----
  eq(await page.evaluate(() => {
    const w = STATE.workouts[0], g = w.exercises[0]; g.setType = 'giant'; g.sets = 3;
    const s = Object.assign(blankRpExercise(), { name: 'Barbell Curl', muscle: 'Biceps', sets: 5 }); w.exercises.push(s);
    return [Object.keys(rpSpread(w, todayStr(), 'Biceps', 2)).map(k => k === s.id), rpExPerf(w, { entries: {} }, 1, g), rpProgramVolume({ days: [[{ kind: 'workout', refId: w.id }], [], [], [], [], [], []] }, (x, e) => e.sets).Biceps.sets];
  }), [[true], null, 7], 'added sets go to the straight lift; 3 giant + 5 straight is 7');

  if (errors.length) throw new Error(errors.join('\n'));
  console.log('ALL PASSED');
  await browser.close();
})().catch(e => { console.error(e.message || e); process.exit(1); });
