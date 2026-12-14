// test_retest.js — the retest checklist: a card on the Daily screen during a Retest block, results
// kept as history (change since last retest), an editable test list, skills read from your ladders,
// and the results in Phases -> SO FAR / PAST.
const { chromium } = require('playwright');
const { settle, installPhaseShim } = require('./helpers');
const path = require('path');

const APP_PATH = 'file://' + path.resolve(__dirname, '..', 'index.html');
const fail = (m) => { throw new Error(m); };

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  await page.route('**/*', route => route.request().url().startsWith('file://') ? route.continue() : route.abort());
  await installPhaseShim(page);
  await page.goto(APP_PATH);
  await settle(page);

  const r = await page.evaluate(() => {
    const t = todayStr();
    STATE.units = 'lb';
    const p = activeProgram();
    p.startDate = shiftDate(t, -42); p.weeks = null;
    const tb = p.training.blocks[0];
    tb.weeks = 6;                                       // ends yesterday
    addBlockToTrack('training', 'retest', p.id);         // retest this week
    closeBlock();
    // You're on the pull-up ladder.
    ladderState('pullup', true).step = currentLadderStep('pullup').id;
    // A previous retest six weeks ago.
    STATE.retestResults = [
      { id: 'old1', testId: 'rt-pullups', date: shiftDate(t, -42), value: 5, note: '' },
      { id: 'old2', testId: 'rt-bridge', date: shiftDate(t, -42), value: 20, note: '' },
    ];
    saveState();
    const out = { live: !!retestBlockFor(t), defaults: retestTests().length, stored: STATE.retestTests };
    const rows = retestRows();
    out.groups = [...new Set(rows.map(x => x.group))];
    out.skillRow = rows.find(x => x.id === 'ladder:pullup') ? true : false;

    recordRetestResult('rt-pullups', '8', 'reps');
    recordRetestResult('rt-pullups', '9', 'reps');      // same block: updates, doesn't add
    out.pullups = retestResults('rt-pullups').map(x => x.value);
    recordRetestResult('rt-t1amrap', '7', 'reps');
    updateRetestNote('rt-t1amrap', 'Squat 225');
    out.note = retestResults('rt-t1amrap')[0].note;
    recordRetestResult('rt-vjump', '20', 'len');         // 20 in -> stored as cm
    out.vjumpStored = retestResults('rt-vjump')[0].value;
    out.vjumpShown = retestToDisplay('len', retestResults('rt-vjump')[0].value);
    recordRetestResult('rt-bridge', '15', 'len');        // lower is better: 20cm -> 38.1cm is worse
    recordRetestResult('ladder:pullup', '6', 'reps');
    out.ladderStep = retestResults('ladder:pullup')[0].step;
    recordRetestResult('rt-dips', '4', 'reps');
    recordRetestResult('rt-dips', '', 'reps');           // clearing removes it
    out.dipsCleared = retestResults('rt-dips').length;

    // Editing the list copies the defaults in, then changes them.
    addRetestTest('Custom');
    const added = STATE.retestTests[STATE.retestTests.length - 1];
    updateRetestTest(added.id, 'name', 'Handstand hold');
    updateRetestTest(added.id, 'kind', 'sec');
    removeRetestTest('rt-pinch');
    out.edited = { count: STATE.retestTests.length, last: STATE.retestTests[STATE.retestTests.length - 1], pinchGone: !STATE.retestTests.some(x => x.id === 'rt-pinch') };
    UI.retestEditing = false;
    saveState();
    return out;
  });
  console.log(JSON.stringify(r, null, 1));
  if (!r.live) fail('This week is a retest block');
  if (r.defaults !== 15 || r.stored !== null) fail('The defaults are the list until you edit it');
  if (['Max reps', 'Power & grip', 'Mobility', 'Skills'].some(g => !r.groups.includes(g))) fail('All four groups appear');
  if (!r.skillRow) fail('A ladder you are on gets a skill row');
  if (r.pullups.join() !== '5,9') fail('One result per test per retest block; re-entering updates it');
  if (Math.abs(r.vjumpStored - 50.8) > 0.05 || r.vjumpShown !== '20') fail('Lengths are stored in cm and shown in your unit');
  if (r.note !== 'Squat 225') fail('A result can carry a note (which lift)');
  if (!r.ladderStep) fail('A skill result records the step tested');
  if (r.dipsCleared !== 0) fail('Clearing a result removes it');
  if (r.edited.count !== 15 || r.edited.last.name !== 'Handstand hold' || r.edited.last.kind !== 'sec' || !r.edited.pinchGone) fail('The list can be edited');

  // UI: the card on Daily with progress and deltas; the card in the Retest block editor; SO FAR.
  const ui = await page.evaluate(async () => {
    const tick = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    switchTab('train'); setFitnessSubtab('workouts'); await tick();
    const card = document.querySelector('.retest-card');
    const out = {
      card: !!card,
      count: card && card.querySelector('.rt-count').textContent,
      up: [...document.querySelectorAll('.rt-row')].some(el => /Strict pull-ups/.test(el.innerText) && el.querySelector('.rt-up')),
      down: [...document.querySelectorAll('.rt-row')].some(el => /Bridge/.test(el.innerText) && el.querySelector('.rt-down')),
      custom: /Handstand hold/.test(card.innerText),
      inputs: card.querySelectorAll('.rt-value').length,
      noteInput: card.querySelector('.rt-note') && card.querySelector('.rt-note').value,
    };
    setFitnessSubtab('phases'); setPhasesSubtab('current'); await tick();
    openBlock(activeProgram().training.blocks[1].id); await tick();
    out.editorCard = !!document.querySelector('.block-editor .retest-card');
    closeBlock(); await tick();
    document.querySelectorAll('details.sum-block').forEach(d => { d.open = true; });
    out.soFar = /RETEST/.test(document.querySelector('.sum-wrap') ? document.querySelector('.sum-wrap').innerText : '') &&
      /5 → 9/.test(document.querySelector('.sum-wrap').innerText);
    return out;
  });
  console.log('ui:', ui);
  if (!ui.card) fail('The Daily screen shows the retest card during a Retest block');
  if (ui.count !== '5/16') fail('The card counts entered tests: ' + ui.count);
  if (!ui.up) fail('A better result shows as an improvement');
  if (!ui.down) fail('A worse lower-is-better result shows as a decline');
  if (!ui.custom) fail('Your own tests appear on the card');
  if (ui.noteInput !== 'Squat 225') fail('The note shows on the card');
  if (ui.inputs !== 16) fail('Every row has an input during the block');
  if (!ui.editorCard) fail('The Retest block editor shows the test list');
  if (!ui.soFar) fail('SO FAR lists the retest results with the change since last time');

  await page.reload(); await settle(page);
  const kept = await page.evaluate(() => ({ results: STATE.retestResults.length, tests: STATE.retestTests.length }));
  if (kept.results !== 7 || kept.tests !== 15) fail('Results and the edited list persist: ' + JSON.stringify(kept));

  if (errors.length) fail(errors.join('\n'));
  await browser.close();
  console.log('test_retest.js: PASS');
})().catch(e => { console.error(e); process.exit(1); });
