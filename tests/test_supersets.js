// test_supersets.js — EXERCISE ORDER / SUPERSETS in RP, mobility and 5/3/1 workouts (src/app-supersets.js).
const { chromium } = require('playwright');
const { settle, installPhaseShim, pinClock } = require('./helpers');
const path = require('path');
const eq = (got, want, why) => { if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${why}:\nexpected ${JSON.stringify(want)}\n     got ${JSON.stringify(got)}`); };
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 390, height: 1600 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  await page.route('**/*', r => r.request().url().startsWith('file://') ? r.continue() : r.abort());
  await installPhaseShim(page);
  await pinClock(page);
  await page.goto('file://' + path.resolve(__dirname, '..', 'index.html'));
  await settle(page);
  const shot = async n => { if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + n + '.png', fullPage: true }); };
  const run = async (fn, a) => { const r = await page.evaluate(fn, a); await settle(page); return r; };
  const names = () => page.locator('.order-line').evaluateAll(l => l.map(x => [...x.querySelectorAll('.chip-name')].map(c => c.textContent).join('+')));
  const btn = n => page.getByRole('button', { name: n, exact: true });
  const add = ids => run(ids => ids.forEach(id => { const l = liftById(id); W.exercises.push(Object.assign(blankRpExercise(), { liftId: id, name: l.name, muscle: l.muscle })); }), ids);
  const drop = async (from, to) => {   // a real drag, chip onto chip
    const c = n => page.locator('.exercise-chip', { hasText: n }).first(), x = await c(to).evaluate(e => e.scrollIntoView({ block: 'center' })), a = await c(from).boundingBox(), b = await c(to).boundingBox();
    await page.mouse.move(a.x + 20, a.y + 10); await page.mouse.down(); await page.mouse.move(b.x + 15, b.y + 8, { steps: 4 }); await page.mouse.move(b.x + 20, b.y + 10); await page.mouse.up(); await settle(page);
  };

  // ---- RP ----
  await run(() => { window.W = createWorkout('weights', 'Hypertrophy (RP Strength)'); });
  await add(['bb-bench', 'db-flye', 'bb-curl', 'lat-pulldown']);
  const ok = await page.evaluate(() => W.exercises.every(e => e.name)); eq(ok, true, 'lifts exist');
  await run(() => editWorkout(W.id));
  const [BENCH, FLY, CURL, PULL] = await page.evaluate(() => W.exercises.map(e => e.name));
  eq([await names(), await btn('SPLIT SUPERSETS').count()], [[BENCH, FLY, CURL, PULL], 0], 'starts as a plain list');
  await drop(CURL, BENCH);
  eq([await names(), await page.evaluate(() => W.exercises.map(e => e.name)), await page.locator('.pair-tag').innerText()], [[`${BENCH}+${CURL}`, FLY, PULL], [BENCH, CURL, FLY, PULL], 'SUPER'], 'bench and curls together, and the exercises follow');
  await page.getByRole('button', { name: 'Move down' }).first().click(); await settle(page);
  eq(await names(), [FLY, `${BENCH}+${CURL}`, PULL], 'the arrows move the pair');
  await btn('SPLIT SUPERSETS').click(); await settle(page);
  eq(await names(), [FLY, BENCH, CURL, PULL], 'split');
  await drop(BENCH, FLY);
  eq([await page.locator('.pair-tag').allInnerTexts(), await page.locator('.order-line').first().locator('.pair-tag').count()], [['PRE-EX'], 1], 'flyes then bench is pre-exhaust');
  await shot('ss-rp-builder');
  eq(await page.evaluate(() => [['Cable Triceps Pushdown', 'Triceps', 'Barbell Bench Press', 'Chest'], ['Barbell Bench Press', 'Chest', 'Dumbbell Flye', 'Chest'], ['Barbell Curl', 'Biceps', 'Barbell Bench Press', 'Chest'], ['Cable Triceps Pushdown', 'Triceps', 'Close-Grip Barbell Bench Press', 'Triceps'], ['Leg Extension', 'Quads', 'Leg Press', 'Quads']]
    .map(([a, m, b, n]) => pairTag({ type: 'weights', exercises: [{ id: 'a', name: a, muscle: m }, { id: 'b', name: b, muscle: n }] }, ['a', 'b']))), ['PRE-EX', 'SUPER', 'SUPER', 'PRE-EX', 'PRE-EX'], 'isolation first, then a compound that uses it');
  await run(() => { NAV.fitnessSubtab = 'workouts'; openWorkoutLog(W.id); });
  eq([await page.locator('.superset-group').count(), await page.locator('.superset-group .tname').allInnerTexts(), await page.locator('.tier-block').count()], [1, [FLY, BENCH], 4], 'together in the log');
  await shot('ss-rp-log');
  // Rest waits for both.
  eq(await page.evaluate(() => { const log = getRpLog(trainCycle(), W.id), [a, b] = W.exercises; log.entries[a.id].sets[0].reps = 10; const one = supersetRoundComplete(W, log, a.id, 0); log.entries[b.id].sets[0].reps = 8; return [one, supersetRoundComplete(W, log, b.id, 0)]; }), [false, true], 'rest after the round');
  await run(() => { const log = getRpLog(trainCycle(), W.id); W.exercises.slice(0, 2).forEach(e => { log.entries[e.id].sets.forEach(s => { s.reps = 10; }); }); render(); });
  eq(await page.locator('.superset-complete').count(), 1, 'done');
  eq(await page.evaluate(() => { const c = copyWorkout(W); return [c.exerciseOrder.map(l => l.length), c.exercises.map(e => e.name)]; }), [[2, 1, 1], [FLY, BENCH, CURL, PULL]], 'a copy keeps them');
  eq(await page.evaluate(() => { removeRpEx(W.id, W.exercises[1].id); reconcileExerciseOrder(W); return W.exerciseOrder.map(l => l.length); }), [1, 1, 1], 'removing one leaves the other');

  // ---- Mobility ----
  await run(() => { backToGrid(); window.W = createWorkout('mobility'); W.exercises = ['Cat-cow', 'Hip opener'].map(name => Object.assign(blankRpExercise(), { name })); editWorkout(W.id); });
  await drop('Hip opener', 'Cat-cow');
  eq(await names(), ['Cat-cow+Hip opener'], 'mobility too');

  // ---- 5/3/1: two main lifts, and accessories across categories ----
  await run(() => {
    window.W = createWorkout('weights', '5/3/1');
    add531Main(W.id);
    ['bb-back-squat', 'bb-bench'].forEach((id, i) => { const l = liftById(id); Object.assign(mains531(W)[i], { liftId: id, name: l.name, muscle: l.muscle }); });
    [['push', 'dip-chest'], ['pull', 'bb-row'], ['pull', 'chin-up']].forEach(([c, id]) => { const l = liftById(id); W.exercises.push(Object.assign(blankRpExercise(), { assist: c, liftId: l && id, name: l ? l.name : id, muscle: l && l.muscle, planned: true, sets: 3, repMin: 10, repMax: 10 })); });
    editWorkout(W.id);
  });
  const M = await page.evaluate(() => W.exercises.map(e => e.name));
  eq(await names(), M, 'main lifts first, then accessories');
  await drop(M[1], M[0]); await drop(M[3], M[2]); await drop(M[4], M[0]);
  eq([await names(), await page.locator('#toast', { hasText: 'Between sets' }).count() > 0], [[`${M[0]}+${M[1]}`, `${M[2]}+${M[3]}`, M[4]], true], 'mains pair, accessories pair, not across');
  await shot('ss-531-builder');
  await run(() => { NAV.fitnessSubtab = 'workouts'; openWorkoutLog(W.id); });
  eq(await page.locator('.superset-group').evaluateAll(g => g.map(x => [...x.querySelectorAll('.tname')].map(t => t.textContent.trim()))), [[M[0], M[1]], ['PUSH', 'PULL']], 'log');
  eq(await page.locator('.tier-block .tname').allInnerTexts(), [M[0], M[1], 'PUSH', 'PULL', 'PULL'], 'the unpaired pull movement keeps its block');
  await run(() => { const id = W.exercises[3].id; [0, 1, 2].forEach(i => updateAssist531(W.id, id, i, 'reps', 10)); });
  eq(await page.locator('.superset-group .tmove').last().innerText().then(t => t.startsWith('30 of ')), true, 'reps count toward the category');
  eq(await page.locator('.tier-block', { has: page.locator('.tname', { hasText: 'PULL' }) }).count(), 2, 'both pull blocks show');
  await shot('ss-531-log');
  await btn('COLLAPSE ALL').click(); await settle(page);
  eq(await page.locator('.tier-body').count(), 0, 'collapse all');
  // Between sets takes over from accessory supersets; the main pair stays.
  await run(() => { backToGrid(); mains531(W).forEach(ex => ['classic', 'leader', 'anchor'].forEach(b => update531BlockField(W.id, ex.id, b, 'between', 'turns'))); editWorkout(W.id); });
  if (await page.evaluate(() => betweenIn531(W, 'L1'))) eq(await names(), [`${M[0]}+${M[1]}`], 'only the main lifts are ordered here');
  else throw new Error('between not set');

  // ---- Krypteia and circuits are fixed ----
  await run(() => { openWorkoutProgram(null); VIEW.tpl531 = null; openTemplates531(); setTemplate531('key', 'kry2'); createProgram531(); window.W = wpWorkouts(STATE.workoutPrograms[STATE.workoutPrograms.length - 1]).find(mains => is531Workout(mains)); editWorkout(W.id); });
  eq([await names(), await page.getByText('Set by the program.').count(), await page.locator('select').evaluateAll(l => l.filter(s => [...s.options].some(o => o.text.startsWith('Between sets'))).length), await btn('+ ADD MAIN LIFT').count()], [[], 1, 0, 0], 'Krypteia layout is locked');
  await shot('ss-kry');
  await run(() => { window.W = copyWorkout(W); editWorkout(W.id); });
  eq(await page.getByText('Set by the program.').count(), 0, 'a copy is yours to change');

  if (errors.length) throw new Error(errors.join('\n'));
  console.log('ALL PASSED');
  await browser.close();
})().catch(e => { console.error(e.message || e); process.exit(1); });
