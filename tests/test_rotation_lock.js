// test_rotation_lock.js — when a training block's workout rotation can be changed.
//
// Reported from a real device: "PHASES can't take anything other than 7 days." The lock used to ask
// whether the phase had STARTED, and a fresh install's one block is current from day one — so the
// rotation was sealed before anyone had trained a single session.
//
// What the lock is FOR is not reshaping slots out from under sessions already logged against them.
// So the test is whether anything is logged INSIDE the block, not whether the calendar reached it.
// (Phases & Blocks: the rotation lives on a TRAINING block now; changing it on a locked block means
// adding a new block after it, which is what CHANGE… used to do.)
//
// What's pinned:
//   1. A fresh install can set a rotation. This is the reported bug.
//   2. The bounds (2..14) hold, and the plan reshapes to the new length (growing keeps everything).
//   3. A current block with sessions logged in it IS locked, the control is disabled and says why.
//   4. A future block is always editable; a past block is always locked, even with nothing logged.
const { chromium } = require('playwright');
const { settle, installPhaseShim } = require('./helpers');
const path = require('path');

const APP_PATH = 'file://' + path.resolve(__dirname, '..', 'index.html');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => route.request().url().startsWith('file://') ? route.continue() : route.abort());
  await installPhaseShim(page);
  await page.goto(APP_PATH);
  await settle(page);

  // ---- 1. Fresh install: one open-ended current training block ----
  const fresh = await page.evaluate(() => {
    const tl = trainingTimeline();
    const cur = tl.find(e => e.state === 'current');
    const before = { blocks: tl.length, rot: rotationDaysOf(cur.block), locked: rotationIsLocked(cur) };
    setTrainingRotationDays(cur.block.id, 5);
    return { before, after: rotationDaysOf(cur.block), id: cur.block.id };
  });
  console.log('1. fresh install:', JSON.stringify(fresh));
  if (fresh.before.blocks !== 1) throw new Error('A fresh install should have exactly one training block');
  if (fresh.before.locked) throw new Error('A block you have not trained in yet must NOT be locked — the reported bug');
  if (fresh.after !== 5) throw new Error(`Setting a 5-day rotation on a fresh install should stick, got ${fresh.after}`);

  await page.evaluate((id) => { switchTab('train'); setFitnessSubtab('phases'); setPhasesSubtab('current'); openBlock(id); }, fresh.id);
  await settle(page);
  const ui1 = await page.evaluate(() => [...document.querySelectorAll('input[onchange^="setTrainingRotationDays"]')].map(i => ({ value: i.value, disabled: i.disabled })));
  console.log('1b. control:', JSON.stringify(ui1));
  if (!ui1.length || ui1[0].disabled || ui1[0].value !== '5') throw new Error('The rotation control should be enabled and show 5');

  // ---- 2. Bounds, and reshaping ----
  const bounds = await page.evaluate((id) => {
    const b = activeProgram().training.blocks.find(x => x.id === id);
    b.exercisePlan[0] = [planEntry('workout', 'wA')];
    b.exercisePlan[4] = [planEntry('workout', 'wB')];
    setTrainingRotationDays(id, 1);
    const low = rotationDaysOf(b);
    setTrainingRotationDays(id, 20);
    const high = rotationDaysOf(b);
    setTrainingRotationDays(id, 9);
    return { low, high, grown: rotationDaysOf(b), keptA: (b.exercisePlan[0] || []).length, keptB: (b.exercisePlan[4] || []).length, slots: planSlotCount(b.exercisePlan) };
  }, fresh.id);
  console.log('2. bounds:', JSON.stringify(bounds));
  if (bounds.low !== 5 || bounds.high !== 5) throw new Error('Out-of-range rotations must be refused');
  if (bounds.grown !== 9 || bounds.slots !== 9 || !bounds.keptA || !bounds.keptB) throw new Error('Growing the rotation keeps every assignment');

  // ---- 3. Logged sessions lock it ----
  const locked = await page.evaluate((id) => {
    const w = createWorkout('weights', 'Free Entry');
    STATE.logs[logKey(1, w.id)] = { date: todayStr(), entries: { x: { sets: [{ weight: 100, reps: 5 }] } }, notes: '', complete: true };
    const e = trainingTimeline().find(x => x.block.id === id);
    const lockedNow = rotationIsLocked(e);
    setTrainingRotationDays(id, 4);
    return { lockedNow, rot: rotationDaysOf(e.block) };
  }, fresh.id);
  console.log('3. after a session:', JSON.stringify(locked));
  if (!locked.lockedNow || locked.rot !== 9) throw new Error('A block with a logged session keeps its rotation');
  await page.evaluate(() => render());
  await settle(page);
  const ui3 = await page.evaluate(() => ({
    disabled: (document.querySelector('input[onchange^="setTrainingRotationDays"]') || {}).disabled,
    says: /rotation is fixed/.test(document.body.innerText),
  }));
  if (!ui3.disabled || !ui3.says) throw new Error('A locked rotation is disabled and says why: ' + JSON.stringify(ui3));
  await page.evaluate(() => closeBlock());

  // ---- 4. Future editable, past locked ----
  const others = await page.evaluate(() => {
    STATE.logs = {};
    adoptPhaseTimeline([
      newPhase({ id: 'pPast', label: 'Past', weeks: 4, deloadTrailing: false }),
      newPhase({ id: 'pNow', label: 'Now', weeks: 8, deloadTrailing: false }),
      newPhase({ id: 'pNext', label: 'Next', weeks: 4, deloadTrailing: false }),
    ], shiftDate(todayStr(), -35));
    const tl = trainingTimeline();
    const past = tl.find(e => e.block.legacyPhaseId === 'pPast');
    const fut = tl.find(e => e.block.legacyPhaseId === 'pNext');
    setTrainingRotationDays(fut.block.id, 6);
    setTrainingRotationDays(past.block.id, 3);
    return { pastState: past.state, pastLocked: rotationIsLocked(past), pastRot: rotationDaysOf(past.block),
             futState: fut.state, futLocked: rotationIsLocked(fut), futRot: rotationDaysOf(fut.block) };
  });
  console.log('4. past / future:', JSON.stringify(others));
  if (others.pastState !== 'past' || !others.pastLocked || others.pastRot !== 7) throw new Error('A past block is history: locked');
  if (others.futState !== 'future' || others.futLocked || others.futRot !== 6) throw new Error('A future block is still being planned: editable');

  await browser.close();
  if (errors.length) { console.log('ERRORS:', errors); process.exit(1); }
  console.log('test_rotation_lock.js: PASS');
})();
