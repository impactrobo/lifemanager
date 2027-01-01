// test_cat_note.js — the CAT tempo note shows on top of a GZCL P-Zero workout, and on no other style.
const { chromium } = require('playwright');
const { settle, installPhaseShim, pinClock } = require('./helpers');
const path = require('path');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 390, height: 800 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  await page.route('**/*', r => r.request().url().startsWith('file://') ? r.continue() : r.abort());
  await installPhaseShim(page);
  await pinClock(page);
  await page.goto('file://' + path.resolve(__dirname, '..', 'index.html'));
  await settle(page);
  const styles = await page.evaluate(() => WEIGHTS_STYLES);
  for (const style of styles) {
    await page.evaluate(s => { ensureTab('train'); NAV.fitnessSubtab = 'workouts'; openWorkoutLog(createWorkout('weights', s).id); }, style);
    await settle(page);
    if (style.startsWith('P-Zero') && process.env.SHOT) await page.screenshot({ path: process.env.SHOT + 'cat.png' });
    const n = await page.getByText('CAT: Compensatory Acceleration Training. Explosive tempo!').count(), want = style === 'P-Zero (GZCL)' ? 1 : 0;
    if (n !== want || !(await page.locator('.screen textarea').count())) throw new Error(`${style}: expected ${want} note, got ${n}`);
  }
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('test_cat_note.js: PASS');
  await browser.close();
})().catch(e => { console.error('test_cat_note.js: FAIL\n' + e.message); process.exit(1); });
