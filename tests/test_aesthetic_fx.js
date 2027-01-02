// test_aesthetic_fx.js — the AestheticFX runtime-module contract.
//
// Aesthetics with `fx: true` lazily import aesthetics/<key>/fx.js (compiled from fx.ts) and
// get init()'d; switching away must destroy() them completely. Needs a real HTTP origin —
// ES modules can't be imported from file:// — so this test serves the repo itself.
//
// It also guards the manual build: fx.js is committed, so a stale fx.js after editing fx.ts
// would silently ship old behaviour. We recompile to a temp dir and byte-compare.
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const { settle } = require('./helpers');

const ROOT = path.resolve(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };

// FX modules come in three shapes and the test detects which, rather than naming modules here,
// so a new fx aesthetic still needs no edits to this file:
//   particle            — mounts an aria-hidden canvas on <body>, starts EMPTY, and only draws
//                          in response to a tap, expiring on its own (Draconic's embers)
//   continuous particle — same canvas, but already drawing before any interaction and never
//                          fully empties — ambient atmosphere, not a tap reward (Cartomancer's
//                          mana motes). Told apart from the shape above purely by whether the
//                          canvas already has lit pixels the moment it's detected installed.
//   ambient              — draws nothing and writes CSS custom properties on <html> instead,
//                          which theme.css consumes (Metalheart's cable-field parallax)
// All three owe the same core obligations: install on select, stop being wasteful when idle
// (tap-particle: expire; continuous-particle: honour reduced-motion; ambient: settle), tear down
// completely on switch-away, and survive being re-selected. See checkParticleModule /
// checkContinuousParticleModule / checkAmbientModule below.
//
// A control that should throw particles, and one that shouldn't (see TRIGGER_SELECTOR in each
// particle module's fx.ts). Both are common to every aesthetic.
const HOT_SELECTOR = '.btn-primary';
const COLD_SELECTOR = '#app input';
const FX_CANVAS = 'body > canvas[aria-hidden="true"]';

function serve() {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0]);
    const f = path.join(ROOT, rel === '/' ? 'index.html' : rel);
    if (!f.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
    fs.readFile(f, (e, b) => {
      if (e) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, { 'Content-Type': (MIME[path.extname(f)] || 'application/octet-stream') + '; charset=utf-8' });
      res.end(b);
    });
  });
  return server;
}

/** Count non-transparent pixels on the FX canvas — the honest "are particles drawn" check. */
async function litPixels(page) {
  return page.evaluate((sel) => {
    const c = document.querySelector(sel);
    if (!c) return -1;
    // Read through a copy: a WebGL canvas has no 2d context of its own.
    const copy = document.createElement('canvas');
    copy.width = c.width; copy.height = c.height;
    const g = copy.getContext('2d');
    if (!g) return -1;
    g.drawImage(c, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 8) n++;
    return n;
  }, FX_CANVAS);
}

async function tapCenter(page, selector) {
  const el = await page.$(selector);
  if (!el) throw new Error(`no element matching ${selector}`);
  const b = await el.boundingBox();
  if (!b) throw new Error(`${selector} has no box`);
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.up();
}

/** Inline custom properties currently set on <html>, sorted. An "ambient" FX module — one that
 *  drives CSS instead of drawing, like Metalheart's cable parallax — is observable exactly here,
 *  and its destroy() has to clear them again. Note applyAccentColor() always writes --accent
 *  inline, so every caller diffs against a baseline rather than expecting an empty list. */
async function inlineCustomProps(page) {
  return page.evaluate(() => {
    const s = document.documentElement.style;
    const out = [];
    for (let i = 0; i < s.length; i++) if (s[i].startsWith('--')) out.push(s[i]);
    return out.sort();
  });
}

/** The properties this module added on top of the baseline. */
async function ownProps(page, baseProps) {
  return (await inlineCustomProps(page)).filter(p => !baseProps.includes(p));
}

async function propValues(page, names) {
  return page.evaluate(ns => ns.map(n => document.documentElement.style.getPropertyValue(n)), names);
}

/** Polls until the properties stop changing, and returns their final values — or null if they
 *  never stop.
 *
 *  Budgeted in FRAMES, not milliseconds, because that's the unit these modules actually work in:
 *  they ease a fixed fraction per rAF tick (liminal EASE 0.075, stop at EPSILON 0.05) and stop
 *  after a fixed frame count — ~100 from a full-width nudge — no matter how fast those frames
 *  arrive. A wall-clock budget silently encodes an assumed frame rate instead, and that's what
 *  bit: 10s was ample at 60fps and far too little when the browser throttled to ~10fps under
 *  full-suite load, reporting a phantom runaway loop for a module that was converging normally.
 *  (Same mistake as a fixed sleep that happens to match a CSS transition — measure the thing in
 *  its own units.) The wall-clock ceiling is only a backstop so a genuinely endless loop can't
 *  hang the suite; the frame budget is the real limit, and the message says which one was hit.
 *
 *  Three consecutive identical samples, not two: a slow enough tail could produce two matching
 *  reads while still creeping, since the modules round to 2dp when they write. */
async function waitUntilSettled(page, names, maxFrames = 600, ceilingMs = 60000) {
  const started = Date.now();
  let prev = await propValues(page, names);
  let stable = 0, frames = 0;
  while (frames < maxFrames && Date.now() - started < ceilingMs) {
    await settle(page); frames += 2; // settle() awaits two requestAnimationFrames
    const now = await propValues(page, names);
    stable = names.every((_, i) => now[i] === prev[i]) ? stable + 1 : 0;
    prev = now;
    if (stable >= 2) return now;
  }
  console.log(`  (gave up after ${frames} frames / ${Date.now() - started}ms — ${frames >= maxFrames ? 'frame budget' : 'wall-clock ceiling'})`);
  return null;
}

/** Anything a user does that an ambient module might respond to. Scroll and pointer are what
 *  the modules actually listen to; keep this generic rather than per-module. */
async function nudge(page) {
  await page.mouse.move(30, 60);
  await page.mouse.move(360, 780);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
}

/** Runs in the page. Has an FX module installed anything yet — either its canvas, or a custom
 *  property that was not inline on <html> before it loaded? */
function fxInstalled([sel, base]) {
  if (document.querySelector(sel)) return true;
  const s = document.documentElement.style;
  for (let i = 0; i < s.length; i++) {
    if (s[i].startsWith('--') && base.indexOf(s[i]) === -1) return true;
  }
  return false;
}

/** The canvas-drawing shape (Draconic's embers): a hot control spawns particles, a cold one
 *  doesn't, they expire on their own, and destroy() takes the canvas and the listener with it.
 *  Assumes the aesthetic is already selected; leaves the app on 'cyberpunk'. */
async function checkParticleModule(page, key) {
  const canvasId = await page.evaluate(sel => document.querySelector(sel).id, FX_CANVAS);
  console.log(`particle module loaded, canvas #${canvasId}`);

  await page.evaluate(() => { switchTab('budget'); openBudgetIncidental('charge'); }); // FINANCIAL's inputs live behind ADD CHARGE since 2026-09-18
  await settle(page);

  // --- 3. A cold control draws nothing; a hot one draws particles. ---
  if (await litPixels(page) !== 0) throw new Error(`${key}: canvas should start empty`);
  await tapCenter(page, COLD_SELECTOR);
  await settle(page);
  const afterCold = await litPixels(page);
  console.log('lit pixels after tapping a cold control:', afterCold);
  if (afterCold !== 0) throw new Error(`${key}: particles spawned from a control that should not trigger them`);

  await tapCenter(page, HOT_SELECTOR);
  await settle(page);
  const afterHot = await litPixels(page);
  console.log('lit pixels after tapping a hot control:', afterHot);
  if (afterHot <= 0) throw new Error(`${key}: no particles spawned from a hot control`);

  // --- 4. The loop is demand-driven: particles die and the canvas clears itself. ---
  await page.waitForTimeout(2000);
  const afterSettle = await litPixels(page);
  console.log('lit pixels once the burst has burned out:', afterSettle);
  if (afterSettle !== 0) throw new Error(`${key}: particles never expired — the rAF loop may be running forever`);

  // --- 5. Switching away destroys it: canvas gone AND the listener released. ---
  await page.evaluate(() => setAesthetic('cyberpunk'));
  await settle(page);
  if (await page.$(FX_CANVAS)) throw new Error(`${key}: destroy() left the canvas behind`);
  await page.evaluate(() => { switchTab('budget'); openBudgetIncidental('charge'); }); // FINANCIAL's inputs live behind ADD CHARGE since 2026-09-18
  await settle(page);
  await tapCenter(page, HOT_SELECTOR); // must be inert now
  await settle(page);
  if (await page.$(FX_CANVAS)) {
    throw new Error(`${key}: a tap after destroy() re-created the canvas — the pointerdown listener survived`);
  }
  console.log('destroy(): canvas removed and listener released');
}

/** The CONTINUOUS canvas-drawing shape (Cartomancer's mana motes): already lit before any
 *  interaction and stays lit indefinitely — the opposite of Draconic's tap-then-expire embers.
 *  Detected generically by the caller (litPixels() > 0 right after fxInstalled(), before any
 *  tap) rather than by aesthetic name, same "detect the shape, don't name it" spirit as
 *  particle-vs-ambient. Verifies: draws immediately, keeps actually animating (not one static
 *  frame that happens to have pixels), honours prefers-reduced-motion (drawing nothing at all
 *  once it's set — checked via page.emulateMedia() on the same page, cheaper than a whole new
 *  browser context), and destroy() removes the canvas completely. There's no tap-based
 *  re-creation check like checkParticleModule()'s — this module never listens for pointerdown at
 *  all, so there's nothing for a stray tap after destroy() to accidentally revive.
 *  Assumes the aesthetic is already selected; leaves the app on 'cyberpunk'. */
async function checkContinuousParticleModule(page, key) {
  const canvasId = await page.evaluate(sel => document.querySelector(sel).id, FX_CANVAS);
  console.log(`continuous particle module loaded, canvas #${canvasId}`);

  // --- 3. It's already drawing before any interaction (the caller sampled this to route here). ---
  const initialLit = await litPixels(page);
  console.log('lit pixels immediately after load (no interaction yet):', initialLit);
  if (initialLit <= 0) throw new Error(`${key}: expected the canvas to already be drawing on load`);

  // --- 4. It's genuinely animating, not a single static frame that happens to have pixels. ---
  const frameA = await page.evaluate(sel => document.querySelector(sel).toDataURL(), FX_CANVAS);
  await page.waitForTimeout(1200);
  const frameB = await page.evaluate(sel => document.querySelector(sel).toDataURL(), FX_CANVAS);
  if (frameA === frameB) throw new Error(`${key}: canvas pixels never changed — the rAF loop may not be running`);
  console.log('canvas content changed between samples (actively animating)');

  // --- 5. Honours prefers-reduced-motion: re-selecting under it draws nothing at all. ---
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => setAesthetic('cyberpunk'));
  await settle(page);
  await page.evaluate(k => setAesthetic(k), key);
  await page.waitForFunction(sel => !!document.querySelector(sel), FX_CANVAS, { timeout: 5000 });
  await page.waitForTimeout(500);
  const reducedLit = await litPixels(page);
  console.log('lit pixels under prefers-reduced-motion:', reducedLit);
  if (reducedLit > 0) throw new Error(`${key}: drew particles even with prefers-reduced-motion set`);
  await page.emulateMedia({ reducedMotion: 'no-preference' }); // restore for the rest of the suite

  // --- 6. Switching away destroys it completely. ---
  await page.evaluate(() => setAesthetic('cyberpunk'));
  await settle(page);
  if (await page.$(FX_CANVAS)) throw new Error(`${key}: destroy() left the canvas behind`);
  console.log('destroy(): canvas removed');
}

/** The CSS-driving shape (Metalheart's cable parallax): init() writes custom properties on
 *  <html> instead of drawing, input moves them, the easing settles instead of drifting forever,
 *  and destroy() clears them and releases its listeners. Same five obligations as the particle
 *  modules, just observed through the properties rather than through pixels.
 *  Assumes the aesthetic is already selected; leaves the app on 'cyberpunk'. */
async function checkAmbientModule(page, key, baseProps) {
  const own = await ownProps(page, baseProps);
  if (!own.length) throw new Error(`${key}: fx module installed neither a canvas nor any property`);
  console.log(`ambient module loaded, writing ${own.join(' ')}`);

  await page.evaluate(() => { switchTab('budget'); openBudgetIncidental('charge'); }); // FINANCIAL's inputs live behind ADD CHARGE since 2026-09-18
  await settle(page);

  // --- 3 & 4. Input moves the values, and then the loop stops on its own. ---
  const before = await propValues(page, own);
  await nudge(page);
  const settled = await waitUntilSettled(page, own);
  if (!settled) {
    throw new Error(`${key}: values never stopped changing — the rAF loop may be running forever`);
  }
  console.log(`values: [${before.join(', ')}] -> [${settled.join(', ')}], settled`);
  if (own.every((_, i) => settled[i] === before[i])) {
    throw new Error(`${key}: ${own.join(' ')} never moved under scroll/pointer input`);
  }

  // --- 5. Switching away destroys it: properties cleared AND the listeners released. ---
  await page.evaluate(() => setAesthetic('cyberpunk'));
  await settle(page);
  const leftover = await ownProps(page, baseProps);
  if (leftover.length) throw new Error(`${key}: destroy() left ${leftover.join(' ')} on <html>`);
  await nudge(page);
  await settle(page);
  const revived = await ownProps(page, baseProps);
  if (revived.length) {
    throw new Error(`${key}: input after destroy() rewrote ${revived.join(' ')} — a listener survived`);
  }
  console.log('destroy(): properties cleared and listeners released');
}

(async () => {
  // --- 0. The committed fx.js matches what fx.ts compiles to. ---
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-fx-'));
  // Call tsc's JS entrypoint with node rather than the `npx`/`tsc` shim — the .cmd shims
  // aren't directly spawnable on Windows without a shell.
  //
  // Resolved the way `require('playwright')` above is: the repo's own node_modules first (the
  // version package-lock.json pins), else wherever Node finds it (NODE_PATH / a global install).
  // This used to hard-code ROOT/node_modules, so on a machine with TypeScript installed only
  // globally -- where `npm run typecheck` works fine -- this test died with MODULE_NOT_FOUND
  // before checking anything. The version is printed because a different major COULD emit
  // different JS; if the byte-compare below ever fails on a fresh checkout, compare this line
  // with package-lock.json before assuming an fx.js is really stale.
  let tscBin;
  try {
    tscBin = require.resolve('typescript/bin/tsc', { paths: [ROOT] });
  } catch (_) {
    try { tscBin = require.resolve('typescript/bin/tsc'); } catch (e) {
      throw new Error('TypeScript not found -- run `npm install` (it is a devDependency), or install it globally.');
    }
  }
  const tsVersion = require(path.join(path.dirname(tscBin), '..', 'package.json')).version;
  console.log(`compiling fx.ts with TypeScript ${tsVersion} (${tscBin})`);
  // --rootDir is pinned to the repo so the temp tree mirrors aesthetics/<key>/fx.js. Without
  // it tsc infers the common source root, which changes shape as soon as there's more than
  // one FX module.
  execFileSync(process.execPath,
    [tscBin, '-p', 'tsconfig.fx.json', '--outDir', tmp, '--rootDir', ROOT],
    { cwd: ROOT, stdio: 'pipe' });
  const stale = [];
  // Every .ts under aesthetics/: each theme's fx.ts, plus the code they share in shared/.
  const sources = fs.readdirSync(path.join(ROOT, 'aesthetics')).flatMap(d => {
    const at = path.join(ROOT, 'aesthetics', d);
    return fs.statSync(at).isDirectory() ? fs.readdirSync(at).filter(f => f.endsWith('.ts')).map(f => d + '/' + f) : [];
  });
  for (const rel of sources) {
    const dir = rel, out = rel.replace(/\.ts$/, '.js');
    const committed = path.join(ROOT, 'aesthetics', out);
    const fresh = path.join(tmp, 'aesthetics', out);
    if (!fs.existsSync(committed)) { stale.push(`${dir}: .js missing (run npm run build:fx)`); continue; }
    if (!fs.existsSync(fresh)) { stale.push(`${dir}: compiler produced no output`); continue; }
    if (fs.readFileSync(committed, 'utf8').replace(/\r\n/g, '\n') !==
        fs.readFileSync(fresh, 'utf8').replace(/\r\n/g, '\n')) {
      stale.push(`${dir}: committed .js is stale (run npm run build:fx)`);
    }
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  if (stale.length) throw new Error('FX build out of date:\n  ' + stale.join('\n  '));
  console.log('committed fx.js matches fx.ts for every aesthetic');

  const server = serve();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;

  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.route('**/*', route =>
    route.request().url().startsWith(origin) ? route.continue() : route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));

  await page.goto(origin + '/', { waitUntil: 'networkidle' });
  await settle(page);

  const fxKeys = await page.evaluate(() =>
    Object.entries(AESTHETICS).filter(([, v]) => v.fx).map(([k]) => k));
  console.log('aesthetics declaring fx:', fxKeys);
  if (!fxKeys.length) throw new Error('no aesthetic declares fx:true — nothing to cover');

  // --- 1. No FX module is installed under a plain aesthetic. ---
  await page.evaluate(() => setAesthetic('cyberpunk'));
  await settle(page);
  if (await page.$(FX_CANVAS)) throw new Error('an FX canvas is present under a non-fx aesthetic');
  console.log('non-fx aesthetic: no canvas (good)');

  // Baseline for the ambient check below: what is already inline on <html> with no FX module
  // running, PLUS the full-palette var names. applyAccentColor() always writes --accent, and a
  // MAIN COLOR aesthetic (one in FULL_PALETTE_AESTHETICS — e.g. Space Highway, which is also an
  // fx aesthetic) writes its whole palette inline on <html> synchronously on switch. Folding
  // those names in here means an ambient module's "own" properties come out as just its
  // parallax vars, whenever its lazy import happens to land, rather than the test racing the
  // palette write or mistaking it for the effect.
  const paletteVars = await page.evaluate(() =>
    (typeof TERMINAL_PALETTE_VARS !== 'undefined' ? TERMINAL_PALETTE_VARS : []));
  const baseProps = [...new Set((await inlineCustomProps(page)).concat(paletteVars))].sort();

  for (const key of fxKeys) {
    console.log(`\n--- ${key} ---`);

    // --- 2. Selecting the fx aesthetic loads and init()s the module. ---
    await page.evaluate(k => setAesthetic(k), key);
    await page.waitForFunction(fxInstalled, [FX_CANVAS, baseProps], { timeout: 5000 });

    if (await page.$(FX_CANVAS)) {
      // Which particle shape this is (tap-triggered vs. continuous, see
      // checkContinuousParticleModule() below) is told apart by whether it's ALREADY drawing.
      // This used to allow two animation frames for that first paint, which is not a reliable
      // budget under full-suite load: a continuous module that simply hadn't painted yet got
      // misread as the tap-triggered shape, and then failed on "canvas should start empty" —
      // a phantom failure about a module that was working perfectly. Give the paint a real frame
      // budget and let running out of it BE the answer: still dark after this many frames means
      // it genuinely waits for input.
      let startsLit = false;
      for (let f = 0; f < 60 && !startsLit; f += 2) {
        startsLit = (await litPixels(page)) > 0;
        if (!startsLit) await settle(page);   // two frames per iteration
      }
      if (startsLit) await checkContinuousParticleModule(page, key);
      else await checkParticleModule(page, key);
    } else {
      await checkAmbientModule(page, key, baseProps);
    }

    // --- 6. Re-selecting it works again (init/destroy are repeatable). ---
    await page.evaluate(k => setAesthetic(k), key);
    await page.waitForFunction(fxInstalled, [FX_CANVAS, baseProps], { timeout: 5000 });
    console.log('re-selecting re-installs cleanly');
    await page.evaluate(() => setAesthetic('cyberpunk'));
    await settle(page);
  }

  if (errors.length) throw new Error('Page errors:\n  ' + errors.join('\n  '));
  console.log('test_aesthetic_fx.js: PASS');
  await browser.close();
  server.close();
})().catch(e => { console.error(e); process.exit(1); });
