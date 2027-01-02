// test_run_plans.js — Couch to 5K and Couch to Triathlon as Programs (createRunPlan, src/app-workout-programs.js):
// made once, from the tagged workouts you already have; weeks follow your sessions; running it again starts at week 1.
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
  const click = async n => { await page.getByRole('button', { name: n, exact: true }).first().click(); await settle(page); };
  const shape = () => page.evaluate(() => { const p = window.P = STATE.workoutPrograms[STATE.workoutPrograms.length - 1]; return [p.name, p.weeks, p.days.map(d => d.map(e => getWorkout(e.refId).name).join('+'))]; });
  // A set made the old way is used, not doubled.
  await page.evaluate(() => { generateProgramWorkouts('C25K'); openWorkoutProgram(null); }); await settle(page);
  await click('+ NEW'); await click('Couch to 5K');
  const c25 = ['Couch to 5K', 9, ['C25K Day 1', '', 'C25K Day 2', '', 'C25K Day 3', '', '']];
  eq([await shape(), await page.evaluate(() => programWorkouts('C25K').length)], [c25, 3], 'made from the set you have');
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + 'c25k.png', fullPage: true });
  await page.evaluate(() => { openWorkoutProgram(null); }); await settle(page);
  await click('+ NEW'); await click('Couch to 5K');
  eq(await page.evaluate(() => [STATE.workoutPrograms.length, VIEW.wpEditId === P.id]), [1, true], 'asking again opens it');
  // Started today: planned on the right days, for 9 weeks, and each week moves on.
  await page.evaluate(() => { openRunForm(P.id); startRun(); }); await settle(page);
  eq(await page.evaluate(() => [0, 1, 2, 4, 7, 56 + 4, 63].map(n => plannedWorkoutsOn(shiftDate('2026-06-15', n)).map(e => getWorkout(e.refId).name).join())), ['C25K Day 1', '', 'C25K Day 2', 'C25K Day 3', 'C25K Day 1', 'C25K Day 3', ''], 'on the calendar for 9 weeks');
  const week = async () => { await page.evaluate(() => { NAV.fitnessSubtab = 'workouts'; openCardioLog(programWorkouts('C25K')[0].id); }); await settle(page); const t = await page.getByText(/^C25K WEEK \d/).innerText(); await page.evaluate(() => backToGrid()); await settle(page); return t; };
  const done = (n, date) => page.evaluate(([n, date]) => { const l = getCardioLog(n, programWorkouts('C25K')[0].id); l.date = date; l.duration = 30; l.done = true; saveState(); }, [n, date]);
  eq(await week(), 'C25K WEEK 1', 'first session');
  await done(1, '2026-06-01'); await done(2, '2026-06-08');
  eq(await page.evaluate(() => { allProgramRuns().length = 0; return 0; }), 0, 'no run');
  const before = await week();
  await page.evaluate(() => { openRunForm(P.id); startRun(); }); await settle(page);
  eq([before, await week()], ['C25K WEEK 3', 'C25K WEEK 3'], 'carries on by default when you were partway');
  await page.evaluate(() => { allProgramRuns().length = 0; openRunForm(P.id); setRunForm('fresh', true); startRun(); }); await settle(page);
  eq(await week(), 'C25K WEEK 1', 'or starts at week 1 if you say so');
  await page.evaluate(() => openWorkoutProgram(null)); await settle(page);
  await click('+ NEW'); await click('Couch to triathlon');
  eq(await shape(), ['Couch to Triathlon', 16, ['Tri Swim 1', 'Tri Run 1', 'Tri Bike 1', 'Tri Swim 2', 'Tri Run 2', 'Tri Bike 2', 'Tri Run 3']], 'triathlon');
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('ALL PASSED');
  await browser.close();
})().catch(e => { console.error('FAILED:', e.message); process.exit(1); });
