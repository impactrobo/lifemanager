// test_phase_screen.js — Phases & Blocks stage 3a: the switch-over and the new Phases screen.
//
// What matters:
//
// LOADING AN OLD SAVE CONVERTS IT, ONCE, WITHOUT MOVING A DAY. A save with the old phase timeline
// loads as one active Phase: nutrition blocks on the old phase dates, training blocks (with the
// trailing deload as its own block) on the same dates, today's plan and calories unchanged. The old
// keys go under legacyPhaseBackup and a second load changes nothing.
//
// THE SCREEN. CURRENT shows the Phase name, both tracks as cards and the plan summary; PAST is empty
// until a Phase ends.
//
// BLOCK RULES. A running block can't be shortened to before today; a finished one can't change; only
// the last block can be open-ended; only a block that hasn't started can be deleted; a new block
// continues what the one before it did.
//
// OUT OF PHASE. Past the end of the Phase, calories hold at maintenance (TDEE), the last training
// plan carries on, and both the Phases and workout screens say so. EXTEND pushes the end out;
// DISMISS hides it for a week.
const { chromium } = require('playwright');
const { settle, installPhaseShim } = require('./helpers');
const path = require('path');

const APP_PATH = 'file://' + path.resolve(__dirname, '..', 'index.html');
function check(cond, msg, failures) { if (!cond) failures.push(msg); }
const frame = (page) => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  const failures = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  await page.route('**/*', route => route.request().url().startsWith('file://') ? route.continue() : route.abort());
  await installPhaseShim(page);
  await page.goto(APP_PATH);
  await settle(page);

  // ---- 1. An old save converts on load ----
  const seeded = await page.evaluate(() => {
    const t = todayStr();
    const origin = shiftDate(t, -35);
    const raw = JSON.parse(JSON.stringify(STATE));
    delete raw.programs; delete raw.programsMigrated; delete raw.legacyPhaseBackup;
    const w = createWorkout('weights', 'Free Entry');
    raw.workouts = JSON.parse(JSON.stringify(STATE.workouts));
    const plan = {}; for (let d = 0; d < 7; d++) plan[d] = [{ id: 'e' + d, kind: 'workout', refId: w.id }];
    raw.diet.tdee = 2500;
    raw.phaseOrigin = origin;
    raw.phases = [
      newPhase({ id: 'cut1', label: 'Cut 1', weeks: 8, weightGoal: { direction: 'deficit', ratePctPerWeek: 0.75, weekRates: null }, calorieTarget: 1950, exercisePlan: plan }),
      newPhase({ id: 'brk', label: 'Break', weeks: 2, weightGoal: { direction: 'maintain', ratePctPerWeek: 0 }, exercisePlan: JSON.parse(JSON.stringify(plan)), deloadTrailing: false }),
    ];
    raw.phaseShelf = [newPhase({ id: 'later', label: 'Later idea', weeks: 6 })];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(raw));
    return { origin, wid: w.id };
  });
  await page.reload();
  await settle(page);
  const conv = await page.evaluate(() => {
    const p = activeProgram();
    const n = phaseTimeline(), tr = trainingTimeline();
    return {
      gone: !('phases' in STATE) && !('phaseOrigin' in STATE) && !('phaseShelf' in STATE),
      backup: STATE.legacyPhaseBackup.phases.length,
      start: p.startDate,
      nutrition: n.map(e => e.block.kind + ':' + e.startDate + '>' + e.endDate).join(' '),
      training: tr.map(e => e.block.kind + ':' + e.weeks).join(' '),
      today: plannedWorkoutsOn(todayStr()).map(e => e.refId),
      kcal: calorieTargetForDate(todayStr()).calories,
      planned: STATE.programs.filter(x => !x.startDate).map(x => x.name),
    };
  });
  const expN = (o) => `cut:${o}>${shiftDateNode(o, 55)} maintain:${shiftDateNode(o, 56)}>${shiftDateNode(o, 69)}`;
  console.log('1. converted:', JSON.stringify(conv));
  check(conv.gone && conv.backup === 2, 'old keys removed, kept under legacyPhaseBackup', failures);
  check(conv.start === seeded.origin, 'Phase starts at the old origin', failures);
  check(conv.nutrition === expN(seeded.origin), 'nutrition blocks sit on the old phase dates: ' + conv.nutrition, failures);
  check(conv.training === 'training:7 deload:1 training:2', 'training: the trailing deload became its own block: ' + conv.training, failures);
  check(conv.today.join() === seeded.wid && conv.kcal === 1950, "today's plan and calories unchanged", failures);
  check(conv.planned.join() === 'Later idea', 'a shelved phase becomes a draft Phase (no start date yet)', failures);
  await page.reload();
  await settle(page);
  const again = await page.evaluate(() => ({ n: STATE.programs.length, blocks: activeProgram().training.blocks.length }));
  check(again.n === 2 && again.blocks === 3, 'a second load changes nothing', failures);

  // ---- 2. The screen ----
  await page.evaluate(() => { switchTab('train'); setFitnessSubtab('phases'); setPhasesSubtab('goal'); });
  await frame(page);
  const screen = await page.evaluate(() => ({
    name: (document.querySelector('.phase-name-input') || {}).value,
    nCards: document.querySelectorAll('.block-card[class*="block-n-"]').length,
    tCards: document.querySelectorAll('.block-card[class*="block-t-"]').length,
    summary: /PLAN LANDS|Log a weight/i.test(document.getElementById('app').innerText),
    sub: NAV.phasesSubtab,
  }));
  console.log('2. screen:', JSON.stringify(screen));
  check(screen.name === 'My plan' && screen.nCards === 2 && screen.tCards === 3 && screen.summary, 'CURRENT shows name, both tracks and the summary', failures);
  check(screen.sub === 'current', "an old 'goal' subtab lands on CURRENT", failures);
  await page.evaluate(() => setPhasesSubtab('past'));
  await frame(page);
  check(await page.evaluate(() => /Nothing here yet/.test(document.getElementById('app').innerText)), 'PAST is empty until a Phase ends', failures);

  // ---- 3. Block rules ----
  const rules = await page.evaluate(() => {
    const p = activeProgram();
    const cur = trainingTimeline().find(e => e.state === 'current');
    const r = {};
    updateBlockWeeks(cur.block.id, '1');                               // can't end before today
    r.curWeeks = cur.block.weeks;
    updateBlockWeeks(p.nutrition.blocks[0].id, 'open');                // not the last block
    r.firstOpen = p.nutrition.blocks[0].weeks;
    const lastN = p.nutrition.blocks[p.nutrition.blocks.length - 1];
    insertBlockAfter(lastN.id); closeBlock();
    const added = p.nutrition.blocks[p.nutrition.blocks.length - 1];
    r.addedCopies = added.kind === lastN.kind && added.id !== lastN.id && added.mealPlan !== lastN.mealPlan;
    updateBlockWeeks(added.id, 'open');
    r.lastOpen = added.weeks;
    deleteBlock(cur.block.id);                                         // running: refused
    r.curStill = p.training.blocks.some(b => b.id === cur.block.id);
    const before = p.nutrition.blocks.length;
    deleteBlock(added.id); confirmYes();                               // future: allowed
    r.deleted = p.nutrition.blocks.length === before - 1;
    r.lastIsOpenAgain = p.nutrition.blocks[p.nutrition.blocks.length - 1].weeks;
    return r;
  });
  console.log('3. rules:', JSON.stringify(rules));
  check(rules.curWeeks >= 5, 'a running block cannot be shortened to before today', failures);
  check(rules.firstOpen === 8, 'only the last block can be open-ended', failures);
  check(rules.addedCopies, 'a new block continues the one before it, as a copy', failures);
  check(rules.lastOpen === null, 'the last block can be open-ended', failures);
  check(rules.curStill, 'a running block cannot be deleted', failures);
  check(rules.deleted && rules.lastIsOpenAgain === null, 'deleting the open-ended last block leaves the new last one open-ended', failures);

  // ---- 4. OUT OF PHASE ----
  const out = await page.evaluate(() => {
    STATE.settings.outOfPhaseUntil = null;
    // A finished Phase: both tracks ended a week ago.
    adoptPhaseTimeline([newPhase({ id: 'done', label: 'Done', weeks: 4, deloadTrailing: false,
      weightGoal: newWeightGoal({ direction: 'deficit', ratePctPerWeek: 0.5 }), calorieTarget: 1900,
      exercisePlan: { 0: [planEntry('workout', 'wDone')], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] } })], shiftDate(todayStr(), -35));
    const r = { state: !!outOfPhaseState(), kcal: calorieTargetForDate(todayStr()), carried: exercisePlanInEffect(todayStr()).source };
    return r;
  });
  await page.evaluate(() => { setPhasesSubtab('current'); render(); });
  await frame(page);
  const banners = await page.evaluate(async () => {
    const onPhases = !!document.querySelector('.out-of-phase');
    NAV.fitnessSubtab = 'workouts'; NAV.trainLogTab = 'exercise'; resetTrainViewForSubtab('workouts'); render();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const onWorkouts = !!document.querySelector('.out-of-phase') && /PLAN NEXT PHASE/.test(document.getElementById('app').innerText);
    return { onPhases, onWorkouts };
  });
  const after = await page.evaluate(() => {
    extendActivePhase(4);
    const r = { extended: !outOfPhaseState(), end: programEndDate(activeProgram()), want: shiftDate(todayStr(), 28) };
    adoptPhaseTimeline([newPhase({ id: 'done', label: 'Done', weeks: 4 })], shiftDate(todayStr(), -35));
    dismissOutOfPhase();
    r.dismissed = renderOutOfPhaseBanner('phases') === '';
    r.until = STATE.settings.outOfPhaseUntil;
    return r;
  });
  console.log('4. out of phase:', JSON.stringify(out), JSON.stringify(banners), JSON.stringify(after));
  check(out.state, 'past the end, the Phase is out', failures);
  check(out.kcal && out.kcal.source === 'tdee' && out.kcal.calories === 2500, 'calories hold at maintenance (TDEE)', failures);
  check(out.carried === 'carried', 'the last training plan carries on', failures);
  check(banners.onPhases && banners.onWorkouts, 'the banner shows on Phases and on the workout screen', failures);
  check(after.extended && after.end >= after.want, 'EXTEND reaches at least four weeks out', failures);
  check(after.dismissed && !!after.until, 'DISMISS hides it for a week', failures);

  // ---- 5. Rename persists ----
  await page.evaluate(() => { freshPhase(); renameActivePhase('6-Month Cut'); });
  await page.reload();
  await settle(page);
  check(await page.evaluate(() => activeProgram().name) === '6-Month Cut', 'the Phase name persists', failures);

  // ---- 6. 3b: no Phase, NEW PHASE, blocks inside it, planning ahead, takeover ----
  const nb = await page.evaluate(() => {
    const t = todayStr();
    const r = {};
    STATE.programs = [];
    STATE.settings.outOfPhaseUntil = null;
    r.none = { out: !!(outOfPhaseState() && !outOfPhaseState().endedOn), screen: /No Phase yet/.test(renderCurrentPhaseTab()),
               planner: /NEW PHASE/.test(renderExercisePlanTab({ scope: false })), planned: plannedWorkoutsOn(t).length };
    openNewPhase();
    updateNewPhaseDraft('name', '6-Month Cut'); updateNewPhaseDraft('start', t); updateNewPhaseDraft('weeks', 26);
    createPhaseFromDraft();
    const p = activeProgram();
    r.created = { name: p.name, weeks: p.weeks, end: programEndDate(p) === shiftDate(t, 26 * 7 - 1), empty: !p.nutrition.blocks.length && !p.training.blocks.length,
                  left: trackWeeksLeft(p, 'nutrition') };
    addBlockToTrack('nutrition', undefined, p.id); closeBlock();
    r.fills = p.nutrition.blocks[0].weeks;
    p.nutrition.blocks[0].weeks = 10;
    r.gapText = /16 weeks of this Phase not planned yet/.test(renderCurrentPhaseTab());
    updateBlockWeeks(p.nutrition.blocks[0].id, 'open');
    r.noOpenEnded = p.nutrition.blocks[0].weeks === 10;
    addBlockToTrack('training', undefined, p.id); closeBlock();
    p.training.blocks[0].exercisePlan[0] = [planEntry('workout', 'wNow')];
    // Planning ahead: a Phase starting in 30 days.
    openNewPhase();
    updateNewPhaseDraft('name', 'Maintenance'); updateNewPhaseDraft('start', shiftDate(t, 30)); updateNewPhaseDraft('weeks', 8);
    createPhaseFromDraft();
    const q = STATE.programs.find(x => x.name === 'Maintenance');
    addBlockToTrack('training', undefined, q.id); closeBlock();
    const qb = q.training.blocks[0];
    for (let d = 0; d < 7; d++) qb.exercisePlan[d] = [planEntry('workout', 'wNext')];
    r.ahead = { status: programStatusOf(q), viewing: VIEW.phaseViewId === q.id, upNext: upcomingPrograms().length,
                active: activeProgram() === p, todays: plannedWorkoutsOn(t).map(e => e.refId).join(),
                inside: plannedWorkoutsOn(shiftDate(t, 31)).map(e => e.refId).join() };
    viewPhase(null);
    r.upNextShown = /UP NEXT/.test(renderCurrentPhaseTab());
    // Takeover: once its start arrives it governs, and the old one is PAST.
    // (Simulate time passing: the running Phase began 40 days ago, the planned one yesterday.)
    p.startDate = shiftDate(t, -40);
    q.startDate = shiftDate(t, -1);
    r.takeover = { active: activeProgram() === q, oldStatus: programStatusOf(p), past: /6-Month Cut/.test(renderPastPhasesTab()) };
    // A fixed-length Phase that ran out: EXTEND grows the Phase itself.
    STATE.programs = [p]; p.startDate = shiftDate(t, -30); p.weeks = 2;
    r.ranOut = !!(outOfPhaseState() && outOfPhaseState().endedOn);
    extendActivePhase(4);
    r.extended = { out: !!outOfPhaseState(), endOk: programEndDate(p) >= shiftDate(t, 28) };
    return r;
  });
  console.log('6. 3b:', JSON.stringify(nb));
  check(nb.none.out && nb.none.screen && nb.none.planner && nb.none.planned === 0, 'with no Phase: prompt on Phases + planner, nothing planned', failures);
  check(nb.created.name === '6-Month Cut' && nb.created.weeks === 26 && nb.created.end && nb.created.empty && nb.created.left === 26, 'NEW PHASE: a timeframe with empty tracks', failures);
  check(nb.fills === 26, 'the first block covers the rest of the Phase', failures);
  check(nb.gapText, 'unplanned weeks are shown', failures);
  check(nb.noOpenEnded, 'a Phase with a timeframe has no open-ended blocks', failures);
  check(nb.ahead.status === 'planned' && nb.ahead.viewing && nb.ahead.upNext === 1 && nb.ahead.active, 'a future Phase is planned, opened, listed UP NEXT, and does not take over today', failures);
  check(nb.ahead.todays === 'wNow' && nb.ahead.inside === 'wNext', 'dates inside the planned Phase use its plan; today uses the running one', failures);
  check(nb.upNextShown, 'UP NEXT shows on CURRENT', failures);
  check(nb.takeover.active && nb.takeover.oldStatus === 'ended' && nb.takeover.past, 'on its start date the planned Phase takes over; the old one is PAST', failures);
  check(nb.ranOut && !nb.extended.out && nb.extended.endOk, 'EXTEND grows a fixed-length Phase past today + 4 weeks', failures);

  await browser.close();
  const all = failures.concat(errors);
  if (all.length) {
    console.log('test_phase_screen.js: FAIL');
    all.forEach(f => console.log('  - ' + f));
    process.exit(1);
  }
  console.log('test_phase_screen.js: PASS');
})();

function shiftDateNode(d, n) {
  const x = new Date(d + 'T12:00:00');
  x.setDate(x.getDate() + n);
  return x.toISOString().slice(0, 10);
}
