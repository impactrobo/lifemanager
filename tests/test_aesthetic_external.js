// test_aesthetic_external.js — the lazily-loaded ("external") aesthetic mechanism.
//
// Maximalist aesthetics keep their CSS in aesthetics/<key>/theme.css instead of styles.css,
// loaded on demand into the single <link id="aestheticCss"> slot. This asserts the slot is
// wired both ways (points at the theme when one is active, cleared when a built-in is), that
// the external file's tokens actually land, and that it defines the full required token set.
const { chromium } = require('playwright');
const { settle } = require('./helpers');
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const APP_PATH = 'file://' + path.join(ROOT, 'index.html');
// Comments stripped so a selector merely *mentioned* in a explanatory comment doesn't count.
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const baseCss = stripComments(fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8'));
const themeCssFor = (key) => stripComments(fs.readFileSync(path.join(ROOT, 'aesthetics', key, 'theme.css'), 'utf8'));

// Every aesthetic must define all of these — same contract as the inline ones.
const REQUIRED_TOKENS = [
  '--bg', '--surface', '--surface2', '--border', '--border-soft',
  '--text', '--text-dim', '--text-faint',
  '--accent', '--accent-dim', '--accent-soft',
  '--good', '--good-soft', '--bad', '--bad-soft', '--warn',
  '--reset-border', '--reset-bg', '--reset-text',
  '--myo', '--goldenrod', '--savings', '--savings-soft',
  '--font-head', '--font-body', '--font-mono', '--radius',
];

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith('file://')) return route.continue();
    return route.abort(); // blocks the theme's Google Fonts @import — expected, see README
  });

  await page.goto(APP_PATH);
  await settle(page);

  // The slot exists and starts empty (default aesthetic is a built-in one).
  const slotStart = await page.evaluate(() => {
    const l = document.getElementById('aestheticCss');
    return { exists: !!l, href: l && l.getAttribute('href') };
  });
  console.log('#aestheticCss on load:', slotStart);
  if (!slotStart.exists) throw new Error('<link id="aestheticCss"> missing from index.html');
  if (slotStart.href) throw new Error(`expected empty href for a built-in aesthetic, got '${slotStart.href}'`);

  // Every aesthetic flagged external must have a matching registry entry + accents.
  const externals = await page.evaluate(() =>
    Object.entries(AESTHETICS).filter(([, v]) => v.external).map(([k]) => k));
  console.log('external aesthetics:', externals);
  if (externals.length === 0) throw new Error('no external aesthetics registered — this test has nothing to cover');

  for (const key of externals) {
    await page.evaluate(k => setAesthetic(k), key);
    // Applying an external aesthetic is a stylesheet FETCH, not a render. settle()'s two animation
    // frames are the wrong unit to measure that in: under parallel suite load the CSS hadn't landed
    // within them, and this failed intermittently with phantom "missing tokens" against a theme
    // that was perfectly fine. Wait for the condition itself instead of a proxy for it. A timeout
    // here isn't fatal — it falls through to the real assertions below, which say what's wrong.
    await page.waitForFunction((args) => {
      const link = document.getElementById('aestheticCss');
      if (!link || (link.getAttribute('href') || '').split('?')[0] !== args.href) return false;
      const cs = getComputedStyle(document.documentElement);
      return args.tokens.every(t => cs.getPropertyValue(t).trim());
    }, { href: `aesthetics/${key}/theme.css`, tokens: REQUIRED_TOKENS }, { timeout: 8000 }).catch(() => {});

    const stamped = await page.evaluate(() => document.getElementById('aestheticCss').getAttribute('href'));
    if (!/\?v=.+/.test(stamped)) throw new Error(`'${key}' theme.css is not stamped with the build, so an update can show a saved copy: '${stamped}'`);
    const href = stamped.split('?')[0];
    if (href !== `aesthetics/${key}/theme.css`) {
      throw new Error(`expected href 'aesthetics/${key}/theme.css' for '${key}', got '${href}'`);
    }

    // The external file actually loaded and its rules won: check the full token set resolves.
    const missing = await page.evaluate((tokens) => {
      const cs = getComputedStyle(document.documentElement);
      return tokens.filter(t => !cs.getPropertyValue(t).trim());
    }, REQUIRED_TOKENS);
    if (missing.length) throw new Error(`external aesthetic '${key}' missing tokens: ${missing.join(', ')}`);

    // Sanity: a token whose value can only have come from the external file.
    const radius = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--radius').trim());
    console.log(`  ${key}: href ok, all ${REQUIRED_TOKENS.length} tokens present, --radius=${radius}`);
    if (!radius) throw new Error(`'${key}' did not apply --radius — theme.css may not have loaded`);

    // The picker swatch must be styled from styles.css, not the theme file, since the picker
    // renders while another aesthetic is active (so theme.css isn't loaded). Checked against
    // the file on disk — Chromium won't expose cssRules for a file:// stylesheet.
    if (!baseCss.includes(`.aesthetic-preview-${key}`)) {
      throw new Error(`.aesthetic-preview-${key} is not in styles.css — the picker swatch would be unstyled from other themes`);
    }
    if (themeCssFor(key).includes(`.aesthetic-preview-${key}`)) {
      throw new Error(`.aesthetic-preview-${key} is in the lazily-loaded theme.css — move it to styles.css`);
    }
  }

  // Every aesthetic's SVG art must actually PARSE. An SVG served as image/svg+xml is parsed as
  // strict XML, and a malformed one renders as nothing at all — no console error, no failed
  // request, just a layer silently missing from the scene. The way this bit: XML forbids `--`
  // inside a comment, so the `/* ---------- Section ---------- */` banner style used all over
  // this repo's CSS is illegal the moment it's pasted into an .svg, and it takes the whole file
  // down. Parsed with the browser's own DOMParser rather than a Node library so this matches
  // exactly what Chromium will do with the file.
  const svgFiles = [];
  for (const dir of fs.readdirSync(path.join(ROOT, 'aesthetics'))) {
    const d = path.join(ROOT, 'aesthetics', dir);
    if (!fs.statSync(d).isDirectory()) continue;
    for (const f of fs.readdirSync(d)) {
      if (f.endsWith('.svg')) svgFiles.push({ rel: `aesthetics/${dir}/${f}`, text: fs.readFileSync(path.join(d, f), 'utf8') });
    }
  }
  if (!svgFiles.length) throw new Error('no aesthetic .svg art found — this check has nothing to cover');
  const malformed = await page.evaluate((files) => files
    .map(({ rel, text }) => {
      const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
      const err = doc.querySelector('parsererror');
      if (err) return `${rel}: ${err.textContent.replace(/\s+/g, ' ').trim().slice(0, 160)}`;
      if (!doc.documentElement || doc.documentElement.nodeName.toLowerCase() !== 'svg') {
        return `${rel}: root element is <${doc.documentElement && doc.documentElement.nodeName}>, expected <svg>`;
      }
      return null;
    })
    .filter(Boolean), svgFiles);
  if (malformed.length) throw new Error('malformed SVG art (renders as nothing):\n  ' + malformed.join('\n  '));
  console.log(`all ${svgFiles.length} aesthetic .svg files parse as XML`);

  // Switching back to a built-in clears the slot again (no stale theme bleeding through).
  await page.evaluate(() => setAesthetic('cyberpunk'));
  await settle(page);
  const slotEnd = await page.evaluate(() => document.getElementById('aestheticCss').getAttribute('href'));
  console.log('#aestheticCss after switching back to a built-in:', slotEnd);
  if (slotEnd) throw new Error(`expected href cleared for built-in aesthetic, got '${slotEnd}'`);

  // ...and the built-in's own tokens are back in charge.
  const backToBuiltin = await page.evaluate(() => ({
    aesthetic: document.documentElement.dataset.aesthetic,
    radius: getComputedStyle(document.documentElement).getPropertyValue('--radius').trim(),
  }));
  console.log('after revert:', backToBuiltin);
  if (backToBuiltin.aesthetic !== 'cyberpunk') throw new Error('data-aesthetic did not revert');

  // The choice survives a reload (external CSS re-loads on boot, not just on click).
  await page.evaluate(() => setAesthetic('frutigeraero'));
  await settle(page);
  await page.reload();
  await settle(page);
  const afterReload = await page.evaluate(() => ({
    href: document.getElementById('aestheticCss').getAttribute('href'),
    aesthetic: document.documentElement.dataset.aesthetic,
  }));
  console.log('after reload with an external aesthetic saved:', afterReload);
  if (afterReload.aesthetic !== 'frutigeraero') throw new Error('external aesthetic did not persist across reload');
  if (afterReload.href.split('?')[0] !== 'aesthetics/frutigeraero/theme.css') {
    throw new Error(`stylesheet slot not restored on boot, got '${afterReload.href}'`);
  }

  if (errors.length) throw new Error('Page errors:\n  ' + errors.join('\n  '));
  console.log('test_aesthetic_external.js: PASS');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
