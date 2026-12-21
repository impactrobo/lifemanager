// test_ring_exercises.js — ring lifts in the library and the "Ring height" resistance.
//
// - The library ships the ring lifts, each with a valid default resistance (`res`).
// - Picking a ring lift into an accessory exercise sets its resistance (and a hold, for holds).
// - A Ring height exercise logs a strap NOTCH per set: a plain number, never unit-converted.
// - Next session the NOTCH box pre-fills with last session's notch, and logging reps saves it.
// - Notches never count as a load: no personal best from a ring-height set.
// - The progression note talks about ring height, not weight.
// - GZCL T3 slots too: picking sets it, NOTCH column, APPLY queues an absolute notch that pre-fills
//   next session, and a notch typed by hand afterwards wins over an older queued one.
const { chromium } = require('playwright');
const { settle } = require('./helpers');
const path = require('path');

const APP_PATH = 'file://' + path.resolve(__dirname, '..', 'index.html');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  const fail = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  await page.route('**/*', route => route.request().url().startsWith('file://') ? route.continue() : route.abort());
  await page.goto(APP_PATH);
  await settle(page);

  // ---- Library ----
  const lib = await page.evaluate(() => {
    const rings = LIFT_LIBRARY.filter(l => l.id.startsWith('ring-'));
    const ids = LIFT_LIBRARY.map(l => l.id);
    return {
      n: rings.length,
      badRes: rings.filter(l => !RP_RES_TYPES[l.res]).map(l => l.id),
      badMuscle: rings.filter(l => !MUSCLE_GROUPS.includes(l.muscle)).map(l => l.id),
      dupes: ids.filter((id, i) => ids.indexOf(id) !== i),
      search: exerciseSearchMatches('ring row').map(l => l.id)[0],
    };
  });
  console.log('library:', JSON.stringify(lib));
  if (lib.n !== 14) fail.push(`expected 14 ring lifts, got ${lib.n}`);
  if (lib.badRes.length || lib.badMuscle.length || lib.dupes.length) fail.push('library problems: ' + JSON.stringify(lib));
  if (lib.search !== 'ring-row') fail.push('searching "ring row" should find Ring Row first');

  // ---- Picking sets the resistance ----
  const ids = await page.evaluate(() => {
    STATE.units = 'kg';   // a notch must never go through the lb<->kg conversion
    STATE.workouts = [];
    const w = createWorkout('weights', 'Free Entry');
    const mk = () => { const e = blankRpExercise(); w.exercises.push(e); return e; };
    const row = mk(), lsit = mk(), dip = mk();
    pickExerciseSearch(`ex:${w.id}:${row.id}`, 'ring-row');
    pickExerciseSearch(`ex:${w.id}:${lsit.id}`, 'ring-l-sit');
    pickExerciseSearch(`ex:${w.id}:${dip.id}`, 'ring-dip');
    return { wid: w.id, row: row.id, lsit: lsit.id, dip: dip.id,
      rowRes: row.resType, lsitRes: lsit.resType, lsitSet: lsit.setType, dipRes: dip.resType, rowName: row.name };
  });
  console.log('picked:', JSON.stringify(ids));
  if (ids.rowRes !== 'ring' || ids.rowName !== 'Ring Row') fail.push('Ring Row should set Ring height resistance');
  if (ids.lsitRes !== 'bodyweight' || ids.lsitSet !== 'hold') fail.push('Ring L-Sit should be a bodyweight hold');
  if (ids.dipRes !== 'bodyweight') fail.push('Ring Dip should default to bodyweight (+/- wt logs a belt)');

  // The builder offers Ring height as a resistance.
  const builderOpt = await page.evaluate((wid) => renderRpWorkoutEditor(getWorkout(wid)).includes('>Ring height<'), ids.wid);
  if (!builderOpt) fail.push('the builder Resistance select should offer Ring height');

  // ---- Session 1: log notch 6 ----
  const s1 = await page.evaluate(async ({ wid, row }) => {
    NAV.currentTab = 'train'; NAV.fitnessSubtab = 'workouts';
    openWorkoutLog(wid, shiftDate(todayStr(), -2));
    await new Promise(r => requestAnimationFrame(() => r()));   // the entry is created when it renders
    updateRpSet(wid, row, 0, 'weight', '6');
    updateRpSet(wid, row, 0, 'reps', '10');
    updateRpSet(wid, row, 0, 'rir', '4');
    const entry = getRpLog(trainCycle(), wid).entries[row];
    return { cycle: trainCycle(), w: entry.sets[0].weight, note: computeRpSuggestion(entry, getRpExercise(getWorkout(wid), row), false).note };
  }, ids);
  await settle(page);
  console.log('session 1:', JSON.stringify(s1));
  if (s1.w !== 6) fail.push(`a notch is stored as the number typed (6), got ${JSON.stringify(s1.w)}`);
  if (!/rings a notch harder/.test(s1.note)) fail.push('an easy ring-height session should suggest moving the rings, got: ' + s1.note);
  const head = await page.locator('.set-row-rp', { hasText: 'NOTCH' }).count();
  if (!head) fail.push('the set header should read NOTCH');

  // ---- Session 2: pre-filled, saved with the reps ----
  const s2 = await page.evaluate(async ({ wid, row }) => {
    openWorkoutLog(wid, todayStr());
    await new Promise(r => requestAnimationFrame(() => r()));
    const box = document.querySelector('input[aria-label="Ring height (notch) for set 1"]');
    const shown = box ? box.value : null;
    const before = getRpLog(trainCycle(), wid).entries[row].sets[0].weight;
    updateRpSet(wid, row, 0, 'reps', '9');
    const after = getRpLog(trainCycle(), wid).entries[row].sets[0].weight;
    return { cycle: trainCycle(), shown, before, after };
  }, ids);
  console.log('session 2:', JSON.stringify(s2));
  if (s2.cycle === s1.cycle) fail.push('session 2 should be a new cycle');
  if (s2.shown !== '6') fail.push(`NOTCH should pre-fill with last session's 6, showed ${JSON.stringify(s2.shown)}`);
  if (s2.before !== '' || s2.after !== 6) fail.push(`logging reps should save the pre-filled notch: ${JSON.stringify(s2)}`);

  // ---- Notches are not loads ----
  const pr = await page.evaluate(() => liftSetHistory('ring-row').length);
  if (pr !== 0) fail.push(`ring-height sets must not enter lift history (got ${pr})`);

  // ---- GZCL T3 slots ----
  const g = await page.evaluate(() => {
    const w = createWorkout('weights', 'P-Zero (GZCL)');
    w.t3Revealed = 2;
    pickExerciseSearch(`t3:${w.id}:0`, 'ring-row');
    pickExerciseSearch(`t3:${w.id}:1`, 'db-hammer-curl');
    const html = renderWeightWorkoutEditor(w);
    return { wid: w.id, res0: w.t3[0].resType, res1: w.t3[1].resType, opt: html.includes('>Ring height<') };
  });
  console.log('T3 picked:', JSON.stringify(g));
  if (g.res0 !== 'ring' || g.res1 !== 'weight') fail.push('picking Ring Row into T3 sets ring height; a dumbbell lift stays weight: ' + JSON.stringify(g));
  if (!g.opt) fail.push('each T3 slot in the builder offers Ring height');

  const t3session = (daysAgo, steps) => page.evaluate(async ({ wid, daysAgo, steps }) => {
    openWorkoutLog(wid, shiftDate(todayStr(), -daysAgo));
    await new Promise(r => requestAnimationFrame(() => r()));
    const box = document.querySelector('input[aria-label="Ring height (notch) for set 1"]');
    const shown = box ? box.value : null;
    const head = !!document.querySelector('.tier-block .set-row') && document.getElementById('app').innerHTML.includes('>NOTCH<');
    steps.forEach(([i, f, v]) => updateSet(wid, 't3_0', i, f, v));
    await new Promise(r => requestAnimationFrame(() => r()));
    const entry = getLog(trainCycle(), wid).entries.t3_0;
    return { cycle: trainCycle(), shown, head, w0: entry.sets[0].weight,
      prompt: !!document.getElementById(`t3sugg_${wid}_t3_0`),
      promptText: (document.getElementById(`t3sugg_${wid}_t3_0`) || {}).placeholder || null };
  }, { wid: g.wid, daysAgo, steps });

  // 1: seed notch 6, hit the stage target in two sets -> the prompt asks for a notch.
  const a = await t3session(6, [[0, 'weight', '6'], [0, 'reps', '30'], [1, 'reps', '30']]);
  console.log('T3 session 1:', JSON.stringify(a));
  if (!a.head) fail.push('the T3 set header should read NOTCH');
  if (a.w0 !== 6) fail.push(`a T3 notch is stored as typed (6), got ${JSON.stringify(a.w0)}`);
  if (!a.prompt || a.promptText !== 'notch') fail.push('hitting the target should prompt for a new notch');
  const applied = await page.evaluate((wid) => {
    document.getElementById(`t3sugg_${wid}_t3_0`).value = '5';
    applyT3Suggestion(wid, 't3_0', 0);
    const adj = getWorkout(wid).t3[0].adjustments.slice(-1)[0];
    return { notch: adj && adj.notch, delta: adj && adj.deltaLb };
  }, g.wid);
  if (applied.notch !== 5 || applied.delta !== undefined) fail.push('APPLY queues an absolute notch: ' + JSON.stringify(applied));

  // 2: the queued notch pre-fills and is saved with the reps.
  const b = await t3session(4, [[0, 'reps', '12']]);
  console.log('T3 session 2:', JSON.stringify(b));
  if (b.shown !== '5' || b.w0 !== 5) fail.push(`session 2 should show and save the queued notch 5: ${JSON.stringify(b)}`);

  // 3: last session's 5 carries; typing 7 by hand replaces it, and the old queued notch can't win back.
  const c = await t3session(2, [[0, 'weight', '7'], [0, 'reps', '12']]);
  const d = await t3session(0, []);
  console.log('T3 sessions 3-4:', JSON.stringify({ c3: c.shown, d4: d.shown }));
  if (c.shown !== '5') fail.push(`session 3 should carry 5, showed ${c.shown}`);
  if (d.shown !== '7') fail.push(`a hand-typed 7 should carry to the next session, showed ${d.shown}`);

  const t3pr = await page.evaluate(() => liftSetHistory('ring-row').length);
  if (t3pr !== 0) fail.push(`ring-height T3 sets must not enter lift history (got ${t3pr})`);

  await browser.close();
  const all = errors.concat(fail);
  if (all.length) { console.error('FAIL\n' + all.join('\n')); process.exit(1); }
  console.log('test_ring_exercises.js: PASS');
})();
