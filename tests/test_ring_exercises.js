// test_ring_exercises.js — ring lifts in the library and the "Ring height" resistance.
//
// - The library ships the ring lifts, each with a valid default resistance (`res`).
// - Picking a ring lift into an accessory exercise sets its resistance (and a hold, for holds).
// - A Ring height exercise logs a strap NOTCH per set: a plain number, never unit-converted.
// - Next session the NOTCH box pre-fills with last session's notch, and logging reps saves it.
// - Notches never count as a load: no personal best from a ring-height set.
// - The progression note talks about ring height, not weight.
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
  if (ids.dipRes !== 'weight') fail.push('Ring Dip should take weight');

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

  await browser.close();
  const all = errors.concat(fail);
  if (all.length) { console.error('FAIL\n' + all.join('\n')); process.exit(1); }
  console.log('test_ring_exercises.js: PASS');
})();
