// test_phase_bar_tests_tab.js — the Phase builder bar and Progress -> TESTS.
//
// BAR: training on top, nutrition below, segments sized by weeks and classed by kind; the unplanned
// part of a fixed Phase shows as a gap, blocks past its end show the overrun; the block editor shows
// a compact copy with the open block highlighted.
// TESTS: relative strength chart (with bodyweight), a card per test with a chart once it has two
// results, and the skill map with the current step lit.
const { chromium } = require('playwright');
const { settle, installPhaseShim } = require('./helpers');
const path = require('path');

const APP_PATH = 'file://' + path.resolve(__dirname, '..', 'index.html');
const fail = (m) => { throw new Error(m); };
const tick = (page) => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  await page.route('**/*', route => route.request().url().startsWith('file://') ? route.continue() : route.abort());
  await installPhaseShim(page);
  await page.goto(APP_PATH);
  await settle(page);

  // A 12-week Phase: training 5 + deload 1 + retest 1 (7 of 12), nutrition 10 + diet break 2 + 2 more (14: overrun).
  const bar = await page.evaluate(async () => {
    const t = todayStr();
    const p = activeProgram();
    p.startDate = t; p.weeks = 12;
    const tb = p.training.blocks[0]; tb.weeks = 5; tb.label = 'Block 1';
    addBlockToTrack('training', 'deload', p.id); closeBlock();
    addBlockToTrack('training', 'retest', p.id); closeBlock();
    p.nutrition.blocks = [
      newNutritionBlock({ kind: 'cut', label: 'Cut', weeks: 10, weightGoal: newWeightGoal({ direction: 'deficit', ratePctPerWeek: 0.5 }) }),
      newNutritionBlock({ kind: 'dietBreak', label: 'Diet break', weeks: 2 }),
      newNutritionBlock({ kind: 'maintain', label: 'Maintain', weeks: 2 }),
    ];
    saveState();
    switchTab('train'); setFitnessSubtab('phases'); setPhasesSubtab('current');
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const bar = document.querySelector('.pbar:not(.pbar-compact)');
    const segs = (row) => [...bar.querySelectorAll(`.pbar-row-${row} .pbar-seg`)].map(s => ({ cls: s.className, w: parseFloat(s.style.width), l: parseFloat(s.style.left) }));
    const out = {
      exists: !!bar,
      training: segs('training'), nutrition: segs('nutrition'),
      gap: !!bar.querySelector('.pbar-row-training .pbar-gap'),
      nGap: !!bar.querySelector('.pbar-row-nutrition .pbar-gap'),
      over: !!bar.querySelector('.pbar-over'),
      end: parseFloat(bar.querySelector('.pbar-end').style.left),
    };
    openBlock(p.training.blocks[2].id);
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    out.compactHl = !!document.querySelector('.block-editor .pbar-compact .pbar-hl.pbar-t-retest');
    closeBlock();
    return out;
  });
  console.log(JSON.stringify(bar, null, 1));
  if (!bar.exists) fail('The Phases builder shows the bar');
  if (bar.training.length !== 3 || !/pbar-t-training/.test(bar.training[0].cls) || !/pbar-t-deload/.test(bar.training[1].cls) || !/pbar-t-retest/.test(bar.training[2].cls)) fail('Training segments are classed by kind');
  if (bar.nutrition.length !== 3 || !/pbar-n-cut/.test(bar.nutrition[0].cls) || !/pbar-n-dietBreak/.test(bar.nutrition[1].cls)) fail('Nutrition segments are classed by kind');
  // Span = 14 weeks (the longer track). Cut 10/14, block 1 5/14.
  if (Math.abs(bar.nutrition[0].w - 10 / 14 * 100) > 0.1 || Math.abs(bar.training[0].w - 5 / 14 * 100) > 0.1) fail('Segments are sized by weeks');
  if (Math.abs(bar.training[1].l - 5 / 14 * 100) > 0.1) fail('Segments sit at their start week');
  if (!bar.gap || bar.nGap) fail('Training shows the unplanned gap; nutrition (full) does not');
  if (!bar.over || Math.abs(bar.end - 12 / 14 * 100) > 0.1) fail('The Phase end is marked and the overrun shown');
  if (!bar.compactHl) fail('The block editor shows a compact bar with the open block highlighted');

  // TESTS tab.
  await page.evaluate(() => {
    const t = todayStr();
    STATE.weightLog = [-90, -45, -1].map((d, i) => ({ id: 'w' + i, date: shiftDate(t, d), weightLb: 200 - i * 5 }));
    STATE.retestResults = [
      { id: 'a', testId: 'rt-pullups', date: shiftDate(t, -90), value: 5, note: '' },
      { id: 'b', testId: 'rt-pullups', date: shiftDate(t, -45), value: 7, note: '' },
      { id: 'c', testId: 'rt-pullups', date: shiftDate(t, -1), value: 9, note: '' },
      { id: 'd', testId: 'rt-dips', date: shiftDate(t, -1), value: 12, note: '' },
      { id: 'e', testId: 'rt-bridge', date: shiftDate(t, -45), value: 40, note: '' },
      { id: 'f', testId: 'rt-bridge', date: shiftDate(t, -1), value: 30, note: '' },
    ];
    ladderState('pullup', true).step = LADDERS.find(l => l.id === 'pullup').steps[2].id;
    saveState();
    switchTab('train'); setFitnessSubtab('body'); setBodySubtab('tests');
  });
  await settle(page); await tick(page);
  await page.waitForTimeout(150);
  const tests = await page.evaluate(() => ({
    tab: [...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'TESTS' && b.classList.contains('active')),
    rel: !!document.getElementById('tc_relative'),
    // Chart.js is CDN-blocked here, so the data functions are what's checked, plus the canvases.
    rel3: relativeStrengthData(),
    pullupChart: !!document.getElementById(testChartId('rt-pullups')) && testChartSeries({ id: 'rt-pullups', kind: 'reps' }).values,
    dipsChart: !!document.getElementById(testChartId('rt-dips')),
    bridgeReverse: testChartSeries(testsWithResults().find(t => t.id === 'rt-bridge')).reverse,
    skill: (() => { const c = [...document.querySelectorAll('.sk-card')].find(el => /Pull-up/.test(el.innerText)); return c ? { done: c.querySelectorAll('.sk-done').length, cur: c.querySelectorAll('.sk-cur').length } : null; })(),
  }));
  console.log('tests:', tests);
  if (!tests.tab || !tests.rel) fail('Progress has a TESTS tab with the relative strength chart');
  const rs = tests.rel3;
  if (rs.dates.length !== 3 || rs.series.map(x => x.name).join() !== 'Strict pull-ups,Dips') fail('Relative strength covers the max-rep tests at each retest date');
  if (rs.series[1].values.join() !== ',,12' || rs.bodyweight.some(v => v == null)) fail('Missing results are gaps, and bodyweight is read for every date: ' + JSON.stringify(rs));
  if (!tests.pullupChart || tests.pullupChart.join() !== '5,7,9') fail('Each test with two or more results gets a line');
  if (tests.dipsChart) fail('A single result shows as a number, not a chart');
  if (tests.bridgeReverse !== true) fail('A lower-is-better test charts with the axis flipped so up is better');
  if (!tests.skill || tests.skill.done !== 2 || tests.skill.cur !== 1) fail('The skill map fills the steps behind you and lights the current one');

  if (errors.length) fail(errors.join('\n'));
  await browser.close();
  console.log('test_phase_bar_tests_tab.js: PASS');
})().catch(e => { console.error(e); process.exit(1); });
