// test_stacks.js — Stacks: a saved, ordered group of workouts done as one.
//
// BUILDER > STACKS creates, reorders and deletes them. A Stack placed on a rotation day expands
// in plannedWorkoutsOn() into one ordinary workout entry per member (so Home, completion and each
// member's own history keep working), and the WORKOUTS grid draws ONE tile for it. Opening the tile
// shows every member on one screen, all closed, one open at a time. Logging inside
// it writes to that member's own log. Deleting a workout drops it from Stacks; deleting a Stack
// drops it from plans.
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

  // ---- Builder ----
  const ids = await page.evaluate(() => {
    STATE.logs = {}; STATE.cardioLogs = {}; STATE.stacks = [];
    const warm = createWorkout('warmup'); warm.name = 'Warm A';
    warm.exercises = [Object.assign(blankRpExercise(), { name: 'Arm Circles', resType: 'bodyweight', sets: 1 })];
    const mob = createWorkout('mobility'); mob.name = 'Hips';
    mob.exercises = [Object.assign(blankRpExercise(), { name: 'Pigeon', resType: 'bodyweight', sets: 1 })];
    const lift = createWorkout('weights', 'P-Zero (GZCL)'); lift.name = 'Lower';
    const z2 = createWorkout('cardio', 'Time/Dist/Cal'); z2.name = 'Zone 2';
    switchTab('train'); NAV.fitnessSubtab = 'builder'; setSetupPanel('workouts'); setSetupSubtab('stacks');
    saveState(); render();
    return { warm: warm.id, mob: mob.id, lift: lift.id, z2: z2.id };
  });
  await settle(page);
  await page.getByRole('button', { name: '+ NEW', exact: true }).click();
  await settle(page);
  await page.getByRole('button', { name: 'Stack', exact: true }).click();
  await settle(page);
  const sid = await page.evaluate(() => STATE.stacks[0] && STATE.stacks[0].id);
  check(!!sid && await page.evaluate(() => VIEW.stackEditId) === sid, 'NEW STACK creates one and opens it for editing', failures);
  await page.locator('.stack-card-open input[type="text"]').fill('Leg Day');
  await page.locator('.stack-card-open input[type="text"]').dispatchEvent('change');
  await settle(page);
  for (const w of ['mob', 'warm', 'lift', 'z2']) {
    await page.getByLabel('Add a workout to Leg Day').selectOption(ids[w]);
    await settle(page);
  }
  check(await page.locator('.stack-member-row').count() === 4, 'four member rows in the builder', failures);
  await page.getByRole('button', { name: 'Move Warm A up' }).click();
  await settle(page);
  const order = await page.evaluate(() => STATE.stacks[0].workoutIds);
  check(JSON.stringify(order) === JSON.stringify([ids.warm, ids.mob, ids.lift, ids.z2]),
    'reorder moves Warm A ahead of Hips: ' + JSON.stringify(order), failures);
  check(await page.evaluate(() => STATE.stacks[0].name) === 'Leg Day', 'rename sticks', failures);

  // ---- Planned on today ----
  const plan = await page.evaluate((sid) => {
    const today = todayStr();
    const weekday = new Date(today + 'T00:00:00').getDay();
    activeProgram().startDate = shiftDate(today, -weekday);
    currentTrainingBlock().exercisePlan = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
    const e = planEntry('stack', sid);
    currentTrainingBlock().exercisePlan[weekday] = [e];
    saveState();
    const day = plannedWorkoutsOn(today);
    return { entryId: e.id, today, day: day.map(x => ({ kind: x.kind, refId: x.refId, stackEntryId: x.stackEntryId })) };
  }, sid);
  check(plan.day.length === 4 && plan.day.every(x => x.kind === 'workout' && x.stackEntryId === plan.entryId),
    'stack plan entry expands into 4 tagged workout entries: ' + JSON.stringify(plan.day), failures);
  check(plan.day.map(x => x.refId).join() === [ids.warm, ids.mob, ids.lift, ids.z2].join(), 'expansion keeps member order', failures);

  await page.evaluate(() => { NAV.fitnessSubtab = 'workouts'; NAV.trainView = GRID_VIEW(); render(); });
  await settle(page);
  const tiles = await page.locator('.today-panel .day-item:has(.stack-mark)').count();
  check(tiles === 1, 'TODAY draws the stack as one button', failures);
  check(await page.locator('.today-panel .day-item .stack-mark').count() === 1, 'the stack button carries the burger mark', failures);
  const loneMemberTiles = await page.evaluate((ids) => [...document.querySelectorAll('.day-item:not(:has(.stack-mark)) > span')]
    .filter(n => ['Warm A', 'Hips', 'Lower', 'Zone 2'].includes(n.textContent.trim())).length, ids);
  check(loneMemberTiles === 0, 'members are not also drawn as their own tiles: ' + loneMemberTiles, failures);

  // ---- Combined screen ----
  await page.evaluate(({ sid, entryId, today }) => openStackLog(sid, today, entryId), { sid, entryId: plan.entryId, today: plan.today });
  await settle(page);
  check(await page.locator('.stack-member').count() === 4, 'combined screen lists 4 members', failures);
  check(await page.locator('.stack-member.open').count() === 0, 'every member starts closed', failures);
  check(await page.evaluate((id) => sessionStatus(getWorkout(id), todayStr()) !== 'partial', ids.warm)
    && await page.evaluate(() => Object.keys(STATE.logs).length) === 0, 'looking at a stack starts no logs', failures);
  await page.locator('.stack-member-head').first().click();
  await settle(page);
  check(await page.locator('.stack-member.open').count() === 1, 'exactly one member open', failures);
  const tv1 = await page.evaluate(() => ({ ...NAV.trainView }));
  check(tv1.openMemberId === ids.warm && tv1.workoutId === ids.warm && tv1.cycle != null, 'tapping the first member opens it and points the view at its log: ' + JSON.stringify(tv1), failures);
  check(await page.locator('.stack-member-body .section-title').count() === 0, 'embedded member hides its own big title', failures);

  // Log the warm-up's one set; it becomes done, and reopening starts closed again.
  const warmLogged = await page.evaluate(async (wid) => {
    const w = getWorkout(wid);
    await new Promise(r => requestAnimationFrame(() => r()));
    const log = getLog(trainCycle(), wid);
    const ex = w.exercises[0];
    log.entries = log.entries || {};
    const key = Object.keys(log.entries).find(k => k.includes(ex.id)) || ex.id;
    const entry = log.entries[key] || (log.entries[key] = {});
    entry.sets = [{ reps: 10, weight: null, done: true }];
    log.complete = true;
    saveState();
    return { key: logKey(trainCycle(), wid), date: log.date, status: sessionStatus(w, todayStr()) };
  }, ids.warm);
  check(!!warmLogged.key && warmLogged.date === plan.today, 'logging inside the stack writes the member\'s own log, dated today: ' + JSON.stringify(warmLogged), failures);
  check(warmLogged.status === 'done', 'warm-up counts as done after logging: ' + warmLogged.status, failures);

  await page.evaluate(({ sid, entryId, today }) => openStackLog(sid, today, entryId), { sid, entryId: plan.entryId, today: plan.today });
  await settle(page);
  check(await page.evaluate(() => NAV.trainView.openMemberId) === null, 'reopening starts with every member closed', failures);
  check(await page.locator('.stack-member-done').count() === 1, 'finished member shows as done', failures);

  // Accordion: open mobility, then cardio; mobility closes and the handlers aim at the cardio log.
  await page.locator('.stack-member-head').nth(1).click();
  await settle(page);
  check(await page.evaluate(() => NAV.trainView.openMemberId) === ids.mob, 'the second member opens', failures);
  await page.locator('.stack-member-head', { hasText: 'Zone 2' }).click();
  await settle(page);
  const tv2 = await page.evaluate(() => ({ ...NAV.trainView }));
  check(tv2.openMemberId === ids.z2 && tv2.cardioId === ids.z2 && tv2.workoutId === null, 'opening a cardio member points the view at its cardio log: ' + JSON.stringify(tv2), failures);
  check(await page.locator('.stack-member.open').count() === 1, 'still exactly one open after switching', failures);
  check(await page.locator('.stack-member-head', { hasText: 'Zone 2' }).getAttribute('aria-expanded') === 'true', 'aria-expanded tracks the open member', failures);
  // Tapping the open one again collapses everything.
  await page.locator('.stack-member-head', { hasText: 'Zone 2' }).click();
  await settle(page);
  check(await page.locator('.stack-member.open').count() === 0, 'tapping the open member collapses it', failures);

  // ---- Home and the Day view: the Stack is ONE row ----
  const dayRows = await page.evaluate(() => {
    switchTab('home'); render();
    const html = renderDayUntimedItems(todayStr());
    const box = document.createElement('div'); box.innerHTML = html;
    return [...box.querySelectorAll('.day-extra-row')].map(r => ({ name: r.querySelector('.day-extra-name').textContent.trim(),
      meta: r.querySelector('.day-extra-meta').textContent.trim(), mark: !!r.querySelector('.stack-mark') }));
  });
  check(dayRows.length === 1 && dayRows[0].name === 'Leg Day' && dayRows[0].mark,
    'Home / Day view list the stack as one marked row: ' + JSON.stringify(dayRows), failures);
  check(dayRows[0] && /Stack/.test(dayRows[0].meta) && /1 of 4/.test(dayRows[0].meta), 'stack row shows progress: ' + (dayRows[0] && dayRows[0].meta), failures);
  await settle(page);
  await page.locator('.day-extra-row', { hasText: 'Leg Day' }).first().click();
  await settle(page);
  check(await page.evaluate(() => NAV.currentTab === 'train' && NAV.trainView.mode === 'stack'), 'tapping the Home row opens the Stack screen', failures);
  const cmp = await page.evaluate(() => CAL_COMPARE_ROWS.find(r => r.label === 'WORKOUT').get(dayModel(todayStr())));
  check(cmp && cmp.includes('Leg Day') && cmp.includes('stack-mark') && !cmp.includes('Hips'), 'Compare days shows the stack as one item: ' + cmp, failures);

  // ---- The rotation planner offers the stack, and shows it as one entry ----
  const planner = await page.evaluate((sid) => {
    const blank = renderPlanWorkoutEntry(0, { id: 'x', kind: 'workout', refId: null });
    const full = renderPlanWorkoutEntry(0, { id: 'y', kind: 'stack', refId: sid });
    return { offered: blank.includes('value="stack:' + sid + '"'), blankHtml: blank, full };
  }, sid);
  check(planner.offered, 'planner select offers the stack', failures);
  check(planner.blankHtml.includes('\u2630 Leg Day'), 'dropdown option is prefixed with the burger glyph', failures);
  check(planner.full.includes('stack-mark'), 'planner stack row carries the burger mark', failures);
  check(planner.full.includes('Leg Day') && planner.full.includes('Warm A') && planner.full.includes('Zone 2'),
    'planner shows a stack entry with its name and members', failures);

  // ---- Deleting a workout drops it from the stack ----
  await page.evaluate((wid) => { deleteWorkout(wid); confirmYes(); }, ids.mob);
  await settle(page);
  const afterWDel = await page.evaluate(() => ({ ids: STATE.stacks[0].workoutIds, n: plannedWorkoutsOn(todayStr()).length }));
  check(!afterWDel.ids.includes(ids.mob) && afterWDel.n === 3, 'deleted workout leaves the stack and the day: ' + JSON.stringify(afterWDel), failures);

  // ---- Deleting the stack drops it from plans ----
  await page.evaluate((sid) => { deleteStack(sid); confirmYes(); }, sid);
  await settle(page);
  const afterSDel = await page.evaluate(() => ({ s: STATE.stacks.length, n: plannedWorkoutsOn(todayStr()).length,
    raw: Object.values(currentTrainingBlock().exercisePlan).flat().filter(e => e.kind === 'stack').length }));
  check(afterSDel.s === 0 && afterSDel.n === 0 && afterSDel.raw === 0, 'deleted stack leaves every plan: ' + JSON.stringify(afterSDel), failures);

  // ---- Persistence: an old save with no `stacks` gains []. ----
  const migrated = await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY));
    delete raw.stacks;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(raw));
    loadState();
    return Array.isArray(STATE.stacks) && STATE.stacks.length === 0;
  });
  check(migrated, 'loadState() gives an old save stacks: []', failures);

  await browser.close();
  const all = [...errors, ...failures];
  if (all.length) { console.error('FAIL test_stacks:\n  ' + all.join('\n  ')); process.exit(1); }
  console.log('PASS test_stacks');
})().catch(e => { console.error(e); process.exit(1); });
