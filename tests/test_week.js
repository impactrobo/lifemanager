// test_week.js — the WEEK screen (src/app-week.js): TODAY first, the week's days as headers that open, workouts and
// meals in two columns, ticking a planned meal counts it, + adds one for the day, and the week's output.
const { chromium } = require('playwright');
const { settle, pinClock, installPhaseShim, APP_PATH: fromHelpers } = require('./helpers');
const path = require('path');
const APP_PATH = fromHelpers || 'file://' + path.join(__dirname, '..', 'index.html');
const check = (ok, msg) => { if (!ok) throw new Error(msg); console.log('ok:', msg); };

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', r => r.request().url().startsWith('file://') ? r.continue() : r.abort());
  await installPhaseShim(page);
  await pinClock(page);   // Monday 2026-06-15
  await page.goto(APP_PATH);
  await settle(page);

  await page.evaluate(() => {
    const mk = (name, type, style) => { const w = createWorkout(type, style); w.name = name; return w; };
    const up = mk('Upper', 'weights', 'Hypertrophy'), run = mk('Easy run', 'cardio', 'Time/Dist/Cal'), hiit = mk('Sprints', 'cardio', 'Interval');
    up.exercises = [Object.assign(blankRpExercise(), { name: 'Bench Press', muscle: 'Chest' })];
    window.T = { up: up.id, run: run.id, hiit: hiit.id, x: up.exercises[0].id };
    STATE.stacks = [{ id: 'st', name: 'Double', workoutIds: [run.id, hiit.id] }];
    STATE.diet.meals.push({ id: 'oats', name: 'Oats', items: [{ id: 'a', foodId: 'white_rice', qty: 100, unit: 'g' }] }, { id: 'bowl', name: 'Bowl', items: [{ id: 'b', foodId: 'chicken_breast', qty: 200, unit: 'g' }] });
    const p = addWorkoutProgram('P', [[{ id: uid(), kind: 'workout', refId: up.id }], [{ id: uid(), kind: 'workout', refId: run.id }], [], [], [], [], []]);
    STATE.programRuns = [{ id: 'r', programId: p.id, startDate: '2026-06-15', weeks: 4, deload: false, fresh: true, replacesPhase: false, orders: [], endedOn: null, closed: false }];
    const plan = currentTrainingBlock(), meals = mealPlanInEffect(todayStr());
    window.M = { plan: !!plan, meals: !!(meals && meals.plan) };
    plannedMealsOn = d => dayOffSkipsWorkouts(d) ? [] : [{ id: 'pm1', mealId: 'oats' }, { id: 'pm2', mealId: 'bowl' }];
    STATE.diet.tdee = 2000;
    saveState(); switchTab('train');
  });
  await settle(page);

  // ---- Layout ----
  const lay = await page.evaluate(() => ({
    firstPanel: document.querySelector('.screen .panel').className,
    days: [...document.querySelectorAll('.week-day-head b')].map(b => b.textContent),
    open: document.querySelectorAll('.week-day .day-cols').length,
    today: [...document.querySelectorAll('.today-panel .day-item > span')].map(x => x.textContent.trim()),
    all: /ALL WORKOUTS/.test(document.getElementById('app').innerText),
    wide: document.documentElement.scrollWidth > innerWidth,
    logs: Object.keys(STATE.logs).length, food: Object.keys(STATE.diet.foodLog).length,
  }));
  check(/today-panel/.test(lay.firstPanel), 'TODAY comes first');
  check(lay.days.join() === 'Mon 15,Tue 16,Wed 17,Thu 18,Fri 19,Sat 20,Sun 21' && lay.open === 0, 'the days follow in order, all closed');
  check(lay.today.join() === 'Upper,Oats,Bowl', 'TODAY lists the workout and both meals: ' + lay.today);
  check(!lay.all && !lay.wide, 'no All Workouts list, nothing wider than the phone');
  check(lay.logs === 0 && lay.food === 0, 'looking creates no logs');
  await page.locator('.week-day-head').nth(1).click(); await settle(page);
  check(await page.locator('.week-day .day-cols').count() === 1 && /Easy run/.test(await page.locator('.week-day .day-cols').innerText()), 'a header opens its day');

  // ---- Past days ----
  await page.evaluate(() => changeTrainWeek(-1)); await settle(page);
  check(await page.locator('.week-day.past').count() === 7, 'last week is greyed');
  await page.locator('.week-day-head').nth(2).click(); await settle(page);
  check(await page.locator('.week-day .day-cols').count() === 1, 'and still opens');
  await page.evaluate(() => changeTrainWeek(1)); await settle(page);

  // ---- Ticking a planned meal ----
  const ticks = page.locator('.today-panel .day-tick');
  await ticks.nth(1).click(); await settle(page);
  const eaten = await page.evaluate(() => ({ cal: Math.round(computeMealTotals(STATE.diet.foodLog[todayStr()]).cal), want: Math.round(computeMealTotals(STATE.diet.meals[1].items).cal), n: document.querySelectorAll('.today-panel .day-item').length,
    shown: document.querySelector('.today-panel .day-total b').textContent, tick: [...document.querySelectorAll('.today-panel .day-tick')].map(t => t.getAttribute('aria-checked')).join() }));
  check(eaten.cal === eaten.want && eaten.shown === String(eaten.want) && eaten.tick === 'false,true', 'ticking counts its calories: ' + JSON.stringify(eaten));
  check(eaten.n === 3, 'and the meal is not listed twice');
  await ticks.nth(1).click(); await settle(page);
  check(await page.evaluate(() => STATE.diet.foodLog[todayStr()].length) === 0, 'unticking takes it out');
  await ticks.nth(1).click(); await settle(page);
  await page.evaluate(() => updateLogItemQty(STATE.diet.foodLog[todayStr()][0].id, '300')); await settle(page);
  await ticks.nth(1).click(); await settle(page);
  check(await page.evaluate(() => STATE.diet.foodLog[todayStr()].length === 1 && !document.getElementById('confirmOverlay').classList.contains('hidden')), 'amounts you changed are not dropped without asking');
  await page.evaluate(() => confirmYes()); await settle(page);
  check(await page.evaluate(() => STATE.diet.foodLog[todayStr()].length) === 0, 'and go once you say yes');

  // ---- + meal: counted, not saved unless asked ----
  await page.locator('.today-panel .day-add').nth(1).click(); await settle(page);
  await page.fill('#overlayRoot input[placeholder^="Search foods"]', 'broccoli');
  await page.locator('#dietLogFoodPicker .row').first().click(); await settle(page);
  check(await page.evaluate(() => !(STATE.diet.foodLog[todayStr()] || []).length), 'nothing counts until you submit');
  await page.evaluate(() => closeMealSheet()); await settle(page);
  await page.locator('.today-panel .day-add').nth(1).click(); await settle(page);
  check(await page.evaluate(() => VIEW.mealNow.items.length) === 1, 'closing by mistake keeps what you had');
  await page.click('#overlayRoot .phase-modal-foot .btn-primary'); await settle(page);
  const adhoc = await page.evaluate(() => ({ log: STATE.diet.foodLog[todayStr()].length, meals: STATE.diet.meals.length, row: document.querySelector('.today-panel').innerText.includes('Broccoli') }));
  check(adhoc.log === 1 && adhoc.meals === 2 && adhoc.row, 'it is added to the day and not saved as a meal: ' + JSON.stringify(adhoc));
  await page.evaluate(() => { openMealSheet(todayStr(), 'new'); addFoodToMealNow('banana'); VIEW.mealNow.name = 'Snack'; VIEW.mealNow.save = true; submitMealNow(); });
  check(await page.evaluate(() => STATE.diet.meals.some(m => m.name === 'Snack' && m.items[0].foodId === 'banana')), 'saving it is an option');

  // ---- + workout ----
  await page.evaluate(() => openAddWorkout('2026-06-17')); await settle(page);
  check(/Upper/.test(await page.locator('#overlayRoot').innerText()) && /Double/.test(await page.locator('#overlayRoot').innerText()), 'the + lists workouts and stacks from Builder');
  await page.locator('#overlayRoot .swap-pick', { hasText: 'Upper' }).click(); await settle(page);
  const extra = await page.evaluate(() => ({ plan: plannedWorkoutsOn('2026-06-17').map(e => e.refId), next: plannedWorkoutsOn('2026-06-24').length, logs: Object.keys(STATE.logs).length, up: T.up, home: dayModel('2026-06-17').workouts.length }));
  check(extra.plan.join() === extra.up && extra.next === 0 && extra.home === 1, 'it is on that day only, and Home sees it: ' + JSON.stringify(extra));
  check(extra.logs === 0, 'adding one starts no session');
  check(await page.evaluate(() => { markDaysOff('2026-06-17', '2026-06-17', 'holiday', {}); return plannedWorkoutsOn('2026-06-17').length; }) === 1, 'a day off does not hide what you added');
  await page.evaluate(() => { addExtraWorkout('2026-06-18', 'stack', 'st'); toggleWeekDay('2026-06-18'); }); await settle(page);
  check(await page.locator('.week-day .stack-mark').count() === 1, 'a stack shows as one button');
  await page.locator('.week-day .day-x').click(); await settle(page);
  check(await page.evaluate(() => plannedWorkoutsOn('2026-06-18').length) === 0, 'the × takes it off again');

  // ---- A logged workout without a plan, and the week's output ----
  await page.evaluate(() => {
    openWorkoutLog(T.up, todayStr()); _doRender();
    getLog(NAV.trainView.cycle, T.up).entries[T.x] = { sets: [{ weight: 100, reps: 10 }, { weight: 100, reps: 9 }] };
    openCardioLog(T.run, todayStr()); _doRender(); getCardioLog(NAV.trainView.cycle, T.run).actualMinutes = 30;
    openCardioLog(T.hiit, todayStr()); _doRender(); getCardioLog(NAV.trainView.cycle, T.hiit).actualMinutes = 12;
    saveState(); NAV.trainView = GRID_VIEW(); VIEW.weekOutputOpen = true; render();
  });
  await settle(page);
  const out = await page.evaluate(() => ({ day: document.querySelector('.today-panel').innerText, o: weekOutput('2026-06-15').cardio, text: document.querySelector('.block-stats').innerText.replace(/\s+/g, ' '),
    chest: weekOutput('2026-06-15').rows.find(r => r.muscle === 'Chest'), last: weekOutput('2026-06-08').sets }));
  check(/Easy run/.test(out.day) && /Sprints/.test(out.day), 'sessions you logged without a plan show on the day');
  check(out.o.hiit === 12 && out.o.liss === 30 && /Total 42/.test(out.text), 'cardio minutes, HIIT and LISS: ' + JSON.stringify(out.o));
  check(out.chest.sets === 2 && out.chest.days === 1 && out.last === 0, 'sets and days per muscle, for the week shown');
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + 'week.png', fullPage: true });

  // ---- Persistence, old saves, Hobbies ----
  await page.evaluate(() => { const s = STATE.extraWorkouts.length; saveState(); window.__n = s; });
  await page.reload(); await settle(page);
  check(await page.evaluate(() => STATE.extraWorkouts.length) === 1, 'the added workout survives a reload');
  const old = await page.evaluate(() => { switchTab('home'); _doRender(); STATE.settings.defaultPage = 'hobbies'; return { bar: [...document.querySelectorAll('#tabbar button')].map(b => b.textContent.trim()).join('/'), land: initialTab() }; });
  check(old.bar === 'PROD/WELLNESS/FINANCIAL/NOTES' && old.land === 'home', 'HOBBIES has no button, and opening to it lands on Home: ' + JSON.stringify(old));

  await browser.close();
  if (errors.length) { console.log('ERRORS:', errors); process.exit(1); }
  console.log('test_week.js: PASS');
})().catch(e => { console.error(e); process.exit(1); });
