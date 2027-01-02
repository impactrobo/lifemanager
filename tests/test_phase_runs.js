// Programs picked from inside a phase (app-phase-runs.js).
// 1. + PROGRAM in a planned phase: starts with it, fills its length, shows on the phase and the calendar. 2. Lifting programs
// queue up; one that overruns says so. 3. Moving the phase moves its programs. 4. Deleting the phase cancels what hasn't
// started and leaves the rest. 5. In a running phase it starts today, and hides the block's lifting.
const { chromium } = require('playwright');
const path = require('path');
const { settle, pinClock } = require('./helpers.js');
const APP_PATH = 'file://' + path.resolve(__dirname, '..', 'index.html');
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', r => r.request().url().startsWith('file://') ? r.continue() : r.abort());
  await pinClock(page);   // Monday 2026-06-15
  await page.goto(APP_PATH);
  await settle(page);
  const run = async (f, a) => { const r = await page.evaluate(f, a); await settle(page); return r; };
  const click = async n => { await page.getByRole('button', { name: n, exact: true }).first().click(); await settle(page); };
  const sheet = page.locator('.day-sheet');
  const pick = async n => { await click('+ PROGRAM'); await sheet.locator('.builder-row', { hasText: n }).click(); await settle(page); };
  const shot = async n => { if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + n + '.png', fullPage: n === 'phase' }); };
  const fits = async m => eq(await page.evaluate(() => document.documentElement.scrollWidth), 360, m + ' fits');

  await run(() => {
    const mk = (n, type, style, weeks) => { const w = createWorkout(type, style); w.name = n + ' day'; const p = addWorkoutProgram(n, [[{ id: uid(), kind: 'workout', refId: w.id }], [], [], [], [], [], []]); p.weeks = weeks; };
    mk('Alpha', 'weights', 'Free Entry', 4); mk('Beta', 'weights', 'Free Entry', 10); mk('Jog', 'cardio', 'Time/Dist/Cal', null);
    const now = newProgram({ name: 'Now', startDate: todayStr(), weeks: 2 }), cut = newProgram({ name: 'Cut', startDate: '2026-07-06', weeks: 12 });
    STATE.programs = [now, cut]; window.CUT = cut.id; window.NOW = now.id;
    saveState(); goToPhases(); viewPhase(cut.id);
  });
  const runs = () => page.evaluate(() => allProgramRuns().map(r => [workoutProgramById(r.programId).name, r.startDate, r.weeks, r.phaseId === CUT ? 'cut' : r.phaseId === NOW ? 'now' : r.phaseId]));
  const on = d => page.evaluate(d => plannedWorkoutsOn(d).map(e => getWorkout(e.refId).name), d);

  // ---- 1 ----
  await pick('Alpha'); await shot('form'); await fits('the form'); await click('START');
  eq([await runs(), await on('2026-06-29'), await on('2026-07-06'), await on('2026-08-03')], [[['Alpha', '2026-07-06', 4, 'cut']], [], ['Alpha day'], []], 'starts with its phase');
  eq([await sheet.count(), (await page.locator('.phase-run').innerText()).replace(/\s+/g, ' ')], [0, 'Alpha Jul 6 \u2013 Aug 2 NEXT'], 'shown on the phase');

  // ---- 2 ----
  await pick('Beta');
  eq([await page.getByLabel('Day 1 is').inputValue(), await sheet.getByText('Ends 2 weeks after Cut does.').count()], ['2026-08-03', 1], 'queues behind the first and says it overruns');
  await page.getByLabel('Weeks', { exact: true }).fill('8'); await page.getByLabel('Weeks', { exact: true }).blur(); await settle(page);
  eq(await sheet.getByText('after Cut does').count(), 0, 'fits'); await click('START');
  await pick('Jog');
  eq([await page.getByLabel('Day 1 is').inputValue(), await page.getByLabel('Weeks', { exact: true }).inputValue()], ['2026-07-06', '12'], 'cardio runs alongside, for the whole phase');
  await click('START'); await shot('phase'); await fits('the phase');
  eq(await on('2026-08-03'), ['Beta day', 'Jog day'], 'both on the calendar');
  eq([await page.locator('.pbar-program').count(), await page.locator('.pbar-row-training').count()], [3, 0], 'on the phase bar');
  await click('+ PROGRAM');
  eq(await sheet.locator('.builder-row:disabled').count(), 3, 'one run of a program at a time'); await page.getByRole('button', { name: 'Close' }).click(); await settle(page);

  // ---- 3 ----
  await run(() => setProgramStart(CUT, '2026-07-13'));
  eq([(await runs()).map(r => r[1]), await on('2026-07-06'), await on('2026-07-13')], [['2026-07-13', '2026-08-10', '2026-07-13'], [], ['Alpha day', 'Jog day']], 'programs move with the phase');
  eq(await page.evaluate(() => allProgramRuns().every(r => r.orders[0].from === r.startDate)), true, 'their weekday orders too');

  // ---- 4 and 5 ----
  await run(() => {
    const w = createWorkout('weights', 'Free Entry'); w.name = 'Block day';
    const b = newTrainingBlock({ weeks: 2 }); b.exercisePlan[0] = [planEntry('workout', w.id)]; programById(NOW).training.blocks.push(b);
    allProgramRuns().splice(0, 1); viewPhase(null);
  });
  eq(await on('2026-06-15'), ['Block day'], 'the block\u2019s own');
  await pick('Alpha'); eq(await page.getByLabel('Hide my Phase\u2019s own workouts while this runs').isChecked(), true, 'takes over the lifting'); await click('START');
  eq([(await runs()).pop(), await on('2026-06-15')], [['Alpha', '2026-06-15', 4, 'now'], ['Alpha day']], 'a running phase starts it today');
  await run(() => { viewPhase(CUT); deleteProgram(CUT); });
  eq(await page.getByText('2 programs that haven\u2019t started yet will be cancelled.').count(), 1, 'says so');
  await run(() => confirmYes());
  eq(await runs(), [['Alpha', '2026-06-15', 4, 'now']], 'only the waiting ones go');
  await run(() => { deleteProgram(NOW); confirmYes(); });
  eq((await runs()).length, 1, 'one already going carries on');
  await run(() => { STATE.programs = [newProgram({ name: 'New', startDate: todayStr(), weeks: 8 })]; STATE.programRuns = []; STATE.workoutPrograms = []; goToPhases(); });
  await click('+ PROGRAM'); await click('+ MAKE A NEW PROGRAM IN BUILDER');
  eq(await page.getByText('PROGRAM FROM A TEMPLATE').count(), 1, 'none yet: Builder opens ready to make one');

  if (errors.length) throw new Error(errors.join('\n'));
  console.log('test_phase_runs.js: PASS');
  await browser.close();
})().catch(e => { console.error('test_phase_runs.js: FAIL\n' + e.message); process.exit(1); });
