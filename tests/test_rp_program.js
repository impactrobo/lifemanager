// test_rp_program.js — RP programs (src/app-rp-program.js).
//   1. Builder: type, goal landmarks, a tip per muscle; another goal moves starting sets for that run only.
//   2. RIR by week, pushed weeks, comeback, a RIR set by hand, deload style, early deload, a shared deload.
//   3. CHECK-IN: when it shows, soreness -> sets, where they go, the limits, saving, carrying, clearing.
//   4. Ratings from the sets; a light session after "couldn't match"; off days; GZCL untouched.
//   5. Learning a limit: offered after two runs, never applied by itself.
const { chromium } = require('playwright');
const { settle, installPhaseShim, pinClock } = require('./helpers');
const path = require('path');
const APP_PATH = 'file://' + path.resolve(__dirname, '..', 'index.html');
const eq = (got, want, why) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${why}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
};

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 360, height: 2200 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  await page.route('**/*', r => r.request().url().startsWith('file://') ? r.continue() : r.abort());
  await installPhaseShim(page);
  await pinClock(page);   // Monday 2026-06-15
  await page.goto(APP_PATH);
  await settle(page);
  await page.evaluate(() => {
    const mk = (s, n) => { const w = createWorkout('weights', s); w.name = n; return w; };
    const ex = (name, muscle, sets) => Object.assign(blankRpExercise(), { name, muscle, sets });
    window.A = mk('Hypertrophy', 'A'); window.B = mk('Hypertrophy', 'B'); window.G = mk('P-Zero (GZCL)', 'G');
    A.exercises = [ex('Row', 'Back', 4), ex('Pulldown', 'Back', 3), ex('Press', 'Chest', 3)];
    B.exercises = [ex('Chin-up', 'Back', 5), ex('Fly', 'Chest', 4)];
    const it = w => ({ id: uid(), kind: 'workout', refId: w.id });
    STATE.workoutPrograms = [{ id: 'P', name: 'P', weeks: null, createdAt: 1, days: [[it(A)], [], [], [it(B)], [], [], []] }];
    window.run = (start, o) => { const r = { id: 'r' + STATE.programRuns.length, programId: 'P', startDate: start, weeks: 8, deload: true, fresh: true, replacesPhase: false, orders: [], endedOn: null, closed: false, rp: Object.assign({ goal: 'cut', comeback: false, pushes: 0, deloadFrom: null, start: {} }, o) }; STATE.programRuns.push(r); return r; };
    // sets: { exerciseIndex: [[weight, reps, rir], ...] }
    window.put = (w, d, sets, rp) => { const l = getLog(sessionCycleFor(w.id, d), w.id); l.date = d; l.deload = false; if (rp) l.rp = Object.assign({ done: true }, rp);
      Object.keys(sets).forEach(i => { l.entries[w.exercises[i].id] = { sets: sets[i].map(s => ({ weight: s[0], reps: s[1], rir: s[2] })) }; }); return l; };
    window.sets = (w, d) => w.exercises.map(e => rpTargets(w, 0, { date: d }, e).sets);
    window.rir = (r, d) => rpWeek(r, d).rir;
    openWorkoutProgram('P');
  });
  await settle(page);

  // ---- 1 ----
  await page.getByLabel('Type').selectOption('rp'); await settle(page);
  await page.getByLabel('Built for').selectOption('cut'); await settle(page);
  eq(await page.evaluate(() => [workoutProgramById('P').weeks, workoutProgramById('P').rp.goal]), [8, 'cut'], 'RP, eight weeks');
  eq(await page.evaluate(() => MUSCLE_GROUPS.slice().sort().map(m => { const c = rpLandmark(m, 'cut'), b = rpLandmark(m, 'bulk'); return [m, c.mev, c.mrv, b.mev, b.mrv].join(' '); })),
    ['Abs 2 23 2 28', 'Back 12 18 8 22', 'Biceps 9 18 7 22', 'Calves 5 18 3 22', 'Chest 7 18 5 22', 'F Delts 0 14 0 18', 'Forearms 2 18 2 22', 'Glutes 0 12 0 14', 'Hams 5 12 3 14', 'Neck 5 20 3 24', 'Quads 9 16 7 20', 'R Delts 7 16 5 20', 'S Delts 9 23 7 28', 'Traps 5 23 3 28', 'Triceps 7 18 5 22'], 'the agreed landmark table');
  const tips = await page.locator('.rp-tip').allInnerTexts();
  eq(tips, ['Chest 7 sets over 2 days. Good start. At +2 a week you’d reach your limit of 18 in week 6.', 'Back 12 sets over 2 days. Good start. At +2 a week you’d reach your limit of 18 in week 4.'], 'tips');
  eq(await page.evaluate(() => [rpTip('Chest', { sets: 4, days: 1, dayMax: 4 }, 'cut', 7).text, rpTip('Chest', { sets: 14, days: 1, dayMax: 14 }, 'cut', 7).ok]),
    ['Low: start at 7 or more. Usually trained 2+ days a week.', false], 'low, and too much in a day');
  eq(await page.evaluate(() => {
    openRunForm('P'); setRunForm('goal', 'bulk'); startRun();
    const r = latestRun('P'), v = rpProgramVolume(workoutProgramById('P'), w => 0) && [sets(A, '2026-06-15'), sets(B, '2026-06-18')];
    return [r.deload, r.rp.goal, v, A.exercises.map(e => e.sets), v.flat().reduce((a, b) => a + b, 0)];
  }), [true, 'bulk', [[2, 3, 2], [3, 3]], [4, 3, 3], 13], 'a Cut template run as a Bulk starts at 8 and 5, workouts untouched');

  // ---- 2 ----
  eq(await page.evaluate(() => {
    STATE.programRuns = []; const r = run('2026-06-15'), wk = i => shiftDate('2026-06-15', i * 7), out = [[0, 1, 2, 3, 4, 5, 6].map(i => rir(r, wk(i))), runEnd(r)];
    pushRpWeek(r.id); pushRpWeek(r.id);
    out.push([6, 7, 8].map(i => rir(r, wk(i))), runEnd(r), runTimeline().deloads.map(d => d.from)); undoRpPush(r.id); undoRpPush(r.id);
    r.rp.comeback = true; out.push([0, 6].map(i => rir(r, wk(i)))); r.rp.comeback = false;
    return out;
  }), [[4, 3, 3, 2, 2, 1, 1], '2026-08-09', [1, 0, 0], '2026-08-23', ['2026-08-17'], [4, 2]], 'RIR plan and pushes');
  eq(await page.evaluate(() => {
    const e = A.exercises[0], at = d => rpTargets(A, 0, { date: d }, e).rir; updateRpExField(A.id, e.id, 'targetRIR', 2); const fixed = at('2026-06-15'); updateRpExField(A.id, e.id, 'rirFixed', false);
    return [fixed, at('2026-06-15'), ['2026-08-03', '2026-08-06', '2026-08-02'].map(d => [deloadDueFor(A, d), rpDeloadStyle(A, d).weightPct])];
  }), [2, 4, [[true, 100], [true, 50], [false, undefined]]], 'fixed RIR; deload weight halves midweek');
  eq(await page.evaluate(() => {
    const r = STATE.programRuns[0]; r.startDate = '2026-05-25'; startRpDeload(r.id); confirmYes();
    const a = [runEnd(r), deloadDueFor(A, '2026-06-15'), deloadDueFor(A, '2026-06-22')]; cancelRpDeload(r.id);
    return [a, runEnd(r)];
  }), [['2026-06-21', true, false], '2026-07-19'], 'early deload, and back');
  eq(await page.evaluate(() => {
    STATE.workoutPrograms.push({ id: 'Z', name: 'Z', weeks: 4, createdAt: 2, days: [[{ id: uid(), kind: 'workout', refId: G.id }], [], [], [], [], [], []] });
    const r = STATE.programRuns[0]; STATE.programRuns.push(Object.assign({}, r, { id: 'z', programId: 'Z', weeks: 4, rp: null }));
    const out = [rir(r, '2026-06-08'), rir(r, '2026-06-22'), runEnd(r)]; STATE.programRuns.pop(); return out;
  }), [3, 2, '2026-07-26'], 'another program\'s deload doesn\'t use up a hard week');

  // ---- 3 ---- (week 2 of a run that started 06-08)
  const S3 = '[[100,10,4],[100,10,4],[100,10,4]]';
  await page.evaluate((s) => {
    STATE.programRuns = []; STATE.logs = {}; window.R = run('2026-06-08'); const s3 = JSON.parse(s);
    put(A, '2026-06-08', { 0: s3.concat([s3[0]]), 1: s3, 2: s3 }); put(B, '2026-06-11', { 0: s3, 1: s3 });
    NAV.fitnessSubtab = 'workouts'; openWorkoutLog(A.id);
  }, S3);
  await settle(page);
  eq(await page.getByText('CHECK-IN · WEEK 2 · AIM FOR 3 RIR').count(), 1, 'check-in first');
  const sore = async (m, l) => { await page.getByRole('group', { name: m + ' soreness' }).getByRole('button', { name: l }).click(); await settle(page); };
  await sore('Back', 'Not sore');
  eq([await page.getByText('+1 set suggested').count(), await page.locator('.rp-ex').allInnerTexts().then(a => a.map(t => t.replace(/\s+/g, ' ')))], [1, ['Row − 4 +', 'Pulldown − 4 +']], 'to the exercise with fewest');
  await sore('Chest', 'Healed early');
  eq(await page.getByText('Keep the same sets', { exact: true }).count(), 1, 'a Cut holds on healed early');
  await page.getByLabel('One more set of Row').click(); await settle(page);
  await page.getByRole('button', { name: 'SAVE & CONTINUE' }).click(); await settle(page);
  eq(await page.evaluate(() => { const l = findLogOn(A.id, '2026-06-15').log; return [A.exercises.map(e => l.entries[e.id].sets.length), l.rp.sore, /@ RIR 3/.test(document.getElementById('app').innerText)]; }), [[5, 4, 3], { Back: 'none', Chest: 'early' }, true], 'workout opens with the new sets');
  eq(await page.evaluate(() => sets(A, '2026-06-22')), [4, 3, 3], 'not carried until something is logged');
  // backToGrid first: a redraw of the open workout after its log is deleted would make a blank one.
  eq(await page.evaluate(() => {
    const c = NAV.trainView.cycle; updateRpSet(A.id, A.exercises[0].id, 0, 'reps', '10'); const carried = sets(A, '2026-06-22'); backToGrid(); delete STATE.logs[logKey(c, A.id)]; const cleared = sets(A, '2026-06-22');
    return [carried, cleared, sets(B, '2026-06-22')];
  }), [[5, 4, 3], [4, 3, 3], [5, 4]], 'carried, and gone with the session');
  await settle(page);
  const sug = (d, m, k) => page.evaluate(([d, m, k]) => { const s = rpSuggest(R, d === '2026-06-18' ? B : A, { date: d }, m, k); return [s.add, s.light, s.why]; }, [d, m, k]);
  eq(await page.evaluate(() => { const was = R.rp.goal; R.rp.goal = 'bulk'; const a = rpSuggest(R, A, { date: '2026-06-15' }, 'Back', 'early').add; R.rp.goal = was; return a; }), 1, 'a Bulk adds');
  eq(await page.evaluate(() => { put(A, '2026-06-15', { 0: [[100, 10, 3]] }, { adj: { [A.exercises[0].id]: 2 } }); return 1; }) && await sug('2026-06-18', 'Back', 'none'), [0, false, 'Already added 2 this week'], 'two a week');
  eq(await page.evaluate(() => { const lm = STATE.muscleLandmarks.Back, was = lm.mrv; lm.mrv = 13; delete findLogOn(A.id, '2026-06-15').log.rp.adj; const s = rpSuggest(R, B, { date: '2026-06-18' }, 'Back', 'none'); lm.mrv = was; return [s.add, s.why]; }), [0, 'You’re at your weekly limit'], 'the limit');

  eq(await page.evaluate(() => {
    const was = window.currentNutritionBlock, at = (diet, goal) => { window.currentNutritionBlock = () => diet && { kind: diet }; return rpGoalNow({ rp: { goal } }, '2026-06-15'); };
    const out = [at('maintain', 'cut'), at('bulk', 'cut'), at('cut', 'bulk'), at('dietBreak', 'cut'), at(null, 'cut')]; window.currentNutritionBlock = was; return out;
  }), ['maintain', 'bulk', 'bulk', 'cut', 'cut'], 'diet changed partway: the looser limit');

  // ---- 4 ----
  eq(await page.evaluate(() => {
    const t = (sets, rp) => { delete STATE.logs[logKey(2, A.id)]; const l = put(A, '2026-06-15', { 2: sets }, rp); return rpPerf(A, l, 2, 'Chest'); };
    return [t([[100, 10, 3], [100, 10, 3]]), t([[105, 9, 3], [105, 9, 3]]), t([[100, 10, 5], [100, 10, 5]]), t([[100, 10, 1], [100, 10, 2]]), t([[100, 7, 2], [100, 7, 2]]), t([[100, 8, 6], [100, 8, 6]]), t([[100, 7, 2]], { perf: { Chest: 'planned' } })];
  }), ['planned', 'planned', 'easier', 'harder', 'missed', 'easier', 'planned'], 'ratings');
  eq(await page.evaluate(() => { delete STATE.logs[logKey(2, A.id)]; put(A, '2026-06-15', { 2: [[100, 7, 2], [100, 7, 2]] }); NAV.trainView = { mode: 'rpLog', workoutId: A.id, cardioId: null, date: '2026-06-15', cycle: 2 }; render(); return 1; }), 1, '');
  await settle(page);
  eq(await page.getByLabel('How Chest went').inputValue(), 'missed', 'shown at the end, filled in');
  eq(await sug('2026-06-18', 'Chest', 'none'), [0, true, 'You couldn’t match last week, so a light session today'], 'then a light session');
  await page.getByText('Off day').click(); await settle(page);
  eq((await sug('2026-06-18', 'Chest', 'none')).slice(0, 2), [0, false], 'unless it was an off day');
  eq(await page.evaluate(() => {
    const t = rpTargets(B, 0, { date: '2026-06-18', rp: { light: ['Chest'] } }, B.exercises[1]), g = rpTargets(G, 0, { date: '2026-06-18' }, { sets: 3, repMin: 1, repMax: 2, targetRIR: 2 });
    return [t.sets, t.repMin, t.repMax, sets(B, '2026-06-25')[1], g.sets, g.run, rpIsLift(G)];
  }), [2, 4, 6, 4, 3, null, false], 'half, that day only; GZCL untouched');

  eq(await page.evaluate(() => { clearRpWorkoutLog(A.id); confirmYes(); return [findLogOn(A.id, '2026-06-15').log.date, sets(A, '2026-06-22')]; }), ['2026-06-15', [4, 3, 3]], 'CLEAR keeps the day');
  eq(await page.evaluate(() => { const e = A.exercises[2], f = B.exercises[1]; e.sets = 1; f.sets = 2; const a = rpStartShift(workoutProgramById('P'), 'bulk'); e.sets = 3; f.sets = 4; return [a[e.id] || 0, a[f.id] || 0]; }), [0, 0], 'already under the Bulk start: not lowered further');
  await page.evaluate(() => { backToGrid(); }); await settle(page);

  // ---- 5 ----
  eq(await page.evaluate(() => {
    STATE.programRuns = []; STATE.logs = {};
    const s = (n, r) => Array.from({ length: n }, () => [100, r, 1]);
    ['2026-01-05', '2026-03-09'].forEach((d, i) => { Object.assign(run(d), { weeks: 4 }); put(A, d, { 2: s(9, 10) }); put(A, shiftDate(d, 7), { 2: s(9 + i * 2, 7) }); });
    const l = rpLearned(), before = STATE.muscleLandmarks.Chest.mrv; setRpLearned('Chest', l[0].mrv);
    return [l, before, STATE.muscleLandmarks.Chest.mrv, rpLearned().length, loadState().programRuns[0].rp.goal];
  }), [[{ muscle: 'Chest', runs: 2, was: 20, mrv: 11 }], 20, 11, 0, 'cut'], 'two runs, one offer');

  if (errors.length) throw new Error(errors.join('\n'));
  console.log('test_rp_program.js: PASS');
  await browser.close();
})().catch(e => { console.error('test_rp_program.js: FAIL\n' + e.message); process.exit(1); });
