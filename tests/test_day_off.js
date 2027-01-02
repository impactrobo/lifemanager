// test_day_off.js — Phases & Blocks stage 5: OFF days (the calendar's day-off mark, now with a
// reason) and one-off workout SWAPS on the Daily screen.
//
//   Holiday/Travel/Sick  -> maintenance calories, planned workouts and meals skipped, rotation keeps dates
//   Custom               -> own calories (maintenance / as planned / number) and workouts (skip / keep)
//   A day off made from the calendar is the same mark, so Home's day view agrees
//   SWAP                 -> one date's planned workout replaced; UNDO restores it
const { chromium } = require('playwright');
const { settle, installPhaseShim } = require('./helpers');
const path = require('path');

const APP_PATH = 'file://' + path.resolve(__dirname, '..', 'index.html');
const fail = (m) => { throw new Error(m); };

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  await page.route('**/*', route => route.request().url().startsWith('file://') ? route.continue() : route.abort());
  await installPhaseShim(page);
  await page.goto(APP_PATH);
  await settle(page);

  const r = await page.evaluate(() => {
    const t = todayStr();
    STATE.weightLog = [];
    STATE.diet.tdee = 2600;
    const mk = (name) => { const w = { id: 'w_' + name, name, type: 'weights', exercises: [] }; STATE.workouts.push(w); return w; };
    const A = mk('Upper A'), B = mk('Lower B'), X = mk('Extra X');
    const p = activeProgram();
    p.startDate = t; p.weeks = null;
    // A 2-day rotation starting today: day 0 = A, day 1 = B.
    const tb = p.training.blocks[0];
    tb.workoutRotationDays = 2; tb.rotationAnchorDays = 0;
    tb.exercisePlan = { 0: [{ kind: 'workout', refId: A.id }], 1: [{ kind: 'workout', refId: B.id }] };
    p.nutrition.blocks = [newNutritionBlock({ kind: 'cut', label: 'Cut', weeks: null, weightGoal: newWeightGoal({ direction: 'deficit', ratePctPerWeek: 0.5 }), calorieTarget: 2100, pinned: true })];
    saveState();
    const ids = (d) => plannedWorkoutsOn(d).filter(e => e.kind === 'workout').map(e => e.refId);
    const out = { before: { d0: ids(t), d1: ids(shiftDate(t, 1)), kcal: calorieTargetForDate(t).calories } };

    // Holiday covering today and tomorrow.
    const ex = markDaysOff(t, shiftDate(t, 1), 'holiday', { label: 'Mexico' });
    out.holiday = {
      d0: ids(t), d1: ids(shiftDate(t, 1)), d2: ids(shiftDate(t, 2)),
      kcal: calorieTargetForDate(t), pg: pgCalorieTargetForDate(t).calories,
      after: calorieTargetForDate(shiftDate(t, 2)).calories,
      home: dayModel(t).workouts.length, homeOff: dayModel(t).isDayOff,
    };
    deleteScheduleException(ex.id);

    // Custom: keep workouts, a number of calories.
    const c = markDaysOff(t, t, 'custom', { calories: '2400', training: 'keep' });
    out.custom = { d0: ids(t), kcal: calorieTargetForDate(t).calories };
    deleteScheduleException(c.id);
    const c2 = markDaysOff(t, t, 'custom', { calories: 'plan', training: 'skip' });
    out.customPlan = { d0: ids(t), kcal: calorieTargetForDate(t).calories };
    deleteScheduleException(c2.id);

    // A "use another schedule" mark is not an OFF day.
    STATE.life.scheduleExceptions.push({ id: 'sw', startDate: t, endDate: t, scheduleId: 'someSchedule', skipAnchors: false, label: '' });
    out.scheduleSwap = { d0: ids(t), kcal: calorieTargetForDate(t).calories };
    STATE.life.scheduleExceptions = STATE.life.scheduleExceptions.filter(e => e.id !== 'sw');

    // A pre-stage-5 day off (no reason) behaves like a preset.
    STATE.life.scheduleExceptions.push({ id: 'old', startDate: t, endDate: t, scheduleId: null, skipAnchors: false, label: 'Vacation' });
    out.legacy = { d0: ids(t), kcal: calorieTargetForDate(t).calories, label: dayOffFor(t).label };
    STATE.life.scheduleExceptions = STATE.life.scheduleExceptions.filter(e => e.id !== 'old');

    // Swaps: today's A -> X only today; the next A day is untouched.
    swapWorkout(t, A.id, X.id);
    out.swap = { d0: ids(t), d2: ids(shiftDate(t, 2)), raw: rawPlannedWorkoutsOn(t).map(e => e.refId), from: plannedWorkoutsOn(t)[0].swappedFrom };
    swapWorkout(t, A.id, B.id);
    out.reswap = { d0: ids(t), count: STATE.workoutSwaps.length };
    undoSwap(t, A.id);
    out.undo = { d0: ids(t), count: STATE.workoutSwaps.length };
    swapWorkout(t, A.id, X.id);
    saveState();
    return out;
  });
  console.log(JSON.stringify(r, null, 1));
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  if (!eq(r.before.d0, ['w_Upper A']) || !eq(r.before.d1, ['w_Lower B']) || r.before.kcal !== 2100) fail('fixture');
  if (r.holiday.d0.length || r.holiday.d1.length) fail('A holiday skips planned workouts');
  if (!eq(r.holiday.d2, ['w_Upper A'])) fail('The rotation keeps its dates after an OFF day (skip, not shift)');
  if (r.holiday.kcal.calories !== 2600 || r.holiday.kcal.source !== 'dayoff') fail('A holiday is at maintenance');
  if (!/Mexico/.test(r.holiday.kcal.label)) fail('The calorie source names the OFF day');
  if (r.holiday.pg !== 2600) fail('The program resolver agrees on OFF days');
  if (r.holiday.after !== 2100) fail('After the OFF days the block target returns');
  if (r.holiday.home !== 0 || !r.holiday.homeOff) fail('Home\'s day view sees the same OFF day');
  if (!eq(r.custom.d0, ['w_Upper A']) || r.custom.kcal !== 2400) fail('Custom: keep workouts, own number');
  if (r.customPlan.d0.length || r.customPlan.kcal !== 2100) fail('Custom: skip workouts, calories as planned');
  if (!eq(r.scheduleSwap.d0, ['w_Upper A']) || r.scheduleSwap.kcal !== 2100) fail('A schedule swap is not an OFF day');
  if (r.legacy.d0.length || r.legacy.kcal !== 2600 || r.legacy.label !== 'Vacation') fail('An old day off acts like a preset');
  if (!eq(r.swap.d0, ['w_Extra X']) || !eq(r.swap.d2, ['w_Upper A'])) fail('A swap is one date only');
  if (!eq(r.swap.raw, ['w_Upper A']) || r.swap.from !== 'w_Upper A') fail('The raw plan is kept; the swap remembers what it replaced');
  if (!eq(r.reswap.d0, ['w_Lower B']) || r.reswap.count !== 1) fail('Re-swapping replaces the swap, not stacks it');
  if (!eq(r.undo.d0, ['w_Upper A']) || r.undo.count !== 0) fail('UNDO restores the plan');

  // UI: the Daily screen marks swaps, the ⋯ sheet marks OFF via the form, and the day shows OFF.
  const ui = await page.evaluate(async () => {
    const tick = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const t = todayStr();
    switchTab('train'); setFitnessSubtab('workouts'); await tick();
    const out = { swapMark: !!document.querySelector('.day-item .swap-mark') };
    openDaySheet(shiftDate(t, 1)); await tick();
    out.sheet = !!document.querySelector('.day-sheet');
    out.swapButtons = [...document.querySelectorAll('.day-sheet .swap-row .btn')].map(b => b.textContent.trim());
    openSwapPicker('w_Lower B'); await tick();
    out.pickerHasRotation = /From this rotation/.test(document.querySelector('.day-sheet').innerText);
    out.pickerOptions = document.querySelectorAll('.day-sheet .swap-pick').length;
    UI.daySheetSwap = null;
    openDayOffForm(); setDayOffForm('reason', 'travel'); await tick();
    document.getElementById('dayOffNote').value = 'Work trip';
    saveDayOffForm(); await tick();
    out.reason = dayOffFor(shiftDate(t, 1)) && dayOffFor(shiftDate(t, 1)).ex.reason;
    closeDaySheet(); if (!(VIEW.weekOpen || {})[shiftDate(t, 1)]) toggleWeekDay(shiftDate(t, 1)); await tick();
    out.dayShowsOff = [...document.querySelectorAll('.train-day-off')].some(el => /OFF · Work trip/.test(el.innerText));
    return out;
  });
  console.log('ui:', ui);
  if (!ui.swapMark) fail('A swapped tile is marked');
  if (!ui.sheet || !ui.swapButtons.includes('SWAP')) fail('The ⋯ sheet lists the day\'s workouts with SWAP');
  if (!ui.pickerHasRotation || ui.pickerOptions !== 2) fail('The picker offers the rotation first, then any workout');
  if (ui.reason !== 'travel') fail('MARK OFF saves the chosen reason');
  if (!ui.dayShowsOff) fail('The day panel shows OFF with its note');

  await page.reload(); await settle(page);
  const persisted = await page.evaluate(() => ({ swaps: STATE.workoutSwaps.length, off: !!dayOffFor(shiftDate(todayStr(), 1)) }));
  if (persisted.swaps !== 1 || !persisted.off) fail('Swaps and OFF days persist');

  if (errors.length) fail(errors.join('\n'));
  await browser.close();
  console.log('test_day_off.js: PASS');
})().catch(e => { console.error(e); process.exit(1); });
