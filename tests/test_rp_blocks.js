// test_rp_blocks.js — RP blocks (src/app-rp-blocks.js).
//   1. The order of blocks, which comes next, and the pickers in Builder.
//   2. Weight goes up by itself: small steps add up, a typed weight takes over, a bad week holds, deload = week 1.
//   3. Starting a block: reps, suggested weights, supersets, and the saved workout never changing.
//      The adjust screen: +2 for muscles at MEV, down to MV, swaps for one block only, sets by rep range.
//   4. Metabolite, resensitization and active rest targets on the day.
const { chromium } = require('playwright');
const { settle, installPhaseShim, pinClock } = require('./helpers');
const path = require('path');
const APP_PATH = 'file://' + path.resolve(__dirname, '..', 'index.html');
const eq = (got, want, why) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${why}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
};
const shot = async (page, name) => { if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + name + '.png', fullPage: true }); };

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 360, height: 1500 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  await page.route('**/*', r => r.request().url().startsWith('file://') ? r.continue() : r.abort());
  await installPhaseShim(page);
  await pinClock(page);   // Monday 2026-06-15
  await page.goto(APP_PATH);
  await settle(page);
  await page.evaluate(() => {
    const mk = n => { const w = createWorkout('weights', 'Hypertrophy'); w.name = n; return w; };
    const ex = (name, muscle, sets, lo, hi, o) => Object.assign(blankRpExercise(), { name, muscle, sets, repMin: lo, repMax: hi }, o);
    window.A = mk('Push'); window.B = mk('Pull');
    A.exercises = [ex('Bench Press', 'Chest', 3, 8, 12), ex('Cable Fly', 'Chest', 3, 10, 15), ex('Back Squat', 'Quads', 3, 5, 8)];
    B.exercises = [ex('Barbell Row', 'Back', 3, 8, 12), ex('Incline DB Press', 'Chest', 2, 8, 12), ex('Pull-up', 'Back', 3, 6, 10, { resType: 'bodyweight' })];
    const it = w => ({ id: uid(), kind: 'workout', refId: w.id });
    STATE.workoutPrograms = [{ id: 'P', name: 'Push Pull', weeks: 6, createdAt: 1, rp: { goal: 'maintain', comeback: false }, days: [[it(A)], [], [], [it(B)], [], [it(A)], []].map((d, i) => i === 5 ? [] : d) }];
    window.run = (start, block, weeks, o) => { const r = { id: 'r' + STATE.programRuns.length, programId: 'P', startDate: start, weeks, deload: true, fresh: true, replacesPhase: false, orders: [], endedOn: null, closed: false, rp: Object.assign({ goal: 'maintain', comeback: false, pushes: 0, deloadFrom: null, start: {}, block }, o) }; STATE.programRuns.push(r); return r; };
    window.put = (w, d, sets, rp) => { const l = getLog(sessionCycleFor(w.id, d), w.id); l.date = d; l.deload = false; if (rp) l.rp = Object.assign({ done: true }, rp);
      Object.keys(sets).forEach(i => { l.entries[w.exercises[i].id] = { sets: Array.from({ length: 3 }, () => ({ weight: sets[i][0], reps: sets[i][1], rir: sets[i][2] })) }; }); return l; };
    // The weight shown for exercise i of workout w on a date, before anything is logged.
    window.lb = (w, i, d) => { const c = sessionCycleFor(w.id, d), had = STATE.logs[logKey(c, w.id)]; getLog(c, w.id).date = d; const v = rpExEffectiveWeightLb(w.id, w.exercises[i], c); if (!had) delete STATE.logs[logKey(c, w.id)]; return v; };
    window.saved = JSON.stringify([A.exercises, B.exercises].map(l => l.map(e => [e.sets, e.repMin, e.repMax])));
    openWorkoutProgram('P');
  });
  await settle(page);

  // ---- 1 ----
  eq(await page.locator('.rp-seq li').allInnerTexts().then(a => a.map(t => t.replace(/\s+/g, ' '))), ['Hypertrophy 1 6 weeks', 'Hypertrophy 2 6 weeks', 'Metabolite 5 weeks', 'Resensitization 4 weeks'], 'the usual order');
  await shot(page, 'builder');
  await page.getByLabel('Recovery block').selectOption('rest'); await settle(page);
  eq(await page.locator('.rp-seq li').last().innerText().then(t => t.replace(/\s+/g, ' ')), 'Active rest 1 week', 'active rest instead');
  await page.getByLabel('Recovery block').selectOption('resens'); await settle(page);
  eq(await page.evaluate(() => {
    const p = workoutProgramById('P'), at = (block, o) => rpNextBlock(p, block && Object.assign({ rp: { block: block === 'old' ? undefined : block } }, o));
    const out = [null, 'old', 'b1', 'b2', 'meta', 'resens', 'rest'].map(b => at(b)).concat(at('b1', { endedOn: '2026-01-01' }), at('rest', { endedOn: '2026-01-01' }));
    Object.assign(p.rp, { basics: 1, meta: false, recover: '' }); out.push(at('b1'), rpBlockName(p, 'b1')); Object.assign(p.rp, { basics: 2, meta: true, recover: 'resens' });
    return out;
  }), ['b1', 'b2', 'b2', 'meta', 'resens', 'b1', 'b1', 'b1', 'b1', 'b1', 'Hypertrophy'], 'what comes next; a block you stopped comes up again');

  await page.evaluate(() => editWorkout(A.id)); await settle(page);
  eq(await page.getByLabel('Reps', { exact: true }).evaluateAll(l => l.map(x => x.value)), ['custom', 'custom', 'custom'], 'your own ranges stay as Custom');
  await page.getByLabel('Reps', { exact: true }).first().selectOption('mid'); await settle(page);
  eq(await page.evaluate(() => [A.exercises[0].repMin, A.exercises[0].repMax]), [10, 20], 'a range from the dropdown');
  await shot(page, 'editor');
  await page.getByLabel('Reps', { exact: true }).first().selectOption('custom'); await settle(page);
  eq(await page.evaluate(() => { Object.assign(A.exercises[0], { repMin: 8, repMax: 12 }); const n = A.exercises.length; addRpEx(A.id); const x = A.exercises.pop(); reconcileExerciseOrder(A); VIEW.customReps = null; openWorkoutProgram('P'); return [n, x.repMin, x.repMax]; }), [3, 10, 20], 'new exercises start on one of the three'); await settle(page);

  // ---- 2 ----
  eq(await page.evaluate(() => {
    STATE.rounding = 2.5; run('2026-05-04', 'b1', 6); const wk = i => shiftDate('2026-05-04', i * 7), out = [];
    put(A, wk(0), { 0: [200, 10, 3], 1: [50, 12, 3] }); out.push([lb(A, 0, wk(0)), lb(A, 0, wk(1)), lb(A, 1, wk(1))]);
    put(A, wk(1), { 0: [205, 10, 3], 1: [50, 12, 3] }); out.push([lb(A, 0, wk(2)), lb(A, 1, wk(2))]);
    return out;
  }), [[null, 205, 50], [207.5, 52.5]], '2% a week from week 1, and steps too small to load add up');
  eq(await page.evaluate(() => {
    const wk = i => shiftDate('2026-05-04', i * 7), out = [];
    put(A, wk(2), { 0: [220, 10, 2], 1: [52.5, 12, 2] }); out.push(lb(A, 0, wk(3)));   // typed 220: 220 / 1.04 x 1.06
    out.push(lb(A, 0, wk(4)));   // a missed week isn't made up
    const c = sessionCycleFor(A.id, wk(3)); A.exercises[0].adjustments = [{ id: 'x', fromCycle: c, deltaLb: 10 }]; out.push(lb(A, 0, wk(3)));
    A.exercises[0].adjustments = [{ id: 'x', fromCycle: c, deltaLb: -10 }]; out.push(lb(A, 0, wk(3))); A.exercises[0].adjustments = [];
    put(A, wk(3), { 0: [225, 6, 1], 1: [52.5, 8, 1] }); out.push(lb(A, 0, wk(4)));   // couldn't match: no increase
    out.push([deloadDueFor(A, wk(5)), lb(A, 0, wk(5))]);
    return out;
  }), [225, 225, 230, 210, 225, [true, 212.5]], 'typed weight takes over; a bigger change wins, never both; a bad week holds; deload at week 1 weight');

  // ---- 3 ----
  await page.evaluate(() => { VIEW.runForm = null; ensureTab('train'); NAV.fitnessSubtab = 'workouts'; backToGrid(); });
  await settle(page);
  eq(await page.locator('.run-done').first().innerText().then(t => t.replace(/\s+/g, ' ')), 'Push Pull: Hypertrophy 1 is finished. Next is Hypertrophy 2. START NEXT BLOCK PICK ANOTHER DISMISS', 'finished');
  await page.getByRole('button', { name: 'START NEXT BLOCK' }).first().click(); await settle(page);
  eq(await page.evaluate(() => [VIEW.runForm.block, VIEW.runForm.weeks, document.querySelector('.run-wt input').placeholder]), ['b2', 6, '215'], '220 x 10 with 2 left is about 215 x 10 with 3 left; the bad last week is ignored');
  await page.getByLabel('Block', { exact: true }).selectOption('meta'); await settle(page);
  eq(await page.evaluate(() => [VIEW.runForm.weeks, VIEW.runForm.pairs[A.id] === A.exercises[1].id + '|' + A.exercises[0].id, VIEW.runForm.pairs[B.id]]), [5, true, undefined], 'fly into bench; nothing to pair on the other day');
  const heads = () => page.locator('.rp-setup > .rp-drop > span').allInnerTexts().then(a => a.map(t => t.replace(/\s+/g, ' ')));
  eq(await heads(), ['Chest 8 → 10 sets', 'Back 6 sets', 'Quads 3 sets'], '2 more for the muscle at MEV; the others, under it, are left alone');
  await page.locator('.rp-setup .rp-drop').first().click(); await settle(page);
  await page.getByLabel('One more set of Incline DB Press').click(); await settle(page);
  eq((await heads())[0], 'Chest 8 → 11 sets', 'yours to change');
  await page.getByLabel('One set fewer of Incline DB Press').click(); await settle(page);
  await page.getByLabel('Swap Incline DB Press').selectOption({ label: 'Pec Deck' }); await settle(page);
  eq(await page.getByLabel('Reps for Pec Deck').inputValue(), 'own', 'reps never change by themselves');
  const flags = () => page.locator('.rp-setup, .rp-mix').first().evaluate(() => [...document.querySelector('.rp-mix').querySelectorAll('.rp-mix-row')].map(r => { const f = r.querySelector('.rp-over-flag'); return [r.querySelector('b').textContent, f ? (f.classList.contains('far') ? 'red ' : 'orange ') + f.textContent : '']; }));
  eq(await flags(), [['29%', 'red ! 14% over'], ['71%', 'red ! 36% over'], ['0%', '']], 'over the metabolite guide of 15 / 35 / 50');
  for (const n of ['Pec Deck', 'Cable Fly']) { await page.getByLabel('Reps for ' + n).selectOption('light'); await settle(page); }
  await page.getByLabel('Reps for Bench Press').selectOption('mid'); await settle(page);
  eq(await flags(), [['29%', 'red ! 14% over'], ['33%', ''], ['38%', '']], 'better');
  await page.getByLabel('One more set of Cable Fly').click(); await page.getByLabel('One more set of Cable Fly').click(); await settle(page);
  eq((await flags())[0], ['26%', 'red ! 11% over'], 'just over ten');
  await page.getByLabel('One more set of Cable Fly').click(); await settle(page);
  eq((await flags())[0], ['25%', 'orange ! 10% over'], 'ten or less is orange');
  for (let i = 0; i < 3; i++) await page.getByLabel('One set fewer of Cable Fly').click();
  await settle(page);
  await shot(page, 'form-meta');
  const subs = await page.locator('.run-wt small').allInnerTexts();
  eq(subs.map(t => t.split(' · ')[1]), ['10–20 reps', '20–30 reps'], 'reps for the block');
  await page.getByRole('button', { name: 'START', exact: true }).click(); await settle(page);
  eq(await page.evaluate(() => { const r = latestRun('P'); return [r.rp.block, r.weeks, r.rp.pairs[A.id].length, runEnd(r), JSON.stringify([A.exercises, B.exercises].map(l => l.map(e => [e.sets, e.repMin, e.repMax]))) === saved, loadState().programRuns[1].rp.block]; }),
    ['meta', 5, 2, '2026-07-19', true, 'meta'], 'started; workout as you saved it');

  // ---- 4 ----
  eq(await page.evaluate(() => {
    const t = (w, i) => { const x = rpTargets(w, 0, { date: '2026-06-15' }, w.exercises[i]); return [x.repMin, x.repMax, x.rir]; };
    return [t(A, 0), t(A, 1), t(A, 2), t(B, 1), t(B, 2), ['2026-06-29', '2026-07-06'].map(d => rpWeek(latestRun('P'), d).rir), setVolX(A, A.exercises[0], '2026-06-15'), setVolX(A, A.exercises[0])];
  }), [[10, 20, 3], [20, 30, 3], [5, 8, 3], [20, 30, 3], [6, 10, 3], [2, 1], 0.5, 1], 'the ranges you picked; the rest keep their reps');

  // A swapped-in lift: its own log, a typed weight that carries on, and the old lift untouched.
  eq(await page.evaluate(() => {
    const id = B.exercises[1].id, d = i => shiftDate('2026-06-18', i * 7), out = [], open = date => { const c = sessionCycleFor(B.id, date), l = getLog(c, B.id); l.date = date; l.deload = undefined; ensureTab('train'); NAV.fitnessSubtab = 'workouts'; NAV.trainView = { mode: 'rpLog', workoutId: B.id, cardioId: null, date, cycle: c }; _doRender(); return l; };
    let l = open(d(0)); out.push([l.subs[id].name, l.subs[id].target, l.subs[id].lb, !!l.entries[id]]);
    l.subs[id].sets.forEach((s, i) => { updateSubSet(B.id, id, i, 'weight', '100'); updateSubSet(B.id, id, i, 'reps', '25'); updateSubSet(B.id, id, i, 'rir', '3'); });
    l.rp = { done: true }; l = open(d(1)); l.rp = { done: true }; VIEW.rpCheck = null; _doRender(); out.push([l.subs[id].lb, sessionStatus(B, d(0))]);
    undoExerciseSub(B.id, id); _doRender(); out.push([!!l.subs, B.exercises[1].name, rpPerf(B, findLogOn(B.id, d(0)).log, 1, 'Chest')]);
    backToGrid(); Object.keys(STATE.logs).filter(k => k.endsWith('_' + B.id)).forEach(k => delete STATE.logs[k]); return out;
  }), [['Pec Deck', 4, null, false], [102.5, 'partial'], [false, 'Incline DB Press', 'planned']], 'swap for the block, or the usual one for a day');
  await page.evaluate(() => { REST_TIMER && clearInterval(REST_TIMER.tickHandle); REST_TIMER = null; render(); }); await settle(page);
  await page.evaluate(() => { restTimerSettings().autoStart = true; NAV.fitnessSubtab = 'workouts'; openWorkoutLog(A.id); }); await settle(page);
  eq(await page.locator('.superset-label').innerText(), 'SUPERSET 1 · PRE-EXHAUST', 'together on the day');
  await shot(page, 'log-meta');
  eq(await page.evaluate(() => {
    const c = NAV.trainView.cycle, out = []; REST_TIMER = null;
    updateRpSet(A.id, A.exercises[1].id, 0, 'reps', '18'); out.push(REST_TIMER); updateRpSet(A.id, A.exercises[0].id, 0, 'reps', '12'); out.push(REST_TIMER.total);
    updateRpSet(A.id, A.exercises[2].id, 0, 'reps', '8'); out.push(REST_TIMER.total === restTimerSettings().defaultSeconds);
    const l = STATE.logs[logKey(c, A.id)]; out.push(l.entries[A.exercises[0].id].volX); clearInterval(REST_TIMER.tickHandle); REST_TIMER = null; backToGrid(); delete STATE.logs[logKey(c, A.id)]; return out;
  }), [null, 60, true, 0.5], 'no rest inside the pair, a minute after it, normal rest for the heavy lift');
  await settle(page);

  eq(await page.evaluate(() => {
    STATE.programRuns.pop(); STATE.programRuns[0].startDate = '2026-04-27';   /* so its deload is over */ const r = run('2026-06-08', 'resens', 4), p = workoutProgramById('P'), f = { block: 'resens', goal: 'maintain', weeks: 4 }; rpFreshBlock(p, f);
    ['0', '1'].forEach(i => { f.ex[A.exercises[i].id].reps = [5, 10]; }); window.hyp = rpFormVolume(p, f, e => f.ex[e.id].sets, true); f.ex[A.exercises[2].id].sets = 0; r.rp.ex = f.ex; put(A, '2026-06-08', { 0: [240, 6, 3] });
    const t = (w, i) => { const x = rpTargets(w, 0, { date: '2026-06-15' }, w.exercises[i]); return [x.sets, x.repMin, x.repMax]; };
    const say = (sore, log) => { const s = rpSuggest(r, A, { date: '2026-06-15' }, 'Chest', sore); return s.add; };
    const out = [hyp, t(A, 0).slice(1), t(A, 1).slice(1), t(A, 2)[0], rpOrder(A, '2026-06-15').length, lb(A, 0, '2026-06-15'), renderRpRunButtons(r, true).includes('PUSH'), say('none'), say('early')];
    f.ex[A.exercises[0].id].sets = 2; out.push(say('still')); put(A, '2026-06-08', { 0: [240, 6, 3] }, { perf: { Chest: 'missed' } }); out.push(say(null));
    out.push(rpSpread(A, '2026-06-15', 'Chest', -1)[A.exercises[0].id]); put(A, '2026-06-08', { 0: [240, 6, 3] }, { perf: {} }); return out;
  }), [{ Chest: 4, Quads: 3, Back: 6 }, [5, 10], [5, 10], 0, 2, 252.5, false, 0, 0, -1, -1, -1], 'down to MV, 5–10 reps, one left out, 5% a week; sets only go down when you aren’t recovering');
  await page.evaluate(() => { NAV.fitnessSubtab = 'workouts'; openWorkoutLog(A.id); }); await settle(page);
  eq([await page.getByText('In this block sets never go up').count(), await page.evaluate(() => { toggleRpOpen('Chest', true); return 1; })], [1, 1], 'check-in'); await settle(page);
  eq(await page.getByLabel('One more set of Bench Press').isDisabled(), true, 'no adding sets');
  await shot(page, 'check-resens');
  await page.evaluate(() => { const c = NAV.trainView.cycle; VIEW.rpCheck = null; backToGrid(); delete STATE.logs[logKey(c, A.id)]; }); await settle(page);

  // Active rest: one exercise a muscle a week, the rest of the calendar clears, and nothing counts as progress.
  eq(await page.evaluate(() => {
    STATE.programRuns.pop(); delete STATE.logs[logKey(sessionCycleFor(A.id, '2026-06-08'), A.id)];
    STATE.workoutPrograms[0].days[5] = [{ id: uid(), kind: 'workout', refId: A.id }];
    const r = run('2026-06-08', 'rest', 2), names = d => runEntriesOn(r, d).map(e => getWorkout(e.refId).name);
    const sets = w => w.exercises.map(e => rpTargets(w, 0, { date: '2026-06-15' }, e).sets);
    const out = [[0, 3, 5].map(i => names(shiftDate('2026-06-15', i))), sets(A), sets(B), runEnd(r), deloadDueFor(A, '2026-06-20'), deloadDueFor(A, '2026-06-22'), rpDeloadStyle(A, '2026-06-15').weightPct];
    STATE.workoutPrograms.push({ id: 'Z', name: 'Z', weeks: 8, createdAt: 2, days: [[{ id: uid(), kind: 'workout', refId: B.id }], [], [], [], [], [], []] });
    STATE.programRuns.push(Object.assign({}, r, { id: 'z', programId: 'Z', startDate: '2026-06-01', weeks: 8, rp: null })); out.push(runEnd(runById('z')));
    STATE.programRuns.pop(); STATE.workoutPrograms.pop();
    return out;
  }), [[['Push'], ['Pull'], []], [2, 0, 2], [2, 0, 0], '2026-06-21', true, false, 50, '2026-08-16'], 'active rest; another program waits two weeks, on top of one for the first run\'s deload');
  await page.evaluate(() => { NAV.fitnessSubtab = 'workouts'; openWorkoutLog(A.id); }); await settle(page);
  eq(await page.getByText('Left out this week: Cable Fly.').count(), 1, 'says what was left out');
  eq(await page.getByRole('button', { name: 'FULL VOLUME' }).count(), 0, 'no levers');
  await shot(page, 'log-rest');
  eq(await page.evaluate(() => { updateRpSet(A.id, A.exercises[0].id, 0, 'reps', '8'); return STATE.logs[logKey(NAV.trainView.cycle, A.id)].deload; }), true, 'logged as a deload');
  await page.evaluate(() => { backToGrid(); }); await settle(page);
  await page.getByRole('button', { name: 'END ACTIVE REST' }).click(); await settle(page);
  await page.evaluate(() => confirmYes()); await settle(page);
  eq(await page.evaluate(() => { const r = latestRun('P'); return [runEnd(r), deloadDueFor(A, '2026-06-15'), rpNextBlock(workoutProgramById('P'), r)]; }), ['2026-06-14', false, 'b1'], 'ended, and back to the start of the cycle');
  await page.getByRole('button', { name: 'START NEXT BLOCK' }).first().click(); await settle(page);
  eq(await page.getByText('good time to swap some exercises').count(), 1, 'new cycle');
  await shot(page, 'form-next');
  await page.getByLabel('Block', { exact: true }).selectOption('resens'); await settle(page);
  await page.locator('.rp-setup .rp-drop').first().click(); await settle(page);
  await shot(page, 'form-resens');
  eq(await page.evaluate(() => [isCompoundEx({ name: 'Cable Pallof Press' }), isCompoundEx({ name: 'My Thing', kind: 'compound' }), isCompoundEx({ name: 'Barbell Bench Press' })]), [false, true, true], 'compound or isolation');

  if (errors.length) throw new Error(errors.join('\n'));
  console.log('test_rp_blocks.js: PASS');
  await browser.close();
})().catch(e => { console.error('test_rp_blocks.js: FAIL\n' + e.message); process.exit(1); });
