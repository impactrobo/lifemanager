// test_ladders.js — bodyweight skill ladders (app-ladder-data.js, app-ladders.js).
//
// What matters:
//
// THE DATA IS WELL-FORMED. Every ladder has unique step ids, a valid kind, a prescription range, and
// any automatic unlock has the fields the checker reads.
//
// A LADDER SLOT IS THE CURRENT STEP. Adding a ladder to a workout writes the step's name, set type,
// sets (doubled per side) and targets onto an ordinary exercise; moving the step rewrites every slot
// on that ladder in every workout; your target edits flow through the same way.
//
// THE PROMPTS ARE EARNED. "Move up" needs the unlock met on the last TWO sessions of the step, form
// 4+, no pain — one great session isn't enough, and "Not yet" hides it for that session only.
// "Step back" comes from a pain flag or three sessions in a row under the prescription.
//
// SETUP IS SAVED PER SESSION AND CARRIED FORWARD, and the ladder badge marks ladder exercises.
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
  await page.route('**/*', route => route.request().url().startsWith('file://') ? route.continue() : route.abort());
  await page.goto(APP_PATH);
  await settle(page);

  // ---- 1. Data ----
  const data = await page.evaluate(() => {
    const bad = [];
    const ids = new Set();
    LADDERS.forEach(l => {
      if (ids.has(l.id)) bad.push('dup ladder ' + l.id); ids.add(l.id);
      const sids = new Set();
      if (!l.steps.length) bad.push(l.id + ': no steps');
      l.steps.forEach(s => {
        if (sids.has(s.id)) bad.push('dup step ' + s.id); sids.add(s.id);
        if (!['reps', 'hold'].includes(s.kind)) bad.push(s.id + ': kind');
        const r = s.kind === 'hold' ? s.hold : s.reps;
        if (!Array.isArray(r) || !(r[0] > 0) || r[1] < r[0]) bad.push(s.id + ': range');
        if (!(s.sets >= 1)) bad.push(s.id + ': sets');
        if (s.unlock && unlockIsAuto(s.unlock) && !(s.unlock.totalHold || (s.unlock.sets >= 1 && (s.unlock.reps || s.unlock.hold)))) bad.push(s.id + ': unlock');
        if (s.unlock && !unlockIsAuto(s.unlock) && !s.unlock.text) bad.push(s.id + ': manual unlock needs text');
      });
    });
    return { n: LADDERS.length, steps: LADDERS.reduce((a, l) => a + l.steps.length, 0), bad };
  });
  check(data.n === 18 && data.steps >= 110, 'expected 18 ladders / 110+ steps, got ' + data.n + ' / ' + data.steps, failures);
  check(data.bad.length === 0, 'data problems: ' + data.bad.join('; '), failures);

  // ---- 2. Slots follow the step everywhere ----
  const slots = await page.evaluate(() => {
    const a = createWorkout('weights', 'Free Entry');
    const b = createWorkout('mobility');
    addLadderToWorkout(a.id, 'frontlever');
    addLadderToWorkout(b.id, 'frontlever');
    addLadderToWorkout(a.id, 'pushup');
    const exA = a.exercises[0], exB = b.exercises[0];
    const r = { first: exA.name, kind: exA.setType, sets: exA.sets, hold: exA.holdSec, res: exA.resType, cues: (exA.cues || []).length };
    setLadderStep('frontlever', 'frontlever-tuck-front-lever', 'set');
    r.movedA = exA.name; r.movedB = exB.name; r.movedSets = exA.sets; r.movedHold = exA.holdSec;
    updateLadderTarget('frontlever', 'frontlever-tuck-front-lever', 'hi', 12);
    r.editedHold = exB.holdSec;
    resetLadderTargets('frontlever', 'frontlever-tuck-front-lever');
    r.resetHold = exB.holdSec;
    setLadderStep('pushup', 'pushup-archer-push-ups', 'set');
    const exP = a.exercises[1];
    r.perSide = { name: exP.name, sets: exP.sets };
    r.moves = STATE.ladders.frontlever.moves.length;
    r.aId = a.id; r.exId = exA.id;
    return r;
  });
  check(slots.first === 'Scap pulls, inverted hang, active hang' && slots.kind === 'hold' && slots.sets === 3 && slots.hold === 20 && slots.res === 'bodyweight',
    'new slot should be step 1 as a hold: ' + JSON.stringify(slots), failures);
  check(slots.cues > 0, 'slot should carry the step cues as seeds', failures);
  check(slots.movedA === 'Tuck front lever' && slots.movedB === 'Tuck front lever' && slots.movedSets === 4 && slots.movedHold === 10,
    'moving a step should rewrite every slot on the ladder: ' + JSON.stringify(slots), failures);
  check(slots.editedHold === 12 && slots.resetHold === 10, 'target edits should flow to slots and reset back', failures);
  check(slots.perSide.name === 'Archer push-ups (L/R)' && slots.perSide.sets === 6, 'per-side step: ' + JSON.stringify(slots.perSide), failures);
  check(slots.moves === 1, 'one recorded move', failures);

  // ---- 3. Prompts ----
  const prompts = await page.evaluate(({ aId, exId }) => {
    const w = STATE.workouts.find(x => x.id === aId);
    const ex = w.exercises.find(x => x.id === exId);   // Tuck front lever: unlock 3 x 15 s
    const step = currentLadderStep('frontlever');
    function session(cycle, date, holds, quality, pain) {
      const log = getLog(cycle, aId);
      log.date = date;
      log.entries[exId] = { sets: holds.map(h => ({ reps: h })), quality, pain: !!pain };
      stampLadderEntry(log.entries[exId], ex);
    }
    const r = {};
    session(101, '2026-11-01', [16, 15, 15, 9], 5);
    r.oneGood = ladderPrompt('frontlever');
    session(102, '2026-11-04', [15, 15, 16, 8], 3);
    r.lowForm = ladderPrompt('frontlever');
    session(103, '2026-11-07', [15, 15, 15, 10], 4);
    session(104, '2026-11-10', [17, 16, 15, 12], 5);
    const up = ladderPrompt('frontlever');
    r.up = up && up.dir + ':' + up.to.id;
    snoozeLadderPrompt('frontlever', step.id, up.sessionKey);
    r.snoozed = ladderPrompt('frontlever');
    session(105, '2026-11-13', [15, 16, 15, 11], 5);
    const back = ladderPrompt('frontlever');
    r.upAgain = back && back.dir;
    session(106, '2026-11-16', [12, 10], 4, true);
    const pain = ladderPrompt('frontlever');
    r.pain = pain && pain.dir + ':' + pain.to.id;
    session(107, '2026-11-19', [5, 5, 5, 5], 4);
    session(108, '2026-11-22', [6, 4, 5, 5], 4);
    session(109, '2026-11-25', [5, 5, 3], 4);
    const under = ladderPrompt('frontlever');
    r.under = under && under.dir;
    r.stamped = STATE.logs[logKey(101, aId)].entries[exId].ladderStep;
    // A different step's sessions don't count toward this one.
    setLadderStep('frontlever', 'frontlever-advanced-tuck-front-lever', 'up');
    r.freshStep = ladderPrompt('frontlever');
    return r;
  }, slots);
  check(prompts.oneGood === null, 'one qualifying session must not prompt', failures);
  check(prompts.lowForm === null, 'form under 4 must not count toward the unlock', failures);
  check(prompts.up === 'up:frontlever-advanced-tuck-front-lever', 'two qualifying sessions should prompt a move up: ' + prompts.up, failures);
  check(prompts.snoozed === null, '"Not yet" hides the prompt for that session', failures);
  check(prompts.upAgain === 'up', 'the next qualifying session should prompt again', failures);
  check(prompts.pain === 'down:frontlever-scap-pulls-inverted-hang-active-hang', 'a pain flag should suggest stepping back: ' + prompts.pain, failures);
  check(prompts.under === 'down', 'three sessions under prescription should suggest stepping back', failures);
  check(prompts.stamped === 'frontlever-tuck-front-lever', 'entries should be stamped with their step', failures);
  check(prompts.freshStep === null, 'a new step starts with no prompt', failures);

  // ---- 4. Log UI: badge, panel, setup carry-over, pop-out ----
  const ui = await page.evaluate(async ({ aId, exId }) => {
    NAV.currentTab = 'train';
    NAV.fitnessSubtab = 'workouts';
    openWorkoutLog(aId);
    render();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    const r = {
      badges: document.querySelectorAll('.ladder-block .ladder-badge').length,
      panels: document.querySelectorAll('.ladder-panel').length,
      setupInputs: document.querySelectorAll('.ladder-setup input').length,
    };
    updateLadderSetup(aId, exId, 'Bar at full reach, band blue');
    r.entrySetup = getLog(trainCycle(), aId).entries[exId].setup;
    r.stepSetup = ladderSetup('frontlever', currentLadderStep('frontlever').id);
    // A fresh session opens on the carried setup.
    const cycleNow = trainCycle();
    delete STATE.logs[logKey(cycleNow, aId)].entries[exId];
    render();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    const inp = document.querySelector('.ladder-block .ladder-setup input');
    r.carried = inp && inp.value;
    return r;
  }, slots);
  check(ui.badges === 2 && ui.panels === 2 && ui.setupInputs === 2, 'two ladder slots should show badge + panel + setup: ' + JSON.stringify(ui), failures);
  check(ui.entrySetup === 'Bar at full reach, band blue' && ui.stepSetup === ui.entrySetup, 'setup saved to session and step', failures);
  check(ui.carried === 'Bar at full reach, band blue', 'next session should open on the carried setup', failures);

  // ---- 5. Builder + LADDERS screen render ----
  const screens = await page.evaluate(async ({ aId }) => {
    const r = {};
    VIEW.builderType = 'weights';
    VIEW.builderSelected.weights = aId;
    NAV.setupSubtab = 'builder';
    r.card = /ladder-card/.test(renderWorkoutBuilder());
    openFreeAdd(aId);
    r.picker = /addFreeExercise\('[^']+','ladder'\)/.test(renderWorkoutBuilder());
    closeFreeAdd();
    NAV.setupSubtab = 'ladders';
    openLadderInSetup('frontlever');
    r.screen = renderLaddersScreen();
    r.open = /ladder-step is-current/.test(r.screen) && /UNLOCK SEC/.test(r.screen);
    r.groups = (r.screen.match(/ladder-screen-card/g) || []).length;
    delete r.screen;
    return r;
  }, slots);
  check(screens.card && screens.picker, 'builder should show the ladder card, and Free Entry should offer a ladder: ' + JSON.stringify(screens), failures);
  check(screens.open && screens.groups === 18, 'LADDERS screen should list all 18 and open the current step editor: ' + JSON.stringify(screens), failures);

  // ---- 6. Survives a reload ----
  await page.reload();
  await settle(page);
  const kept = await page.evaluate(() => ({ step: currentLadderStep('frontlever').id, setup: Object.values(STATE.ladders.frontlever.setup)[0] }));
  check(kept.step === 'frontlever-advanced-tuck-front-lever' && kept.setup === 'Bar at full reach, band blue', 'ladder state should persist: ' + JSON.stringify(kept), failures);

  await browser.close();
  const all = failures.concat(errors);
  if (all.length) {
    console.log('test_ladders.js: FAIL');
    all.forEach(f => console.log('  - ' + f));
    process.exit(1);
  }
  console.log('test_ladders.js: PASS');
})();
