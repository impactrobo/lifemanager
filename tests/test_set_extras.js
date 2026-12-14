// test_set_extras.js — richer set logging (app-set-extras.js): Hold / Negative schemes, tempo,
// the band list, form rating + pain flag, the hold timer and the negative click.
//
// What matters most:
//
// A HOLD'S SECONDS LIVE IN `reps`. Every completion rule in the app reads `s.reps`, so the hold
// timer must write there — via updateRpSet(), the same path a hand-typed set takes.
//
// THE HOLD TIMER IS DERIVED. Moving its start/end times is how these tests "wait"; finishing fills
// the target, STOP mid-hold fills what was held, STOP during the 3-2-1 fills nothing.
//
// TEMPO IS VALIDATED, NOT GUESSED. "3110" and "3/1/1/0" normalise to "3-1-1-0"; anything that isn't
// four numbers (X allowed) is refused and the stored value is left alone.
const { chromium } = require('playwright');
const { settle } = require('./helpers');
const path = require('path');

const APP_PATH = 'file://' + path.resolve(__dirname, '..', 'index.html');
function check(cond, msg, failures) { if (!cond) failures.push(msg); }

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  const failures = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith('file://')) return route.continue();
    return route.abort();
  });
  await page.goto(APP_PATH);
  await settle(page);

  // Silence audio and vibration for the whole run.
  await page.evaluate(() => {
    window.setTimerTone = () => {};
    window.ivBeep = () => {};
    window.ivSpeak = () => {};
  });

  // ---- 1. Tempo parsing ----
  const tempo = await page.evaluate(() => ['3-1-1-0', '3110', '3/1/1/0', ' 2 0 x 1 ', '31X0', '', '3-1-1', 'abcd', '3-1-1-0-2'].map(normalizeTempo));
  check(JSON.stringify(tempo) === JSON.stringify(['3-1-1-0', '3-1-1-0', '3-1-1-0', '2-0-X-1', '3-1-X-0', '', null, null, null]),
    'tempo parsing: ' + JSON.stringify(tempo), failures);

  // ---- 2. Bands ----
  const bands = await page.evaluate(() => {
    STATE.settings.bands = [];
    const defaults = bandList().map(b => b.num);
    const plainLabel = bandLabel(2);
    ensureOwnBands();
    updateBand(2, 'color', 'Red');
    updateBand(2, 'lb', '35');
    addBand();
    const after = bandList().map(b => [b.num, b.color, b.lb]);
    const labelled = bandLabel('2');
    const legacy = renderBandSelect('noop()', 'light green');
    removeBand(7);
    return { defaults, plainLabel, after, labelled, legacyKept: legacy.includes('>light green<'), count: bandList().length };
  });
  check(JSON.stringify(bands.defaults) === JSON.stringify([1, 2, 3, 4, 5, 6]), 'default bands should be 1-6: ' + JSON.stringify(bands.defaults), failures);
  check(bands.plainLabel === '#2', 'unlabelled band label: ' + bands.plainLabel, failures);
  check(bands.after.length === 7 && JSON.stringify(bands.after[1]) === JSON.stringify([2, 'Red', 35]), 'band edits: ' + JSON.stringify(bands.after), failures);
  check(bands.labelled === '#2 Red (35 lb)', 'labelled band: ' + bands.labelled, failures);
  check(bands.legacyKept, 'a free-text band from before the list must stay selectable', failures);
  check(bands.count === 6, 'removeBand should drop band 7', failures);

  // ---- 3. A Hold exercise on the log screen ----
  const setup = await page.evaluate(async () => {
    const w = createWorkout('weights', 'Free Entry');
    const hold = Object.assign(blankRpExercise(), { name: 'Tuck L-sit', setType: 'hold', holdSec: 15, resType: 'bodyweight', sets: 3 });
    const neg = Object.assign(blankRpExercise(), { name: 'Pull-up negatives', setType: 'negative', negSec: 4, resType: 'bodyweight', sets: 3, repMin: 3, repMax: 5 });
    const banded = Object.assign(blankRpExercise(), { name: 'Band pull-up', resType: 'band', sets: 2, tempo: '3-1-1-0' });
    w.exercises.push(hold, neg, banded);
    saveState();
    NAV.currentTab = 'train';
    NAV.fitnessSubtab = 'workouts';
    openWorkoutLog(w.id);
    render();
    await new Promise(r => requestAnimationFrame(() => r()));
    const html = document.getElementById('app').innerHTML;
    return {
      wid: w.id, holdId: hold.id, negId: neg.id, bandId: banded.id,
      holdButtons: document.querySelectorAll('.hold-btn').length,
      secHeader: html.includes('>SEC<') && html.includes('>TIMER<'),
      holdTarget: html.includes('3&times;15s hold') || html.includes('3×15s hold'),
      negTarget: html.includes('4s down each'),
      bandSelects: document.querySelectorAll('select[aria-label="Band"]').length,
      tempoChip: html.includes('tempo-chip'),
      formButtons: document.querySelectorAll('.q-btn').length,
      builderHold: renderRpWorkoutEditor(w).includes('HOLD (SEC)'),
      builderNeg: renderRpWorkoutEditor(w).includes('LOWER (SEC EACH)'),
      builderTempo: renderRpWorkoutEditor(w).includes('TEMPO (OPTIONAL)'),
      holdSugg: computeRpSuggestion({ sets: [{ reps: 15, rir: 1 }] }, hold, false).eligible,
    };
  });
  check(setup.holdButtons === 3, 'a 3-set hold should show 3 timer buttons, got ' + setup.holdButtons, failures);
  check(setup.secHeader, 'hold columns should read SEC / TIMER', failures);
  check(setup.holdTarget, 'hold target line should read 3×15s hold', failures);
  check(setup.negTarget, 'negative target line should show the lowering seconds', failures);
  check(setup.bandSelects === 2, 'a 2-set banded exercise should show 2 band pickers, got ' + setup.bandSelects, failures);
  check(setup.tempoChip, 'a tempo target should show as a chip', failures);
  check(setup.formButtons === 15, 'three exercises should show 3 × 5 form buttons, got ' + setup.formButtons, failures);
  check(setup.builderHold && setup.builderNeg && setup.builderTempo, 'builder should show HOLD (SEC), LOWER (SEC EACH) and TEMPO fields', failures);
  check(setup.holdSugg === false, 'a hold must never produce a weight suggestion', failures);

  // ---- 4. The hold timer ----
  const timer = await page.evaluate(({ wid, holdId }) => {
    const repsOf = i => getLog(trainCycle(), wid).entries[holdId].sets[i].reps;
    // Runs to the end: fills the target.
    startHoldTimer(wid, holdId, 0);
    const widget = !!document.getElementById('holdTimerWidget');
    const st0 = holdTimerState(HOLD_TIMER, Date.now()).phase;
    HOLD_TIMER.holdStartsAt = Date.now() - 16000; HOLD_TIMER.endsAt = Date.now() - 1000;
    holdTimerTick();
    const full = repsOf(0);
    const widgetGone = !document.getElementById('holdTimerWidget');
    // STOP mid-hold: fills what was held.
    startHoldTimer(wid, holdId, 1);
    HOLD_TIMER.holdStartsAt = Date.now() - 9400; HOLD_TIMER.endsAt = HOLD_TIMER.holdStartsAt + 15000;
    stopHoldTimerEarly();
    const partial = repsOf(1);
    // STOP during the 3-2-1: fills nothing.
    startHoldTimer(wid, holdId, 2);
    stopHoldTimerEarly();
    const none = repsOf(2);
    // The filled number stays editable.
    updateRpSet(wid, holdId, 0, 'reps', '13');
    return { widget, st0, full, widgetGone, partial, none, edited: repsOf(0) };
  }, setup);
  check(timer.widget, 'hold timer widget should appear', failures);
  check(timer.st0 === 'lead', 'hold timer should start with the 3-2-1 lead-in', failures);
  check(timer.full === 15, 'finishing should fill the 15s target, got ' + timer.full, failures);
  check(timer.widgetGone, 'widget should close when the hold finishes', failures);
  check(timer.partial === 9, 'STOP after 9.4s should fill 9, got ' + timer.partial, failures);
  check(timer.none === '', 'STOP during the lead-in should fill nothing, got ' + JSON.stringify(timer.none), failures);
  check(timer.edited === 13, 'a filled hold should stay editable, got ' + timer.edited, failures);

  // ---- 5. Negative click, rating, pain, per-set tempo ----
  const extras = await page.evaluate(async ({ wid, negId, bandId }) => {
    toggleNegativeClick(wid, negId);
    const clickOn = !!NEG_CLICK;
    toggleNegativeClick(wid, negId);
    const clickOff = NEG_CLICK === null;
    setEntryQuality(wid, negId, 4);
    const e = () => getLog(trainCycle(), wid).entries;
    const q1 = e()[negId].quality;
    setEntryQuality(wid, negId, 4);
    const q2 = e()[negId].quality;
    toggleEntryPain(wid, negId);
    const pain = e()[negId].pain;
    toggleSetTempoRow(wid, bandId);
    // render() paints on the next animation frame.
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    const rows = document.querySelectorAll('.set-tempo-row').length;
    updateSetTempo(wid, bandId, 0, '4010');
    const t1 = e()[bandId].sets[0].tempo;
    updateSetTempo(wid, bandId, 0, 'slow');
    const t2 = e()[bandId].sets[0].tempo;
    return { clickOn, clickOff, q1, q2, pain, rows, t1, t2 };
  }, setup);
  check(extras.clickOn && extras.clickOff, 'negative click should toggle on and off', failures);
  check(extras.q1 === 4 && extras.q2 === null, 'tapping the same form rating twice should clear it: ' + extras.q1 + '/' + extras.q2, failures);
  check(extras.pain === true, 'pain flag should toggle on', failures);
  check(extras.rows === 2, 'per-set tempo should add a row per set, got ' + extras.rows, failures);
  check(extras.t1 === '4-0-1-0' && extras.t2 === '4-0-1-0', 'per-set tempo should normalise and refuse junk: ' + extras.t1 + '/' + extras.t2, failures);

  // ---- 6. GZCL slot tempo ----
  const gz = await page.evaluate(() => {
    const w = createWorkout('weights', 'P-Zero (GZCL)');
    updateTierTempo(w.id, 't1', '2-0-1-0');
    updateTierTempo(w.id, 't3:1', '3110');
    updateTierTempo(w.id, 't2a', 'nope');
    return [tierTempo(w, 't1'), tierTempo(w, 't3_1'), tierTempo(w, 't2a'), renderWeightWorkoutEditor(w).includes('TEMPO (OPTIONAL)')];
  });
  check(JSON.stringify(gz) === JSON.stringify(['2-0-1-0', '3-1-1-0', '', true]), 'GZCL slot tempo: ' + JSON.stringify(gz), failures);

  await browser.close();
  const all = failures.concat(errors);
  if (all.length) {
    console.log('test_set_extras.js: FAIL');
    all.forEach(f => console.log('  - ' + f));
    process.exit(1);
  }
  console.log('test_set_extras.js: PASS');
})();
