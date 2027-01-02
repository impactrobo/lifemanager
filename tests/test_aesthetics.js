// test_aesthetics.js — asserts the total aesthetic count, that switching one applies its
// data-aesthetic attribute and CSS accent correctly, that the choice persists across a reload,
// that a retired/unknown aesthetic key falls back to the default instead of rendering broken,
// and the Settings-page picker UI: every aesthetic shows in one plain list, and the accent/
// palette picker is inlined directly under whichever card is the active aesthetic.
const { chromium } = require('playwright');
const { settle } = require('./helpers');
const path = require('path');

const APP_PATH = 'file://' + path.resolve(__dirname, '..', 'index.html');

// Update this number whenever an aesthetic is added or removed — that's the point of this test.
const EXPECTED_AESTHETIC_COUNT = 11;

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith('file://')) return route.continue();
    return route.abort();
  });

  await page.goto(APP_PATH);
  await settle(page);

  // 1. Total count + names, so a removed/renamed aesthetic is caught explicitly
  const keys = await page.evaluate(() => Object.keys(AESTHETICS).sort());
  console.log('aesthetic keys:', keys);
  console.log('count:', keys.length, '(expected', EXPECTED_AESTHETIC_COUNT + ')');
  if (keys.length !== EXPECTED_AESTHETIC_COUNT) {
    throw new Error(`Expected ${EXPECTED_AESTHETIC_COUNT} aesthetics, found ${keys.length}: ${keys.join(', ')}`);
  }

  // 2. Every aesthetic has the fields the picker UI depends on
  const badEntries = await page.evaluate(() =>
    Object.entries(AESTHETICS)
      .filter(([, v]) => !v.label || !v.desc)
      .map(([k]) => k)
  );
  if (badEntries.length > 0) throw new Error(`Aesthetics missing label/desc: ${badEntries.join(', ')}`);

  // 3. Switching applies the data-aesthetic attribute and changes the resolved --accent value
  const before = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
  await page.evaluate(() => setAesthetic('sakura'));
  await settle(page);
  const domAttr = await page.evaluate(() => document.documentElement.dataset.aesthetic);
  const after = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
  console.log('data-aesthetic after switch:', domAttr, '| --accent before/after:', before, '/', after);
  if (domAttr !== 'sakura') throw new Error(`Expected data-aesthetic="sakura", got "${domAttr}"`);
  if (before === after) throw new Error('Expected --accent to change when switching aesthetic (sakura has its own accent)');

  // 4. Persists across reload
  await page.reload();
  await settle(page);
  const persisted = await page.evaluate(() => STATE.settings.aesthetic);
  if (persisted !== 'sakura') throw new Error(`Expected aesthetic to persist as "sakura" after reload, got "${persisted}"`);

  // 5. Retired/unknown key falls back to default (cyberpunk) instead of breaking
  await page.evaluate(() => { STATE.settings.aesthetic = 'some_retired_key_that_no_longer_exists'; saveState(); });
  await page.reload();
  await settle(page);
  const fallback = await page.evaluate(() => currentAesthetic());
  console.log('fallback aesthetic for a retired key:', fallback);
  if (fallback !== 'cyberpunk') throw new Error(`Expected fallback to "cyberpunk" for a retired key, got "${fallback}"`);
  const fallbackAttr = await page.evaluate(() => document.documentElement.dataset.aesthetic);
  if (fallbackAttr !== 'cyberpunk') throw new Error(`Expected data-aesthetic="cyberpunk" on fallback, got "${fallbackAttr}"`);

  // 6. Settings picker UI: one plain list, every aesthetic on screen with nothing to expand first
  await page.evaluate(() => openSetup('home'));
  await settle(page);
  const cards = await page.evaluate(() => document.querySelectorAll('#aestheticOptions .aesthetic-card').length);
  if (cards !== EXPECTED_AESTHETIC_COUNT) throw new Error(`Expected all ${EXPECTED_AESTHETIC_COUNT} aesthetics listed on opening Settings, found ${cards}`);

  // 7. The accent/palette picker is inlined right after the ACTIVE aesthetic's own card, not a
  // fixed section elsewhere on the page — confirm the picker sits immediately next to its card, and nowhere else on the page.
  const pickerPlacement = await page.evaluate(() => {
    const pickers = document.querySelectorAll('.accent-picker-inline');
    if (pickers.length !== 1) return { count: pickers.length };
    const picker = pickers[0];
    const activeCard = document.querySelector('.aesthetic-card.active');
    return {
      count: 1,
      immediatelyAfterActiveCard: activeCard && activeCard.nextElementSibling === picker,
      hasSwatches: picker.querySelectorAll('.accent-swatch').length > 0,
      labelText: document.getElementById('accentColorLabel').textContent,
    };
  });
  console.log('inline accent picker placement:', pickerPlacement);
  if (pickerPlacement.count !== 1) throw new Error(`Expected exactly one .accent-picker-inline on the page, found ${pickerPlacement.count}`);
  if (!pickerPlacement.immediatelyAfterActiveCard) throw new Error('Expected the accent picker to be the DOM sibling right after the active aesthetic\'s card');
  if (!pickerPlacement.hasSwatches) throw new Error('Expected the inline accent picker to actually contain swatch buttons');
  if (pickerPlacement.labelText !== 'ACCENT COLOR') throw new Error(`Expected the default "ACCENT COLOR" label for cyberpunk, got "${pickerPlacement.labelText}"`);

  // Switching to a different aesthetic moves the one picker to the new card
  const moved = await page.evaluate(() => {
    setAesthetic('sakura');
    const pickers = [...document.querySelectorAll('.accent-picker-inline')];
    return pickers.length === 1 && pickers[0].previousElementSibling.textContent.includes('Sakura');
  });
  if (!moved) throw new Error('Expected exactly one inline picker, right after the newly chosen card');

  // cleanup: reset to default aesthetic so repeated runs start from a clean state
  await page.evaluate(() => setAesthetic('cyberpunk'));

  await browser.close();

  if (errors.length > 0) {
    console.log('ERRORS:', errors);
    process.exit(1);
  }
  console.log('test_aesthetics.js: PASS');
  process.exit(0);
})();
