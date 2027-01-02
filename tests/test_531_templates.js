// test_531_templates.js — 5/3/1 templates (src/app-531-templates.js).
//   1. CREATE: four workouts with the leader and anchor picked, TMs and accessories asked for.
//   2. 3 days a week: a 28-day loop on fixed weekdays, its length, and where the light week lands.
//   4. Cycles: 1-3 leaders, 1-2 anchors, and 3 leaders locks the anchors to 2. Every anchor's own weeks.
//   5. Accessories per cycle: leaders share Leader 1's, anchors start empty and share Anchor 1's, and logged sessions keep what was done.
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
  const field = n => page.locator('.field').filter({ has: page.locator('.lbl').getByText(n, { exact: true }) }).locator('select').first();
  const click = async n => { await page.getByRole('button', { name: n, exact: true }).first().click(); await settle(page); };
  const info = () => page.evaluate(() => { const p = STATE.workoutPrograms[STATE.workoutPrograms.length - 1]; window.P = p; window.W = wpWorkouts(p);
    return [p.name, p.weeks, p.days.length, W.map(w => w.name + '|' + mains531(w)[0].liftId + '|' + (pl => [pl.type, pl.blocks.leader.main, pl.blocks.leader.extra.key, pl.blocks.anchor.main, pl.blocks.anchor.extra.key].join(' '))(mains531(w)[0].plan531))]; });

  // ---- 1 ----
  await page.evaluate(() => openWorkoutProgram(null)); await settle(page);
  await click('+ NEW'); await click('5/3/1'); await shot(1);
  await click('CREATE');
  const plan = 'la-2-1 5spro bbb pr fsl';
  eq(await info(), ['Boring But Big', 11, 7, ['Squat|bb-back-squat', 'Bench|bb-bench', 'Deadlift|bb-deadlift', 'Press|bb-overhead-press'].map(x => 'Boring But Big: ' + x + '|' + plan)], 'BBB, 4 days');
  eq(await page.evaluate(() => P.days.map(d => d.length)), [1, 1, 0, 1, 1, 0, 0], 'Mon Tue Thu Fri');
  eq([await page.getByText('Needs a training max').count(), await page.getByText('No leader accessories yet').count(), await page.getByText('No anchor accessories yet').count()], [1, 1, 1], 'says what is missing');

  // ---- 2 ----
  await click('‹ PROGRAMS'); await click('+ NEW'); await click('5/3/1');
  await field('Leader').selectOption('bbs'); await settle(page);
  await field('Anchor').selectOption('5s-fsl'); await settle(page);
  await field('Days a week').selectOption('3'); await settle(page);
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

  // ---- 4 ----
  await page.evaluate(() => { backToGrid(); openWorkoutProgram(null); openTemplates531(); }); await settle(page);
  const anchors = field('Anchor cycles'), cyc = async () => [await anchors.inputValue(), await anchors.isDisabled()];
  const pick = async n => { await field('Leader cycles').selectOption(n); await settle(page); };
  const locks = [await cyc()];
  await pick('3'); locks.push(await cyc()); await shot(5);
  await pick('1'); locks.push(await cyc());
  eq(locks, [['1', false], ['2', true], ['1', false]], '3 leaders locks 2 anchors');
  // recommended anchors follow the leader
  const rec = async k => { await field('Leader').selectOption(k); await settle(page); return [await page.locator('optgroup[label^=Recommended]').locator('option').count(), await page.locator('optgroup[label=Others] option').count(), await page.locator('.rec-531').count()]; };
  eq([await rec('fsl'), await rec('5x5')], [[7, 7, 1], [9, 5, 1]], 'recommended anchors');
  await rec('ssl'); await field('Anchor').selectOption('5x5a'); await settle(page);
  eq([await page.locator('.rec-531').count(), await page.getByText('Not one the book lists for Second Set Last').count()], [0, 1], 'others still allowed'); await shot(8);
  eq(await page.evaluate(() => Object.keys(TEMPLATES_531).filter(k => !(PAIRS_531[k] || []).length || PAIRS_531[k].some(a => !ANCHORS_531[a]))), [], 'every leader has a valid list');
  await pick('3');
  await field('Leader').selectOption('5x5'); await settle(page);
  await field('Anchor').selectOption('5x5b'); await settle(page);
  await click('CREATE');
  eq(await page.evaluate(() => { const p = STATE.workoutPrograms[STATE.workoutPrograms.length - 1], w = wpWorkouts(p)[0], ex = mains531(w)[0];
    const at = pos => { ex.plan531.jump = { cycle: 1, pos }; return session531(w, ex, 1).main.map(m => m.pct + 'x' + m.show).join(' '); };
    return [p.weeks, ex.plan531.type, weeks531(plan531(ex.plan531)).map(x => x.slot).join(' '), at(0), at(10), at(11), at(12)]; }),
  [17, 'la-3-2', 'L1 L1 L1 L2 L2 L2 L3 L3 L3 L3 A1 A1 A1 A2 A2 A2 A2', '65x5 75x5 85x5 85x5 85x5 85x5 85x5', '70x5 80x5 90x5 100x3–5', '65x5 75x5 85x5 85x5 85x5 85x5 85x5', '70x5 80x5 90x5 100x1+'], '5x5/3/1, 3 + 2');
  eq(await page.evaluate(() => { const w = B, ex = mains531(w)[0], keep = JSON.stringify(ex.plan531); const run = key => { const A = ANCHORS_531[key]; ex.plan531.blocks.anchor = { main: A.main, cap: null, jokers: !!A.jokers, order: A.order || null, extra: extra531(A.extra) };
      return [7, 8, 9].map(pos => { ex.plan531.jump = { cycle: 50, pos }; const s = session531(w, ex, 50); return s.main.map(m => m.pct + 'x' + m.show).join(' ') + (s.extra ? ' | ' + s.extra.rows[0].pct : '') + (s.jokers ? ' J' : ''); }); };
    const out = ['pr-fsl', 'pr-jok-fsl', '5s-jok-fsl', 'beyond-fsl', '5x5a'].map(run); ex.plan531 = JSON.parse(keep); return out; }), [
    ['65x5 75x5 85x5+ | 65', '70x3 80x3 90x3+ | 70', '75x5 85x3 95x1+ | 75'],
    ['70x3 80x3 90x3+ | 70 J', '65x5 75x5 85x5 | 65', '75x5 85x3 95x1+ | 75 J'],
    ['70x5 80x5 90x5 | 70 J', '65x5 75x5 85x5 | 65', '75x5 85x5 95x5 | 75 J'],
    Array(3).fill('70x5 80x3–5 90x1–5 100x1–5 | 70 J'),
    ['70x5 80x5 ' + Array(5).fill('90x3').join(' '), '65x5 75x5 ' + Array(5).fill('85x5').join(' '), '75x5 85x5 ' + Array(5).fill('95x2').join(' ')]], 'anchors');

  // Leaders with their own anchors: picking one brings it along
  await page.evaluate(() => { openWorkoutProgram(null); openTemplates531(); }); await settle(page);
  const pair = async k => { await field('Leader').selectOption(k); await settle(page); return field('Anchor').inputValue(); };
  eq([await pair('sst'), await pair('tap'), await pair('lev'), await pair('svr'), await pair('bbb')], ['pr-fsl', 'tap', 'lev', 'svr1', 'pr-fsl'], 'own anchors');
  await pair('svr'); await shot(9);
  eq(await page.evaluate(() => { const w = B, ex = mains531(w)[0], keep = JSON.stringify(ex.plan531), squash = a => a.reduce((o, x) => { const l = o[o.length - 1]; if (l && l[0] === x) l[1]++; else o.push([x, 1]); return o; }, []).map(([x, n]) => x + (n > 1 ? '*' + n : '')).join(' ');
    const run = (leader, anchor) => { const T = TEMPLATES_531[leader], A = ANCHORS_531[anchor]; ex.plan531.blocks.leader = { main: T.main || '5spro', jokers: false, extra: extra531(T.extra || leader) }; ex.plan531.blocks.anchor = { main: A.main, jokers: !!A.jokers, order: A.order || null, extra: extra531(A.extra) };
      return [0, 1, 2, 7, 8, 9].map(pos => { ex.plan531.jump = { cycle: 60, pos }; const s = session531(w, ex, 60), f = m => m.pct + 'x' + m.show; return squash(s.main.map(f)) + (s.extra ? ' | ' + s.extra.label + ' ' + squash(s.extra.rows.map(f)) : '') + (s.jokers ? ' J' : '') + ' ' + assistTarget531(w, 'pull', 60).lo; }); };
    const out = { sst: run('sst', 'pr-sst'), lev: run('lev', 'lev'), svr: run('svr', 'svr1'), svr2: run('svr', 'svr2').slice(3), tap: run('tap', 'tap') };
    // Spinal Tap ends lighter than it peaks: a Joker goes over the 95% set
    const s = session531(w, ex, 60), e = { sets: s.main.map(m => ({ k: 'm', weight: m.lb, reps: m.reps })).concat({ k: 'j', weight: '', reps: '' }) };
    out.joker = rowTarget531(e, s, 9).lb > Math.max(...s.main.map(m => m.lb)); ex.plan531 = JSON.parse(keep); return out; }), {
    sst: ['65x5 75x5 85x5 | Simplest Strength 50x10 60x10 70x10 25', '70x5 80x5 90x5 | Simplest Strength 60x10 70x8 80x6 25', '75x5 85x5 95x5 | Simplest Strength 65x5 75x5 85x5 25',
      '65x5 75x5 85x5+ | Simplest Strength 50x10 60x10 70x10 50', '70x3 80x3 90x3+ | Simplest Strength 60x10 70x8 80x6 50', '75x5 85x3 95x1+ | Simplest Strength 65x5 75x5 85x5 50'],
    lev: Array(3).fill('70x1–3 80x1–3 90x1–3 100x1 | First Set Last 70x5*5 25').concat(['85x5+', '90x3+', '95x1+'].map(x => `70x1–3 80x1–3 90x1–3 100x1 ${x} 50`)),
    svr: ['70x5 80x5 90x5+ | Widowmaker 70x15–20 25', '65x5 75x5 85x5 | Boring But Big 65x10*5 25', '75x5 85x5 95x5 | Second Set Last 85x5*5 25',
      '70x5 80x5 90x5+ | Widowmaker 70x15–20 50', '65x5 75x5 85x5*5 50', '75x5 85x5 95x5 J 50'],
    svr2: ['70x5 80x5 90x5+ | Widowmaker 70x15–20 50', '65x5 75x5 85x5 | Second Set Last 75x5*5 50', '75x5 85x5 95x5 J 50'],
    tap: Array(3).fill('70x5 80x5 90x5 75x5 85x5 95x5 65x5 75x5 85x5 50').concat(Array(3).fill('70x3 80x3 90x3 75x3 85x3 95x3+ 65x3 75x3 85x3 J 50')), joker: true }, 'the four new leaders and their anchors');
  await click('CREATE');
  await page.evaluate(() => { const w = wpWorkouts(STATE.workoutPrograms[STATE.workoutPrograms.length - 1])[0]; NAV.fitnessSubtab = 'workouts'; openWorkoutLog(w.id); }); await settle(page); await shot(10);
  await page.evaluate(() => backToGrid()); await settle(page);

  // ---- 5 ----
  await page.evaluate(() => editWorkout(B.id)); await settle(page);
  const tab = async n => { await page.getByRole('tab', { name: n }).click(); await settle(page); };
  eq(await page.getByRole('tab').filter({ hasText: /Leader|Anchor/ }).allInnerTexts(), ['Leader 1', 'Leader 2', 'Anchor'], 'a tab per cycle');
  await tab('Anchor');
  eq([await page.getByText('Same as Leader 1.').count(), await page.getByLabel('Sets for Pushdown').count(), await page.locator('.assist-target-531 input').evaluateAll(a => a.map(x => x.placeholder))], [0, 0, ['50–100', '50–100', '50–100']], 'Anchor starts empty, at its own rep range');
  await page.getByText('COPY FROM LEADER 1').scrollIntoViewIfNeeded(); await shot(6);
  await tab('Leader 2'); eq(await page.getByText('Same as Leader 1.').count(), 1, 'Leader 2 shares'); await tab('Anchor');
  await click('COPY FROM LEADER 1');
  await page.getByLabel('Sets for Pushdown').fill('6'); await page.getByLabel('Sets for Pushdown').blur(); await settle(page);
  eq(await page.getByText('USE LEADER 1').count(), 0, 'an anchor never goes back to sharing'); await shot(7);
  eq(await page.evaluate(() => {
    const sets = s => assistOf531(B, 'push', s).map(e => e.sets), ex = mains531(B)[0], out = [sets('L1'), sets('L2'), sets('A1'), sets('A2')];
    // 1 is the logged leader session; jump the next to the anchor
    ex.plan531.jump = { cycle: 2, pos: 7 };
    out.push(assistAt531(B, 'push', 2).map(e => e.sets), startingSets(B).filter(x => x.muscle === 'Triceps').map(x => x.sets));
    const logged = STATE.logs[logKey(1, B.id)];
    const old = copyWorkout(B); delete old.assistOwn; out.push(assistOf531(old, 'push', 'A1').map(e => e.sets)); STATE.workouts.splice(STATE.workouts.indexOf(old), 1);   // made before anchors were separate
    const dup = copyWorkout(B); out.push(assistOf531(dup, 'push', 'A1').map(e => e.sets)); STATE.workouts.splice(STATE.workouts.indexOf(dup), 1);
    // Leader 1 logged, then given a different position: the session still shows what was done
    ex.plan531.jump = null; logged.date = '2026-06-10'; ex.plan531.jump = { cycle: 1, pos: 7 };
    out.push(assistAt531(B, 'push', 1).map(e => e.id === X.id)); ex.plan531.jump = null;
    ownAssist531(B.id, 'L2'); const id = assistOf531(B, 'push', 'L2')[0].id; STATE.logs[logKey(9, B.id)] = { date: '2026-06-12', entries: { [id]: { sets: [{ weight: 50, reps: 10 }] } } };
    shareAssist531(B.id, 'L2');
    out.push(sets('L2'), B.exercises.find(e => e.id === id).slot, assistAt531(B, 'push', 9).map(e => e.id === id)); return out;
  }), [[4], [4], [6], [6], [6], [4], [4], [6], [true], [4], 'off', [true]], 'own list, and history kept');
  await page.reload(); await settle(page);
  eq(await page.evaluate(() => { const w = STATE.workouts.find(x => x.name === 'Boring But Big: Squat'); return [assistOf531(w, 'push', 'A2').map(e => e.sets), plan531(mains531(w)[0].plan531).blocks.anchor.jokers]; }), [[6], false], 'survives a reload');

  if (errors.length) throw new Error(errors.join('\n'));
  console.log('test_531_templates.js: PASS');
  await browser.close();
})().catch(e => { console.error('test_531_templates.js: FAIL\n' + e.message); process.exit(1); });
