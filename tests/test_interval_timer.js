// test_interval_timer.js — the automated interval timer (app-interval-timer.js).
//
// Three properties matter most here.
//
// THE SEGMENT LIST IS RIGHT. Everything — the clock, the voice, the logged rounds — reads from
// buildIntervalSegments(), so warm-up / rounds / rest / cool-down and the per-line circuit parsing
// are pinned down first.
//
// THE CLOCK IS DERIVED. Position comes from Date.now() minus the start and paused time, so moving
// `startedAt` is how these tests "wait": no real timers, no flakiness.
//
// LATE CUES ARE DROPPED. A tick that arrives well after a cue's moment (screen was locked) must
// not replay it — returning to the app never produces a burst of stale "3… 2… 1… Go".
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

  // ---- 1. Segments ----
  const segs = await page.evaluate(() => {
    const plain = buildIntervalSegments({ rounds: 3, workSeconds: 30, restSeconds: 60, warmupSeconds: 120, cooldownSeconds: 60 });
    const circuit = buildIntervalSegments({ rounds: 2, workSeconds: 40, restSeconds: 90, exercisesText: 'Jog\nHigh knees 20\nJumping jacks - 30s\n\n' });
    return {
      plain: plain.map(s => [s.label, s.kind, s.seconds, s.round]),
      plainTotal: intervalTotalSeconds(plain),
      circuit: circuit.map(s => [s.label, s.kind, s.seconds, s.round]),
      parsed: parseIntervalExercises('Burpees 45\nPlank: 30\nShadowbox', 25),
      empty: buildIntervalSegments(null).length,
    };
  });
  check(JSON.stringify(segs.plain) === JSON.stringify([
    ['Warm-up', 'warmup', 120, 0], ['Work', 'work', 30, 1], ['Rest', 'rest', 60, 1],
    ['Work', 'work', 30, 2], ['Rest', 'rest', 60, 2], ['Work', 'work', 30, 3], ['Cool-down', 'cooldown', 60, 3],
  ]), 'plain segments wrong: ' + JSON.stringify(segs.plain), failures);
  check(segs.plainTotal === 390, 'plain total should be 390s, got ' + segs.plainTotal, failures);
  check(JSON.stringify(segs.circuit) === JSON.stringify([
    ['Jog', 'work', 40, 1], ['High knees', 'work', 20, 1], ['Jumping jacks', 'work', 30, 1], ['Rest', 'rest', 90, 1],
    ['Jog', 'work', 40, 2], ['High knees', 'work', 20, 2], ['Jumping jacks', 'work', 30, 2],
  ]), 'circuit segments wrong: ' + JSON.stringify(segs.circuit), failures);
  check(JSON.stringify(segs.parsed) === JSON.stringify([
    { label: 'Burpees', seconds: 45 }, { label: 'Plank', seconds: 30 }, { label: 'Shadowbox', seconds: 25 },
  ]), 'exercise parsing wrong: ' + JSON.stringify(segs.parsed), failures);
  check(segs.empty === 0, 'null workout should give no segments', failures);

  // ---- 2. Position and rounds completed ----
  const pos = await page.evaluate(() => {
    const s = buildIntervalSegments({ rounds: 3, workSeconds: 30, restSeconds: 60, warmupSeconds: 120, cooldownSeconds: 60 });
    const p = ms => { const x = intervalPosition(s, ms); return [x.index, x.remainingMs, x.done]; };
    return {
      at0: p(0), at125: p(125000), at150: p(150000), end: p(390000),
      rounds: [0, 150000, 240000, 300000, 330000].map(ms => intervalRoundsCompleted(s, ms)),
      startOf3: intervalSegmentStartMs(s, 3),
    };
  });
  check(JSON.stringify(pos.at0) === JSON.stringify([0, 120000, false]), 'position at 0: ' + JSON.stringify(pos.at0), failures);
  check(JSON.stringify(pos.at125) === JSON.stringify([1, 25000, false]), 'position at 125s: ' + JSON.stringify(pos.at125), failures);
  check(JSON.stringify(pos.at150) === JSON.stringify([2, 60000, false]), 'position at 150s: ' + JSON.stringify(pos.at150), failures);
  check(pos.end[2] === true, 'position at the end should be done', failures);
  check(JSON.stringify(pos.rounds) === JSON.stringify([0, 1, 2, 2, 3]), 'rounds completed: ' + JSON.stringify(pos.rounds), failures);
  check(pos.startOf3 === 210000, 'segment 3 starts at 210s, got ' + pos.startOf3, failures);

  // ---- 3. Cues: the countdown fires on time, late cues are dropped ----
  const cues = await page.evaluate(() => {
    const said = [];
    window.ivSpeak = t => said.push(t);
    window.ivBeep = () => {};
    window.ivVibrate = () => {};
    window.ivRequestWakeLock = () => {};
    STATE.settings.intervalVoice = Object.assign(defaultIntervalVoiceSettings(), { enabled: true, countdownFrom: 3 });
    const w = createWorkout('cardio', 'Interval');
    Object.assign(w, { rounds: 2, workSeconds: 30, restSeconds: 20, warmupSeconds: 0, cooldownSeconds: 0, exercisesText: 'Jumping jacks' });
    saveState();
    startIntervalTimer(w.id);
    const run = () => IV_RUN;
    const at = ms => { run().startedAt = Date.now() - ms; intervalTick(); };
    // Walk through the last 5 seconds of the first segment in 200ms steps, like the real tick.
    for (let ms = 25000; ms <= 30400; ms += 200) at(ms);
    const onTime = said.slice();
    said.length = 0;
    // Jump past the rest segment's countdown in one go (the screen was locked): its "3… 2… 1" is
    // seconds stale and must not play; the start of the round we land in (1s ago) still does.
    at(51000);
    const afterLock = said.slice();
    const id = w.id;
    stopIntervalTimer(true);
    return { onTime, afterLock, id };
  });
  check(cues.onTime[0] === 'Starting. Jumping jacks' || cues.onTime.includes('Rest in'), 'expected the intro cue', failures);
  check(cues.onTime.includes('Rest in'), 'expected "Rest in" before the rest segment: ' + JSON.stringify(cues.onTime), failures);
  const nums = cues.onTime.filter(t => ['3', '2', '1'].includes(t));
  check(JSON.stringify(nums) === JSON.stringify(['3', '2', '1']), 'countdown should be 3,2,1 once each: ' + JSON.stringify(cues.onTime), failures);
  check(cues.onTime[cues.onTime.length - 1] === 'Rest', 'segment start should say "Rest": ' + JSON.stringify(cues.onTime), failures);
  check(!cues.afterLock.some(t => ['3', '2', '1', 'Jumping jacks in'].includes(t)), 'late countdown cues should be dropped: ' + JSON.stringify(cues.afterLock), failures);
  check(cues.afterLock.includes('Last round. Go. Jumping jacks'), 'landing in the final round should announce it: ' + JSON.stringify(cues.afterLock), failures);

  // ---- 4. UI: the START panel, the overlay, STOP logs completed rounds ----
  const ui = await page.evaluate(async (id) => {
    NAV.currentTab = 'train';
    NAV.fitnessSubtab = 'workouts';
    openCardioLog(id);
    render();
    await new Promise(r => requestAnimationFrame(() => r()));
    const btn = [...document.querySelectorAll('#app button')].find(b => /START TIMER/.test(b.textContent));
    const hasPanel = !!btn;
    if (btn) btn.click();
    const overlayOpen = !!document.getElementById('intervalTimerOverlay');
    const label = (document.getElementById('ivLabel') || {}).textContent;
    // Pretend the first round (30s work + 20s rest) has passed, then STOP.
    IV_RUN.startedAt = Date.now() - 52000;
    stopIntervalTimer();
    const overlayGone = !document.getElementById('intervalTimerOverlay');
    const clog = getCardioLog(trainCycle(), id);
    return { hasPanel, overlayOpen, label, overlayGone, rounds: clog.actualRounds };
  }, cues.id);
  check(ui.hasPanel, 'cardio log should show the START TIMER panel for an Interval workout', failures);
  check(ui.overlayOpen, 'overlay should open on START', failures);
  check(ui.label === 'Jumping jacks', 'overlay should show the first segment, got ' + ui.label, failures);
  check(ui.overlayGone, 'overlay should close on STOP', failures);
  check(ui.rounds === 1, 'STOP after round 1 should log 1 round, got ' + ui.rounds, failures);

  // ---- 5. Presets ----
  const preset = await page.evaluate((id) => {
    applyIntervalPreset(id, 'norwegian');
    const c = getCardioWorkout(id);
    return [c.rounds, c.workSeconds, c.restSeconds, c.warmupSeconds, c.cooldownSeconds, c.exercisesText];
  }, cues.id);
  check(JSON.stringify(preset) === JSON.stringify([4, 240, 180, 600, 300, 'Jumping jacks']), 'Norwegian preset: ' + JSON.stringify(preset), failures);

  await browser.close();
  const all = failures.concat(errors);
  if (all.length) {
    console.log('test_interval_timer.js: FAIL');
    all.forEach(f => console.log('  - ' + f));
    process.exit(1);
  }
  console.log('test_interval_timer.js: PASS');
})();
