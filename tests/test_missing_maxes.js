// test_missing_maxes.js — the Training Maxes alert for T1/T2 lifts with no max, the tier-enable
// fix it depends on, and the labelled NAME box on every workout editor (all 2026-12-06).
//
// - updateTierAssign() decided `enabled` from `categoryId`, a field gone since categories dissolved
//   into lifts, so every lift picked into a T1/T2 slot saved DISABLED. Now: enabled iff liftId, the
//   remove buttons clear liftId, and migrateState() repairs visible slots (never hidden ones).
// - The alert lists each (lift, scheme) a workout's enabled slot needs, per SCHEME: a lift with
//   only a T2 max is still flagged where a workout uses it as T1. "+ ADD MAX" creates that max.
// - Weights, hypertrophy, mobility and warmup editors open with the same labelled Name field cardio has.
const { chromium } = require('playwright');
const { settle } = require('./helpers');
const path = require('path');

const APP_PATH = 'file://' + path.resolve(__dirname, '..', 'index.html');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(APP_PATH);
  await settle(page);
  const fail = [];

  // ---- 1. Assigning a lift enables the slot; removing clears it. ----
  const assign = await page.evaluate(() => {
    STATE.workouts = []; STATE.liftMaxes = {};
    const w = createWorkout('weights', 'P-Zero (GZCL)');
    w.name = 'Push A';
    updateTierAssign(w.id, 't1', 'liftId', 'bb-bench');
    updateTierAssign(w.id, 't2a', 'liftId', 'bb-overhead-press');
    const afterAssign = enabledTierKeys(w).join(',');
    removeT2Exercise(w.id); // t2Revealed 1 -> 0, clears t2a
    const t2a = { ...w.t2a };
    return { id: w.id, afterAssign, t2a };
  });
  console.log('assign/remove:', JSON.stringify(assign));
  if (assign.afterAssign !== 't1,t2a') fail.push(`assigned slots should be enabled, got "${assign.afterAssign}"`);
  if (assign.t2a.liftId !== null || assign.t2a.enabled) fail.push('remove should clear the lift and disable the slot');

  // ---- 2. Load-time repair: visible slot with a lift -> on; hidden slot with a stale lift -> off. ----
  const repair = await page.evaluate(() => {
    const blank = blankGzclShape();
    const w = Object.assign({ id: 'rep1', name: 'Legs', type: 'weights', style: 'P-Zero (GZCL)', programTag: null, programSlotIdx: null }, blank);
    w.t1 = { enabled: false, liftId: 'bb-back-squat', variant: 'regular' };   // the bug's leftovers
    w.t2a = { enabled: false, liftId: 'bb-romanian-deadlift' };
    w.t2Revealed = 1;
    w.t2b = { enabled: false, liftId: 'bb-bench' };                            // hidden: removed earlier
    STATE.workouts.push(w);
    saveState();
    return true;
  });
  await page.reload();
  await settle(page);
  const repaired = await page.evaluate(() => {
    const w = getWorkout('rep1');
    return { keys: enabledTierKeys(w).join(','), liftsExist: ['bb-back-squat', 'bb-romanian-deadlift', 'bb-bench', 'bb-overhead-press'].map(id => !!liftById(id)) };
  });
  console.log('repair on load:', JSON.stringify(repaired));
  if (repaired.liftsExist.includes(false)) fail.push('fixture lift ids missing from the library: ' + JSON.stringify(repaired.liftsExist));
  if (repaired.keys !== 't1,t2a') fail.push(`repair should enable visible t1,t2a only, got "${repaired.keys}"`);

  // ---- 3. The alert. ----
  // bb-bench has ONLY a T2 max but Push A uses it as T1 -> still flagged as T1.
  await page.evaluate(() => {
    ensureLiftMax('bb-bench', 't2');
    saveState();
    switchTab('train'); NAV.fitnessSubtab = 'builder'; setSetupPanel('workouts'); setSetupSubtab('tm');
  });
  await settle(page);
  const alert = await page.evaluate(() => {
    const box = document.querySelector('.tm-missing');
    if (!box) return null;
    return {
      head: box.querySelector('.tm-missing-head').textContent.trim(),
      rows: [...box.querySelectorAll('.tm-missing-row')].map(r => r.querySelector('.tm-missing-name').textContent.replace(/\s+/g, ' ').trim()),
      buttons: box.querySelectorAll('button').length,
      color: getComputedStyle(box.querySelector('.tm-missing-head')).color,
      bad: getComputedStyle(document.documentElement).getPropertyValue('--bad').trim(),
    };
  });
  console.log('alert:', JSON.stringify(alert));
  if (!alert) fail.push('no missing-max alert under TRAINING MAXES');
  else {
    if (alert.head !== 'The following exercises require training maxes:') fail.push('alert heading wording: ' + alert.head);
    if (alert.rows.length !== 3) fail.push(`expected 3 rows (bench T1, squat T1, rdl T2), got ${alert.rows.length}: ${alert.rows.join(' | ')}`);
    if (!alert.rows.some(r => /Bench/.test(r) && /T1/.test(r) && /Push A/.test(r))) fail.push('T2-only bench not flagged as T1 for Push A');
    if (alert.rows.some(r => /Overhead|OHP/i.test(r))) fail.push('a removed slot\'s lift is still listed');
    if (alert.buttons !== alert.rows.length) fail.push('each row needs its own + ADD MAX');
  }

  // + ADD MAX creates the max and the row goes away.
  await page.evaluate(() => {
    const row = [...document.querySelectorAll('.tm-missing-row')].find(r => /Bench/.test(r.textContent));
    row.querySelector('button').click();
  });
  await settle(page);
  const onPage = await page.locator('#liftmax-bb-bench').count();   // the exercise opens, with the max to fill in
  await page.evaluate(() => openBuilderSection('exercises')); await settle(page);
  const afterAdd = await page.evaluate(() => ({
    hasT1: !!liftMax('bb-bench', 't1'),
    rows: document.querySelectorAll('.tm-missing-row').length,
  }));
  console.log('after + ADD MAX:', JSON.stringify(afterAdd));
  if (!afterAdd.hasT1) fail.push('+ ADD MAX did not create the T1 max');
  if (afterAdd.rows !== 2) fail.push(`expected 2 rows left, got ${afterAdd.rows}`);
  if (!onPage) fail.push('+ ADD MAX should open that exercise');

  // Everything covered -> no alert.
  await page.evaluate(() => { ensureLiftMax('bb-back-squat', 't1'); ensureLiftMax('bb-romanian-deadlift', 't2'); saveState(); render(); });
  await settle(page);
  if (await page.$('.tm-missing')) fail.push('alert still shown with every max in place');

  // ---- 4. Labelled Name field on every workout type's editor. ----
  for (const [type, style] of [['weights', 'P-Zero (GZCL)'], ['weights', 'Hypertrophy (RP Strength)'], ['mobility', null], ['warmup', null], ['cardio', 'Time/Dist/Cal']]) {
    const got = await page.evaluate(([type, style]) => {
      const w = createWorkout(type, style);
      saveState();
      editWorkout(w.id);
      return w.id;
    }, [type, style]);
    await settle(page);
    const name = await page.evaluate(() => {
      const lbl = [...document.querySelectorAll('#app .field .lbl')].find(l => l.textContent.trim() === 'Name');
      const input = lbl && lbl.parentElement.querySelector('input[type="text"]');
      return input ? input.value : null;
    });
    if (!name) fail.push(`${type}/${style}: no labelled Name field`);
    // And it renames.
    await page.evaluate(() => {
      const lbl = [...document.querySelectorAll('#app .field .lbl')].find(l => l.textContent.trim() === 'Name');
      const input = lbl.parentElement.querySelector('input');
      input.value = 'Renamed'; input.dispatchEvent(new Event('change'));
    });
    await settle(page);
    const renamed = await page.evaluate(id => getWorkout(id).name, got);
    if (renamed !== 'Renamed') fail.push(`${type}/${style}: Name field did not rename (got "${renamed}")`);
  }

  if (errors.length) fail.push('page errors: ' + errors.join(' | '));
  await browser.close();
  if (fail.length) { console.error('FAIL:\n  ' + fail.join('\n  ')); process.exit(1); }
  console.log('PASS: missing-max alert, tier enable fix, Name field on every editor');
})().catch(e => { console.error(e); process.exit(1); });
