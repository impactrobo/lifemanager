// test_phase_lifecycle.js — what you can do to a Phase that's already under way.
//
// SHIFT START. A planned Phase, or a running one with nothing logged in it yet, can move its start;
// every Phase queued after it moves by the same number of days. Once a workout set or food is
// logged in the running Phase, its start is locked. Never into the past.
//
// END PHASE. Ends the running Phase as of yesterday and keeps it: from today you're OUT OF PHASE
// (calories at maintenance, nutrition timeline cut), and it lands in PAST once the next one starts.
//
// START NOW. The first UP NEXT Phase starts today -- but only once the running one is over, and only
// after a confirm (cancel changes nothing). Later queued Phases move up with it.
//
// DELETE. The running Phase can be deleted too (the plan only: logs stay). An ENDED or past one can't.
const { chromium } = require('playwright');
const { settle, installPhaseShim } = require('./helpers');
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
  await page.addInitScript(() => { window.__noDefaultPhase = true; });
  await installPhaseShim(page);
  await page.goto(APP_PATH);
  await settle(page);

  // Running "A" started 7 days ago (nothing logged), planned "B" in 14 days, "C" in 70 days.
  const seed = () => page.evaluate(() => {
    const t = todayStr();
    STATE.diet.tdee = 2500;
    STATE.logs = {};
    STATE.diet.foodLog = {};
    const nb = (cal) => [{ id: uid(), kind: 'cut', label: 'Cut', weeks: 12, calorieTarget: cal, pinned: true, weightGoal: null }];
    STATE.programs = [
      newProgram({ id: 'A', name: 'A', startDate: shiftDate(t, -7), weeks: 12, nutrition: { offsetDays: 0, blocks: nb(1900) } }),
      newProgram({ id: 'B', name: 'B', startDate: shiftDate(t, 14), weeks: 8 }),
      newProgram({ id: 'C', name: 'C', startDate: shiftDate(t, 70), weeks: 8 }),
    ];
    VIEW.phaseViewId = null;
    NAV.currentTab = 'train'; NAV.fitnessSubtab = 'phases'; NAV.phasesSubtab = 'current';
    saveState(); render();
  });
  const buttons = () => page.evaluate(() => [...document.querySelectorAll('.phase-head button')].map(b => b.textContent.trim()));

  // ---- SHIFT START on an untouched running Phase ----
  await seed(); await settle(page);
  check(await page.locator('.phase-head input[type="date"]').count() === 1, 'untouched running Phase shows a Start picker', failures);
  const b1 = await buttons();
  check(b1.includes('END PHASE') && b1.includes('DELETE PHASE'), 'running Phase offers END PHASE and DELETE PHASE: ' + b1, failures);
  const shifted = await page.evaluate(() => {
    const t = todayStr();
    setProgramStart('A', shiftDate(t, -3));   // past: refused
    const refused = programById('A').startDate === shiftDate(t, -7);
    setProgramStart('A', t);                  // +7 days
    return { refused, a: programById('A').startDate === t,
      b: programById('B').startDate === shiftDate(t, 21), c: programById('C').startDate === shiftDate(t, 77) };
  });
  check(shifted.refused, 'a start in the past is refused', failures);
  check(shifted.a && shifted.b && shifted.c, 'shifting A moves B and C by the same days: ' + JSON.stringify(shifted), failures);

  // ---- Logged → locked ----
  await seed(); await settle(page);
  const locked = await page.evaluate(() => {
    const t = todayStr();
    STATE.diet.foodLog[shiftDate(t, -2)] = [{ id: 'x', foodId: 'f', qty: 1, unit: 'g' }];
    setProgramStart('A', t);
    render();
    return programById('A').startDate !== shiftDate(t, -7);
  });
  await settle(page);
  const picker = await page.locator('.phase-head input[type="date"]').count();
  check(!locked && !picker, `a Phase with food logged keeps its start (moved=${locked}) and hides the picker (${picker})`, failures);

  // ---- Planned Phase can't jump to today while the running one is going ----
  let gated = await page.evaluate(() => {
    const t = todayStr();
    setProgramStart('B', t);
    const stillB = programById('B').startDate === shiftDate(t, 14);
    viewPhase('B');
    return stillB;
  });
  await settle(page);
  const gatedHtml = await page.locator('.phase-head').textContent();
  const gatedStart = await page.evaluate(() => { startPhaseNow('B'); return programById('B').startDate > todayStr(); });
  check(gated && !gatedHtml.includes('START NOW') && gatedStart, 'START NOW is locked until END PHASE', failures);

  // ---- END PHASE ----
  const ended = await page.evaluate(() => {
    viewPhase(null);
    endActivePhase(); confirmYes();
    const t = todayStr();
    const a = programById('A');
    return { endedOn: a.endedOn === shiftDate(t, -1), stillActive: activeProgram() === a,
      out: !!outOfPhaseState(), maintenance: calorieTargetForDate(t).calories === 2500,
      hadTarget: calorieTargetForDate(shiftDate(t, -1)).calories === 1900 };
  });
  check(Object.values(ended).every(Boolean), 'END PHASE: ended yesterday, out of phase, maintenance today, history kept: ' + JSON.stringify(ended), failures);
  await settle(page);
  check(!(await buttons()).includes('DELETE PHASE') && !(await buttons()).includes('END PHASE'), 'an ended Phase offers neither END nor DELETE', failures);
  check(await page.locator('.out-of-phase button', { hasText: 'START B NOW' }).count() === 1, 'out-of-phase banner offers START B NOW', failures);

  // ---- START NOW ----
  await page.evaluate(() => viewPhase('B'));
  await settle(page);
  const offered = (await page.locator('.phase-head').textContent()).includes('START NOW');
  const started = await page.evaluate((offered) => {
    startPhaseNow('B');
    const waited = programById('B').startDate > todayStr();   // nothing moves until confirmed
    closeConfirm();
    const cancelled = programById('B').startDate > todayStr();
    startPhaseNow('B'); confirmYes();
    const t = todayStr();
    return { offered, waited, cancelled, b: programById('B').startDate === t, active: activeProgram() === programById('B'),
      c: programById('C').startDate === shiftDate(t, 56), aPast: pastPrograms().includes(programById('A')) };
  }, offered);
  check(Object.values(started).every(Boolean), 'START NOW starts B today, pulls C up, A goes to PAST: ' + JSON.stringify(started), failures);

  // ---- DELETE the running Phase ----
  const deleted = await page.evaluate(() => {
    STATE.logs = { '1_w': { date: todayStr(), entries: {} } };
    deleteProgram('B'); confirmYes();
    return { gone: !programById('B'), logs: !!STATE.logs['1_w'], aKept: !!programById('A') };
  });
  check(Object.values(deleted).every(Boolean), 'DELETE removes the running Phase, keeps logs and the past Phase: ' + JSON.stringify(deleted), failures);
  const pastKept = await page.evaluate(() => { deleteProgram('A'); return !!programById('A'); });
  check(pastKept, 'an ended Phase cannot be deleted', failures);

  await browser.close();
  const all = errors.concat(failures);
  if (all.length) { console.error('FAIL\n' + all.join('\n')); process.exit(1); }
  console.log('PASS test_phase_lifecycle');
})();
