// app-interval-timer.js -- the automated interval timer for Interval-style cardio, with voice cues.
//
// One part of the former single app.js (see docs/ARCHITECTURE.md > "Source layout"). Classic
// <script>, loaded after app-train-log.js; see app-goals.js's header for what load order does and
// doesn't constrain. Spec: docs/TRAINING_PROGRAM_SPEC.md, section 3.
//
// ---- Why this exists ----
// Interval cardio has stored rounds / workSeconds / restSeconds since it was added, but nothing ran
// them: you set a phone timer by hand and counted rounds in your head. This runs the whole session
// hands-free -- warm-up, every work and rest segment, cool-down -- and says what's next out loud.
//
// ---- A SEGMENT LIST drives everything ----
// buildIntervalSegments() turns a cardio workout into a flat list of { label, kind, seconds, round }.
// Plain intervals expand from rounds/work/rest. An exercise-based circuit ("Jog / High knees /
// Jumping jacks, then rest") comes from the workout's `exercisesText`, one exercise per line, so the
// voice can announce each one by name with no extra data model.
//
// ---- The clock is DERIVED, never counted ----
// The run stores when it started and how long it has spent paused. Where you are is computed from
// Date.now() on every tick, the same reason the skill focus timer stores an end time: a phone
// throttles or suspends setInterval once the screen locks, so a counter would drift and a derived
// position cannot. Lock the phone mid-set, unlock it, and the timer is on the right segment.
//
// ---- Cues that are late are dropped, not replayed ----
// Every spoken or beeped cue has an intended moment. A tick that arrives more than CUE_LATE_MS after
// it (the screen was locked, the tab was backgrounded) skips it, so returning to the app never
// produces a burst of "3... 2... 1... Go... Rest..." for segments that are already over.
//
// ---- Voice ----
// The browser's built-in Web Speech API (speechSynthesis) -- no library, no server, the device's
// own voices. iOS only allows speech that starts from a user gesture, which is why startIntervalTimer()
// speaks immediately inside the START tap: that first utterance unlocks speech for the session.
// Beeps (Web Audio) and vibration ride alongside, so a cue still lands with the voice turned off.
// A Screen Wake Lock keeps the display on while the timer runs, where the browser supports it.

const CUE_LATE_MS = 1200;

// ---------------- SETTINGS ----------------
// defaultIntervalVoiceSettings() lives in app-state.js, beside defaultRestTimerSettings(): STATE is
// built while app-state.js is still being evaluated, before this file exists.
// Merged over the defaults on every read, so a save from before a field existed still gets it.
function intervalVoiceSettings() {
  return Object.assign(defaultIntervalVoiceSettings(), (STATE.settings && STATE.settings.intervalVoice) || {});
}
function setIntervalVoiceSetting(key, val) {
  if (!STATE.settings.intervalVoice) STATE.settings.intervalVoice = defaultIntervalVoiceSettings();
  STATE.settings.intervalVoice[key] = val;
  saveState();
  renderIntervalOverlay();
}

// ---------------- PRESETS ----------------
// The protocols from the 6-month plan. Applying one overwrites the workout's interval fields; the
// exercise list is left alone, since a preset is about timing and the list is about what you do.
const INTERVAL_PRESETS = [
  { key: 'oneone8',   label: '1:1 ×8',      rounds: 8,  workSeconds: 60,  restSeconds: 60,  warmupSeconds: 300, cooldownSeconds: 300 },
  { key: 'oneone10',  label: '1:1 ×10',     rounds: 10, workSeconds: 60,  restSeconds: 60,  warmupSeconds: 300, cooldownSeconds: 300 },
  { key: 'norwegian', label: 'Norwegian 4x4',    rounds: 4,  workSeconds: 240, restSeconds: 180, warmupSeconds: 600, cooldownSeconds: 300 },
  { key: 'sprint',    label: 'Sprints 30/180 ×6', rounds: 6, workSeconds: 30, restSeconds: 180, warmupSeconds: 600, cooldownSeconds: 300 },
  { key: 'tabata',    label: 'Tabata 20/10 ×8', rounds: 8, workSeconds: 20, restSeconds: 10, warmupSeconds: 300, cooldownSeconds: 180 },
];
function applyIntervalPreset(cardioId, key) {
  const c = getCardioWorkout(cardioId);
  const p = INTERVAL_PRESETS.find(x => x.key === key);
  if (!c || !p) return;
  ['rounds', 'workSeconds', 'restSeconds', 'warmupSeconds', 'cooldownSeconds'].forEach(f => { c[f] = p[f]; });
  saveState(); render();
  showToast(p.label + ' applied');
}
function updateCardioExercisesText(cardioId, val) {
  const c = getCardioWorkout(cardioId);
  if (!c) return;
  c.exercisesText = String(val || '');
  saveState(); render();
}

// ---------------- SEGMENTS (pure) ----------------
// One exercise per line. A trailing number is that exercise's own seconds ("High knees 20",
// "Burpees - 30s"); without one, it gets the workout's work length.
function parseIntervalExercises(text, defaultSeconds) {
  return String(text || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
    const m = line.match(/^(.*?)[\s:,\-]*(\d+)\s*(s|sec|secs|seconds)?$/i);
    if (m && m[1].trim()) return { label: m[1].trim(), seconds: Math.max(1, Number(m[2])) };
    return { label: line, seconds: defaultSeconds };
  });
}

function buildIntervalSegments(c) {
  const segs = [];
  if (!c) return segs;
  const rounds = Math.max(1, Math.round(Number(c.rounds) || 1));
  const work = Math.max(1, Math.round(Number(c.workSeconds) || 30));
  const rest = Math.max(0, Math.round(Number(c.restSeconds) || 0));
  const warm = Math.max(0, Math.round(Number(c.warmupSeconds) || 0));
  const cool = Math.max(0, Math.round(Number(c.cooldownSeconds) || 0));
  const exercises = parseIntervalExercises(c.exercisesText, work);
  if (warm) segs.push({ label: 'Warm-up', kind: 'warmup', seconds: warm, round: 0 });
  for (let r = 1; r <= rounds; r++) {
    if (exercises.length) exercises.forEach(e => segs.push({ label: e.label, kind: 'work', seconds: e.seconds, round: r }));
    else segs.push({ label: 'Work', kind: 'work', seconds: work, round: r });
    // No rest after the final round -- the session goes straight to the cool-down (or ends).
    if (rest && r < rounds) segs.push({ label: 'Rest', kind: 'rest', seconds: rest, round: r });
  }
  if (cool) segs.push({ label: 'Cool-down', kind: 'cooldown', seconds: cool, round: rounds });
  return segs;
}
function intervalTotalSeconds(segs) { return segs.reduce((a, s) => a + s.seconds, 0); }

// Where `elapsedMs` falls in the list: the segment index, its start, and the time left in it.
function intervalPosition(segs, elapsedMs) {
  let acc = 0;
  for (let i = 0; i < segs.length; i++) {
    const end = acc + segs[i].seconds * 1000;
    if (elapsedMs < end) return { index: i, startMs: acc, remainingMs: end - elapsedMs, done: false };
    acc = end;
  }
  return { index: segs.length - 1, startMs: Math.max(0, acc - ((segs[segs.length - 1] || {}).seconds || 0) * 1000), remainingMs: 0, done: true };
}
function intervalSegmentStartMs(segs, index) {
  let acc = 0;
  for (let i = 0; i < index && i < segs.length; i++) acc += segs[i].seconds * 1000;
  return acc;
}
// Rounds whose every work segment has fully ended by `elapsedMs`.
function intervalRoundsCompleted(segs, elapsedMs) {
  let acc = 0;
  const lastWorkEnd = {};
  segs.forEach(s => { acc += s.seconds * 1000; if (s.kind === 'work') lastWorkEnd[s.round] = acc; });
  return Object.keys(lastWorkEnd).filter(r => lastWorkEnd[r] <= elapsedMs).length;
}

// What the voice says as a segment begins.
function intervalStartPhrase(seg, isLastRoundStart) {
  if (seg.kind === 'rest') return 'Rest';
  if (seg.kind === 'warmup') return 'Warm up';
  if (seg.kind === 'cooldown') return 'Cool down';
  return isLastRoundStart ? 'Last round. Go' : 'Go';
}

// ---------------- RUN STATE ----------------
// Module state, deliberately not in STATE: a run is a few minutes long and belongs to this device.
let IV_RUN = null;
let IV_TICK = null;
let IV_WAKE = null;

function intervalElapsedMs(run, now) {
  const at = run.pausedAt != null ? run.pausedAt : now;
  return Math.max(0, at - run.startedAt - run.pausedTotalMs);
}

function startIntervalTimer(cardioId) {
  const c = getCardioWorkout(cardioId);
  const segments = buildIntervalSegments(c);
  if (!segments.length) { showToast('Set rounds and work time first'); return; }
  stopIntervalTimer(true);
  IV_RUN = {
    cardioId, segments, startedAt: Date.now(), pausedAt: null, pausedTotalMs: 0,
    cued: {}, lastIndex: -1, finished: false, name: (c && c.name) || 'Intervals',
  };
  // Inside the START tap on purpose: iOS only lets speech begin from a user gesture, and this
  // first utterance unlocks it for the rest of the session. The beep does the same for Web Audio.
  ivBeep('short');
  ivSpeak('Starting. ' + (segments[0].kind === 'work' ? segments[0].label : intervalStartPhrase(segments[0], false)));
  IV_RUN.lastIndex = 0;
  IV_RUN.cued['start:0'] = true;
  ivRequestWakeLock();
  renderIntervalOverlay();
  IV_TICK = setInterval(intervalTick, 200);
}

function pauseResumeIntervalTimer() {
  if (!IV_RUN || IV_RUN.finished) return;
  const now = Date.now();
  if (IV_RUN.pausedAt == null) {
    IV_RUN.pausedAt = now;
    ivCancelSpeech();
    ivSpeak('Paused');
  } else {
    IV_RUN.pausedTotalMs += now - IV_RUN.pausedAt;
    IV_RUN.pausedAt = null;
    ivSpeak('Resume');
    ivRequestWakeLock();
  }
  renderIntervalOverlay();
}

// Jump to the start of a segment by moving the clock's origin -- the derived-position model means
// skipping is one subtraction, and the cues for the skipped stretch are marked done so none fire late.
function jumpIntervalSegment(delta) {
  if (!IV_RUN || IV_RUN.finished) return;
  const segs = IV_RUN.segments;
  const now = Date.now();
  const pos = intervalPosition(segs, intervalElapsedMs(IV_RUN, now));
  // "Back" within the first 3 seconds of a segment goes to the previous one; later, to this one's start.
  let target = pos.index + delta;
  if (delta < 0 && (segs[pos.index].seconds * 1000 - pos.remainingMs) > 3000) target = pos.index;
  target = Math.max(0, Math.min(segs.length - 1, target));
  const targetStart = intervalSegmentStartMs(segs, target);
  const ref = IV_RUN.pausedAt != null ? IV_RUN.pausedAt : now;
  IV_RUN.startedAt = ref - IV_RUN.pausedTotalMs - targetStart;
  IV_RUN.cued = {};
  for (let i = 0; i < target; i++) markIntervalCuesDone(i);
  IV_RUN.lastIndex = -1; // let the tick announce the segment we landed on
  ivCancelSpeech();
  intervalTick();
  renderIntervalOverlay();
}
function markIntervalCuesDone(i) {
  ['start', 'intro', 'half', 'n1', 'n2', 'n3', 'n4', 'n5'].forEach(k => { IV_RUN.cued[k + ':' + i] = true; });
}

function stopIntervalTimer(quiet) {
  if (IV_TICK) { clearInterval(IV_TICK); IV_TICK = null; }
  if (IV_RUN && !quiet && !IV_RUN.finished) {
    // Stopping early still logs what was done: the rounds whose work fully ended.
    const done = intervalRoundsCompleted(IV_RUN.segments, intervalElapsedMs(IV_RUN, Date.now()));
    if (done > 0) saveIntervalResult(IV_RUN, done);
  }
  IV_RUN = null;
  ivCancelSpeech();
  ivReleaseWakeLock();
  const el = document.getElementById('intervalTimerOverlay');
  if (el) el.remove();
  if (!quiet) render();
}

function saveIntervalResult(run, rounds) {
  const clog = getCardioLog(trainCycle(), run.cardioId);
  clog.actualRounds = rounds;
  const mins = Math.round(intervalElapsedMs(run, Date.now()) / 60000);
  if (mins > 0) clog.actualMinutes = mins;
  if (!clog.date) clog.date = todayStr();
  saveState();
}

function finishIntervalTimer() {
  const run = IV_RUN;
  if (!run || run.finished) return;
  run.finished = true;
  if (IV_TICK) { clearInterval(IV_TICK); IV_TICK = null; }
  const rounds = intervalRoundsCompleted(run.segments, Number.MAX_SAFE_INTEGER);
  saveIntervalResult(run, rounds);
  ivBeep('final');
  ivVibrate([300, 120, 300, 120, 500]);
  ivSpeak('Workout complete. Nice work.');
  ivReleaseWakeLock();
  renderIntervalOverlay();
}

// ---------------- THE TICK ----------------
function intervalTick() {
  const run = IV_RUN;
  if (!run || run.finished) return;
  const now = Date.now();
  const segs = run.segments;
  const elapsed = intervalElapsedMs(run, now);
  const pos = intervalPosition(segs, elapsed);
  if (pos.done) { finishIntervalTimer(); return; }
  if (run.pausedAt == null) intervalCues(run, pos, elapsed);
  updateIntervalClock(pos);
}

// `due` = the elapsed-ms moment a cue belongs to. It fires once, and only if we're not too late.
function intervalCue(run, key, due, elapsed, fn) {
  if (run.cued[key] || elapsed < due) return;
  run.cued[key] = true;
  if (elapsed - due <= CUE_LATE_MS) fn();
}

function intervalCues(run, pos, elapsed) {
  const segs = run.segments;
  const i = pos.index;
  const seg = segs[i];
  const v = intervalVoiceSettings();
  const segEnd = pos.startMs + seg.seconds * 1000;

  // Segment start: "Go" / "Rest" / "Last round. Go", with a long beep and a buzz.
  if (run.lastIndex !== i) {
    run.lastIndex = i;
    const firstWorkOfRound = seg.kind === 'work' && (i === 0 || segs[i - 1].round !== seg.round || segs[i - 1].kind !== 'work');
    const lastRound = Math.max(...segs.map(s => s.round));
    const isLastRoundStart = firstWorkOfRound && seg.round === lastRound && lastRound > 1;
    intervalCue(run, 'start:' + i, pos.startMs, elapsed, () => {
      ivBeep('long');
      ivVibrate([350]);
      const phrase = intervalStartPhrase(seg, isLastRoundStart);
      // A named exercise is announced again as it starts, in case the countdown was missed.
      ivSpeak(seg.kind === 'work' && seg.label !== 'Work' ? phrase + '. ' + seg.label : phrase);
    });
  }

  // Halfway, on segments of a minute or more.
  if (v.halfwayCall && seg.seconds >= 60) {
    intervalCue(run, 'half:' + i, pos.startMs + seg.seconds * 500, elapsed, () => ivSpeak('Halfway'));
  }

  // "<next> in 3... 2... 1..." -- the intro starts early enough to finish before the count, and
  // each number is its own short utterance at its own second so a slow voice can't drift the count.
  const n = Math.max(0, Math.min(5, Math.round(Number(v.countdownFrom) || 0)));
  if (n > 0 && seg.seconds > n + 1) {
    const next = segs[i + 1];
    const nextName = next ? next.label : 'Finish';
    intervalCue(run, 'intro:' + i, segEnd - (n + 1.6) * 1000, elapsed, () => ivSpeak(nextName + ' in'));
    for (let k = n; k >= 1; k--) {
      intervalCue(run, 'n' + k + ':' + i, segEnd - k * 1000, elapsed, () => { ivBeep('short'); ivSpeak(String(k)); });
    }
  }
}

// ---------------- AUDIO / VOICE / WAKE LOCK ----------------
function ivSpeak(text) {
  const v = intervalVoiceSettings();
  if (!v.enabled || !text) return;
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') return;
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.rate = Math.max(0.5, Math.min(2, Number(v.rate) || 1));
    const voice = ivVoice();
    if (voice) u.voice = voice;
    window.speechSynthesis.speak(u);
  } catch (e) { /* speech is a nicety; the beeps still carry the cue */ }
}
function ivCancelSpeech() {
  try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) {}
}
function ivVoices() {
  try { return (window.speechSynthesis && window.speechSynthesis.getVoices()) || []; } catch (e) { return []; }
}
function ivVoice() {
  const uri = intervalVoiceSettings().voiceURI;
  if (!uri) return null;
  return ivVoices().find(x => x.voiceURI === uri) || null;
}
// getVoices() is often empty on first call and fills in asynchronously; re-render the picker then.
if (typeof window !== 'undefined' && window.speechSynthesis && 'onvoiceschanged' in window.speechSynthesis) {
  window.speechSynthesis.addEventListener('voiceschanged', () => { if (IV_RUN) renderIntervalOverlay(); });
}

function ivBeep(kind) {
  if (!restTimerSettings().sound) return;
  const ctx = getAudioCtx();
  if (!ctx) return;
  const spec = kind === 'final' ? [[880, 0.16], [1108, 0.16], [1318, 0.3]]
    : kind === 'long' ? [[988, 0.45]]
    : [[660, 0.12]];
  let t = ctx.currentTime;
  spec.forEach(([f, d]) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine'; osc.frequency.value = f;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.3, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + d);
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start(t); osc.stop(t + d + 0.02);
    t += d;
  });
}
function ivVibrate(pattern) {
  if (!restTimerSettings().vibrate) return;
  if (navigator.vibrate) { try { navigator.vibrate(pattern); } catch (e) {} }
}

async function ivRequestWakeLock() {
  try {
    if (!('wakeLock' in navigator) || IV_WAKE) return;
    IV_WAKE = await navigator.wakeLock.request('screen');
    IV_WAKE.addEventListener('release', () => { IV_WAKE = null; });
  } catch (e) { IV_WAKE = null; /* unsupported, or refused: the timer stays correct either way */ }
}
function ivReleaseWakeLock() {
  try { if (IV_WAKE) IV_WAKE.release(); } catch (e) {}
  IV_WAKE = null;
}
// The browser drops a wake lock whenever the page is hidden; take it back on return, and catch the
// clock up at once rather than waiting for the next tick.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !IV_RUN || IV_RUN.finished) return;
  if (IV_RUN.pausedAt == null) ivRequestWakeLock();
  intervalTick();
});

// ---------------- OVERLAY ----------------
// Appended to <body>, never #app: #app.innerHTML is replaced on every render(), and the timer has to
// survive those. The structure renders on state changes; the tick only touches the clock's text.
function fmtIntervalClock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

function renderIntervalOverlay() {
  const run = IV_RUN;
  let el = document.getElementById('intervalTimerOverlay');
  if (!run) { if (el) el.remove(); return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'intervalTimerOverlay';
    el.className = 'iv-overlay';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Interval timer');
    document.body.appendChild(el);
  }
  const v = intervalVoiceSettings();
  const segs = run.segments;
  const totalRounds = Math.max(...segs.map(s => s.round));
  const voices = ivVoices();
  const voiceOptions = [`<option value="">Default voice</option>`].concat(voices.map(x =>
    `<option value="${escapeHtml(x.voiceURI)}" ${x.voiceURI === v.voiceURI ? 'selected' : ''}>${escapeHtml(x.name)} (${escapeHtml(x.lang)})</option>`)).join('');
  const paused = run.pausedAt != null;
  const controls = run.finished ? `
      <button class="btn btn-primary" onclick="stopIntervalTimer()">DONE</button>` : `
      <button class="btn btn-ghost" onclick="jumpIntervalSegment(-1)" aria-label="Previous segment">&#9664;&#9664;</button>
      <button class="btn btn-primary" id="ivPauseBtn" onclick="pauseResumeIntervalTimer()">${paused ? 'RESUME' : 'PAUSE'}</button>
      <button class="btn btn-ghost" onclick="jumpIntervalSegment(1)" aria-label="Next segment">&#9654;&#9654;</button>`;
  el.innerHTML = `
    <div class="iv-inner">
      <div class="row" style="margin-bottom:8px;">
        <div class="subtle-label" style="margin:0;">${escapeHtml(run.name)} &middot; ${totalRounds} ROUND${totalRounds === 1 ? '' : 'S'}</div>
        ${run.finished ? '' : `<button class="btn btn-ghost btn-sm" onclick="stopIntervalTimer()">STOP</button>`}
      </div>
      <div class="iv-stage" id="ivStage">
        <div class="iv-label" id="ivLabel"></div>
        <div class="iv-clock mono" id="ivClock">0:00</div>
        <div class="iv-meta" id="ivMeta"></div>
        <div class="iv-bar"><div class="iv-bar-fill" id="ivBarFill"></div></div>
        <div class="iv-next" id="ivNext"></div>
      </div>
      <div class="iv-controls">${controls}</div>
      <div class="panel" style="margin-top:16px;">
        <div class="row" style="margin-bottom:8px;">
          <span style="font-size:13px;">Voice cues</span>
          <input type="checkbox" ${v.enabled ? 'checked' : ''} onchange="setIntervalVoiceSetting('enabled', this.checked)">
        </div>
        ${v.enabled ? `
        <label class="field"><span class="lbl">Voice</span>
          <select onchange="setIntervalVoiceSetting('voiceURI', this.value || null)">${voiceOptions}</select></label>
        <div class="field-row">
          <label class="field"><span class="lbl">Speed</span>
            <select onchange="setIntervalVoiceSetting('rate', Number(this.value))">
              ${[0.8, 0.9, 1, 1.1, 1.25].map(r => `<option value="${r}" ${Number(v.rate) === r ? 'selected' : ''}>${r}×</option>`).join('')}
            </select></label>
          <label class="field"><span class="lbl">Countdown</span>
            <select onchange="setIntervalVoiceSetting('countdownFrom', Number(this.value))">
              ${[0, 3, 5].map(n => `<option value="${n}" ${Number(v.countdownFrom) === n ? 'selected' : ''}>${n ? n + '…1' : 'Off'}</option>`).join('')}
            </select></label>
        </div>
        <div class="row" style="margin-bottom:0;">
          <span style="font-size:13px;">"Halfway" call (1 min+)</span>
          <input type="checkbox" ${v.halfwayCall ? 'checked' : ''} onchange="setIntervalVoiceSetting('halfwayCall', this.checked)">
        </div>` : `<div style="font-size:11px; color:var(--text-faint);">Beeps and vibration still mark every change (they follow the rest timer's Sound and Vibration settings).</div>`}
      </div>
    </div>`;
  if (run.finished) {
    const rounds = intervalRoundsCompleted(segs, Number.MAX_SAFE_INTEGER);
    document.getElementById('ivLabel').textContent = 'Complete';
    document.getElementById('ivClock').textContent = fmtIntervalClock(intervalElapsedMs(run, Date.now()));
    document.getElementById('ivMeta').textContent = rounds + ' round' + (rounds === 1 ? '' : 's') + ' logged to this session';
    document.getElementById('ivNext').textContent = '';
    document.getElementById('ivBarFill').style.width = '100%';
    document.getElementById('ivStage').dataset.kind = 'done';
    return;
  }
  updateIntervalClock(intervalPosition(segs, intervalElapsedMs(run, Date.now())));
}

function updateIntervalClock(pos) {
  const run = IV_RUN;
  if (!run) return;
  const segs = run.segments;
  const seg = segs[pos.index];
  const next = segs[pos.index + 1];
  const totalRounds = Math.max(...segs.map(s => s.round));
  const label = document.getElementById('ivLabel');
  if (!label) return;
  const paused = run.pausedAt != null;
  label.textContent = (paused ? 'Paused · ' : '') + seg.label;
  document.getElementById('ivClock').textContent = fmtIntervalClock(pos.remainingMs);
  const roundText = seg.kind === 'warmup' ? 'Before round 1'
    : seg.kind === 'cooldown' ? 'After round ' + totalRounds
    : 'Round ' + seg.round + ' of ' + totalRounds;
  const totalMs = intervalTotalSeconds(segs) * 1000;
  const leftMs = totalMs - (pos.startMs + seg.seconds * 1000 - pos.remainingMs);
  document.getElementById('ivMeta').textContent = roundText + ' · ' + fmtIntervalClock(leftMs) + ' left';
  document.getElementById('ivNext').textContent = next ? 'Next: ' + next.label + ' (' + fmtIntervalClock(next.seconds * 1000) + ')' : 'Last segment';
  const pct = Math.max(0, Math.min(100, 100 * (1 - pos.remainingMs / (seg.seconds * 1000))));
  document.getElementById('ivBarFill').style.width = pct.toFixed(1) + '%';
  document.getElementById('ivStage').dataset.kind = seg.kind;
}

// ---------------- ENTRY POINTS ----------------
// The panel on the cardio log: what the session will be, and the START button.
function renderIntervalStartPanel(cardioId) {
  const c = getCardioWorkout(cardioId);
  const segs = buildIntervalSegments(c);
  const exercises = parseIntervalExercises(c && c.exercisesText, (c && c.workSeconds) || 30);
  const total = intervalTotalSeconds(segs);
  const extras = [c.warmupSeconds ? fmtIntervalClock(c.warmupSeconds * 1000) + ' warm-up' : null,
    c.cooldownSeconds ? fmtIntervalClock(c.cooldownSeconds * 1000) + ' cool-down' : null].filter(Boolean).join(' · ');
  return `
    <div class="panel" style="margin-bottom:14px;">
      <div class="subtle-label" style="margin-bottom:4px;">INTERVAL TIMER</div>
      <div style="font-size:12px; color:var(--text-dim); margin-bottom:10px;">
        ${segs.length} segments &middot; ${fmtIntervalClock(total * 1000)} total${extras ? ' &middot; ' + extras : ''}${exercises.length ? '<br>Circuit: ' + exercises.map(e => escapeHtml(e.label)).join(' → ') : ''}
      </div>
      <button class="btn btn-primary" style="width:100%;" onclick="startIntervalTimer('${cardioId}')">&#9654; START TIMER</button>
      <div style="font-size:11px; color:var(--text-faint); margin-top:6px;">Runs hands-free with voice cues; rounds and minutes fill in below when it finishes or you stop it.</div>
    </div>`;
}

// The extra fields on the Interval workout editor: warm-up, cool-down, presets and the circuit.
function renderIntervalEditorExtras(c) {
  return `
    <div class="field-row" style="margin-top:6px;">
      <label class="field"><span class="lbl">Warm-up (sec)</span><input type="number" min="0" step="1" value="${c.warmupSeconds ?? ''}" onchange="updateCardioField('${c.id}','warmupSeconds',this.value)"></label>
      <label class="field"><span class="lbl">Cool-down (sec)</span><input type="number" min="0" step="1" value="${c.cooldownSeconds ?? ''}" onchange="updateCardioField('${c.id}','cooldownSeconds',this.value)"></label>
    </div>
    <div class="subtle-label" style="margin:10px 0 6px;">PRESETS</div>
    <div style="display:flex; flex-wrap:wrap; gap:6px;">
      ${INTERVAL_PRESETS.map(p => `<button class="btn btn-ghost btn-sm" onclick="applyIntervalPreset('${c.id}','${p.key}')">${escapeHtml(p.label)}</button>`).join('')}
    </div>
    <label class="field" style="margin-top:10px;">
      <span class="lbl">Circuit (optional, one exercise per line)</span>
      <textarea rows="4" placeholder="Jog&#10;High knees 20&#10;Jumping jacks 30" onchange="updateCardioExercisesText('${c.id}', this.value)">${escapeHtml(c.exercisesText || '')}</textarea>
    </label>
    <div style="font-size:11px; color:var(--text-faint); margin-top:4px;">Each round runs the list in order, then rests. A number after a name is its own seconds; otherwise it uses Work. The voice announces each one by name.</div>`;
}
