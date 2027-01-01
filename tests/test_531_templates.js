// test_531_templates.js — 5/3/1 templates (src/app-531-templates.js).
//   1. CREATE: four workouts with the leader and anchor picked, TMs and accessories asked for.
//   2. 3 days a week: a 28-day loop on fixed weekdays, its length, and where the light week lands.
//   3. Accessory buckets: 0-50 where the book drops them; sets x reps schemes in the builder and the log.
const { chromium } = require('playwright');
const { settle, installPhaseShim, pinClock } = require('./helpers');
const path = require('path');
const eq = (got, want, why) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${why}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
};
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
  const shot = async n => { if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + n + '.png' }); };
  const click = async n => { await page.getByRole('button', { name: n, exact: true }).first().click(); await settle(page); };
  const info = () => page.evaluate(() => { const p = STATE.workoutPrograms[STATE.workoutPrograms.length - 1]; window.P = p; window.W = wpWorkouts(p);
    return [p.name, p.weeks, p.days.length, W.map(w => w.name + '|' + mains531(w)[0].liftId + '|' + (pl => [pl.type, pl.blocks.leader.main, pl.blocks.leader.extra.key, pl.blocks.anchor.main, pl.blocks.anchor.extra.key].join(' '))(mains531(w)[0].plan531))]; });

  // ---- 1 ----
  await page.evaluate(() => openWorkoutProgram(null)); await settle(page);
  await click('5/3/1 TEMPLATES'); await shot(1);
  await click('CREATE');
  const plan = 'la-2-1 5spro bbb pr fsl';
  eq(await info(), ['Boring But Big', 11, 7, ['Squat|bb-back-squat', 'Bench|bb-bench', 'Deadlift|bb-deadlift', 'Press|bb-overhead-press'].map(x => 'Boring But Big: ' + x + '|' + plan)], 'BBB, 4 days');
  eq(await page.evaluate(() => P.days.map(d => d.length)), [1, 1, 0, 1, 1, 0, 0], 'Mon Tue Thu Fri');
  eq([await page.getByText('Needs a training max').count(), await page.getByText('No accessories yet').count()], [1, 1], 'says what is missing');

  // ---- 2 ----
  await click('5/3/1 TEMPLATES');
  await page.getByLabel('Leader').selectOption('bbs'); await settle(page);
  await page.getByLabel('Anchor').selectOption('5s-fsl'); await settle(page);
  await page.getByLabel('Days a week').selectOption('3'); await settle(page);
  await click('CREATE');
  const got = await info();
  eq([got.slice(0, 3), got[3][0]], [['Boring But Strong', 15, 28], 'Boring But Strong: Squat|bb-back-squat|la-2-1 5spro bbs 5spro fsl'], 'BBS, 3 days');
  eq(await page.locator('.wp-folder-head span').allInnerTexts(), ['Squat, Bench, Deadlift', 'Press, Squat, Bench', 'Deadlift, Press, Squat', 'Bench, Deadlift, Press'], 'four lifts in turn');
  await shot(2);
  eq(await page.evaluate(() => {
    openRunForm(P.id); startRun();
    const on = []; for (let i = 0; i < 56; i++) { const d = shiftDate('2026-06-15', i), e = plannedWorkoutsOn(d)[0]; if (e) on.push([new Date(d + 'T12:00:00').getDay(), e.refId === W[0].id ? i : -1]); }
    return [[...new Set(on.map(x => x[0]))], on.map(x => x[1]).filter(i => i >= 0), runTimeline().deloads.map(d => [daysBetween('2026-06-15', d.from), d.light]), deloadDueFor(W[0], '2026-08-10')];
  }), [[1, 3, 5], [0, 9, 18, 28, 37, 46], [[56, true]], false], 'always Mon Wed Fri; squat every 9 or 10 days; light after six plan weeks');

  // ---- 3 ----
  eq(await page.evaluate(() => {
    const range = (w, c) => { const t = assistTarget531(w, c, 1); return t.lo + '-' + t.hi; }, B = wpWorkouts(STATE.workoutPrograms[0])[0], set = (w, k) => { mains531(w)[0].plan531.blocks.leader.extra = extra531(k); };
    const out = [['push', 'pull', 'core'].map(c => range(B, c)), ['push', 'pull', 'core'].map(c => range(W[0], c))];
    set(B, 'ssl'); out.push(range(B, 'core')); set(B, 'fsl'); out.push(range(B, 'core')); set(B, 'bbb'); return out;
  }), [['25-50', '25-50', '0-50'], ['0-50', '0-50', '0-50'], '25-50', '50-100'], 'rep ranges by leader');
  await page.evaluate(() => { window.B = wpWorkouts(STATE.workoutPrograms[0])[0]; Object.assign(ensureTm531('bb-back-squat'), { weightLb: 300, reps: 1, pct: 85 }); editWorkout(B.id); add531Assist(B.id, 'push'); add531Assist(B.id, 'core');
    const [p, c] = B.exercises.filter(e => e.assist); Object.assign(p, { name: 'Pushdown', muscle: 'Triceps' }); Object.assign(c, { name: 'Crunch', muscle: 'Abs' }); window.X = p; render(); });
  await settle(page);
  await page.getByLabel('Sets for Pushdown').fill('4'); await page.getByLabel('Sets for Pushdown').blur(); await settle(page);
  eq([await page.getByText('Planned: 40–60 reps.').count(), await page.getByText('Abs are enough').count()], [1, 1], 'planned reps, and the BBB note');
  await page.getByText('Planned: 40–60 reps.').scrollIntoViewIfNeeded(); await shot(3);
  await page.evaluate(() => { NAV.fitnessSubtab = 'workouts'; openWorkoutLog(B.id); }); await settle(page);
  eq(await page.evaluate(() => { const l = getLog(NAV.trainView.cycle, B.id), t = document.getElementById('app').innerText; return [l.entries[X.id].sets.length, /Target: 4×10–15/.test(t), /up to 50 total reps/i.test(t)]; }), [4, true, true], 'laid out in the log');
  await page.evaluate(() => { for (let i = 0; i < 4; i++) { updateAssist531(B.id, X.id, i, 'weight', '50'); updateAssist531(B.id, X.id, i, 'reps', '15'); } }); await settle(page);
  eq(await page.getByText('every set hit 15, so add a little weight next time').count(), 1, 'when to go up');
  await page.getByText('every set hit 15').scrollIntoViewIfNeeded(); await shot(4);
  eq(await page.evaluate(() => { const old = Object.assign(blankRpExercise(), { assist: 'pull' }); return [assistSets531(B, old, 1), startingSets(B).filter(x => x.muscle === 'Triceps').map(x => x.sets)]; }), [1, [4]], 'older movements unchanged; schemes count in STARTING OUTPUT');

  if (errors.length) throw new Error(errors.join('\n'));
  console.log('test_531_templates.js: PASS');
  await browser.close();
})().catch(e => { console.error('test_531_templates.js: FAIL\n' + e.message); process.exit(1); });
