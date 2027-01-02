// test_531_between.js — accessories between main sets (src/app-531-pairs.js), with the Prep and Fat Loss leader.
//   1. The template: 2 leaders with accessories between sets, 7 x 5 in the second, an anchor or none.
//   2. The log: one accessory per gap (warm-ups too), order, prefilled loads, and it all logs to the movement itself.
//   3. Rest starts after the accessory, not the main set. The 45-minute clock.
//   4. Subs, after-lifting movements, leftovers, and a light week.
//   5. A training max that holds for a block. Circuits: a workout with no main lift.
const { chromium } = require('playwright');
const { settle, installPhaseShim, pinClock } = require('./helpers');
const path = require('path');
const eq = (got, want, why) => { if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${why}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`); };
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 390, height: 1300 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  await page.route('**/*', r => r.request().url().startsWith('file://') ? r.continue() : r.abort());
  await installPhaseShim(page);
  await pinClock(page);   // Monday 2026-06-15
  await page.goto('file://' + path.resolve(__dirname, '..', 'index.html'));
  await settle(page);
  const shot = async n => { if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + n + '.png', fullPage: true }); };
  const field = n => page.locator('.field').filter({ has: page.locator('.lbl').getByText(n, { exact: true }) }).locator('select').first();
  const click = async n => { await page.getByRole('button', { name: n, exact: true }).first().click(); await settle(page); };

  // ---- 1 ----
  await page.evaluate(() => openWorkoutProgram(null)); await settle(page);
  await click('+ NEW'); await click('5/3/1');
  await field('Leader').selectOption('prep'); await settle(page);
  await field('Anchor cycles').selectOption('0'); await settle(page);
  eq(await field('Anchor').count(), 0, 'no anchor to pick');
  await click('CREATE');
  eq(await page.evaluate(() => { const p = STATE.workoutPrograms[0]; window.W = wpWorkouts(p)[0]; const pl = plan531(mains531(W)[0].plan531);
    return [p.name, p.weeks, pl.type, pl.blocks.leader.between, weeks531(pl).map(x => x.slot + (x.wk || x.kind)), slots531(W)]; }),
    ['Prep and Fat Loss', 7, 'la-2-0', 'list', ['L1B', 'L1A', 'L1C', 'L2B', 'L2A', 'L2C', 'L2light'], ['L1', 'L2']], 'six weeks of 3/5/1, then light');

  // ---- 2 ----
  await page.evaluate(() => {
    Object.assign(ensureTm531('bb-back-squat'), { weightLb: 300, reps: 1, pct: 85 });
    window.add = (w, cat, lift, sets, lo, hi, slot) => { add531Assist(w.id, cat, slot); const ex = w.exercises[w.exercises.length - 1], l = liftById(lift);
      Object.assign(ex, { liftId: lift, name: l.name, muscle: l.muscle, resType: l.res || 'weight', sets, repMin: lo, repMax: hi || lo }); return ex; };
    window.A = add(W, 'push', 'dip-chest', 6, 10); window.C = add(W, 'pull', 'db-row', 5, 10);
    editWorkout(W.id);
  }); await settle(page);
  eq(await page.getByText('11 gaps').count(), 1, '3 warm-ups + 3 main + 5 extra'); await shot('bt1');
  await page.evaluate(() => { NAV.fitnessSubtab = 'workouts'; openWorkoutLog(W.id); }); await settle(page); await shot('bt2');
  const names = () => page.locator('.pair-name-531').allInnerTexts();
  eq(await names(), [1, 2, 3, 4, 5, 6].map(n => `Chest Dip ${n} of 6`).concat([1, 2, 3, 4, 5].map(n => `Dumbbell Row ${n} of 5`)), 'one at a time');
  await page.evaluate(() => { mains531(W)[0].plan531.blocks.leader.between = 'turns'; render(); }); await settle(page);
  eq((await names()).slice(0, 4), ['Chest Dip 1 of 6', 'Dumbbell Row 1 of 5', 'Chest Dip 2 of 6', 'Dumbbell Row 2 of 5'], 'taking turns');
  const box = (n, i, what) => page.getByLabel(`${what}, ${n}, set ${i}`, { exact: true });
  await box('Chest Dip', 1, 'Added weight').fill('+25'); await box('Chest Dip', 1, 'Added weight').blur(); await settle(page);
  await page.getByRole('button', { name: 'Log Chest Dip, set 1 as written' }).click(); await settle(page);
  eq(await box('Chest Dip', 2, 'Added weight').inputValue(), '+25', 'the next set shows the last one\'s added weight');
  await page.getByRole('button', { name: 'Log Chest Dip, set 2 as written' }).click(); await settle(page);
  await box('Dumbbell Row', 1, 'Weight').fill('60'); await box('Dumbbell Row', 1, 'Weight').blur(); await settle(page);
  await box('Dumbbell Row', 1, 'Reps').fill('12'); await box('Dumbbell Row', 1, 'Reps').blur(); await settle(page);
  eq(await page.evaluate(() => { const e = getRpLog(1, W.id).entries; return [e[A.id].sets.slice(0, 2).map(s => s.weight + 'x' + s.reps), e[C.id].sets[0].weight, e[C.id].sets[0].reps, liftSetHistory('db-row', null).length]; }),
    [['+25x10', '+25x10'], 60, 12, 1], 'logged on the movements themselves');

  // ---- 3 ----
  eq(await page.evaluate(() => {
    const M = mains531(W)[0], rest = []; STATE.restTimer = Object.assign(restTimerSettings(), { autoStart: true });
    const real = startRestTimer; window.startRestTimer = () => rest.push(1);
    hit531Set(W.id, M.id, 0, 5); rest.push('|');           // its accessory (row 2) is still to do
    updatePair531(W.id, C.id, 1, 'reps', 10); rest.push('|');
    window.startRestTimer = real; return rest.join('');
  }), '|1|', 'rest waits for the accessory');
  await page.evaluate(() => { const l = getRpLog(1, W.id); l.clock531.from = l.clock531.to - 41 * 60000; render(); }); await settle(page);
  eq(await page.getByText('41 min', { exact: true }).count(), 1, 'the clock');

  // ---- 4 ----
  await page.evaluate(() => { backToGrid(); delete STATE.logs[logKey(1, W.id)]; C.solo = true; openWorkoutLog(W.id); }); await settle(page);
  eq([(await names()).length, await page.getByText('AFTER LIFTING', { exact: true }).count(), await page.locator('.assist-move-531').count()], [6, 1, 2], 'an after-lifting movement leaves the gaps');
  await page.evaluate(() => { delete C.solo; A.sets = 9; backToGrid(); delete STATE.logs[logKey(1, W.id)]; openWorkoutLog(W.id); }); await settle(page);
  eq([(await names()).length, await page.getByText('STILL TO DO').count()], [14, 1], 'more sets than gaps');
  await page.evaluate(() => { applyExerciseSub('sub:' + W.id + ':' + C.id, 'chin-up'); }); await settle(page);
  eq((await names())[1], 'Chin-Up 1 of 5', 'a sub takes its place');
  await page.evaluate(() => updatePair531(W.id, C.id, 0, 'reps', 8)); await settle(page);
  eq(await page.evaluate(() => getRpLog(1, W.id).subs[C.id].sets[0].reps), 8, 'and logs to the sub'); await shot('bt3');
  // Second cycle: 7 extra sets, so two more accessory sets. Light week: half.
  eq(await page.evaluate(() => { backToGrid(); delete STATE.logs[logKey(1, W.id)]; A.sets = 6; const M = mains531(W)[0], at = pos => { M.plan531.jump = { cycle: 1, pos }; delete STATE.logs[logKey(1, W.id)]; const l = { date: todayStr(), entries: {} }, p = pairPlan531(W, 1, l); return [p.gaps, p.seq.length]; };
    const out = [at(3), at(6)]; M.plan531.jump = null; return out; }), [[13, 13], [7, 6]], 'cycle 2 and the light week');

  // ---- 5 ----
  eq(await page.evaluate(() => {
    const M = mains531(W)[0], done = () => { const l = getRpLog(1, W.id); l.date = '2026-06-15'; const s = session531(W, M, 1); l.entries[M.id] = { pos531: 2, plan531: M.plan531, sets: s.main.map(x => ({ k: 'm', weight: x.lb, reps: 5 })) }; return suggest531(W, M, 1).deltaLb; };
    M.plan531.jump = { cycle: 1, pos: 2 }; const normal = done(); M.plan531.blocks.leader.hold = true; const held = done() === undefined; delete STATE.logs[logKey(1, W.id)]; return [normal, held];
  }), [10, true], 'a held training max offers no raise');
  await page.evaluate(() => { const c = createWorkout('weights', '5/3/1'); c.exercises = []; c.circuit = true; c.name = 'Circuit'; window.K = c; add(c, 'push', 'push-up', 2, 10); add(c, 'pull', 'chin-up', 2, 5); openWorkoutLog(c.id); }); await settle(page);
  eq([await names(), await page.getByText(/^ROUND \d$/).count()], [['Push-Up 1 of 2', 'Chin-Up 1 of 2', 'Push-Up 2 of 2', 'Chin-Up 2 of 2'], 2], 'a circuit goes round'); await shot('bt4');
  eq(await page.evaluate(() => { K.exercises.forEach(ex => [0, 1].forEach(i => updatePair531(K.id, ex.id, i, 'reps', 5))); return rpWorkoutCompletion(1, K); }), 'done', 'circuit done');
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('ALL PASSED');
  await browser.close();
})().catch(e => { console.error('FAILED:', e.message); process.exit(1); });
