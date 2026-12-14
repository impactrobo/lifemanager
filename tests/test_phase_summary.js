// test_phase_summary.js — Phases & Blocks 3c: start -> end summaries (app-phase-summary.js).
//
// What matters:
//
// THE RANGE IS WHAT ACTUALLY RAN. A Phase replaced by a later one is summarised to the day before
// the new one began; the running Phase is summarised to today.
//
// BODYWEIGHT comes from the 7-day trend at each end, with the actual %bw/wk next to the plan.
//
// EVERY LOGGED EXERCISE, grouped by what it is (library lift, ladder, name, cardio workout), shows its
// FIRST and LAST session and its BEST: barbell by e1RM, holds by seconds, ladders by step (best only
// on the step you ended on), cardio by pace. Sessions outside the range don't count.
//
// PAST lists replaced Phases with their summaries; CURRENT shows SO FAR.
const { chromium } = require('playwright');
const { settle, installPhaseShim } = require('./helpers');
const path = require('path');

const APP_PATH = 'file://' + path.resolve(__dirname, '..', 'index.html');
function check(cond, msg, failures) { if (!cond) failures.push(msg); }

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  const failures = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  await page.route('**/*', route => route.request().url().startsWith('file://') ? route.continue() : route.abort());
  await installPhaseShim(page);
  await page.goto(APP_PATH);
  await settle(page);

  const r = await page.evaluate(() => {
    const t = todayStr();
    const d = n => shiftDate(t, n);
    STATE.logs = {}; STATE.workouts = []; STATE.weightLog = [];
    // Weigh-ins: 200 lb falling 0.1 lb/day across the last 80 days.
    for (let i = 80; i >= 0; i--) STATE.weightLog.push({ id: 'wl' + i, date: d(-i), weightLb: 200 - (80 - i) * 0.1 });
    // Two Phases: P1 ran 70..29 days ago and was replaced by P2 28 days ago.
    const p1 = newProgram({ name: 'Cut 1', startDate: d(-70), weeks: 12 });
    const p2 = newProgram({ name: 'Cut 2', startDate: d(-28), weeks: 8 });
    STATE.programs = [p1, p2];
    p1.nutrition.blocks.push(newNutritionBlock({ label: 'Cut', weeks: 6, kind: 'cut', weightGoal: newWeightGoal({ direction: 'deficit', ratePctPerWeek: 0.5 }) }));
    p1.training.blocks.push(newTrainingBlock({ label: 'Block A', weeks: 3 }), newTrainingBlock({ label: 'Block B', weeks: 3 }));
    p2.nutrition.blocks.push(newNutritionBlock({ label: 'Cut again', weeks: 8 }));
    p2.training.blocks.push(newTrainingBlock({ label: 'Block C', weeks: 8 }));

    const w = createWorkout('weights', 'Free Entry'); w.name = 'Upper';
    addRpEx(w.id); w.exercises[0].name = 'Bench press';
    addRpEx(w.id); Object.assign(w.exercises[1], { name: 'Hollow hold', setType: 'hold', resType: 'bodyweight' });
    addLadderToWorkout(w.id, 'frontlever');
    const fl = w.exercises[2];
    const gz = createWorkout('weights', 'P-Zero (GZCL)');
    const squatId = LIFT_LIBRARY[0].id;
    gz.t1 = Object.assign({}, gz.t1, { enabled: true, liftId: squatId });
    const run = createWorkout('cardio'); run.name = 'Tempo run'; run.targetDistanceUnit = 'mi';
    const log = (cycle, wid, date, entries, extra) => { STATE.logs[logKey(cycle, wid)] = Object.assign({ date, entries: entries || {}, complete: true }, extra || {}); };
    // In P1:
    log(1, w.id, d(-65), {
      [w.exercises[0].id]: { sets: [{ weight: 135, reps: 5 }, { weight: 135, reps: 5 }] },
      [w.exercises[1].id]: { sets: [{ reps: 20 }, { reps: 18 }] },
      [fl.id]: { sets: [{ reps: 12 }], ladderId: 'frontlever', ladderStep: 'frontlever-scap-pulls-inverted-hang-active-hang' },
    });
    log(2, w.id, d(-50), {
      [w.exercises[0].id]: { sets: [{ weight: 165, reps: 3 }, { weight: 145, reps: 8 }] },   // best by e1RM: 145x8 (183.7) > 165x3 (181.5)
      [w.exercises[1].id]: { sets: [{ reps: 40 }] },
      [fl.id]: { sets: [{ reps: 25 }], ladderId: 'frontlever', ladderStep: 'frontlever-scap-pulls-inverted-hang-active-hang' },
    });
    log(3, w.id, d(-35), {
      [w.exercises[0].id]: { sets: [{ weight: 155, reps: 5 }] },
      [w.exercises[1].id]: { sets: [{ reps: 35 }] },
      [fl.id]: { sets: [{ reps: 8 }], ladderId: 'frontlever', ladderStep: 'frontlever-tuck-front-lever' },
    });
    log(1, gz.id, d(-60), { t1: { sets: [{ weight: 225, reps: 3 }] } });
    log(2, gz.id, d(-40), { t1: { sets: [{ weight: 245, reps: 3 }] } });
    log(1, run.id, d(-62), {}, { actualMinutes: 30, actualDistance: 3 });   // 10:00 / mi
    log(2, run.id, d(-45), {}, { actualMinutes: 27, actualDistance: 3 });   // 9:00 / mi (best)
    log(3, run.id, d(-33), {}, { actualMinutes: 40, actualDistance: 3.8 }); // 10:31 / mi
    // In P2 (must not count toward P1):
    log(4, w.id, d(-10), { [w.exercises[0].id]: { sets: [{ weight: 185, reps: 5 }] } });
    saveState();

    const until = programRanUntil(p1);
    const ex = summaryExercises(p1.startDate, until);
    const by = n => ex.find(x => x.name === n);
    const bench = by('Bench press'), hold = by('Hollow hold'), ladder = by('Front lever'), sq = by(liftName(squatId)), tempo = by('Tempo run');
    const bw = summaryBodyweight(p1.startDate, until, p1.nutrition.blocks[0]);
    return {
      until, want: d(-29),
      past: pastPrograms().map(p => p.name), active: activeProgram().name,
      bench: bench && { count: bench.count, first: [bench.first.value.top.w, bench.first.value.top.r], last: [bench.last.value.top.w, bench.last.value.top.r], best: [bench.best.value.best.w, bench.best.value.best.r] },
      hold: hold && { first: hold.first.value.value, last: hold.last.value.value, best: hold.best.value.value },
      ladder: ladder && { kind: ladder.kind, firstStep: ladder.first.value.step, lastStep: ladder.last.value.step, best: ladder.best.value.value },
      squat: sq && { count: sq.count, last: sq.last.value.top.w },
      tempo: tempo && { count: tempo.count, bestPace: tempo.best.value.pace, text: summaryValueText(tempo.best.value, tempo.def) },
      bw: { start: Math.round(bw.startLb * 10) / 10, end: Math.round(bw.endLb * 10) / 10, actual: Math.round(bw.actualPct * 100) / 100, planned: bw.plannedPct },
      p2Bench: (summaryExercises(p2.startDate, programRanUntil(p2)).find(x => x.name === 'Bench press') || {}).count,
    };
  });
  console.log(JSON.stringify(r));
  check(r.until === r.want, 'a replaced Phase runs to the day before its successor', failures);
  check(r.past.join() === 'Cut 1' && r.active === 'Cut 2', 'PAST holds the replaced Phase', failures);
  check(r.bench && r.bench.count === 3 && r.bench.first.join() === '135,5' && r.bench.last.join() === '155,5' && r.bench.best.join() === '145,8',
    'bench: first/last top set, best by e1RM, P2 session excluded: ' + JSON.stringify(r.bench), failures);
  check(r.hold && r.hold.first === 20 && r.hold.last === 35 && r.hold.best === 40, 'holds by seconds', failures);
  check(r.ladder && r.ladder.kind === 'ladder' && r.ladder.firstStep !== r.ladder.lastStep && r.ladder.best === 8,
    'ladder: step moved, best counted only on the step you ended on: ' + JSON.stringify(r.ladder), failures);
  check(r.squat && r.squat.count === 2 && r.squat.last === 245, 'GZCL T1 grouped by its library lift', failures);
  check(r.tempo && r.tempo.count === 3 && Math.abs(r.tempo.bestPace - 9) < 0.001 && /3 mi · 9:00\/mi/.test(r.tempo.text), 'cardio best by pace', failures);
  check(r.bw.start > r.bw.end && r.bw.actual < 0 && r.bw.planned === -0.5, 'bodyweight from the trend, actual vs planned rate: ' + JSON.stringify(r.bw), failures);
  check(r.p2Bench === 1, 'the running Phase counts only its own sessions', failures);

  await page.evaluate(() => { switchTab('train'); setFitnessSubtab('phases'); setPhasesSubtab('past'); });
  await settle(page);
  const ui = await page.evaluate(async () => {
    const pastTxt = document.getElementById('app').innerText;
    setPhasesSubtab('current');
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const curTxt = document.getElementById('app').innerText;
    return { past: /Cut 1/.test(pastTxt) && /Bench press/.test(pastTxt) && /Bodyweight/.test(pastTxt) && /TRAINING BLOCKS/.test(pastTxt),
             current: /SO FAR/.test(curTxt) && /This Phase so far/.test(curTxt) };
  });
  check(ui.past, 'PAST renders the summary', failures);
  check(ui.current, 'CURRENT renders SO FAR', failures);

  await browser.close();
  const all = failures.concat(errors);
  if (all.length) {
    console.log('test_phase_summary.js: FAIL');
    all.forEach(f => console.log('  - ' + f));
    process.exit(1);
  }
  console.log('test_phase_summary.js: PASS');
})();
