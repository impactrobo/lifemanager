// test_workout_programs.js — Programs, step 1: saved sets of workouts on the days of a loop.
//   1. Built by hand: days of any number, linked workouts move together, one lifting workout per loop.
//   2. Saved from the current plan, Stacks included, practice left out.
//   3. Shared workouts say so; folders and the picker group by program.
//   4. DUPLICATE copies workouts and Stacks once each; the original is untouched; C25K stays shared.
//   5. Deletes: a workout leaves every program (and day 8+ of a plan); a program leaves its workouts.
//   6. Survives a reload; an old save without the field loads.
const { chromium } = require('playwright');
const { settle, installPhaseShim, pinClock } = require('./helpers');
const path = require('path');
const APP_PATH = 'file://' + path.resolve(__dirname, '..', 'index.html');
const eq = (got, want, why) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${why}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
};

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 360, height: 1600 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  await page.route('**/*', r => r.request().url().startsWith('file://') ? r.continue() : r.abort());
  await installPhaseShim(page);
  await pinClock(page);
  await page.goto(APP_PATH);
  await settle(page);
  const id = await page.evaluate(() => {
    const mk = (t, s, n) => { const w = createWorkout(t, s); w.name = n; return w.id; };
    const out = { leg: mk('weights', 'P-Zero (GZCL)', 'Leg A'), push: mk('weights', '5/3/1', 'Push A'), run: mk('cardio', 'Time/Dist/Cal', 'Easy Run'), warm: mk('warmup', null, 'Warm') };
    STATE.stacks.push({ id: 'st', name: 'Push Day', workoutIds: [out.warm, out.push], createdAt: 1 });
    ensureTab('train'); NAV.fitnessSubtab = 'builder'; NAV.setupPanel = 'workouts'; NAV.setupSubtab = 'programs'; saveState(); render();
    return out;
  });
  await settle(page);
  const names = (i) => page.evaluate(k => STATE.workoutPrograms[k].days.map(d => d.map(wpItemName)), i);
  const click = async (n) => { await page.getByRole('button', { name: n, exact: true }).click(); await settle(page); };
  const add = async (d, v) => { await page.getByLabel(`Add to Day ${d}`, { exact: true }).selectOption(v); await settle(page); };

  // ---- 1 ----
  await click('+ NEW PROGRAM');
  eq((await names(0)).length, 7, 'starts as a week');
  await click('+ ADD DAY');
  await add(1, 'workout:' + id.leg); await add(1, 'workout:' + id.run); await add(3, 'stack:st'); await add(5, 'workout:' + id.leg);
  eq(await names(0), [['Leg A', 'Easy Run'], [], ['Push Day'], [], [], [], [], []], 'eight days; the repeat lift refused');
  await add(5, 'workout:' + id.run);
  await click('Move Day 1 later');
  eq((await names(0)).slice(0, 2), [[], ['Leg A', 'Easy Run']], 'a day moves whole');
  await click('Move Day 2 earlier');
  await page.getByLabel('Weeks', { exact: true }).fill('11'); await page.getByLabel('Weeks', { exact: true }).blur(); await settle(page);
  await page.getByLabel('Program name').fill('Base'); await page.getByLabel('Program name').blur(); await settle(page);
  await click('DONE');
  eq(await page.getByText('8-day loop, 3 training days · 11 weeks').count(), 1, 'summed up when closed');

  // ---- 2 ----
  await page.evaluate((id) => {
    const plan = exercisePlanInEffect(todayStr()).plan;
    plan[0] = [planEntry('workout', id.leg), planEntry('skill', 'sk')]; plan[2] = [planEntry('stack', 'st')]; render();
  }, id); await settle(page);
  await click('SAVE MY CURRENT PLAN');
  eq(await names(1), [['Leg A'], [], ['Push Day'], [], [], [], []], 'the plan, without practice');
  eq(await page.evaluate(() => STATE.workoutPrograms[1].days[0][0].id !== exercisePlanInEffect(todayStr()).plan[0][0].id), true, 'its own copy of the plan');

  // ---- 3 ----
  await page.evaluate((id) => editWorkout(id), id.leg); await settle(page);
  eq(await page.getByText('Used in 2 programs: Base, Program 2').count(), 1, 'shared, and says so');
  await page.evaluate((id) => { const w = createWorkout('weights', 'P-Zero (GZCL)'); w.name = 'Loose'; setSetupSubtab('viewWorkouts'); }, id); await settle(page);
  eq(await page.locator('.wp-folder-head').evaluateAll(l => l.map(x => x.innerText.replace(/\s+/g, ' ').replace(/ .$/, ''))), ['Base 4 workouts', 'Program 2 3 workouts', 'Other workouts 1 workout'], 'folders, closed');
  eq(await page.getByText('Leg A', { exact: true }).count(), 0, 'so the list stays short');
  await page.locator('.wp-folder-head').first().click(); await settle(page);
  eq(await page.getByText('Leg A', { exact: true }).count(), 1, 'open one to see its workouts');
  await page.evaluate((id) => editWorkout(id), id.leg); await settle(page);
  eq(await page.locator('select[onchange^="setBuilderSelected"]').evaluate(s => [[...s.querySelectorAll('optgroup')].map(g => g.label), s.options.length, s.selectedOptions[0].text]), [['Base', 'Other workouts'], 3, '1 — Leg A'], 'picker: grouped, each once');

  // ---- 4 ----
  const dup = await page.evaluate((id) => {
    generateProgramWorkouts('C25K');
    const c = programWorkouts('C25K')[0], p = STATE.workoutPrograms[0];
    p.days[6].push({ id: uid(), kind: 'workout', refId: c.id });
    const before = JSON.stringify([p, getWorkout(id.leg), STATE.stacks[0]]), n = STATE.workouts.length;
    const d = duplicateWorkoutProgram(p.id);
    const runs = d.days.flat().filter(e => wpItemName(e).startsWith('Easy Run'));
    const st = stackById(d.days[2][0].refId);
    getWorkout(d.days[0][0].refId).name = 'Changed';
    return { same: before === JSON.stringify([p, getWorkout(id.leg), STATE.stacks[0]]), made: STATE.workouts.length - n, name: d.name, weeks: d.weeks,
      oneCopy: runs.length === 2 && runs[0].refId === runs[1].refId && runs[0].refId !== id.run, stack: st.id !== 'st' && st.workoutIds.every(x => x !== id.warm && x !== id.push && getWorkout(x)),
      shared: d.days[6][0].refId === c.id, next: STATE.workoutPrograms[1] === d };
  }, id);
  eq(dup, { same: true, made: 4, name: 'Base v2', weeks: 11, oneCopy: true, stack: true, shared: true, next: true }, 'duplicate');

  // ---- 5 ----
  eq(await page.evaluate((id) => {
    const b = exercisePlanInEffect(todayStr()).plan; b[9] = [planEntry('workout', id.leg)];
    deleteWorkout(id.leg); confirmYes();
    const left = [STATE.workoutPrograms[0].days[0].length, STATE.workoutPrograms[2].days[0].length, b[0].length, b[9].length];
    deleteStack('st'); confirmYes();
    const n = STATE.workouts.length; deleteWorkoutProgram(STATE.workoutPrograms[2].id); confirmYes();
    return [left, STATE.workoutPrograms[0].days[2].length, STATE.workoutPrograms.length, STATE.workouts.length === n];
  }, id), [[1, 0, 1, 0], 0, 2, true], 'deletes');

  // ---- 6 ----
  const saved = await page.evaluate(() => { saveState(); return JSON.stringify(STATE.workoutPrograms); });
  await page.reload(); await settle(page);
  eq(await page.evaluate(() => JSON.stringify(STATE.workoutPrograms)), saved, 'reload');
  eq(await page.evaluate(() => { const k = Object.keys(localStorage).find(x => (localStorage[x] || '').includes('workoutPrograms')); const o = JSON.parse(localStorage[k]); delete o.workoutPrograms; localStorage[k] = JSON.stringify(o); return loadState().workoutPrograms; }), [], 'old save');

  if (errors.length) throw new Error(errors.join('\n'));
  console.log('test_workout_programs.js: PASS');
  await browser.close();
})().catch(e => { console.error('test_workout_programs.js: FAIL\n' + e.message); process.exit(1); });
