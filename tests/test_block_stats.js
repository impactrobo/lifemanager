// test_block_stats.js — STARTING OUTPUT on a training block (src/app-block-stats.js): starting sets per muscle over
// every strength style, HIIT and LISS minutes, rotations averaged to a week, and the dropdown itself.
const { chromium } = require('playwright');
const { settle, installPhaseShim, pinClock } = require('./helpers');
const path = require('path');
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
  await page.goto('file://' + path.resolve(__dirname, '..', 'index.html'));
  await settle(page);
  const got = await page.evaluate(() => {
    const mk = (t, s, n) => { const w = createWorkout(t, s); w.name = n; return w; };
    const bench = allLifts().find(l => l.muscle === 'Chest'), squat = allLifts().find(l => l.muscle === 'Quads');
    const A = mk('weights', 'Hypertrophy', 'A'), G = mk('weights', 'P-Zero (GZCL)', 'G'), F = mk('weights', '5/3/1', 'F');
    A.exercises = [['Chest', 3], ['Back', 4], [null, 2]].map(x => Object.assign(blankRpExercise(), { name: 'x', muscle: x[0], sets: x[1] }));
    Object.assign(G.t1, { enabled: true, liftId: bench.id }); Object.assign(G.t2a, { enabled: true, liftId: squat.id });
    Object.assign(G.t3[0], { enabled: true, name: 'Row', muscle: 'Back' });
    const main = mains531(F)[0]; main.liftId = squat.id;
    const H = mk('cardio', 'Interval', 'Sprints'), L = mk('cardio', 'Time/Dist/Cal', 'Walk'), N = mk('cardio', 'Time/Dist/Cal', 'Hike');
    L.targetMinutes = 40;
    generateProgramWorkouts('C25K'); const C = programWorkouts('C25K')[0];
    const b = PHT(0); b.exercisePlan = emptyRotationPlan(7); b.workoutRotationDays = 7;
    b.exercisePlan[0] = [planEntry('workout', A.id), planEntry('workout', L.id)];
    b.exercisePlan[2] = [planEntry('workout', G.id), planEntry('workout', H.id)];
    b.exercisePlan[4] = [planEntry('workout', A.id), planEntry('workout', C.id), planEntry('workout', N.id)];
    window.T = { b, F, A, C };
    const s = blockStats(blockEntry(b.id)), pick = o => Object.keys(o).sort().map(m => [m, Math.round(o[m].sets), Math.round(o[m].days)]);
    const out = [pick(s.muscles), s.sets, s.untagged, s.hiit, s.liss, s.noTime];
    const f0 = startingSets(F).reduce((n, x) => n + x.sets, 0), se = session531(F, main, 1); out.push(f0 === se.main.length + (se.extra ? se.extra.rows.length : 0));
    b.workoutRotationDays = 14; const half = blockStats(blockEntry(b.id)); b.workoutRotationDays = 7; out.push(half.sets, half.liss);
    goToPhases(); UI.blockOpen = b.id; render();
    return out;
  });
  await settle(page);
  eq(got.slice(0, 7), [[['Back', 12, 3], ['Chest', 10, 3], ['Quads', 4, 1]], 30, 4, 16, 66, ['Hike'], true], 'sets, minutes, 5/3/1 week one');
  eq(got.slice(7), [15, 33], 'a 14-day rotation averages to a week');
  const head = page.locator('.stats-head');
  eq([await head.getAttribute('aria-expanded'), await head.locator('span').innerText()], ['false', '30 sets · 82 min cardio'], 'closed, with totals');
  await head.click(); await settle(page);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  const txt = (await page.locator('.block-stats').innerText()).replace(/\s+/g, ' ');
  ['HIIT 16', 'LISS 66', 'Total 82', 'No minutes set for Hike.', '4 sets have no muscle picked'].forEach(t => { if (!txt.includes(t)) throw new Error('missing "' + t + '" in ' + txt); });
  eq(await page.locator('.freq-bar').first().getAttribute('aria-label').then(a => a.startsWith('Planned 3 days a week')), true, 'planned, not trained');
  await page.evaluate(() => { editBlockPlan(T.b.id); }); await settle(page);
  eq(await page.locator('.stats-head').count(), 1, 'under the plan editor too');
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('test_block_stats.js: PASS');
  await browser.close();
})().catch(e => { console.error('test_block_stats.js: FAIL\n' + e.message); process.exit(1); });
