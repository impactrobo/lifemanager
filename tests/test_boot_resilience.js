// test_boot_resilience.js — a startup step that throws must not take the rest of boot down with it.
//
// Reported 2026-12-06 from the installed PWA: "keeps defaulting to the original aesthetic styling
// and the top-right clock and settings gear are missing". That is exactly what a throw inside
// adoptState() produced: applyAesthetic() never ran (no data-aesthetic -> base styles), the header
// icon lines after it never ran, and neither did the auto-updater that could have shipped a fix.
//
// Fixture: a save whose diet.meals holds a null. migrateState() reads `m.recipeId` off every meal,
// so this throws a real TypeError from real code rather than a monkeypatched one.
const { chromium } = require('playwright');
const { settle } = require('./helpers');
const path = require('path');

const APP_PATH = 'file://' + path.resolve(__dirname, '..', 'index.html');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const uncaught = [];
  page.on('pageerror', e => uncaught.push(e.message));

  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('ironlog_state_v1', JSON.stringify({
      settings: { aesthetic: 'brutalist' },
      diet: { meals: [null] },
    }));
  });
  await page.goto(APP_PATH);
  await settle(page);

  const r = await page.evaluate(() => ({
    aesthetic: document.documentElement.dataset.aesthetic || '',
    gear: document.getElementById('settingsBtn').innerHTML.length,
    clock: document.getElementById('debugClockBtn').innerHTML.length,
    appHtml: document.getElementById('app').innerHTML.length,
    banner: (document.getElementById('bootErrorBar') || {}).textContent || '',
    hasUpdater: typeof window._lmCheckForUpdate === 'function',
  }));
  console.log(JSON.stringify({ ...r, banner: r.banner.slice(0, 160) }));

  const fail = [];
  if (r.aesthetic !== 'brutalist') fail.push(`aesthetic not applied (got "${r.aesthetic}")`);
  if (!r.gear) fail.push('settings gear icon missing');
  if (!r.clock) fail.push('debug clock icon missing');
  if (!r.appHtml) fail.push('#app never rendered');
  if (!r.hasUpdater) fail.push('auto-updater never installed');
  if (!/migrateState/.test(r.banner)) fail.push('no startup-error banner naming migrateState');
  if (uncaught.length) fail.push('uncaught page errors: ' + uncaught.join(' | '));

  // A clean boot shows no banner.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await settle(page);
  if (await page.$('#bootErrorBar')) fail.push('banner shown on a clean boot: ' + await page.evaluate(() => (document.getElementById('bootErrorBar') || {}).textContent));

  // The actual on-device failure (2026-12-06): a save WITHOUT settings.workoutModelMigrated that
  // already holds new-model workouts. The one-time migration ran enabledTierKeys() on a tierless
  // workout and threw "undefined is not an object (evaluating 'workout.t1.enabled')" every launch.
  // It must now keep every real workout, cull only the empty legacy slot, and set the flag.
  await page.evaluate(() => {
    const gz = (liftId) => ({ enabled: !!liftId, liftId: liftId || null });
    localStorage.setItem('ironlog_state_v1', JSON.stringify({
      settings: { aesthetic: 'brutalist' },
      workouts: [
        { id: 'hyp1', name: 'Push', type: 'weights', style: 'Hypertrophy (RP Strength)', exercises: [{ id: 'e1', name: 'Bench', muscle: 'chest' }] },
        { id: 'run1', name: 'Run', type: 'cardio', style: 'Time/Dist/Cal', targetMinutes: 30 },
        { id: 'pz1', name: 'P-Zero new', type: 'weights', style: 'P-Zero (GZCL)', t1: gz(), t2a: gz(), t2b: gz(), t2c: gz(), t3: [] },
        { id: 'w1', name: 'Legacy used', t1: gz('squat'), t2a: gz(), t2b: gz(), t2c: gz(), t3: [] },
        { id: 'w2', name: 'Legacy empty', t1: gz(), t2a: gz(), t2b: gz(), t2c: gz(), t3: [] },
      ],
    }));
  });
  await page.reload();
  await settle(page);
  const m = await page.evaluate(() => ({
    banner: (document.getElementById('bootErrorBar') || {}).textContent || '',
    ids: STATE.workouts.map(w => w.id).sort().join(','),
    legacyType: (STATE.workouts.find(w => w.id === 'w1') || {}).style,
    flag: STATE.settings.workoutModelMigrated,
  }));
  console.log('migration on a mixed save:', JSON.stringify(m));
  if (m.banner) fail.push('mixed save still fails at boot: ' + m.banner);
  if (m.ids !== 'hyp1,pz1,run1,w1') fail.push(`workouts after migration: expected hyp1,pz1,run1,w1, got ${m.ids}`);
  if (m.legacyType !== 'P-Zero (GZCL)') fail.push('legacy slot not given its P-Zero style');
  if (m.flag !== true) fail.push('workoutModelMigrated not set');

  await browser.close();
  if (fail.length) { console.error('FAIL:\n  ' + fail.join('\n  ')); process.exit(1); }
  console.log('PASS: a throwing startup step is reported and boot continues');
})().catch(e => { console.error(e); process.exit(1); });
