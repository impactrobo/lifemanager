// test_531.js — 5/3/1: the template, the plan, and the Free Entry style (app-531.js).
//
//   1. Training max: 85% of the estimated max, separate from GZCL's, and weeks use the right % of it.
//   2. Every plan's weeks are in order, and the training max rises where it should.
//   3. Logged by tapping through a whole 11-week leader/anchor plan: weeks advance, the max goes up
//      only when accepted, and the plan starts again.
//   4. A failed test week suggests a lower max; missed reps and a second workout don't raise it.
//   5. A phase deload does the light week and doesn't advance, unless a light week was due.
//   6. Extra sets, Jokers, 3/5/1 order, and extras done with another lift count for that lift.
//   7. Accessories: rep totals, the block's range, subs and holds.
//   8. Two main lifts at most, in the template and in Free Entry; both log screens render.
//   9. Set weights are fixed; missed reps flag the lift until its max changes, which waits for the cycle.
//  10. Reload keeps it; an old save gains tm531; a duplicate is its own workout.
const { chromium } = require('playwright');
const { settle, installPhaseShim, pinClock } = require('./helpers');
const path = require('path');
const APP_PATH = 'file://' + path.resolve(__dirname, '..', 'index.html');
const eq = (got, want, why) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${why}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
};

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  await page.route('**/*', r => r.request().url().startsWith('file://') ? r.continue() : r.abort());
  await installPhaseShim(page);
  await pinClock(page);
  await page.goto(APP_PATH);
  await settle(page);

  // ---- 1. Build one through the style picker ----
  await page.evaluate(() => {
    ensureTab('train'); NAV.fitnessSubtab = 'builder'; NAV.setupPanel = 'workouts'; NAV.setupSubtab = 'builder';
    VIEW.builderType = 'weights'; UI.builderStylePickerOpen = true; render();
  });
  await settle(page);
  await page.locator('button:text-is("5/3/1")').click(); await settle(page);
  const wid = await page.evaluate(() => {
    const w = STATE.workouts[STATE.workouts.length - 1];
    window.DL = allLifts().find(l => /^(Barbell |Conventional )?Deadlift$/i.test(l.name)).id;
    onPickLift(`ex:${w.id}:${w.exercises[0].id}`, 'bb-bench');
    return w.id;
  });
  await settle(page);
  await page.locator('.tm-531 input').nth(0).fill('200'); await page.keyboard.press('Tab'); await settle(page);
  await page.locator('.tm-531 input').nth(1).fill('5'); await page.keyboard.press('Tab'); await settle(page);
  // Helpers used by everything below: open a session on a day, and log the main sets.
  await page.evaluate(() => {
    window.open531 = (id, date) => { openWorkoutLog(id, date); const w = getWorkout(id), c = trainCycle(); mains531(w).forEach(ex => render531Block(w, c, getLog(c, id), ex)); return c; };
    window.look = (id, i) => { const w = getWorkout(id), ex = mains531(w)[i || 0], c = trainCycle(); return { w, ex, c, s: session531(w, ex, c), e: getLog(c, id).entries[ex.id] }; };
    window.logMains = (id, topReps, i) => { const { ex, s, e } = look(id, i); e.sets.forEach((r, n) => { if (r.k === 'm') update531Set(id, ex.id, n, 'reps', n === s.main.length - 1 && topReps !== undefined ? topReps : s.main[n].reps); }); };
    window.day = n => shiftDate('2026-06-15', n);
  });
  eq(await page.evaluate((id) => {
    const tm = tm531Lb('bb-bench');
    open531(id, day(0));
    return [Math.round(est531(200, 5) * 10) / 10, Math.round(tm * 10) / 10, liftTmLb('bb-bench', 't1', todayStr()) || 0, look(id).s.main.map(m => [m.pct, m.reps, m.lb]), look(id).s.extra.rows.length, look(id).s.extra.rows[0].lb];
  }, wid), [233.3, 198.3, 0, [[65, 5, 130], [75, 5, 147.5], [85, 5, 167.5]], 5, 100], 'training max and the first week');

  // ---- 2. Plans ----
  eq(await page.evaluate(() => {
    const p = (o) => weeks531(plan531(o));
    const short = l => l.map(w => w.kind === 'work' ? w.block[0] + w.wk + (w.tmUp ? '^' : '') + (w.pr ? '' : '-') : w.kind + (w.tmUp ? '^' : '')).join(' ');
    return [short(p({})), short(p({ type: 'classic' })), short(p({ type: 'la-2-1', order: '351' })), p({ type: 'la-3-2' }).length, p({ type: 'la-2-2' }).length, p({ type: 'junk' }).length];
  }), ['lA lB lC^ lA lB lC^ light aA aB aC^ test', 'cA cB cC^ cA cB cC^ light',
    'lB lA- lC^ lB lA- lC^ light aB aA- aC^ test', 17, 14, 11], 'plans');

  // ---- 3. A whole plan, one session a week ----
  const run = await page.evaluate((id) => {
    const seen = [], tm = () => Math.round(tm531Lb('bb-bench', day(200)) * 10) / 10;
    for (let i = 0; i < 12; i++) {
      const c = open531(id, day(i * 7));
      const { ex, s, e } = look(id);
      logMains(id, s.week.kind === 'test' ? 5 : undefined);
      const sg = suggest531(getWorkout(id), ex, c);
      seen.push(`${s.pos}:${s.week.kind === 'work' ? s.week.wk : s.week.kind}:${s.main.map(m => m.show).join('/')}:${s.extra ? s.extra.key : '-'}:${sg ? (sg.deltaLb > 0 ? 'up' : sg.deltaLb ? 'down' : 'hold') : '-'}`);
      if (sg && sg.deltaLb > 0 && i !== 5) applyTm531(id, ex.id, c);          // week 6 is held instead
      if (i === 5) skipTm531(id, ex.id, c, true);
      if (i === 2) { applyTm531(id, ex.id, c); undoTm531(id, ex.id, c); applyTm531(id, ex.id, c); }
      if (e.sets[0].weight !== s.main[0].lb) throw new Error('logging reps saves the weight shown');
    }
    return { seen, tm: tm() };
  }, wid);
  eq(run, { seen: ['0:A:5/5/5:bbb:-', '1:B:5/5/5:bbb:-', '2:C:5/5/5:bbb:up', '3:A:5/5/5:bbb:-', '4:B:5/5/5:bbb:-', '5:C:5/5/5:bbb:up',
    '6:light:5/3–5/1/1:-:-', '7:A:5/5/5+:fsl:-', '8:B:3/3/3+:fsl:-', '9:C:5/3/1+:fsl:up', '10:test:5/5/5/3–5:-:hold', '0:A:5/5/5:bbb:-'], tm: 208.3 }, 'an 11-week plan');

  // ---- 4. Suggestions ----
  const sug = await page.evaluate((id) => {
    const dir = sg => sg.deltaLb > 0 ? 'up' : sg.deltaLb ? 'down' : 'hold';
    const reset = (pos) => { STATE.logs = {}; const ex = mains531(getWorkout(id))[0]; STATE.tm531['bb-bench'] = { weightLb: 200, reps: 1, pct: 100, adjustments: [] }; STATE.tm531['bb-bench'].pct = 85; update531Plan(id, ex.id, 'jump', pos); return ex; };
    const out = {};
    let ex = reset(10), c = open531(id, day(0)); logMains(id, 2);
    let sg = suggest531(getWorkout(id), ex, c); out.fail = [dir(sg), Math.round(170 + sg.deltaLb)]; applyTm531(id, ex.id, c); out.lowered = [tm531Lb('bb-bench', day(0)), Math.round(tm531Lb('bb-bench', day(1)))];
    ex = reset(10); STATE.tm531['bb-bench'].pct = 90; c = open531(id, day(0)); logMains(id, 3); out.pct90 = dir(suggest531(getWorkout(id), ex, c));
    ex = reset(9); c = open531(id, day(0)); logMains(id, 0); out.missed = dir(suggest531(getWorkout(id), ex, c));
    // Left unanswered, it's offered next session, and then counts for that session.
    ex = reset(2); c = open531(id, day(0)); logMains(id);
    const c2 = open531(id, day(7)); const html = render531Block(getWorkout(id), c2, getLog(c2, id), ex);
    out.pending = /From last time/.test(html); applyTm531(id, ex.id, c); out.after = look(id).s.tm;
    // The same lift finishing a cycle in a second workout.
    const w2 = createWorkout('weights', '5/3/1'); onPickLift(`ex:${w2.id}:${w2.exercises[0].id}`, 'bb-bench');
    out.copied = [w2.exercises[0].plan531.type, w2.exercises[0].plan531.jump];
    update531Plan(w2.id, w2.exercises[0].id, 'jump', 2); const c3 = open531(w2.id, day(2)); logMains(w2.id);
    out.twice = dir(suggest531(w2, w2.exercises[0], c3));
    STATE.workouts = STATE.workouts.filter(w => w !== w2);
    out.steps = [step531Lb('bb-bench'), step531Lb(DL)];
    return out;
  }, wid);
  eq(sug, { fail: ['down', 155], lowered: [170, 155], pct90: 'hold', missed: 'down', pending: true, after: 175, copied: ['la-2-1', null], twice: 'hold', steps: [5, 10] }, 'suggestions');

  // ---- 5. Phase deload ----
  eq(await page.evaluate((id) => {
    const ex = mains531(getWorkout(id))[0]; STATE.logs = {};
    const go = (n, deload) => { const c = open531(id, day(n)); if (deload) getLog(c, id).deload = true; render531Block(getWorkout(id), c, getLog(c, id), ex); const { s } = look(id); logMains(id); return [s.week.kind, s.main.length, !!s.extra, s.pos]; };
    update531Plan(id, ex.id, 'jump', 1);
    const a = [go(0), go(7, true), go(14)];
    update531Plan(id, ex.id, 'jump', 6);
    return a.concat([go(21, true), go(28)]);
  }, wid), [['work', 3, true, 1], ['light', 4, false, 2], ['work', 3, true, 2], ['light', 4, false, 6], ['work', 3, true, 7]], 'a phase deload');

  // ---- 6. Extras, Jokers, pairing ----
  eq(await page.evaluate((id) => {
    const out = {}, ex = mains531(getWorkout(id))[0]; STATE.logs = {};
    STATE.tm531[DL] = { weightLb: 400, reps: 1, pct: 85, adjustments: [] };
    const extra = (k) => { update531BlockField(id, ex.id, 'anchor', 'extra', k); const x = look(id).s.extra; return x && `${x.rows.length}x${x.rows[0].show}@${x.rows[0].pct}`; };
    update531Plan(id, ex.id, 'jump', 7); open531(id, day(0));
    out.presets = Object.keys(EXTRAS_531).map(k => extra(k));
    update531BlockField(id, ex.id, 'anchor', 'extra', 'fsl');
    out.noJokerYet = /\+ JOKER/.test(render531Block(getWorkout(id), trainCycle(), getLog(trainCycle(), id), ex));
    logMains(id, 8);
    out.joker = /\+ JOKER/.test(render531Block(getWorkout(id), trainCycle(), getLog(trainCycle(), id), ex));
    add531Joker(id, ex.id); add531Joker(id, ex.id); add531Joker(id, ex.id);
    const { s, e } = look(id);
    update531Set(id, ex.id, 3, 'reps', 2);
    out.jokers = [e.sets.filter(r => r.k === 'j').length, e.sets[3].weight > e.sets[2].weight * 1.04, progress531(e, s).complete];
    // Done with deadlift, they're at its weight and count for it.
    update531BlockField(id, ex.id, 'anchor', 'xlift', DL); syncRows531(e, look(id).s);
    update531Set(id, ex.id, 5, 'reps', 5);
    hit531Set(id, ex.id, 6, 5);
    const day0 = day(0);
    out.pair = [e.sets[6].weight, liftSetHistory(DL).length, liftSetHistory('bb-bench').length,
      computeVolumeForWeek(mondayOf(day0)).filter(d => d.sets).map(d => d.muscle + d.sets).sort()];
    [7, 8, 9].forEach(i => hit531Set(id, ex.id, i, 5));
    out.done = isExerciseComplete(getWorkout(id), trainCycle(), getLog(trainCycle(), id), ex.id);
    // Rule of 50: done at 50 reps, however many sets.
    STATE.logs = {}; update531BlockField(id, ex.id, 'anchor', 'xlift', ''); update531BlockField(id, ex.id, 'anchor', 'extra', 'rule50');
    open531(id, day(0)); logMains(id); [25, 24].forEach((r, i) => update531Set(id, ex.id, 3 + i, 'reps', r));
    const r1 = progress531(look(id).e, look(id).s).complete; update531Set(id, ex.id, 5, 'reps', 1);
    out.rule50 = [r1, progress531(look(id).e, look(id).s).complete];
    // 3/5/1: required reps only on the 5s week.
    STATE.logs = {}; update531Plan(id, ex.id, 'order', '351'); update531BlockField(id, ex.id, 'anchor', 'extra', 'fsl');
    out.o351 = [7, 8, 9].map(p => { update531Plan(id, ex.id, 'jump', p); open531(id, day(0)); const q = look(id).s; return q.main[2].show + (q.jokers ? 'j' : ''); });
    update531Plan(id, ex.id, 'order', '531');
    return out;
  }, wid), {
    presets: [null, '5x10@50', '10x5@65', '5x5@65', '5x5@75', '1x15–20@65', '2x5@75', '5x5@80', '5x3@90', '5x1@100', '3x10@50', '3x10@70', '5x10@65', '10x5@65', null, '5x5@75', '5x10@65'],
    noJokerYet: false, joker: true, jokers: [2, true, false], pair: [220, 2, 4, ['Back2', 'Chest4']], done: true, rule50: [false, true], o351: ['3+j', '5', '1+j'],
  }, 'extras and Jokers');

  // ---- 7. Accessories ----
  eq(await page.evaluate((id) => {
    const out = {}, w = getWorkout(id), ex = mains531(w)[0]; STATE.logs = {}; delete w.assistOwn;   // made before anchors had their own list, so its anchor uses the leader's
    ['push', 'push', 'core'].forEach(c => add531Assist(id, c));
    const [a, b, c] = w.exercises.filter(e => e.assist);
    a.name = 'Dip'; a.liftId = allLifts().find(l => /Dip/.test(l.name)).id; b.name = 'Push-Up'; b.resType = 'bodyweight'; c.name = 'Plank'; c.setType = 'hold';
    const t = (pos) => { update531Plan(id, ex.id, 'jump', pos); open531(id, day(0)); const x = assistTarget531(w, 'push', trainCycle()); return x.lo + '-' + x.hi; };
    out.targets = [t(0), t(6), t(7)];
    const log = getLog(trainCycle(), id); render531LogBlocks(w, trainCycle(), log);
    updateAssist531(id, a.id, 0, 'weight', '20'); updateAssist531(id, a.id, 0, 'reps', 10);
    addAssistSet531(id, a.id, true); addAssistSet531(id, a.id, false); updateAssist531(id, a.id, 2, 'reps', 8);
    updateAssist531(id, b.id, 0, 'reps', 22); updateAssist531(id, c.id, 0, 'reps', 45);
    out.sets = log.entries[a.id].sets.map(x => x.weight + 'x' + x.reps);
    out.reps = [assistReps531(w, log, 'push'), assistReps531(w, log, 'core')];
    out.status = [sessionStatus(w, day(0))]; logMains(id); out.status.push(sessionStatus(w, day(0)));
    setAssistTarget531(id, 'push', '70'); out.own = assistTarget531(w, 'push', trainCycle()).lo; setAssistTarget531(id, 'push', '');
    out.keys = blockKeys531(w).length;
    return out;
  }, wid), { targets: ['25-50', '25-50', '50-100'], sets: ['20x10', '20x10', '20x8'], reps: [50, 10], status: ['partial', 'done'], own: 70, keys: 3 }, 'accessories');
  await page.evaluate(() => { NAV.fitnessSubtab = 'workouts'; render(); });
  await settle(page);
  eq(await page.locator('.block-531').count(), 3, 'the log shows the lift and two accessory blocks');

  // ---- 8. Limits and Free Entry ----
  const free = await page.evaluate((id) => {
    const w = getWorkout(id); add531Main(id); add531Main(id);
    const f = createWorkout('weights', 'Free Entry');
    ['531', '531', '531', 'rp'].forEach(k => addFreeExercise(f.id, k));
    onPickLift(`ex:${f.id}:${f.exercises[0].id}`, 'bb-bench'); onPickLift(`ex:${f.id}:${f.exercises[1].id}`, DL);
    f.exercises[2].name = 'Curl';
    const order = getLiveExercisesForWorkout(f).map(x => x.label.split(' — ')[0]);
    openWorkoutLog(f.id, day(0));
    return { id: f.id, mains: mains531(w).length, kinds: w.exercises.map(e => e.scheme || e.assist), free: mains531(f).length, order, editor: (renderFreeEntryEditor(f).match(/5\/3\/1 MAIN LIFT/g) || []).length };
  }, wid);
  await settle(page);
  eq([free.mains, free.kinds, free.free, free.order, free.editor], [2, ['531', '531', 'push', 'push', 'core'], 2, ['5/3/1', '5/3/1', 'RP'], 2], 'two main lifts at most');
  eq(await page.locator('.block-531').count(), 2, 'Free Entry logs them as 5/3/1');
  // Tapping the circle logs the set as written.
  await page.locator('.block-531').first().locator('button.hit-mark').first().click(); await settle(page);
  eq(await page.evaluate((id) => look(id).e.sets[0].reps, free.id), 5, 'one tap logs a set');
  eq(await page.evaluate(() => document.documentElement.scrollWidth <= 390), true, 'nothing overflows the screen');

  // ---- 9. Fixed weights, misses, and when the training max can change ----
  const at = async (n) => { await page.clock.setFixedTime(new Date(Date.parse('2026-06-15T13:30:00') + n * 864e5)); };
  await page.evaluate((id) => { const w = getWorkout(id); STATE.logs = {}; STATE.workouts = [w]; w.exercises = [w.exercises[0]]; w.exercises[0].plan531 = defaultPlan531();
    STATE.tm531 = { 'bb-bench': { weightLb: 200, reps: 1, pct: 85, adjustments: [] } }; NAV.fitnessSubtab = 'workouts'; }, wid);
  const go = async (n, top) => { await at(n * 7); await page.evaluate(([id, k, r]) => { open531(id, todayStr()); if (k) logMains(id, r); }, [wid, top !== undefined, top === null ? undefined : top]); await settle(page); };
  const seen = () => page.evaluate((id) => [(document.querySelector('.block-531 .miss-531') || { textContent: '' }).textContent, tmLock531('bb-bench') ? 'locked' : 'free', Math.round(tm531Lb('bb-bench', day(400)))], wid);
  const box = page.locator('.tm-box-531 input');
  await go(0);
  eq(await page.locator('.block-531 .set-row input:first-of-type').evaluateAll(l => l.every(x => x.readOnly) && l.length), 8, 'main and extra weights are fixed');
  eq(await seen(), ['', 'free', 170], 'nothing logged yet');
  await go(0, 3); eq([await seen(), await box.count()], [['!', 'locked', 170], 0], 'a miss is flagged, and the max waits');
  await page.evaluate(() => { updateTm531('bb-bench', 'weightLb', '500'); useBestSet531('bb-bench'); });
  await settle(page);
  eq((await seen())[2], 170, 'Builder cannot change it mid-cycle either');
  const marks = () => page.locator('.block-531 .miss-531 > span').evaluateAll(l => l.map(x => getComputedStyle(x).opacity));
  eq(await marks(), ['1'], 'solid in the session that missed');
  await go(1); eq(await marks(), ['0.45'], 'faded once carried into the next');
  await go(1, 4); eq([(await seen())[0], await marks()], ['!!', ['0.45', '1']], 'a second miss stacks, solid after faded');
  await go(2, null); eq([await seen(), await box.count()], [['!!', 'free', 170], 1], 'a good week does not clear it, and the cycle is done');
  if (!(Number(await box.inputValue()) < 0)) throw new Error('after misses it suggests lowering');
  await page.locator('.tm-back-531').click(); await settle(page);
  eq(await seen(), ['', 'free', 155], 'backing up three cycles takes off three raises');
  await page.locator('.suggestion-box.applied button').click(); await settle(page);
  await page.locator('.tm-box-531 button:text-is("HOLD")').click(); await settle(page);
  await go(3, null); eq((await seen())[0], '!!', 'holding keeps the flags');
  await go(4, null); await go(5, null);
  await box.fill('-20'); await page.locator('.tm-box-531 button:text-is("APPLY")').click(); await settle(page);
  eq(await seen(), ['', 'free', 150], 'any amount, and changing it clears the flags');
  await page.locator('.suggestion-box.applied button').click(); await settle(page);
  eq(await seen(), ['!!', 'free', 170], 'undo brings them back');
  await box.fill('15'); await page.locator('.tm-box-531 button:text-is("APPLY")').click(); await settle(page);
  await go(6); eq(await seen(), ['', 'free', 185], 'more than the usual step is fine too');
  await page.evaluate(() => { STATE.logs = {}; STATE.tm531['bb-bench'].adjustments = []; });
  await go(0, null); await go(1, null); await go(2, null);
  eq([await box.count(), await page.locator('.tm-back-531').count()], [1, 0], 'not offered when no reps were missed');
  await at(0);

  // ---- Warm-ups: closed, then the day's weights, never logged ----
  const warm = page.locator('.warm-531');
  await page.evaluate(() => { STATE.logs = {}; STATE.tm531['bb-bench'].adjustments = []; });
  await go(0);
  eq(await warm.locator('.warm-531-rows').count(), 0, 'closed to start');
  const sets = () => page.evaluate((id) => JSON.stringify(getLog(trainCycle(), id).entries), wid), was = await sets();
  await warm.locator('button').click(); await settle(page);
  eq(await warm.locator('.warm-531-rows div').evaluateAll(l => l.map(x => x.innerText.replace(/\s+/g, ' '))), ['40% 67.5 lb × 5', '50% 85 lb × 5', '60% 102.5 lb × 3'], 'off the training max');
  eq(await sets(), was, 'nothing logged');
  await warm.locator('button').click(); await settle(page);
  eq(await warm.locator('.warm-531-rows').count(), 0, 'and closed again');
  await page.evaluate((id) => { getWorkout(id).exercises[0].plan531.light = 'easy'; setWorkoutDeload(trainCycle(), id, true); }, wid); await settle(page);
  eq(await warm.count(), 0, 'not on the easy light week');

  // ---- Jumps and throws: none until picked, one tap a set, and outside volume and completion ----
  await page.evaluate(() => { STATE.logs = {}; });
  await go(0);
  eq(await page.locator('.lead-531').count(), 0, 'none to start');
  const pick = page.locator('select[aria-label="Add a jump or throw"]');
  const build = async () => { await page.evaluate((id) => { NAV.fitnessSubtab = 'builder'; NAV.setupPanel = 'workouts'; NAV.setupSubtab = 'builder'; VIEW.builderType = 'weights'; VIEW.builderSelected.weights = id; render(); }, wid); await settle(page); };
  await build();
  eq(await pick.locator('option').first().textContent(), 'None', 'the dropdown says so');
  await pick.selectOption('box'); await settle(page); await pick.selectOption('chest'); await settle(page);
  eq(await pick.locator('option[value="box"]').count(), 0, 'each once');
  await page.locator('input[aria-label="Sets, Chest pass"]').fill('1'); await page.locator('input[aria-label="Sets, Chest pass"]').blur(); await settle(page);
  eq(await page.getByText('20 reps a workout').count(), 1, 'a total to aim at');
  await page.evaluate(() => { NAV.fitnessSubtab = 'workouts'; }); await go(0);
  const lead = page.locator('.lead-531 button');
  eq([await lead.count(), await page.locator('.tier-block').first().locator('.lead-531').count()], [4, 2], 'first on the screen');
  await lead.nth(0).click(); await settle(page); await lead.nth(1).click(); await settle(page); await lead.nth(1).click(); await settle(page);
  eq(await page.evaluate((id) => { const w = getWorkout(id), l = getLog(trainCycle(), id); return [l.entries.lead_box.sets.map(s => s.reps), completion531(l, w), computeVolumeForWeek(mondayOf(l.date)).reduce((n, v) => n + v.sets, 0)]; }, wid),
    [[5, ''], 'empty', 0], 'logged, and untapped');
  await page.evaluate((id) => remove531LeadIn(id, 'chest'), wid);

  // ---- 10. Persistence ----
  const before = await page.evaluate((id) => { const d = duplicateWorkout(id); saveState(); return [JSON.stringify(STATE.tm531), d.exercises.length, d.exercises[0].id !== getWorkout(id).exercises[0].id]; }, wid);
  eq(before.slice(1), [1, true], 'a duplicate');
  await page.reload(); await settle(page);
  eq(await page.evaluate((id) => [JSON.stringify(STATE.tm531), mains531(getWorkout(id)).length, is531Workout(getWorkout(id))], wid), [before[0], 1, true], 'reload');
  eq(await page.evaluate(() => { const k = Object.keys(localStorage).find(x => (localStorage.getItem(x) || '').includes('"tm531"')); const s = JSON.parse(localStorage.getItem(k)); delete s.tm531; localStorage.setItem(k, JSON.stringify(s)); STATE = loadState(); return STATE.tm531; }), {}, 'an older save');

  if (errors.length) throw new Error(errors.join('\n'));
  console.log('test_531.js: PASS');
  await browser.close();
})().catch(e => { console.error('test_531.js: FAIL\n' + e.message); process.exit(1); });
