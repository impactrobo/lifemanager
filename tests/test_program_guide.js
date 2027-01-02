// test_program_guide.js — HOW THIS WORKS, similar-lift swaps, leader and anchor descriptions, and 5/3/1 accessory slots
// that only take their own muscles (src/app-program-guide.js).
const { chromium } = require('playwright');
const { settle, installPhaseShim, pinClock } = require('./helpers');
const path = require('path');
const eq = (got, want, why) => { if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${why}:\nexpected ${JSON.stringify(want)}\n     got ${JSON.stringify(got)}`); };
const has = (t, want, why) => want.forEach(w => { if (!t.includes(w)) throw new Error(`${why}: missing "${w}" in\n${t}`); });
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
  const click = async n => { await page.getByRole('button', { name: n, exact: true }).first().click(); await settle(page); };
  const programs = async () => { await page.evaluate(() => openWorkoutProgram(null)); await settle(page); };
  const last = () => page.evaluate(() => { window.P = STATE.workoutPrograms[STATE.workoutPrograms.length - 1]; window.WS = wpWorkouts(P).filter(w => w.type === 'weights'); return P.tpl || null; });
  const edit = async i => { await page.evaluate(i => editWorkout(WS[i].id), i); await settle(page); };
  const guide = page.locator('details.guide');

  // ---- Every lift in the swap lists is real; every slot muscle is a real muscle ----
  eq(await page.evaluate(() => SIMILAR_LIFTS.flatMap(f => f.main.concat(f.more)).filter(id => !liftById(id)).concat(Object.values(ASSIST_531).flatMap(a => a.muscles).filter(m => !MUSCLE_GROUPS.includes(m)))), [], 'ids and muscles exist');
  eq(await page.evaluate(() => Object.keys(ANCHORS_531).filter(k => !ANCHORS_531[k].note).concat(Object.keys(GZ).filter(k => !GUIDE_GZ[k]))), [], 'every anchor and GZCL program is described');

  // ---- Leader and Anchor descriptions in the template form ----
  await programs(); await click('+ NEW'); await click('5/3/1');
  const about = page.locator('.about-531');
  eq(await about.count(), 2, 'one for the leader, one for the anchor');
  has(await about.nth(0).innerText(), ['5s Pro', 'Boring But Big: 5 × 10 at 50% of your training max', '25–50 reps each of push and pull; up to 50 reps of single-leg or core'], 'BBB leader');
  has(await about.nth(1).innerText(), ['PR set', 'First Set Last: 5 × 5', '50–100 reps each of push, pull and single-leg or core', 'Jokers'].slice(0, 3), 'anchor');
  await shot('tpl');
  for (const k of await page.evaluate(() => Object.keys(TEMPLATES_531).concat(Object.keys(PROGRAMS_531)))) {
    await page.evaluate(k => setTemplate531('key', k), k); await settle(page);
    const t = (await about.allInnerTexts()).join('\n'), n = await page.evaluate(k => { const P = PROGRAMS_531[k]; return P ? (templateAnchors531(VIEW.tpl531) ? 2 : 1) : templateAnchors531(VIEW.tpl531) ? 2 : 1; }, k);
    eq([k, await about.count(), /undefined|null|NaN|\[object/.test(t)], [k, n, false], 'described');
    if (k === 'sc') { has(t, ['Squat', 'Push-Up (10-minute test)', 'you pick 25–50 reps pull'], 'full program'); await shot('tpl-sc'); }
  }

  // ---- 5/3/1: the guide, closed, and it stays open across a redraw ----
  await page.evaluate(() => setTemplate531('key', 'bbb')); await settle(page); await click('CREATE');
  eq(await last(), 'bbb', 'remembers its template');
  eq(await guide.evaluateAll(l => l.map(d => d.open)), [false], 'closed to start');
  await guide.locator('summary').click(); await page.evaluate(() => render()); await settle(page);
  eq(await guide.evaluate(d => d.open), true, 'stays open when the page redraws');
  has(await guide.innerText(), ['Size, and the most soreness', '2 leader cycles, then a light week, 1 anchor cycle', 'PUSH', 'chest, triceps, front and side delts'], 'program guide');
  await shot('guide-531');
  await edit(1);   // Bench
  await guide.locator('summary').click();
  has(await guide.innerText(), ['5s Pro, then Boring But Big', 'PR set, then First Set Last', 'Pick 1 or 2 movements'], 'workout guide');
  await shot('edit-531');
  // Swap the main lift from the list. What you logged stays Bench.
  await page.evaluate(() => { const w = WS[1], ex = w.exercises[0], l = getRpLog(1, w.id); l.date = '2026-06-08'; l.entries = { [ex.id]: { pos531: 0, sets: [{ k: 'm', weight: 200, reps: 3 }] } }; ensureTm531('bb-bench').weightLb = 250; ensureTm531('bb-incline-bench').weightLb = 200; });
  const miss = id => page.evaluate(id => misses531(id).length, id);
  eq([await miss('bb-bench'), await miss('bb-incline-bench')], [1, 0], 'a miss on bench');
  const swap = page.getByLabel('Swap for something similar').first();
  eq(await swap.locator('option').allInnerTexts(), ['Keep Barbell Bench Press', 'Incline Barbell Bench Press', 'Close-Grip Barbell Bench Press', 'Decline Barbell Bench Press', 'Legs-Up Bench Press', 'Sling Shot Bench Press'], 'barbell presses for a main lift');
  await swap.selectOption('bb-incline-bench'); await settle(page);
  eq(await page.evaluate(() => [WS[1].exercises[0].name, liftSetHistory('bb-bench').length, liftSetHistory('bb-incline-bench').length]), ['Incline Barbell Bench Press', 1, 0], 'history stays with the lift it was done on');
  eq(await miss('bb-incline-bench'), 0, 'and so do its misses');
  eq(await page.evaluate(() => [!!tmLock531('bb-incline-bench'), (() => { const ex = WS[1].exercises[0]; onPickLift(`ex:${WS[1].id}:${ex.id}`, 'bb-bench'); const on = !!tmLock531('bb-bench'); onPickLift(`ex:${WS[1].id}:${ex.id}`, 'bb-incline-bench'); return on; })()]), [false, true], 'a lift swapped in mid-cycle can still be given a training max');

  // ---- Accessory slots only take their own muscles ----
  await page.evaluate(() => { add531Assist(WS[1].id, 'push', 'L1'); add531Assist(WS[1].id, 'pull', 'L1'); add531Assist(WS[1].id, 'core', 'L1'); }); await settle(page);
  const field = c => page.locator('#' + 'exs_ex_' ).or(page.locator(`[id="${c}"]`));
  const ids = await page.evaluate(() => WS[1].exercises.filter(e => e.assist).map(e => exSearchId(`ex:${WS[1].id}:${e.id}`)));
  const list = async (i, q) => { const f = field(ids[i]); await f.click(); if (q !== undefined) await f.fill(q); await settle(page); return page.locator(`[id="${ids[i]}_r"]`); };
  const tags = async r => [...new Set(await r.locator('.ex-search-hit i').allInnerTexts())];
  eq(await tags(await list(0)), ['Chest', 'Triceps', 'F Delts', 'S Delts'], 'push offers its muscles');
  await shot('push-list');
  eq(await tags(await list(1)), ['Back', 'Biceps', 'R Delts', 'S Delts', 'Traps', 'Forearms'], 'pull');
  eq(await tags(await list(2)), ['Quads', 'Hams', 'Glutes', 'Calves', 'Abs'], 'single-leg and core');
  eq(await (await list(0, 'curl')).locator('.ex-search-hit').count(), 0, 'no curls in push');
  has(await (await list(0, 'barbell curl')).innerText(), ['Barbell Curl is a Biceps exercise, so it goes under PULL.'], 'says where it goes');
  await page.keyboard.press('Enter'); await settle(page);
  eq(await page.evaluate(() => WS[1].exercises.find(e => e.assist === 'push').name), '', 'Enter does not force it in');
  const r = await list(0, 'Landmine press'); await r.getByRole('button', { name: 'F Delts' }).click(); await settle(page);
  eq(await page.evaluate(() => { const e = WS[1].exercises.find(e => e.assist === 'push'); return [e.name, e.muscle]; }), ['Landmine press', 'F Delts'], 'a new exercise picks one of the slot’s muscles');
  eq(await page.evaluate(() => { const e = WS[1].exercises.find(e => e.assist === 'push'); return exerciseSearchMatches('curl', `sub:${WS[1].id}:${e.id}`).length; }), 0, 'the same when subbing for a day');
  eq(await page.evaluate(() => exerciseSearchMatches('curl', `ex:${WS[1].id}:${WS[1].exercises[0].id}`).length > 0), true, 'other fields still find everything');

  // ---- GZCL ----
  await programs(); await click('+ NEW'); await click('GZCL'); await click('CREATE'); await last();
  eq(await guide.evaluateAll(l => l.map(d => d.open)), [false], 'closed');
  await guide.locator('summary').click();
  has(await guide.innerText(), ['12 weeks', 'At least 3 per workout', 'A lift you swap in uses its own max'], 'GZCL guide');
  await edit(0); await guide.locator('summary').click();
  const t3 = page.locator('.note-531', { hasText: 'picked.' });
  has(await t3.innerText(), ['0 of 3 picked'], 'T3 count');
  await page.evaluate(() => onPickLift(`ex:${WS[0].id}:${WS[0].exercises[3].id}`, 'bb-curl')); await settle(page);
  has(await t3.innerText(), ['1 of 3 picked'], 'counts up');
  await shot('edit-gz');
  eq(await page.getByLabel('Swap for something similar').count(), 3, 'T1, T2A and T2B can be swapped; T3 is searched');
  eq(await page.getByLabel('Swap for something similar').nth(2).locator('option').nth(1).innerText(), 'Barbell Row', 'rows for a row');
  // + / - per tier, within what each program suggests.
  const tiers = () => page.evaluate(() => WS[0].exercises.map(e => e.gz.tier).join());
  const btn = (n, t) => page.getByRole('button', { name: `${n} (${t})` });
  const add = '+ ADD EXERCISE', del = '− REMOVE LAST EXERCISE';
  eq(await page.locator('.panel > .subtle-label').allInnerTexts(), ['TIER 1 (STRENGTH)', 'TIER 2 (SUPPORT)', 'TIER 3 (ACCESSORY)'], 'laid out like P-Zero');
  eq([await btn(del, 'T2').count(), await btn(del, 'T3').count()], [0, 0], 'Jacked & Tan starts at its fewest: 2 T2s, 3 T3s');
  await btn(add, 'T2').click(); await settle(page); await btn(add, 'T3').click(); await settle(page);
  eq([await tiers(), await btn(add, 'T2').count(), await btn(add, 'T3').count()], ['T1,T2A,T2B,T2C,T3,T3,T3,T3', 0, 0], 'T2C goes after T2B; the workout is full');
  await shot('edit-gz-full');
  // Order and supersets, as in P-Zero. A new T2 lands with the other T2s.
  const chips = () => page.locator('.order-line').evaluateAll(l => l.map(x => [...x.querySelectorAll('.chip-tier')].map(c => c.textContent).join('+')));
  await page.evaluate(() => onPickLift(`ex:${WS[0].id}:${WS[0].exercises[3].id}`, 'lat-pulldown')); await settle(page);
  eq(await chips(), ['T1', 'T2A', 'T2B', 'T2C', 'T3A'], 'order list');
  await page.evaluate(() => commitMergeAfter(WS[0].id, WS[0].exercises[4].id, WS[0].exercises[2].id)); await settle(page);
  eq(await chips(), ['T1', 'T2A', 'T2C', 'T2B+T3A'], 'a superset, lowest tier first');
  const log = async week => { await page.evaluate(week => { const w = WS[0]; for (let c = 1; c < week; c++) { const l = getRpLog(c, w.id); l.date = shiftDate('2026-01-05', c * 7); l.entries = { [w.exercises[0].id]: { sets: [{ weight: 100, reps: 5 }] } }; } NAV.fitnessSubtab = 'workouts'; openWorkoutLog(w.id); }, week); await settle(page); return [await page.locator('.superset-group .tname').allInnerTexts(), await page.locator('.tier-block .tname').count()]; };
  eq(await log(1), [['Chest-Supported Dumbbell Row', 'Barbell Curl'], 5], 'together in the log');
  await shot('gz-superset');
  await page.evaluate(() => backToGrid());
  eq(await log(6), [[], 2], 'week 6 has no T2s, so the curl stands alone');
  await page.evaluate(() => { backToGrid(); WS.forEach(w => logsForWorkout(w.id).forEach(s => delete STATE.logs[logKey(s.cycle, w.id)])); }); await edit(0);
  await btn(del, 'T2').click(); await settle(page); await btn(del, 'T3').click(); await settle(page);
  eq(await tiers(), 'T1,T2A,T2B,T3,T3,T3', 'and back');
  eq(await page.evaluate(() => Object.keys(PROGRAMS_GZ).flatMap(k => PROGRAMS_GZ[k].days.filter(d => { const n = d[2].filter(l => l[1] === 'T3').length + d[3], c = GZ_COUNTS[k].T3; return n < c[0] || n > c[1]; }).map(d => k + d[0]))), [], 'every program starts within its range');
  await programs(); await click('+ NEW'); await click('GZCL'); await page.evaluate(() => setTemplateGz('rip')); await settle(page); await click('CREATE'); await last(); await edit(0);
  eq([await btn(add, 'T2').count(), await btn(del, 'T2').count()], [0, 0], 'The Rippler has one T2');
  await btn(add, 'T3').click(); await settle(page); eq(await btn(add, 'T3').count(), 0, 'three T3s at most');
  await btn(del, 'T3').click(); await settle(page); await btn(del, 'T3').click(); await settle(page);
  eq([await tiers(), await btn(del, 'T3').count()], ['T1,T2,T3', 0], 'one at least');
  // GZCLP: a swapped lift starts from scratch, and going back picks up where it was.
  await programs(); await click('+ NEW'); await click('GZCL'); await page.evaluate(() => setTemplateGz('lp')); await settle(page); await click('CREATE'); await last();
  eq(await page.evaluate(() => { const w = WS[0], ex = w.exercises[0], l = getRpLog(1, w.id); l.date = '2026-06-08'; l.entries = { [ex.id]: { sets: [3, 3, 3, 3, 2].map(r => ({ weight: 200, reps: r })) } };
    const at = () => { const s = gzclpNext(w, ex, 2); return [s.lb, s.stage]; }, a = at(); onPickLift(`ex:${w.id}:${ex.id}`, 'bb-front-squat'); const b = at(); onPickLift(`ex:${w.id}:${ex.id}`, 'bb-back-squat'); return [a, b, at()]; }), [[200, 1], [null, 0], [200, 1]], 'the old weight never carries to a new lift');
  // Anything else has no guide.
  await programs(); await page.evaluate(() => createWorkoutProgram()); await settle(page);
  eq(await guide.count(), 0, 'not on your own programs');
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('ALL PASSED');
  await browser.close();
})().catch(e => { console.error(e.message); process.exit(1); });
