// test_change_marks.js — what changed since last time, in the workout log.
//   1. RP: grey arrows beside the weight, sets and RIR that moved since the last full session. Deloads, light sessions and
//      days a lift was swapped aren't "last time", and a deload has no arrows itself.
//   2. 5/3/1: 5 3 1 D icons (T for a training max test), following the plan's order, plus the training max arrow.
const { chromium } = require('playwright');
const { settle, installPhaseShim, pinClock } = require('./helpers');
const path = require('path');
const APP_PATH = 'file://' + path.resolve(__dirname, '..', 'index.html');
const eq = (got, want, why) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${why}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
};
const shot = async (page, name) => { if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + name + '.png', fullPage: true }); };

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 360, height: 1100 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  await page.route('**/*', r => r.request().url().startsWith('file://') ? r.continue() : r.abort());
  await installPhaseShim(page);
  await pinClock(page);   // Monday 2026-06-15
  await page.goto(APP_PATH);
  await settle(page);

  // ---- 1 ----
  await page.evaluate(() => {
    window.A = createWorkout('weights', 'Hypertrophy'); A.name = 'Push';
    A.exercises = [['Bench Press', 'Chest', 'weight'], ['Push-up', 'Chest', 'bodyweight']].map(([name, muscle, resType]) => Object.assign(blankRpExercise(), { name, muscle, resType, repMin: 10, repMax: 20 }));
    STATE.workoutPrograms = [{ id: 'P', name: 'Push', weeks: 8, createdAt: 1, rp: { goal: 'maintain', comeback: false }, days: [[{ id: uid(), kind: 'workout', refId: A.id }], [], [], [], [], [], []] }];
    STATE.programRuns = [{ id: 'r', programId: 'P', startDate: '2026-06-15', weeks: 8, deload: true, fresh: true, replacesPhase: false, orders: [], endedOn: null, closed: false, rp: { goal: 'maintain', comeback: false, pushes: 0, deloadFrom: null, start: {}, block: 'b1', pairs: {} } }];
    window.open1 = (w, date, rp) => { const c = sessionCycleFor(w.id, date), l = getLog(c, w.id); l.date = date; l.deload = undefined; if (rp) l.rp = Object.assign({ done: true }, rp);
      ensureTab('train'); NAV.fitnessSubtab = 'workouts'; NAV.trainView = { mode: 'rpLog', workoutId: w.id, cardioId: null, date, cycle: c }; VIEW.rpCheck = null; _doRender(); return l; };
    window.fill = (l, lb) => A.exercises.forEach((e, i) => l.entries[e.id].sets.forEach(s => { s.weight = i ? '' : lb; s.reps = 12; s.rir = 3; }));
    window.line = i => document.querySelectorAll('.tier-body > .target-line')[i].textContent.trim();
  });
  eq(await page.evaluate(() => {
    const out = [], go = (d, rp, lb) => { const l = open1(A, d, rp); out.push([rpWeek(latestRun('P'), d).rir, line(0), line(1)]); if (lb) fill(l, lb); return l; };
    go('2026-06-15', {}, 200);
    go('2026-06-22', { adj: { [A.exercises[0].id]: 1 } }, 205);
    go('2026-06-29', { light: ['Chest'] }, 205);
    go('2026-07-06', {}, 0);
    return out.map(x => x.slice(1));
  }), await page.evaluate(() => {
    const rir = d => rpWeek(latestRun('P'), d).rir, [a, b, c, d] = ['2026-06-15', '2026-06-22', '2026-06-29', '2026-07-06'].map(rir), m = (x, y) => x < y ? '↓' : x > y ? '↑' : '';
    return [[`First time logging this — enter your working weight for Set 1; the rest will match it.`, `Target: 3×10-20 @ RIR ${a}`],
      [`Target: 205 lb↑5 · 4↑×10-20 @ RIR ${b}${m(b, a)}`, `Target: 3×10-20 @ RIR ${b}${m(b, a)}`],
      [`Target: 205 lb · 2×5-10 @ RIR ${c} LIGHT`, `Target: 1×5-10 @ RIR ${c} LIGHT`],
      [`Target: 207.5 lb↑2.5 · 4×10-20 @ RIR ${d}${m(d, b)}`, `Target: 3×10-20 @ RIR ${d}${m(d, b)}`]];
  }), 'arrows against the last full session');
  eq(await page.evaluate(() => [3, 2].map(now => changeMark(now, 3)).map(x => /aria-label="([^"]*)"/.test(x) ? RegExp.$1 : '')), ['', 'down from last time'], 'nothing when it is the same');
  await settle(page); await shot(page, 'marks-rp');
  eq(await page.evaluate(() => {
    const c = NAV.trainView.cycle, l = STATE.logs[logKey(c, A.id)]; l.deload = true; _doRender();
    return document.querySelectorAll('.chg').length;
  }), 0, 'none on a deload');
  eq(await page.evaluate(() => { const was = STATE.units; STATE.units = 'kg'; const t = weightMark(210, 205).replace(/<[^>]*>/g, ''); STATE.units = was; return t; }), '↑2.3', 'in your own unit');

  // ---- 2 ----
  const plates = await page.evaluate(() => {
    const show = (plan, p) => { const s = { plan: plan531(plan), pos: p }; s.week = weeks531(s.plan)[p]; const d = document.createElement('div'); d.innerHTML = renderWeeks531(s);
      return [...d.querySelectorAll('.plate')].map(x => x.classList.contains('active') ? `[${x.textContent}]` : x.textContent).join(' '); };
    const la = { type: 'la-2-1' };
    return { classic: [0, 2, 3, 6].map(p => show({ type: 'classic' }, p)), la: weeks531(plan531(la)).map((_, p) => show(la, p)), swap: show({ type: 'classic', order: '351' }, 0),
      own: show({ type: 'la-2-1', blocks: { leader: { main: 'lev' } } }, 1) };
  });
  eq(plates, {
    classic: ['[5] 3 1 D', '5 3 [1] D', '[5] 3 1 D', '5 3 1 [D]'],
    la: ['[5] 3 1 D', '5 [3] 1 D', '5 3 [1] D', '[5] 3 1 D', '5 [3] 1 D', '5 3 [1] D', '5 3 1 [D]', '[5] 3 1 T', '5 [3] 1 T', '5 3 [1] T', '5 3 1 [T]'],
    swap: '[3] 5 1 D', own: '1 [2] 3 D',
  }, 'D after the leaders, T after the anchors, in the order you run it; numbered when the template has its own weeks');
  eq(await page.evaluate(() => {
    window.W = createWorkout('weights', STYLE_531); W.name = 'Press day'; onPickLift(`ex:${W.id}:${W.exercises[0].id}`, 'bb-bench');
    updateTm531('bb-bench', 'weightLb', '200'); updateTm531('bb-bench', 'reps', '5');
    const on = () => [...document.querySelectorAll('.block-531 .plate.active')].map(x => x.textContent).join(), tm = () => (document.querySelector('.block-531 .target-line .chg') || { textContent: '' }).textContent;
    const out = []; let d = '2026-06-15';
    for (let i = 0; i < 4; i++) {
      const l = open1(W, d), ex = W.exercises[0], e = l.entries[ex.id]; out.push([on(), tm()]);
      session531(W, ex, NAV.trainView.cycle).main.forEach((m, n) => update531Set(W.id, ex.id, n, 'reps', m.reps));
      if (i === 2) { const m = tm531Of('bb-bench'); m.adjustments = (m.adjustments || []).concat({ id: uid(), fromDate: shiftDate(d, 1), deltaLb: 5 }); }
      d = shiftDate(d, 7);
    }
    const l = STATE.logs[logKey(NAV.trainView.cycle, W.id)]; l.deload = true; _doRender(); out.push([on(), tm()]); l.deload = undefined; _doRender();
    return out;
  }), [['5', ''], ['3', ''], ['1', ''], ['5', '↑5'], ['D', '↑5']], 'on the day, with the training max going up, and D for an early deload');
  await page.evaluate(() => { W.exercises[0].name = 'Overhead Press'; open1(W, '2026-07-13'); }); await settle(page); await shot(page, 'marks-531');
  eq(await page.evaluate(() => { const h = document.querySelector('.block-531 .tier-head'), r = h.getBoundingClientRect(); return [h.scrollWidth <= h.clientWidth, [...h.querySelectorAll('.plate, button, .ex-fold')].every(x => x.getBoundingClientRect().right <= r.right)]; }), [true, true], 'fits at 360 px with the SUB button');
  eq(errors, [], 'page errors');
  await browser.close();
  console.log('test_change_marks.js: PASS');
})().catch(e => { console.error('test_change_marks.js: FAIL\n' + e.message); process.exit(1); });
