// test_tier_lift_search.js — GZCL T1/T2 slots pick their lift from a search field, not a <select>
// of the whole 100+ lift library.
//
// - Tapping into an empty or filled T1/T2 field lists the lifts you HAVE A MAX for (A-Z).
// - Typing searches every lift; lifts with a max rank first and the rest are tagged "no max".
// - Tapping a result sets the slot and turns it on (a slot is on exactly when it names a lift).
// - Emptying the field and leaving it clears the slot.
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

  const wid = await page.evaluate(() => {
    STATE.workouts = [];
    // A max for the front squat and the bench only.
    STATE.liftMaxes = { 'bb-front-squat': { t1: { weightLb: 200 } }, 'bb-bench': { t2: { weightLb: 150 } } };
    const w = createWorkout('weights', 'P-Zero (GZCL)');
    w.t1Revealed = 1; w.t2Revealed = 1;
    NAV.currentTab = 'train'; NAV.fitnessSubtab = 'builder'; NAV.setupSubtab = 'builder';
    VIEW.builderType = 'weights'; VIEW.builderSelected.weights = w.id;
    saveState(); render();
    return w.id;
  });
  await settle(page);
  if (!(await page.evaluate(() => !!liftById('bb-front-squat') && !!liftById('bb-bench') && !!liftById('bb-back-squat')))) {
    fail.push('fixture lift ids missing from the library');
  }

  // No lift <select> left in the T1/T2 panels.
  const selects = await page.evaluate(() => [...document.querySelectorAll('select')].filter(s => /updateTierAssign\([^)]*'liftId'/.test(s.getAttribute('onchange') || '')).length);
  if (selects) fail.push(`${selects} T1/T2 lift <select>s still rendered`);

  const t1 = page.locator(`#exs_tier_${wid}_t1`);
  if (!(await t1.count())) fail.push('T1 search field missing');

  // ---- Focus: the with-a-max list ----
  await t1.focus();
  const onFocus = await page.locator(`#exs_tier_${wid}_t1_r .ex-search-hit span`).allTextContents();
  console.log('on focus:', onFocus);
  const names = await page.evaluate(() => [liftById('bb-bench').name, liftById('bb-front-squat').name].sort((a, b) => a.localeCompare(b)));
  if (JSON.stringify(onFocus) !== JSON.stringify(names)) fail.push(`focus should list exactly the lifts with a max, A-Z: ${JSON.stringify(onFocus)}`);

  // ---- Typing: maxed lifts first, the rest tagged ----
  await t1.pressSequentially('squat');
  const hits = await page.evaluate((id) => [...document.querySelectorAll(`#exs_tier_${id}_t1_r .ex-search-hit:not(.ex-search-new)`)]
    .map(b => ({ name: b.querySelector('span').textContent, tag: (b.querySelector('i') || {}).textContent || '' })), wid);
  console.log('typed "squat":', JSON.stringify(hits));
  const front = await page.evaluate(() => liftById('bb-front-squat').name);
  if (!hits.length || hits[0].name !== front) fail.push('the lift with a max should rank first among equal matches');
  if (hits.slice(1).some(h => h.tag !== 'no max')) fail.push('lifts without a max should be tagged "no max"');

  // ---- Tap a result ----
  const back = await page.evaluate(() => liftById('bb-back-squat').name);
  await page.locator(`#exs_tier_${wid}_t1_r .ex-search-hit`, { hasText: back }).first().click();
  await settle(page);
  const picked = await page.evaluate((id) => { const w = getWorkout(id); return { liftId: w.t1.liftId, enabled: w.t1.enabled }; }, wid);
  if (picked.liftId !== 'bb-back-squat' || !picked.enabled) fail.push('tapping a result should set and enable T1: ' + JSON.stringify(picked));
  if ((await page.locator(`#exs_tier_${wid}_t1`).inputValue()) !== back) fail.push('the field should show the picked lift');

  // ---- T2 works the same way ----
  const t2 = page.locator(`#exs_tier_${wid}_t2a`);
  await t2.focus();
  await t2.pressSequentially('bench');
  await t2.press('Enter');
  await settle(page);
  const t2a = await page.evaluate((id) => getWorkout(id).t2a, wid);
  if (t2a.liftId !== 'bb-bench' || !t2a.enabled) fail.push('Enter should take the top T2 result (the bench, which has a max): ' + JSON.stringify(t2a));

  // ---- Empty + leave clears ----
  await page.locator(`#exs_tier_${wid}_t1`).fill('');
  await page.locator(`#exs_tier_${wid}_t1`).blur();
  await page.waitForTimeout(300);
  await settle(page);
  const cleared = await page.evaluate((id) => getWorkout(id).t1, wid);
  if (cleared.liftId || cleared.enabled) fail.push('emptying the field should clear T1: ' + JSON.stringify(cleared));

  await browser.close();
  const all = errors.concat(fail);
  if (all.length) { console.error('FAIL\n' + all.join('\n')); process.exit(1); }
  console.log('test_tier_lift_search.js: PASS');
})();
