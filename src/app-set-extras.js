// app-set-extras.js -- richer set logging: Hold and Negative schemes, tempo, a band list, a per-
// exercise form rating and pain flag, the hold timer and the negative click.
//
// One part of the former single app.js (see docs/ARCHITECTURE.md > "Source layout"). Classic
// <script>, loaded after app-interval-timer.js; see app-goals.js's header for what load order does
// and doesn't constrain. Spec: docs/TRAINING_PROGRAM_SPEC.md, section 2.
//
// ---- Schemes are SET TYPES ----
// Exercise-list workouts already chose a set type per exercise (Straight / Myorep / Drop Set). Hold
// and Negative join that list rather than becoming a second "log as" axis, so the builder keeps one
// control for "how is this exercise done", and later schemes (pyramids, timed sets) slot in the same.
//
// ---- A hold's seconds live in `reps` ----
// Deliberately. Every completion rule in the app -- the grid's done/partial state, REPEAT LAST SET,
// set volume, "is this block finished" -- reads `s.reps`. Storing a hold's seconds there means all of
// them keep working unchanged, and the only thing that knows a number is seconds is the scheme that
// renders it. The weight column still carries the load (a band, +/- bodyweight, a plate).
//
// ---- Tempo is a target, optionally overridden per set ----
// `ex.tempo` (exercise-list workouts) and the tier slot's `tempo` (GZCL) are the target, shown on the
// log. A set can record what it actually was in `s.tempo`, behind a per-exercise toggle so the row
// stays four inputs wide on a phone unless you ask for the fifth.
//
// ---- Rating and pain are per exercise per SESSION ----
// `entry.quality` (1-5) and `entry.pain` (boolean) on the log entry. Per set was considered and
// rejected: it doubles the taps for a number that rarely differs between sets of one exercise.
//
// ---- The hold timer counts DOWN and is derived from an end time ----
// Same model as the interval and rest timers: start time + target, position computed from
// Date.now(), so a locked phone can't make it drift. Finishing fills the set with the target; STOP
// early fills what was actually held. The number stays editable afterwards, because the seconds it
// took to put the phone down and get into position are yours to take back off.

// ---------------- SETTINGS ----------------
// defaultSetTimerSettings() lives in app-state.js -- defaultState() runs before this file loads.
function setTimerSettings() {
  return Object.assign(defaultSetTimerSettings(), (STATE.settings && STATE.settings.setTimer) || {});
}
function setSetTimerSetting(key, val) {
  if (!STATE.settings.setTimer) STATE.settings.setTimer = defaultSetTimerSettings();
  STATE.settings.setTimer[key] = val;
  saveState();
  renderHoldTimerWidget();
}

function isTimedScheme(setType) { return setType === 'hold' || setType === 'negative'; }

// ---------------- TEMPO ----------------
// Accepts "3-1-1-0", "3/1/1/0", "3 1 1 0" and "3110" (four characters, X allowed for explosive).
// Returns the canonical "3-1-1-0", '' for blank, or null when it can't be read as a tempo.
function normalizeTempo(raw) {
  const s = String(raw == null ? '' : raw).trim().toUpperCase();
  if (!s) return '';
  let parts = s.split(/[\s\-\/.,:]+/).filter(Boolean);
  if (parts.length === 1 && /^[0-9X]{4}$/.test(parts[0])) parts = parts[0].split('');
  if (parts.length !== 4 || !parts.every(p => /^([0-9]{1,2}|X)$/.test(p))) return null;
  return parts.join('-');
}
function tempoChip(tempo) {
  return tempo ? `<span class="tempo-chip mono" title="Tempo: lower - pause - lift - pause (seconds)">${escapeHtml(tempo)}</span>` : '';
}

// Builder: exercise-list exercise.
function updateRpExTempo(workoutId, exId, val) {
  const t = normalizeTempo(val);
  if (t === null) { showToast('Tempo is 4 numbers, e.g. 3-1-1-0 (X = explosive)'); render(); return; }
  const ex = getRpExercise(getRpWorkout(workoutId), exId);
  if (!ex) return;
  ex.tempo = t;
  saveState(); render();
}
// Builder: a GZCL slot. `slot` is 't1' / 't2a' / 't2b' / 't2c' or 't3:<index>'.
function updateTierTempo(workoutId, slot, val) {
  const t = normalizeTempo(val);
  if (t === null) { showToast('Tempo is 4 numbers, e.g. 3-1-1-0 (X = explosive)'); render(); return; }
  const w = getWorkout(workoutId);
  if (!w) return;
  const target = slot.startsWith('t3:') ? w.t3[Number(slot.slice(3))] : w[slot];
  if (!target) return;
  target.tempo = t;
  saveState(); render();
}
function renderTierTempoField(workoutId, slot, tempo) {
  return `<div style="display:flex; align-items:center; gap:8px; margin:-4px 0 10px;">
    <span style="font-size:9px; color:var(--text-faint); white-space:nowrap;">TEMPO (OPTIONAL)</span>
    <div style="flex:1; min-width:0;">${renderTempoInput(`updateTierTempo('${workoutId}','${slot}',this.value)`, tempo)}</div>
  </div>`;
}
function tierTempo(workout, entryKey) {
  if (!workout) return '';
  if (entryKey.startsWith('t3_')) { const t = workout.t3[Number(entryKey.slice(3))]; return (t && t.tempo) || ''; }
  return (workout[entryKey] && workout[entryKey].tempo) || '';
}
function renderTempoInput(onchange, value) {
  return `<input type="text" inputmode="text" maxlength="11" placeholder="e.g. 3-1-1-0" value="${escapeHtml(value || '')}" onchange="${onchange}">`;
}

// Log: per-set tempo.
function toggleSetTempoRow(workoutId, entryKey) {
  const entry = getLog(trainCycle(), workoutId).entries[entryKey];
  if (!entry) return;
  entry.showTempo = !entry.showTempo;
  saveState(); render();
}
function updateSetTempo(workoutId, entryKey, idx, val) {
  const t = normalizeTempo(val);
  if (t === null) { showToast('Tempo is 4 numbers, e.g. 3-1-1-0'); render(); return; }
  const entry = getLog(trainCycle(), workoutId).entries[entryKey];
  if (!entry || !entry.sets[idx]) return;
  entry.sets[idx].tempo = t;
  saveState(); render();
}

// ---------------- BANDS ----------------
// Your bands, lightest first. Until you list any, bands are just numbers 1-6 (1 = lightest), so the
// field works on day one with nothing to set up.
const DEFAULT_BAND_COUNT = 6;
function bandList() {
  const own = (STATE.settings && Array.isArray(STATE.settings.bands)) ? STATE.settings.bands : [];
  if (own.length) return own.slice().sort((a, b) => a.num - b.num);
  return Array.from({ length: DEFAULT_BAND_COUNT }, (_, i) => ({ num: i + 1, color: '', lb: null }));
}
function bandLabel(value) {
  if (value === '' || value === undefined || value === null) return '';
  const b = bandList().find(x => String(x.num) === String(value));
  if (!b) return String(value);
  return '#' + b.num + (b.color ? ' ' + b.color : '') + (b.lb ? ' (' + b.lb + ' lb)' : '');
}
// A band picked before the list existed was free text ("red", "light"). It stays selectable as itself
// rather than silently becoming band #1.
function renderBandSelect(onchange, value) {
  const list = bandList();
  const known = list.some(b => String(b.num) === String(value));
  const legacy = value !== '' && value !== undefined && value !== null && !known
    ? `<option value="${escapeHtml(String(value))}" selected>${escapeHtml(String(value))}</option>` : '';
  return `<select onchange="${onchange}" aria-label="Band">
    <option value="" ${value === '' || value === undefined || value === null ? 'selected' : ''}>band</option>
    ${legacy}
    ${list.map(b => `<option value="${b.num}" ${String(b.num) === String(value) ? 'selected' : ''}>${escapeHtml(bandLabel(b.num))}</option>`).join('')}
  </select>`;
}
function ensureOwnBands() {
  if (!Array.isArray(STATE.settings.bands) || !STATE.settings.bands.length) STATE.settings.bands = bandList().map(b => Object.assign({}, b));
  return STATE.settings.bands;
}
function addBand() {
  const bands = ensureOwnBands();
  const next = bands.reduce((m, b) => Math.max(m, b.num), 0) + 1;
  bands.push({ num: next, color: '', lb: null });
  saveState(); render();
}
function updateBand(num, field, val) {
  const bands = ensureOwnBands();
  const b = bands.find(x => x.num === num);
  if (!b) return;
  if (field === 'color') b.color = String(val || '').trim().slice(0, 20);
  else if (field === 'lb') b.lb = val === '' ? null : Math.max(0, Number(val) || 0);
  saveState(); render();
}
function removeBand(num) {
  const bands = ensureOwnBands();
  STATE.settings.bands = bands.filter(b => b.num !== num);
  saveState(); render();
}
function toggleBandEditor(entryKey) {
  UI.bandEditorFor = UI.bandEditorFor === entryKey ? null : entryKey;
  render();
}
function renderBandEditor() {
  const own = Array.isArray(STATE.settings.bands) && STATE.settings.bands.length;
  const rows = bandList().map(b => `
    <div class="band-row">
      <span class="mono" style="font-weight:700;">#${b.num}</span>
      <input type="text" maxlength="20" placeholder="color (optional)" value="${escapeHtml(b.color || '')}" onchange="updateBand(${b.num},'color',this.value)">
      <input type="number" inputmode="decimal" min="0" step="1" placeholder="lb" value="${b.lb ?? ''}" onchange="updateBand(${b.num},'lb',this.value)">
      <button class="icon-btn" aria-label="Remove band ${b.num}" onclick="removeBand(${b.num})">&times;</button>
    </div>`).join('');
  return `
    <div class="panel" style="margin:8px 0 4px;">
      <div class="subtle-label" style="margin-bottom:6px;">MY BANDS &middot; 1 = LIGHTEST</div>
      ${rows}
      <button class="btn btn-ghost btn-sm" style="margin-top:6px;" onclick="addBand()">+ ADD BAND</button>
      <div style="font-size:11px; color:var(--text-faint); margin-top:6px;">${own ? 'Shared by every banded exercise.' : 'Numbers 1-6 until you edit one; a color or lb is optional.'}</div>
    </div>`;
}

// ---------------- CUES ----------------
// A collapsed list under an exercise's target line. Native <details>, so it opens and closes with no
// state of ours and stays closed by default on every render. Cues the original routine didn't give
// (source 'standard') carry a dagger, matching the blueprint doc. The full Cues feature (personal
// cues, lifts, step-aware ladders) is spec section 4; this renders what an exercise already carries.
function renderCuesDropdown(cues) {
  const list = (cues || []).filter(c => c && c.text);
  if (!list.length) return '';
  return `<details class="cues-dd">
    <summary>CUES (${list.length})</summary>
    <ul>${list.map(c => `<li>${escapeHtml(c.text)}${c.source === 'standard' ? ' <span class="cue-std" title="Standard coaching cue; not from the routine\u2019s source">\u2020</span>' : ''}</li>`).join('')}</ul>
  </details>`;
}

// ---------------- RATING + PAIN (per exercise, per session) ----------------
function setEntryQuality(workoutId, entryKey, q) {
  const entry = getLog(trainCycle(), workoutId).entries[entryKey];
  if (!entry) return;
  entry.quality = entry.quality === q ? null : q;
  saveState(); render();
}
function toggleEntryPain(workoutId, entryKey) {
  const entry = getLog(trainCycle(), workoutId).entries[entryKey];
  if (!entry) return;
  entry.pain = !entry.pain;
  saveState(); render();
}

// The strip under an exercise's sets: tempo target (+ per-set toggle), the negative click, form
// rating and the pain flag. `opts`: { tempo, perSetTempo, negSec }.
function renderSetExtrasFooter(workoutId, entryKey, entry, opts) {
  const o = opts || {};
  const q = entry.quality || 0;
  const stars = [1, 2, 3, 4, 5].map(n => `<button class="q-btn ${n <= q ? 'on' : ''}" aria-label="Form ${n} of 5" onclick="setEntryQuality('${workoutId}','${entryKey}',${n})">${n}</button>`).join('');
  const clickOn = NEG_CLICK && NEG_CLICK.key === workoutId + ':' + entryKey;
  return `
    <div class="set-extras">
      ${o.tempo || o.perSetTempo ? `
      <div class="row" style="margin-bottom:6px;">
        <span style="font-size:11px; color:var(--text-dim);">${o.tempo ? 'Tempo ' + tempoChip(o.tempo) : 'Tempo'}</span>
        ${o.perSetTempo ? `<button class="btn btn-ghost btn-sm" onclick="toggleSetTempoRow('${workoutId}','${entryKey}')">${entry.showTempo ? 'HIDE PER-SET TEMPO' : 'PER-SET TEMPO'}</button>` : ''}
      </div>` : ''}
      ${o.negSec ? `
      <div class="row" style="margin-bottom:6px;">
        <span style="font-size:11px; color:var(--text-dim);">Lower for ${o.negSec}s each rep</span>
        <button class="btn btn-ghost btn-sm ${clickOn ? 'click-on' : ''}" onclick="toggleNegativeClick('${workoutId}','${entryKey}')">${clickOn ? '&#9632; STOP CLICK' : '&#9834; 1 s CLICK'}</button>
      </div>` : ''}
      <div class="row" style="margin-bottom:0;">
        <span style="display:flex; align-items:center; gap:4px;">
          <span style="font-size:10px; color:var(--text-faint); font-weight:700; margin-right:2px;">FORM</span>${stars}
        </span>
        <button class="btn btn-ghost btn-sm ${entry.pain ? 'pain-on' : ''}" aria-pressed="${entry.pain ? 'true' : 'false'}" onclick="toggleEntryPain('${workoutId}','${entryKey}')">${entry.pain ? '&#9888; PAIN FLAGGED' : 'FLAG PAIN'}</button>
      </div>
    </div>`;
}

// ---------------- SOUNDS ----------------
function setTimerTone(freq, dur, vol) {
  if (!restTimerSettings().sound) return;
  const ctx = getAudioCtx();
  if (!ctx) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine'; osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain); gain.connect(ctx.destination);
  osc.start(t); osc.stop(t + dur + 0.02);
}
function playTick() { setTimerTone(1200, 0.04, 0.18); }
function playLeadBeep() { setTimerTone(660, 0.12, 0.28); }
function playHoldDone() { setTimerTone(988, 0.5, 0.32); }

// ---------------- NEGATIVE CLICK ----------------
// A once-a-second click to pace the lowering. It doesn't count anything -- you count your reps.
let NEG_CLICK = null;
function toggleNegativeClick(workoutId, entryKey) {
  const key = workoutId + ':' + entryKey;
  const wasThis = NEG_CLICK && NEG_CLICK.key === key;
  stopNegativeClick();
  if (!wasThis) {
    playTick(); // inside the tap, which unlocks audio on iOS
    NEG_CLICK = { key, handle: setInterval(playTick, 1000) };
  }
  render();
}
function stopNegativeClick() {
  if (NEG_CLICK) { clearInterval(NEG_CLICK.handle); NEG_CLICK = null; }
}

// ---------------- HOLD TIMER ----------------
const HOLD_LEAD_SEC = 3;
let HOLD_TIMER = null;
let HOLD_TICK = null;

function holdTargetSec(ex) { return Math.max(1, Math.round(Number(ex && ex.holdSec) || 20)); }
function negativeTargetSec(ex) { return Math.max(1, Math.round(Number(ex && ex.negSec) || 5)); }

function startHoldTimer(workoutId, entryKey, idx) {
  const ex = getRpExercise(getRpWorkout(workoutId), entryKey);
  const target = holdTargetSec(ex);
  stopHoldTimer(true);
  stopNegativeClick();
  const now = Date.now();
  HOLD_TIMER = {
    workoutId, entryKey, idx, target, name: (ex && ex.name) || 'Hold',
    holdStartsAt: now + HOLD_LEAD_SEC * 1000, endsAt: now + (HOLD_LEAD_SEC + target) * 1000, lastSecond: null,
  };
  playLeadBeep(); // inside the tap: unlocks Web Audio on iOS, and it's the "3"
  HOLD_TIMER.lastSecond = 'lead' + HOLD_LEAD_SEC;
  renderHoldTimerWidget();
  HOLD_TICK = setInterval(holdTimerTick, 100);
}

// Derived, like every timer here: what to show and play is read off the clock, never counted.
function holdTimerState(t, now) {
  if (now < t.holdStartsAt) return { phase: 'lead', secLeft: Math.ceil((t.holdStartsAt - now) / 1000) };
  if (now < t.endsAt) return { phase: 'hold', secLeft: Math.ceil((t.endsAt - now) / 1000), held: Math.floor((now - t.holdStartsAt) / 1000) };
  return { phase: 'done', secLeft: 0, held: t.target };
}

function holdTimerTick() {
  const t = HOLD_TIMER;
  if (!t) return;
  const st = holdTimerState(t, Date.now());
  if (st.phase === 'done') { finishHoldTimer(t.target); return; }
  const key = st.phase + st.secLeft;
  if (key !== t.lastSecond) {
    t.lastSecond = key;
    if (st.phase === 'lead') playLeadBeep();
    else if (st.secLeft === t.target) { setTimerTone(880, 0.2, 0.3); if (navigator.vibrate && restTimerSettings().vibrate) { try { navigator.vibrate(120); } catch (e) {} } }
    else if (setTimerSettings().tick) playTick();
  }
  updateHoldTimerText(st);
}

function finishHoldTimer(seconds) {
  const t = HOLD_TIMER;
  if (!t) return;
  stopHoldTimer(true);
  playHoldDone();
  if (navigator.vibrate && restTimerSettings().vibrate) { try { navigator.vibrate([300, 100, 300]); } catch (e) {} }
  // updateRpSet() saves, renders, and auto-starts rest when that setting is on -- exactly what a
  // hand-logged set does.
  updateRpSet(t.workoutId, t.entryKey, t.idx, 'reps', String(seconds));
}

// STOP during the hold logs what you held; STOP during the 3-2-1 logs nothing.
function stopHoldTimerEarly() {
  const t = HOLD_TIMER;
  if (!t) return;
  const st = holdTimerState(t, Date.now());
  if (st.phase === 'hold' && st.held > 0) { finishHoldTimer(st.held); return; }
  stopHoldTimer();
}

function stopHoldTimer(quiet) {
  if (HOLD_TICK) { clearInterval(HOLD_TICK); HOLD_TICK = null; }
  HOLD_TIMER = null;
  const el = document.getElementById('holdTimerWidget');
  if (el) el.remove();
  if (!quiet) render();
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && HOLD_TIMER) holdTimerTick();
});

// Appended to <body>, never #app, so a render() mid-hold can't wipe it.
function renderHoldTimerWidget() {
  const t = HOLD_TIMER;
  let el = document.getElementById('holdTimerWidget');
  if (!t) { if (el) el.remove(); return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'holdTimerWidget';
    el.className = 'panel hold-timer-widget';
    el.setAttribute('role', 'timer');
    document.body.appendChild(el);
  }
  const s = setTimerSettings();
  el.innerHTML = `
    <div class="row" style="margin-bottom:4px;">
      <span class="rest-timer-label">${escapeHtml(t.name.toUpperCase())} &middot; SET ${t.idx + 1} &middot; ${t.target}s</span>
      <label style="font-size:11px; color:var(--text-dim); display:flex; align-items:center; gap:4px;">
        <input type="checkbox" ${s.tick ? 'checked' : ''} onchange="setSetTimerSetting('tick', this.checked)"> tick each second
      </label>
    </div>
    <div class="row" style="margin-bottom:0;">
      <div>
        <div class="hold-phase" id="holdPhase"></div>
        <div class="rest-timer-time" id="holdTime" style="font-size:34px;"></div>
      </div>
      <button class="btn btn-primary" onclick="stopHoldTimerEarly()">STOP</button>
    </div>`;
  updateHoldTimerText(holdTimerState(t, Date.now()));
}
function updateHoldTimerText(st) {
  const phase = document.getElementById('holdPhase');
  const time = document.getElementById('holdTime');
  if (!phase || !time) return;
  phase.textContent = st.phase === 'lead' ? 'GET READY' : 'HOLD';
  time.textContent = String(st.secLeft);
}
