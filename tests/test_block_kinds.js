// test_block_kinds.js — Phases & Blocks stage 4: block types that set their own calories.
//
//   Diet break / Maintain  -> maintenance
//   Cut / Bulk             -> maintenance -/+ the rate (AUTO), re-set when the type or rate changes
//   Reverse                -> weekly steps from the block before it up to maintenance
//   PIN                    -> your number wins and survives type/rate changes; AUTO un-pins
//   Retest                 -> a selectable training block, flagged on the workout screen
// No weigh-ins are logged, so "maintenance" is exactly STATE.diet.tdee and the numbers are exact.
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

  // A Phase that started 3 weeks ago: a 3-week cut (ends yesterday), then whatever we test.
  const r = await page.evaluate(() => {
    const t = todayStr();
    STATE.weightLog = [];
    STATE.diet.tdee = 2600;
    const p = activeProgram();
    p.startDate = shiftDate(t, -21);
    p.weeks = null;
    const cut = newNutritionBlock({ kind: 'cut', label: 'Cut', weeks: 3, weightGoal: newWeightGoal({ direction: 'deficit', ratePctPerWeek: 0.5 }), calorieTarget: 2000, pinned: true });
    const next = newNutritionBlock({ kind: 'maintain', label: 'Maintain', weeks: 4, weightGoal: newWeightGoal({ direction: 'maintain', ratePctPerWeek: 0 }) });
    p.nutrition.blocks = [cut, next];
    saveState();
    const out = {};
    const kcal = (d) => calorieTargetForDate(d).calories;
    const pg = (d) => pgCalorieTargetForDate(d).calories;

    out.maintenanceAuto = kcal(t);
    setNutritionBlockKind(next.id, 'dietBreak');
    out.dietBreak = { kcal: kcal(t), stored: next.calorieTarget, label: next.label, kind: next.kind };

    setNutritionBlockKind(next.id, 'reverse');
    out.reverse = [0, 7, 14, 21].map(d => kcal(shiftDate(t, d)));
    out.reversePg = [0, 7, 14, 21].map(d => pg(shiftDate(t, d)));
    out.reverseStored = next.calorieTarget;

    // Pin: a typed number wins, survives a type change, AUTO releases it.
    pinBlockCalories(next.id, '2300');
    out.pinned = { kcal: kcal(shiftDate(t, 14)), pinned: next.pinned };
    setNutritionBlockKind(next.id, 'maintain');
    out.pinSurvivesKind = next.calorieTarget;
    unpinBlockCalories(next.id);
    out.unpinned = { kcal: kcal(t), pinned: next.pinned };

    // A Bulk with no weigh-ins uses today's trend weight; none here, so it needs a weight first.
    STATE.weightLog = [{ id: 'w1', date: shiftDate(t, -1), weightLb: 200 }];
    setNutritionBlockKind(next.id, 'bulk');
    updateWeightGoalRate(next.id, '0.25');           // 0.25% of 200 lb = 0.5 lb/wk = +250/day
    out.bulk = kcal(t);

    // Quick adds: a Reverse sized from the gap (2000 -> 2600 at ~125/wk = 5 weeks).
    p.nutrition.blocks = [cut];
    cut.weeks = 3;
    addNutritionKindBlock('reverse', p.id);
    const rev = p.nutrition.blocks[1];
    out.quickReverse = { kind: rev.kind, weeks: rev.weeks };
    addNutritionKindBlock('dietBreak', p.id);
    out.quickBreak = { kind: p.nutrition.blocks[2].kind, weeks: p.nutrition.blocks[2].weeks };

    // Retest: selectable, adds as a 1-week block with a copied plan, flagged on the workout screen.
    const tb = p.training.blocks[0];
    tb.weeks = 3;
    addBlockToTrack('training', 'retest', p.id);
    const rt = p.training.blocks[1];
    out.retest = { kind: rt.kind, weeks: rt.weeks, label: rt.label, hasPlan: !!rt.exercisePlan, today: dateIsRetestWeek(t) };
    saveState();
    return out;
  });
  console.log(JSON.stringify(r, null, 1));

  if (r.maintenanceAuto !== 2600) fail('A Maintain block with no number is at maintenance');
  if (r.dietBreak.kcal !== 2600 || r.dietBreak.stored !== 2600) fail('Diet break sets itself to maintenance');
  if (r.dietBreak.label !== 'Diet break') fail('A default label follows the type');
  if (r.reverse.join() !== '2150,2300,2450,2600') fail('Reverse steps weekly from 2000 to 2600: ' + r.reverse);
  if (r.reversePg.join() !== r.reverse.join()) fail('The program resolver must agree on the ramp');
  if (r.reverseStored !== null) fail('A Reverse holds no single number');
  if (r.pinned.kcal !== 2300 || !r.pinned.pinned) fail('A typed number pins and wins over the ramp');
  if (r.pinSurvivesKind !== 2300) fail('A pinned number survives a type change');
  if (r.unpinned.kcal !== 2600 || r.unpinned.pinned) fail('AUTO un-pins and re-derives');
  if (r.bulk !== 2850) fail('Bulk = maintenance + rate (2600 + 250), got ' + r.bulk);
  if (r.quickReverse.kind !== 'reverse' || r.quickReverse.weeks !== 5) fail('+ REVERSE sizes itself from the gap');
  if (r.quickBreak.kind !== 'dietBreak' || r.quickBreak.weeks !== 2) fail('+ DIET BREAK is two weeks');
  if (r.retest.kind !== 'retest' || r.retest.weeks !== 1 || r.retest.label !== 'Retest' || !r.retest.hasPlan) fail('+ RETEST adds a 1-week block with its own plan');
  if (!r.retest.today) fail('This week should read as a retest week');

  // UI: the editor shows the type select, AUTO/PINNED and the ramp; the workout grid flags retest.
  const ui = await page.evaluate(async () => {
    const tick = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    switchTab('train'); setFitnessSubtab('phases'); setPhasesSubtab('current');
    await tick();
    const trackBtns = [...document.querySelectorAll('button')].map(b => b.textContent.trim());
    const rev = activeProgram().nutrition.blocks[1];
    openBlock(rev.id); await tick();
    const ed = document.getElementById('app').innerText;
    const out = {
      quickAdds: ['+ DIET BREAK', '+ REVERSE', '+ RETEST'].every(x => trackBtns.includes(x)),
      typeSelect: [...document.querySelectorAll('select')].some(s => [...s.options].some(o => o.value === 'reverse') && s.value === 'reverse'),
      autoChip: !!document.querySelector('.cal-mode-auto'),
      rampSteps: document.querySelectorAll('.reverse-ramp span').length,
      mentionsMaint: /maintenance/i.test(ed),
    };
    closeBlock();
    openBlock(activeProgram().training.blocks[1].id); await tick();
    out.retestOption = [...document.querySelectorAll('select')].some(s => s.value === 'retest');
    closeBlock();
    setFitnessSubtab('workouts'); await tick();
    out.banner = /RETEST WEEK/.test(document.getElementById('app').innerText);
    return out;
  });
  console.log('ui:', ui);
  if (!ui.quickAdds) fail('Tracks offer + DIET BREAK / + REVERSE / + RETEST');
  if (!ui.typeSelect) fail('The nutrition editor has a Type select set to Reverse');
  if (!ui.autoChip) fail('An un-pinned block shows AUTO');
  if (ui.rampSteps !== 5) fail('The Reverse editor lists its weekly steps');
  if (!ui.retestOption) fail('Retest is selectable as a training type');
  if (!ui.banner) fail('The workout screen flags a retest week');

  if (errors.length) fail(errors.join('\n'));
  await browser.close();
  console.log('test_block_kinds.js: PASS');
})().catch(e => { console.error(e); process.exit(1); });
