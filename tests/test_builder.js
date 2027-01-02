// BUILDER: TRAINING (Programs, Exercises) and DIET (Meals, Meal plans).
//
// 1. Four buttons; each opens its list. 2. Filter by type and format. 3. A program's page, its workouts, and the way
// back. 4. A new workout made from a program's day lands on that day. 5. An exercise's page. 6. Meal plans: by day or
// training/rest, tagged, linked from a phase (so editing the plan changes the phase), saved from a phase, deleted.

const { chromium } = require('playwright');
const path = require('path');
const APP_PATH = 'file://' + path.resolve(__dirname, '..', 'index.html');
const { settle, installPhaseShim, pinClock } = require('./helpers.js');
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', r => r.request().url().startsWith('file://') ? r.continue() : r.abort());
  await installPhaseShim(page);
  await pinClock(page);   // Monday 2026-06-15
  await page.goto(APP_PATH);
  await settle(page);
  const click = async n => { await page.getByRole('button', { name: n, exact: true }).first().click(); await settle(page); };
  const run = async (f, a) => { const r = await page.evaluate(f, a); await settle(page); return r; };
  const rows = s => page.locator(s).allInnerTexts().then(l => l.map(x => x.replace(/\s+/g, ' ').trim()));
  const fits = async m => eq(await page.evaluate(() => document.documentElement.scrollWidth), 360, m + ' fits');

  // ---- 1 ----
  await run(() => { ensureTab('train'); setFitnessSubtab('builder'); });
  eq(await rows('.builder-nav button'), ['PROGRAMS', 'EXERCISES', 'MEALS', 'MEAL PLANS'], 'one row');
  for (const n of ['EXERCISES', 'MEALS', 'MEAL PLANS', 'PROGRAMS']) {
    await click(n);
    eq([await rows('.builder-nav button.active'), (await rows('.builder-head .subtle-label'))[0]], [[n], n], n); await fits(n);
  }

  // ---- 2 ----
  await click('+ NEW'); await click('GZCL'); await click('CREATE');
  await click('\u2039 PROGRAMS'); await click('+ NEW'); await click('Couch to 5K'); await click('\u2039 PROGRAMS');
  await click('+ NEW'); await click('Strength'); await click('5/3/1');
  eq(await rows('.builder-back'), ['\u2039 PROGRAMS'], 'a one-off opens, and goes back to the list'); await click('\u2039 PROGRAMS');
  await click('+ NEW'); await click('Mobility'); await click('Start blank'); await click('\u2039 PROGRAMS');
  const cards = () => rows('#trainingResults .builder-card-top'), ones = () => rows('#trainingResults .builder-row span');
  eq([await cards(), await ones()], [['Jacked & Tan 2.0 Strength \u00b7 GZCL', 'Couch to 5K Cardio \u00b7 Couch to 5K'], ['Strength \u00b7 5/3/1', 'Mobility']], 'type and format'); await fits('the list');
  await page.getByLabel('Format', { exact: true }).selectOption('5/3/1'); await settle(page);
  eq([(await cards()).length, await ones()], [0, ['Strength \u00b7 5/3/1']], 'by format');
  await page.getByLabel('Type', { exact: true }).selectOption('cardio'); await settle(page);
  eq([(await cards()).length, (await ones()).length, await page.getByLabel('Format', { exact: true }).inputValue()], [1, 0, ''], 'a new type clears the format');
  await page.getByLabel('Type', { exact: true }).selectOption(''); await settle(page);

  // ---- 3 and 4 ----
  await page.locator('#trainingResults .stack-card').first().click(); await settle(page);
  eq(await page.locator('.builder-nav').count(), 0, 'an open item has the page to itself'); await fits('a program');
  const wid = await run(() => { const w = wpWorkouts(workoutProgramById(VIEW.wpEditId))[0]; editWorkout(w.id); return w.id; });
  eq(await rows('.builder-back'), ['\u2039 Jacked & Tan 2.0'], 'back to its program');
  await run(() => { window.B = builderItemKey(); goBack(); });
  eq(await page.evaluate(() => builderItemKey()), await page.evaluate(() => 'program:' + STATE.workoutPrograms[0].id), 'the app\u2019s own Back does the same');
  await run(id => editWorkout(id), wid); await click('\u2039 Jacked & Tan 2.0');
  await page.getByLabel('Add to Day 3', { exact: true }).selectOption('new'); await settle(page);
  await click('Warmup'); await click('Start blank');
  eq([await rows('.builder-back'), await page.evaluate(() => STATE.workoutPrograms[0].days[2].map(wpItemName))], [['\u2039 Jacked & Tan 2.0'], [await page.evaluate(() => builderOpenWorkout().name)]], 'made on that day');

  // ---- 5 ----
  await run(() => {
    const w = createWorkout('weights', 'Hypertrophy (RP Strength)'); w.name = 'Push'; w.exercises = [Object.assign(blankRpExercise(), { liftId: 'bb-bench', name: 'Barbell Bench Press', muscle: 'Chest' })];
    openWorkoutLog(w.id, todayStr()); const l = getLog(NAV.trainView.cycle, w.id); l.date = todayStr();
    l.entries[w.exercises[0].id] = { sets: [{ weight: 185, reps: 8 }, { weight: 205, reps: 3 }] }; saveState();
    NAV.trainView = GRID_VIEW(); setFitnessSubtab('builder'); openBuilderSection('exercises');
  });
  await page.getByLabel('Search exercises').fill('barbell bench');
  await page.locator('#exrow-bb-bench').click(); await settle(page);
  const ex = (await page.locator('.screen').innerText()).replace(/\s+/g, ' ');
  for (const t of ['Heaviest 205 lb \u00d7 3', 'For 5 or more 185 lb \u00d7 8', '185\u00d78, 205\u00d73', 'Push']) if (!ex.includes(t)) throw new Error(`exercise page should say "${t}": ${ex}`);
  await click('+ T1 MAX'); eq(await page.evaluate(() => [!!liftMax('bb-bench', 't1'), VIEW.exerciseId]), [true, 'bb-bench'], 'a max is added in place'); await fits('an exercise');
  await run(() => { const l = addCustomLift('Sandbag Carry', 'Back'); openExercise(l.id); });
  await page.getByLabel('Name', { exact: true }).fill('Sandbag Walk'); await page.getByLabel('Name', { exact: true }).blur(); await settle(page);
  await click('DELETE EXERCISE'); await run(() => confirmYes());
  eq(await page.evaluate(() => [STATE.lifts.length, builderItemKey()]), [0, null], 'your own can be renamed and deleted');

  // ---- 6 ----
  await run(() => { ['Oats', 'Bowl', 'Stew'].forEach((n, i) => STATE.diet.meals.push({ id: 'm' + i, name: n, items: [{ id: 'i', foodId: 'chicken_breast', qty: 100, unit: 'g' }] })); STATE.extraWorkouts = []; openBuilderSection('mealplans'); });
  await click('+ NEW'); await page.getByLabel('Name', { exact: true }).fill('Lean'); await page.getByLabel('Name', { exact: true }).blur(); await settle(page);
  await click('CUT'); await click('TRAINING / REST');
  const pick = async (i, v) => { await page.getByRole('button', { name: '+ ADD MEAL' }).nth(i).click(); await settle(page); await page.getByLabel('Select a meal').selectOption(v); await settle(page); };
  await pick(0, 'm0'); await pick(1, 'm1'); await fits('a meal plan');
  eq(await page.evaluate(() => { const p = STATE.mealPlans[0]; return [p.tag, p.split[0].map(e => e.mealId), p.split[1].map(e => e.mealId)]; }), ['cut', ['m0'], ['m1']], 'training and rest days');
  await page.getByRole('button', { name: 'COPY' }).first().click(); await settle(page); await page.getByRole('button', { name: 'PASTE' }).nth(1).click(); await settle(page); await run(() => confirmYes());
  eq(await page.evaluate(() => STATE.mealPlans[0].split[1].map(e => e.mealId)), ['m0'], 'copy and paste');
  const on = () => page.evaluate(() => [0, 1].map(n => plannedMealsOn(shiftDate(todayStr(), n)).map(e => e.mealId).join()));
  await run(() => { STATE.mealPlans[0].split[1][0].mealId = 'm1'; const b = currentNutritionBlock(); window.BID = b.id; b.mealPlan[1] = [mealPlanEntry('m2')]; exercisePlanInEffect(todayStr()).plan[0] = [planEntry('workout', STATE.workouts.find(w => w.type === 'weights').id)]; setFitnessSubtab('phases'); editBlockPlan(b.id); });
  eq(await on(), ['m2', ''], 'a phase\u2019s own days');
  await click('SAVE AS A MEAL PLAN');
  eq([await on(), await page.evaluate(() => [STATE.mealPlans.length, blockEntry(BID).block.mealPlanId === STATE.mealPlans[1].id])], [['m2', ''], [2, true]], 'saved, and now linked');
  await page.getByLabel('Meal plan', { exact: true }).selectOption({ label: 'Lean' }); await settle(page); await fits('the phase');
  eq(await on(), ['m0', 'm1'], 'Monday trains, Tuesday rests');
  await run(() => { STATE.mealPlans[0].split[0] = [mealPlanEntry('m2')]; saveState(); });
  eq((await on())[0], 'm2', 'the plan is linked, not copied');
  await run(() => { deleteMeal('m2'); confirmYes(); }); eq((await on())[0], '', 'a deleted meal leaves the plans too');
  await run(() => openBuilderSection('mealplans')); await run(() => { setFitnessSubtab('builder'); });
  await page.getByLabel('Tag', { exact: true }).selectOption('cut'); await settle(page);
  eq(await rows('#mealPlanResults b'), ['Lean'], 'filter by tag');
  const saved = await page.evaluate(() => { saveState(); return JSON.stringify(STATE.mealPlans); });
  await run(() => { deleteMealPlan(STATE.mealPlans[0].id); confirmYes(); });
  eq(await page.evaluate(() => [STATE.mealPlans.length, blockEntry(BID).block.mealPlanId, plannedMealsOn(todayStr()).length]), [1, null, 0], 'deleting a plan hands the phase back its own days');
  await run(s => { STATE.mealPlans = JSON.parse(s); saveState(); }, saved);
  await page.reload(); await settle(page);
  eq(await page.evaluate(() => JSON.stringify(STATE.mealPlans)), saved, 'reload');

  if (errors.length) throw new Error(errors.join('\n'));
  console.log('test_builder.js: PASS');
  await browser.close();
})().catch(e => { console.error('test_builder.js: FAIL\n' + e.message); process.exit(1); });
