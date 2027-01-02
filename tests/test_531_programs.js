// test_531_programs.js — full 5/3/1 programs, cardio and timed rep tests
// (src/app-531-programs.js, app-531-cardio.js, app-rep-tests.js).
//   1. Every full program: days, main and extra sets, accessories, length.
//   2. Krypteia played through: 45-odd sessions, its accessories' loads carried over, the training max held in part 1.
//   3. Cardio: what lands on which date in leader and anchor weeks; swapping and leaving out; on a plain leader.
//   4. Timed tests: clock, score, best, target, a reload, and the PROGRESS > TESTS panel.
const { chromium } = require('playwright');
const { settle, installPhaseShim, pinClock } = require('./helpers');
const path = require('path');
const eq = (got, want, why) => { if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${why}:\nexpected ${JSON.stringify(want)}\n     got ${JSON.stringify(got)}`); };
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
  const make = async (key, set = {}) => {
    await page.evaluate(() => openWorkoutProgram(null)); await settle(page);
    await click('+ NEW'); await click('5/3/1');
    await page.locator('.run-form .field select').first().selectOption(key); await settle(page);
    for (const [f, v] of Object.entries(set)) { await field(f).selectOption(v); await settle(page); }
    await shot('p-' + key);
    await click('CREATE');
    return page.evaluate(() => {
      const p = window.P = STATE.workoutPrograms[STATE.workoutPrograms.length - 1]; window.W = wpWorkouts(p).filter(w => w.type === 'weights');
      const b = x => x.main + (x.extra.key === 'none' ? '' : ` ${x.extra.key} ${x.extra.sets}x${x.extra.reps}@${x.extra.load}`) + (x.between ? ' ' + x.between : '') + (x.hold ? ' hold' : '');
      return { weeks: p.weeks, loop: p.days.length, work: W.map(w => [w.name.replace(/^.*: /, ''), p.days.flatMap((d, i) => d.some(e => e.refId === w.id) ? [i] : []).join(' ')].concat(mains531(w).map(ex => { const pl = plan531(ex.plan531); return `${pl.type} ${liftById(ex.liftId).short}: ${b(pl.blocks.leader)} > ${b(pl.blocks.anchor)}`; }))) };
    });
  };
  const cardio = (from, days) => page.evaluate(([from, days]) => Array.from({ length: days }, (_, i) => plannedWorkoutsOn(shiftDate(from, i)).map(e => getWorkout(e.refId)).filter(w => w.type === 'cardio' || w.circuit).map(w => w.name.replace(/^.*: /, '')).join(' + ')), [from, days]);
  const run = () => page.evaluate(() => { allProgramRuns().length = 0; openRunForm(P.id); startRun(); });

  // ---- 1 + 2 Krypteia ----
  const k1 = await make('kry1');
  eq([k1.weeks, k1.loop, k1.work[0], k1.work.map(w => w[0] + w[1]).join()], [7, 7, ['Press', '0', 'la-2-0 OHP: 5spro fsl 5x5@first turns hold > pr fsl 5x5@first'], 'Press0,Squat1,Bench3,Deadlift4'], 'Krypteia 1');
  eq(await page.evaluate(() => P.days.map((d, i) => d.some(e => getWorkout(e.refId).cardioKey) ? i : '').join('')), '25', 'two easy days');
  eq(await page.evaluate(() => W.slice(0, 2).map(w => w.exercises.filter(e => e.assist).map(e => `${e.assist} ${e.name} ${e.sets}x${e.repMin}${e.solo ? ' after' : ''}`))),
    [['core Dumbbell Squat 6x10', 'core Stiff-Leg Dumbbell Deadlift 5x10', 'pull Cable Face Pull 4x25 after'], ['push Chest Dip 6x10', 'pull Chin-Up 5x10', 'pull Cable Face Pull 4x25 after']], 'its pairs');
  const play = (weeks, step) => page.evaluate(([weeks, step]) => {   // logs every paired set of every workout as written, adding a little weight each week
    const out = [];
    LIFTS_531.forEach(([id]) => { if (!tm531Of(id)) Object.assign(ensureTm531(id), { weightLb: 300, reps: 1, pct: 85 }); });
    for (let wk = 0; wk < weeks; wk++) P.days.forEach((day, d) => day.forEach(e => {
      const w = getWorkout(e.refId); if (w.type !== 'weights') return;
      const date = shiftDate('2026-01-05', (step + wk) * 7 + d), cycle = logsForWorkout(w.id).length + 1, log = getLog(cycle, w.id); log.date = date;
      const M = mains531(w)[0], s = session531(w, M, cycle), plan = pairPlan531(w, cycle, log); log.entries[M.id] = { sets: [], pos531: s.pos, plan531: JSON.parse(JSON.stringify(s.plan)), at531: Date.parse(date) };
      syncRows531(log.entries[M.id], s);
      log.entries[M.id].sets.forEach((r, i) => { const t = rowTarget531(log.entries[M.id], s, i); r.weight = t.lb; r.reps = t.reps; });
      const first = plan.seq[0], ghost = pairLoad531(log, first.ex, 0);
      plan.seq.forEach(x => { const r = pairSets531(log, x.ex)[x.i]; r.weight = x.ex.resType === 'bodyweight' ? '+' + (20 + wk) : 40 + wk * 5; r.reps = 10; });
      const sg = suggest531(w, M, cycle);
      if (sg && sg.deltaLb) applyTm531(w.id, M.id, cycle);
      out.push([w.name.replace(/^.*: /, ''), s.week.slot + (s.week.wk || s.week.kind), plan.gaps, plan.seq.length, ghost, Math.round(s.tm), rpWorkoutCompletion(cycle, w)].join(' '));
    }));
    return out;
  }, [weeks, step]);
  const one = await play(7, 0);
  eq([one.length, one.filter(x => x.startsWith('Press')), one[1], one[5]], [28, ['L1A 11 11  ', 'L1B 11 11 40 ', 'L1C 11 11 45 ', 'L2A 11 11 50 ', 'L2B 11 11 55 ', 'L2C 11 11 60 ', 'L2light 7 6 65 '].map(x => 'Press ' + x + '255 partial'), 'Squat L1A 11 11  255 done', 'Squat L1B 11 11 +20 255 done'], 'part 1: eleven gaps filled, loads carried, training max held');
  await page.evaluate(() => { window.KW = W[0]; });

  const k2 = await make('kry2');
  eq([k2.weeks, k2.work.map(w => w.slice(0, 3))], [11, [['Squat', '0', 'la-2-1 Back Squat: 5spro bbb 5x10@first turns > pr fsl 5x5@first turns'], ['Bench', '2', 'la-2-1 BB Bench: 5spro bbb 5x10@first turns > pr fsl 5x5@first turns'], ['Deadlift', '4', 'la-2-1 Deadlift: 5spro bbb 5x10@first turns > pr fsl 5x5@first turns']]], 'Krypteia 2 + 3');
  const two = (await play(11, 7)).filter(x => x.startsWith('Squat'));
  eq(two, ['L1A 11 11 +26 255', 'L1B 11 11 +20 255', 'L1C 11 11 +21 255', 'L2A 11 11 +22 265', 'L2B 11 11 +23 265', 'L2C 11 11 +24 265', 'L2light 7 6 +25 275', 'A1A 11 11 +26 275', 'A1B 11 11 +27 275', 'A1C 11 11 +28 275', 'A1test 7 6 +29 285'].map(x => 'Squat ' + x + ' done'), 'part 2 starts from part 1\'s loads and training max, then goes up each cycle');
  // One session on the screen, tapped through from top to bottom.
  await page.evaluate(() => { NAV.fitnessSubtab = 'workouts'; openWorkoutLog(W[1].id); }); await settle(page); await shot('kry-log');
  let taps = 0;
  while (taps < 60) { const b = page.locator('.block-531 button.hit-mark').first(); if (!await b.count()) break; await b.click(); await settle(page); taps++; }
  eq([taps, await page.evaluate(() => { const l = STATE.logs[logKey(trainCycle(), W[1].id)]; return [W[1].exercises.filter(e => e.assist && !e.slot && !e.solo).map(e => l.entries[e.id].sets.map(s => s.weight + 'x' + s.reps)[0]), computeVolumeForWeek('2026-06-15').filter(v => ['Chest', 'Quads', 'Hams'].includes(v.muscle)).map(v => v.muscle + v.sets)]; })],
    [19, [['90x10', '90x10'], ['Chest8', 'Quads6', 'Hams5']]], 'tap through: 8 main sets and 11 accessories, each to its own muscle');
  await page.evaluate(() => backToGrid()); await settle(page);

  // ---- Expert Mode: both accessories after every set ----
  const k3 = await make('kry3');
  eq([k3.weeks, k3.work.map(w => w.slice(0, 2).join(' ')), k3.work[1][2]], [11, ['Squat 0', 'Bench 2', 'Deadlift 4'], 'la-2-1 BB Bench: 5spro bbb 5x10@first each > pr fsl 5x5@first each'], 'Krypteia (Expert Mode)');
  eq(await page.evaluate(() => P.days.map(d => d.map(e => getWorkout(e.refId)).filter(w => w.type === 'cardio').map(w => w.name).join())), ['', 'Easy bike 30 min', '', 'Easy bike 30 min', '', 'Easy bike 30 min', ''], 'easy days between');
  const three = (await play(11, 18)).filter(x => x.startsWith('Squat')).map(x => x.split(' ').slice(1, 4).join(' '));
  eq(three, ['L1A 11 22', 'L1B 11 22', 'L1C 11 22', 'L2A 11 22', 'L2B 11 22', 'L2C 11 22', 'L2light 7 14', 'A1A 11 22', 'A1B 11 22', 'A1C 11 22', 'A1test 7 14'], 'two accessory sets for every main set, every week');
  await page.evaluate(() => { NAV.fitnessSubtab = 'workouts'; openWorkoutLog(W[1].id); }); await settle(page); await shot('kry3-log');
  eq(await page.locator('.pair-name-531').evaluateAll(l => l.slice(0, 4).map(x => x.textContent)), ['Dumbbell Squat 1 of 11', 'Stiff-Leg Dumbbell Deadlift 1 of 11', 'Dumbbell Squat 2 of 11', 'Stiff-Leg Dumbbell Deadlift 2 of 11'], 'both, then the next set');
  eq(await page.evaluate(() => { const w = W[1], c = trainCycle(), log = getRpLog(c, w.id), M = mains531(w)[0], e = log.entries[M.id], row = e.sets.find(r => r.k === 'm'), at = pairPlan531(w, c, log).at[M.id + 'm0'], left = () => pairNext531(w, c, log, M.id, row, e), out = [left()];
    at.forEach(p => { updatePair531(w.id, p.ex.id, p.i, 'reps', 10); out.push(left()); }); return out; }), [true, true, false], 'rest waits for both');
  await settle(page);
  await page.evaluate(() => { backToGrid(); editWorkout(W[1].id); }); await settle(page);
  eq(await page.getByText('11 sets each').count() > 0, true, 'the builder says how many');
  await page.evaluate(() => { allProgramRuns().length = 0; });

  // ---- 1 + 3 the rest ----
  const sc = await make('sc');
  eq(sc, { weeks: 8, loop: 14, work: [['Squat + Bench', '0 4 9', 'la-2-1 Back Squat: 5spro ssl 3x5@second > pr', 'la-2-1 BB Bench: 5spro ssl 5x5@second > pr fsl 3x5@first'], ['Deadlift + Press', '2 7 11', 'la-2-1 Deadlift: 5spro ssl 3x5@second > pr', 'la-2-1 OHP: 5spro ssl 5x5@second > pr fsl 3x5@first']] }, 'Strength & Conditioning');
  await run();
  const push = 'Sled push 4 × 50 yd', drag = 'Sled drag 4 × 50 yd', r16 = 'Run 1600 m', bike = 'Easy bike 20 min';
  eq(await cardio('2026-06-15', 14), [push, r16, drag, r16, push, r16, bike, drag, r16, push, r16, drag, r16, bike], 'weeks 1-2');
  eq(await cardio('2026-07-20', 7), [drag, 'Run 2400 m', push, 'Run 2400 m', drag, 'Run 3600 m', bike], 'anchor: longer runs');
  eq(await page.evaluate(() => [assistTarget531(W[0], 'pull', 1), W[0].exercises.filter(e => e.assist).map(e => `${e.slot || 'L1'} ${e.name} ${e.timeSec}`)]), [{ lo: 25, hi: 50, auto: true }, ['L1 Push-Up 600', 'A1 Push-Up 300', 'A1 Pull-Up 300']], 'timed tests in place');

  const bua = await make('bua', { 'Leader cycles': '3', 'Sled or Prowler, and sprints': 'hill', 'Easy cardio': 'none' });
  eq(bua, { weeks: 17, loop: 7, work: [['Press', '0', 'la-3-2 OHP: 5spro bbb 5x10@first > 5spro fsl 4x8@first'], ['Squat', '1', 'la-3-2 Back Squat: 5spro fsl 3x5@first > pr'], ['Bench', '3', 'la-3-2 BB Bench: 5spro bbb 5x10@first > 5spro fsl 4x8@first'], ['Deadlift', '4', 'la-3-2 Deadlift: 5spro bbs 10x5@first > pr']] }, 'Bodybuild / Athlete');
  await run();
  eq([await cardio('2026-06-15', 7), await cardio('2026-08-24', 7)], [[r16, 'Hill sprints × 10', '', r16, 'Hill sprints × 10', 'Run 2400 m', ''], ['Run 2400 m', 'Hill sprints × 10', '', r16, 'Hill sprints × 10', 'Run 3600 m', '']], 'hills instead, no easy days');

  const oc = await make('oc', { 'Sled or Prowler, and sprints': 'bike' });
  eq([oc.weeks, oc.work[0].slice(2)], [10, ['la-2-2 Back Squat: pr > pr', 'la-2-2 BB Bench: pr > pr']], 'Original Challenge');
  eq(await page.evaluate(() => [assistTarget531(W[0], 'push', 1).lo, W[0].assistTargets]), [100, { push: 100, pull: 75, core: 50, 'A1:push': 50, 'A1:pull': 50, 'A1:core': 50 }], 'its totals');

  const lt = await make('lt', { Version: 'mix' });
  eq(lt, { weeks: 14, loop: 7, work: [['Squat + Bench', '0', 'la-2-2 Back Squat: lev bbb 5x10@first > pr', 'la-2-2 BB Bench: lev bbs 10x5@first > pr'], ['Bodyweight day', '1 4'], ['Deadlift + Press', '3', 'la-2-2 Deadlift: pr > pr', 'la-2-2 OHP: pr > pr']] }, 'Limited Time');
  await page.evaluate(() => { NAV.fitnessSubtab = 'workouts'; openWorkoutLog(W[0].id); }); await settle(page); await shot('lt-log');
  await page.evaluate(() => { backToGrid(); editWorkout(W[1].id); }); await settle(page); await shot('lt-bw');

  const wc = await make('wc');
  eq([wc.weeks, wc.work[2]], [11, ['Deadlift + Press', '3', 'la-2-1 Deadlift: 5x5 > pr', 'la-2-1 OHP: 5x5 > pr']], 'Wendler Classic');
  eq([await page.getByText('No leader accessories yet').count(), await page.getByText('No anchor accessories yet').count()], [0, 1], 'the leader has none on purpose');
  await shot('wc-prog'); await run();
  eq([await cardio('2026-06-15', 7), await cardio('2026-08-03', 7)], [['Bike 6 miles', 'WaLRUS circuit', 'Bike 6 miles', 'Bike 6 miles', 'WaLRUS circuit', 'WaLRUS circuit + Bike 6 miles', 'Bike 6 miles'], ['Bike 6 miles', 'Sled push 10 × 40 yd', 'Bike 6 miles', 'Bike 6 miles', 'Sled push 10 × 40 yd', 'Sled push 10 × 40 yd + Bike 6 miles', 'Bike 6 miles']], 'circuits, then sled');
  await make('wc', { 'Bodyweight circuits': 'none', 'Sled or Prowler, and sprints': 'none', 'Easy cardio': 'none' });
  eq(await page.evaluate(() => [wpWorkouts(P).length, P.days.flat().length]), [2, 2], 'all of it left out');
  // A plain leader: off unless asked for.
  await make('bbb'); eq(await page.evaluate(() => P.days.flat().length), 4, 'no cardio by default');
  await make('bbb', { Hard: 'sled', Easy: 'walk' });
  eq(await page.evaluate(() => P.days.map(d => d.map(e => getWorkout(e.refId).name.replace(/^.*: /, '')).join('+'))), ['Squat+Sled push 10 × 40 yd', 'Bench', 'Walk 30 min', 'Deadlift+Sled push 10 × 40 yd', 'Press', 'Walk 30 min', 'Walk 30 min'], 'hard days with the lower-body lifts');
  eq(await page.evaluate(() => STATE.workouts.filter(w => w.name === 'Sled push 10 × 40 yd').length), 1, 'one workout per prescription, shared');
  // Every week / leader / anchor can be changed by hand, and a copy keeps it.
  await page.evaluate(() => { const e = P.days[2][0]; cycleWhen531(P.id, 2, e.id); cycleWhen531(P.id, 2, e.id); window.Q = duplicateWorkoutProgram(P.id); });
  eq(await page.evaluate(() => [P.days[2][0].when, Q.days[2][0].when]), ['A', 'A'], 'anchor weeks only');

  // ---- 4 ----
  await page.evaluate(() => { switchTab('train'); setFitnessSubtab('body'); setBodySubtab('tests'); }); await settle(page); await shot('tests');
  await page.getByRole('button', { name: 'Test Push-Up' }).click(); await settle(page);
  await click('▶ START');
  eq([await page.locator('[id^=repClock_]').innerText(), await page.evaluate(() => { window.T = STATE.workouts.find(w => w.repTest === 'push-up'); return T.name; })], ['10:00', '10-minute test: Push-Up'], 'started');
  const add = async n => { await page.getByLabel(/^Reps just done/).fill(String(n)); await click('ADD'); };
  await add(25); await add(20); await add(18);
  eq([await page.locator('.rep-test b').first().innerText(), await page.getByText('25 + 20 + 18').count(), await page.evaluate(() => rpWorkoutCompletion(1, T))], ['63', 1, 'done'], 'scored');
  eq(await page.locator('.block-531.is-done').count(), 0, 'not ticked off while the clock runs'); await shot('test-run');
  await page.evaluate(() => saveState()); await page.reload(); await settle(page);
  eq(await page.evaluate(() => { const w = STATE.workouts.find(x => x.repTest === 'push-up'), e = STATE.logs[logKey(1, w.id)].entries[w.exercises[0].id]; return [runningRepTest(e, 600), repSum531(e.sets), (e.startedAt -= 601000, runningRepTest(e, 600))]; }), [true, 63, false], 'the clock outlives a reload, and runs out');
  eq(await page.evaluate(() => { const w = STATE.workouts.find(x => x.repTest === 'push-up'); STATE.logs[logKey(1, w.id)].date = '2026-06-01'; openRepTest('push-up'); return bestRepTest(repTestHistory('push-up', 600)).reps; }), 63, 'kept as the best'); await settle(page);
  eq(await page.locator('.target-line').first().innerText(), '10 minutes, as many good reps as you can. Best 63 · target 100', 'what to beat');
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('ALL PASSED');
  await browser.close();
})().catch(e => { console.error('FAILED:', e.message); process.exit(1); });
