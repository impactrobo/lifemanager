// ================= SKILL LADDERS =================
//
// A ladder is an ordered list of variations of one movement (LADDERS, src/app-ladder-data.js).
// Progress is the VARIATION first -- tuck front lever, then advanced tuck -- and reps, seconds or
// setup inside it. Distinct from Skills (guitar-style spaced repetition): different model, different
// screen.
//
// ---- How a ladder rides in a workout ----
// An exercise-list exercise with `ladderId` is a LADDER SLOT. Its name, set type, sets and targets
// are written from your current step by applyLadderToExercise(), so the whole existing logger (hold
// timer, negatives, cues, form/pain) works on it unchanged. Moving a step rewrites every slot on that
// ladder in every workout, so a ladder placed in three workouts moves as one.
//
// ---- What you own (STATE.ladders, sparse: no key until you touch a ladder) ----
//   [ladderId]: {
//     step:    stepId you are on (default: the first step)
//     setup:   { [stepId]: "rings at hip height" }  current setup per step -- the micro-progression
//              inside a step (lower the rings, raise the box) before the step itself moves
//     targets: { [stepId]: { sets, lo, hi, unlock } } your edits to the shipped targets
//     moves:   [ { date, from, to, why: 'up' | 'down' | 'set' } ]
//     snooze:  { [stepId]: sessionKey } a "Not yet" on that session's prompt
//   }
// A logged entry on a ladder slot is stamped with { ladderId, ladderStep, setup } so the history stays
// true after the step (or the setup) changes.
//
// ---- The prompts (shown inside the exercise, never automatic) ----
//   Move up:   the step's unlock met on your last TWO sessions of it, form rated 4+, no pain flag.
//   Step back: three sessions in a row under the prescription, or a pain flag on the latest.

const LADDER_FORM_MIN = 4;
const LADDER_UNDER_RUN = 3;

function ladderById(id) { return LADDERS.find(l => l.id === id) || null; }
function ladderStepById(ladder, stepId) { return (ladder && ladder.steps.find(s => s.id === stepId)) || null; }
function ladderStore() {
  if (!STATE.ladders || typeof STATE.ladders !== 'object' || Array.isArray(STATE.ladders)) STATE.ladders = {};
  return STATE.ladders;
}
function ladderState(id, create) {
  const st = ladderStore();
  if (!st[id] && create) st[id] = { step: null, setup: {}, targets: {}, moves: [], snooze: {} };
  const s = st[id];
  if (s) ['setup', 'targets', 'snooze'].forEach(k => { if (!s[k] || typeof s[k] !== 'object') s[k] = {}; });
  if (s && !Array.isArray(s.moves)) s.moves = [];
  return s || null;
}
function currentLadderStep(id) {
  const l = ladderById(id);
  if (!l) return null;
  const s = ladderState(id, false);
  return (s && ladderStepById(l, s.step)) || l.steps[0];
}
function ladderStepIndex(ladder, step) { return ladder.steps.indexOf(step); }

// The step's working targets: shipped values with your edits laid over. `unlock` keeps the shipped
// shape; an edited unlock number replaces whichever of reps / hold / totalHold the step uses.
function stepTargets(ladderId, step) {
  const s = ladderState(ladderId, false);
  const o = (s && s.targets[step.id]) || {};
  const range = step.kind === 'hold' ? (step.hold || [10, 20]) : (step.reps || [5, 8]);
  const lo = Number(o.lo) > 0 ? Number(o.lo) : range[0];
  const hi = Number(o.hi) >= lo ? Number(o.hi) : Math.max(lo, range[1]);
  const sets = Number(o.sets) > 0 ? Number(o.sets) : step.sets;
  const unlock = step.unlock ? Object.assign({}, step.unlock) : null;
  if (unlock && Number(o.unlock) > 0) {
    if (unlock.totalHold) unlock.totalHold = Number(o.unlock);
    else if (unlock.hold) unlock.hold = Number(o.unlock);
    else if (unlock.reps) unlock.reps = Number(o.unlock);
  }
  return { sets, lo, hi, unlock, edited: !!(o.sets || o.lo || o.hi || o.unlock) };
}
function unlockIsAuto(u) { return !!(u && (u.totalHold || ((u.reps || u.hold) && u.sets))); }
function unlockLabel(u, step) {
  if (!u) return '';
  if (!unlockIsAuto(u)) return u.text || '';
  const side = step.perSide ? ' each side' : '';
  if (u.totalHold) return u.totalHold + ' s total';
  if (u.hold) return u.sets + ' × ' + u.hold + ' s' + side;
  return u.sets + ' × ' + u.reps + side;
}
function prescLabel(ladderId, step) {
  const t = stepTargets(ladderId, step);
  const v = t.lo === t.hi ? String(t.lo) : t.lo + '–' + t.hi;
  return t.sets + ' × ' + v + (step.kind === 'hold' ? ' s' : '') + (step.perSide ? ' each side' : '');
}

// Writes the current step onto a ladder slot. Everything the logger reads is a concrete field, so a
// ladder slot is, to every other part of the app, an ordinary exercise.
function applyLadderToExercise(ex) {
  const ladder = ladderById(ex.ladderId);
  if (!ladder) return;
  const step = currentLadderStep(ladder.id);
  const t = stepTargets(ladder.id, step);
  const name = step.name + (step.perSide ? ' (L/R)' : '');
  const stepChanged = ex.ladderStep !== step.id;
  ex.name = name;
  ex.ladderStep = step.id;
  ex.perSide = !!step.perSide;
  ex.sets = t.sets * (step.perSide ? 2 : 1);
  ex.resType = step.load ? 'weight' : 'bodyweight';
  if (step.kind === 'hold') {
    ex.setType = 'hold';
    ex.holdSec = t.hi;
    ex.repMin = t.lo; ex.repMax = t.hi;
  } else {
    ex.setType = step.negative ? 'negative' : 'straight';
    ex.repMin = t.lo; ex.repMax = t.hi;
    if (step.negative) ex.negSec = 5;
  }
  if (step.tempo) ex.tempo = step.tempo;
  else if (stepChanged) delete ex.tempo;
  // Cues follow the STEP: a library lift of the same name if you've written any, else the shipped ones.
  if (stepChanged || !ex.liftId) {
    const lift = liftByExactName(name);
    ex.liftId = lift ? lift.id : null;
    ex.cues = (step.cues || []).map(text => ({ text, source: 'standard' }));
  }
}
function syncLadderExercises(ladderId) {
  (STATE.workouts || []).forEach(w => (w.exercises || []).forEach(ex => {
    if (ex.ladderId === ladderId) applyLadderToExercise(ex);
  }));
}

function setLadderStep(ladderId, stepId, why) {
  const ladder = ladderById(ladderId);
  const step = ladderStepById(ladder, stepId);
  if (!step) return;
  const s = ladderState(ladderId, true);
  const from = currentLadderStep(ladderId);
  if (from && from.id === step.id) return;
  s.step = step.id;
  s.moves.push({ date: todayStr(), from: from ? from.id : null, to: step.id, why: why || 'set' });
  if (s.moves.length > 50) s.moves.splice(0, s.moves.length - 50);
  syncLadderExercises(ladderId);
  saveState();
  render();
  showToast((why === 'up' ? 'Moved up to ' : why === 'down' ? 'Stepped back to ' : 'Now on ') + step.name);
}

function updateLadderTarget(ladderId, stepId, field, value) {
  const s = ladderState(ladderId, true);
  const o = s.targets[stepId] || (s.targets[stepId] = {});
  const n = Number(value);
  if (value === '' || !(n > 0)) delete o[field];
  else o[field] = n;
  if (!Object.keys(o).length) delete s.targets[stepId];
  syncLadderExercises(ladderId);
  saveState();
  render();
}
function resetLadderTargets(ladderId, stepId) {
  const s = ladderState(ladderId, false);
  if (!s) return;
  delete s.targets[stepId];
  syncLadderExercises(ladderId);
  saveState();
  render();
}

// ---- Setup: the micro-progression inside a step ----
function ladderSetup(ladderId, stepId) {
  const s = ladderState(ladderId, false);
  return (s && s.setup[stepId]) || '';
}
// From the log: saved on this session AND as the step's current setup, so the next session opens on it.
function updateLadderSetup(workoutId, entryKey, value) {
  const w = (STATE.workouts || []).find(x => x.id === workoutId);
  const ex = w && (w.exercises || []).find(x => x.id === entryKey);
  if (!ex || !ex.ladderId) return;
  const v = String(value == null ? '' : value).trim();
  const log = getLog(trainCycle(), workoutId);
  const entry = log.entries[entryKey] || (log.entries[entryKey] = { sets: [] });
  entry.setup = v;
  const s = ladderState(ex.ladderId, true);
  if (v) s.setup[ex.ladderStep] = v; else delete s.setup[ex.ladderStep];
  saveState();
  render();
}
// From the Ladders screen: the step's current setup only.
function setLadderSetup(ladderId, stepId, value) {
  const v = String(value == null ? '' : value).trim();
  const s = ladderState(ladderId, true);
  if (v) s.setup[stepId] = v; else delete s.setup[stepId];
  saveState();
  render();
}

// ---- Sessions and the unlock / regression checks ----
function entryLoggedValues(entry) {
  return ((entry && entry.sets) || []).map(s => Number(s && s.reps)).filter(v => v > 0);
}
// Stamps an entry with the ladder and step it was logged on, the first time it has data. Called while
// rendering the exercise, which is always before a step change can happen from its prompt.
function stampLadderEntry(entry, ex) {
  if (!entry || !ex.ladderId || !entryLoggedValues(entry).length) return;
  if (!entry.ladderId) entry.ladderId = ex.ladderId;
  if (!entry.ladderStep) entry.ladderStep = ex.ladderStep;
  if (entry.setup === undefined) {
    const cur = ladderSetup(ex.ladderId, ex.ladderStep);
    if (cur) entry.setup = cur;
  }
}
// Every logged session of a ladder, oldest first: { key, date, entry }. A session is one exercise
// entry in one log; the same ladder twice in one workout counts as two.
function ladderSessions(ladderId, stepId) {
  const out = [];
  Object.keys(STATE.logs || {}).forEach(k => {
    const log = STATE.logs[k];
    if (!log || !log.entries) return;
    Object.keys(log.entries).forEach(ek => {
      const e = log.entries[ek];
      if (!e || e.ladderId !== ladderId) return;
      if (stepId && e.ladderStep !== stepId) return;
      if (!entryLoggedValues(e).length) return;
      out.push({ key: k + '|' + ek, date: log.date || '', entry: e });
    });
  });
  out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.key < b.key ? -1 : 1)));
  return out;
}
function entryMeetsUnlock(entry, ladderId, step) {
  const t = stepTargets(ladderId, step);
  const u = t.unlock;
  if (!unlockIsAuto(u)) return false;
  if (entry.pain) return false;
  if (!(Number(entry.quality) >= LADDER_FORM_MIN)) return false;
  const vals = entryLoggedValues(entry);
  if (u.totalHold) return vals.reduce((a, b) => a + b, 0) >= u.totalHold;
  const need = u.sets * (step.perSide ? 2 : 1);
  const bar = u.hold || u.reps;
  return vals.filter(v => v >= bar).length >= need;
}
function entryUnderPrescription(entry, ladderId, step) {
  const t = stepTargets(ladderId, step);
  const vals = entryLoggedValues(entry);
  const want = t.sets * (step.perSide ? 2 : 1);
  return vals.length < want || vals.some(v => v < t.lo);
}
// What, if anything, to ask. null, or { dir: 'up' | 'down', to: step, reason, sessionKey }.
function ladderPrompt(ladderId) {
  const ladder = ladderById(ladderId);
  const step = currentLadderStep(ladderId);
  if (!ladder || !step) return null;
  const sessions = ladderSessions(ladderId, step.id);
  if (!sessions.length) return null;
  const latest = sessions[sessions.length - 1];
  const s = ladderState(ladderId, false);
  if (s && s.snooze[step.id] === latest.key) return null;
  const i = ladderStepIndex(ladder, step);
  const next = ladder.steps[i + 1];
  const prev = ladder.steps[i - 1];
  const last2 = sessions.slice(-2);
  if (next && last2.length === 2 && last2.every(x => entryMeetsUnlock(x.entry, ladderId, step))) {
    return { dir: 'up', to: next, sessionKey: latest.key,
      reason: `Unlock met two sessions running (${unlockLabel(stepTargets(ladderId, step).unlock, step)}, form ${LADDER_FORM_MIN}+).` };
  }
  if (prev && latest.entry.pain) {
    return { dir: 'down', to: prev, sessionKey: latest.key, reason: 'Pain flagged last session.' };
  }
  const lastN = sessions.slice(-LADDER_UNDER_RUN);
  if (prev && lastN.length === LADDER_UNDER_RUN && lastN.every(x => entryUnderPrescription(x.entry, ladderId, step))) {
    return { dir: 'down', to: prev, sessionKey: latest.key, reason: `Under ${prescLabel(ladderId, step)} for ${LADDER_UNDER_RUN} sessions in a row.` };
  }
  return null;
}
function snoozeLadderPrompt(ladderId, stepId, sessionKey) {
  const s = ladderState(ladderId, true);
  s.snooze[stepId] = sessionKey;
  saveState();
  render();
}

// ---- Rendering ----
const LADDER_ICON_SVG = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 1.5v13M12 1.5v13M4 4.5h8M4 8h8M4 11.5h8"/></svg>';

// Top-right corner of a ladder exercise: says "this one progresses by variation, not just load".
function renderLadderBadge(ex) {
  const ladder = ladderById(ex.ladderId);
  const step = ladder && ladderStepById(ladder, ex.ladderStep);
  if (!ladder || !step) return '';
  const i = ladderStepIndex(ladder, step);
  return `<span class="ladder-badge" title="${escapeHtml(ladder.name)} ladder — step ${i + 1} of ${ladder.steps.length}">${LADDER_ICON_SVG}<span class="mono">${i + 1}/${ladder.steps.length}</span></span>`;
}

// Inside the exercise on the log: where you are, what unlocks the next step, the setup, and the prompt.
function renderLadderPanel(workout, log, ex, entry) {
  const ladder = ladderById(ex.ladderId);
  if (!ladder) return '';
  stampLadderEntry(entry, ex);
  const step = currentLadderStep(ladder.id);
  const i = ladderStepIndex(ladder, step);
  const t = stepTargets(ladder.id, step);
  const prompt = ladderPrompt(ladder.id);
  const setupVal = (entry && entry.setup !== undefined) ? entry.setup : ladderSetup(ladder.id, step.id);
  const next = ladder.steps[i + 1];
  return `
    <div class="ladder-panel">
      <div class="ladder-line">
        <span class="ladder-tag">${LADDER_ICON_SVG} ${escapeHtml(ladder.name.toUpperCase())}</span>
        <span>Step ${i + 1}/${ladder.steps.length}${step.level ? ' &middot; OG ' + escapeHtml(step.level) : ''}</span>
      </div>
      <div class="ladder-line ladder-dim">
        ${t.unlock ? `Unlock${next ? ' ' + escapeHtml(next.name) : ''}: <b>${escapeHtml(unlockLabel(t.unlock, step))}</b>${unlockIsAuto(t.unlock) ? `, form ${LADDER_FORM_MIN}+, twice` : ' (your call)'}` : 'Top of this ladder.'}
      </div>
      <label class="ladder-setup">
        <span>SETUP</span>
        <input type="text" value="${escapeHtml(setupVal || '')}" placeholder="e.g. rings at hip height, box 30 cm"
          onchange="updateLadderSetup('${workout.id}','${ex.id}', this.value)">
      </label>
      ${prompt ? `
      <div class="ladder-prompt ladder-prompt-${prompt.dir}" role="status">
        <div class="ladder-prompt-title">${prompt.dir === 'up' ? 'Ready to move up?' : 'Step back for now?'}</div>
        <div class="ladder-prompt-body">${escapeHtml(prompt.reason)} ${prompt.dir === 'up' ? 'Next' : 'Back to'}: <b>${escapeHtml(prompt.to.name)}</b>${prompt.to.level ? ` <span class="mono">(${escapeHtml(prompt.to.level)})</span>` : ''}.</div>
        <div class="ladder-prompt-actions">
          <button class="btn btn-sm ${prompt.dir === 'up' ? 'btn-primary' : ''}" onclick="setLadderStep('${ladder.id}','${prompt.to.id}','${prompt.dir}')">${prompt.dir === 'up' ? 'MOVE UP' : 'STEP BACK'}</button>
          <button class="btn btn-sm btn-ghost" onclick="snoozeLadderPrompt('${ladder.id}','${step.id}', ${jsArg(prompt.sessionKey)})">${prompt.dir === 'up' ? 'NOT YET' : 'KEEP GOING'}</button>
        </div>
      </div>` : ''}
    </div>`;
}

// ---- Builder ----
function addLadderToWorkout(workoutId, ladderId) {
  const w = getRpWorkout(workoutId);
  if (!w || !ladderById(ladderId)) return;
  if (w.exercises.length >= maxRpExercises(w)) { showToast('This workout is full'); return; }
  const ex = blankRpExercise();
  ex.ladderId = ladderId;
  applyLadderToExercise(ex);
  w.exercises.push(ex);
  UI.ladderAddFor = null;
  saveState();
  render();
}
function openLadderAdd(workoutId) { UI.ladderAddFor = workoutId; render(); }
function closeLadderAdd() { UI.ladderAddFor = null; render(); }
function ladderOptionsHtml(selected) {
  const groups = [];
  LADDERS.forEach(l => { if (!groups.includes(l.group)) groups.push(l.group); });
  return groups.map(g => `<optgroup label="${escapeHtml(g)}">${LADDERS.filter(l => l.group === g)
    .map(l => `<option value="${l.id}" ${l.id === selected ? 'selected' : ''}>${escapeHtml(l.name)}</option>`).join('')}</optgroup>`).join('');
}
function renderLadderAddRow(w) {
  if (UI.ladderAddFor !== w.id) {
    return `<button class="btn btn-ghost btn-sm" onclick="openLadderAdd('${w.id}')">${LADDER_ICON_SVG} + ADD LADDER</button>`;
  }
  return `<div class="ladder-add" style="flex:1;">
    <select onchange="if(this.value) addLadderToWorkout('${w.id}', this.value)">
      <option value="">Choose a ladder…</option>${ladderOptionsHtml(null)}
    </select>
    <button class="btn btn-ghost btn-sm" onclick="closeLadderAdd()">CANCEL</button>
  </div>`;
}
function stepOptionsHtml(ladder, currentId) {
  return ladder.steps.map((s, i) => `<option value="${s.id}" ${s.id === currentId ? 'selected' : ''}>${i + 1}. ${escapeHtml(s.name)}${s.level ? ' (' + escapeHtml(s.level) + ')' : ''}</option>`).join('');
}
// A ladder slot in the builder: nothing to fill in by hand -- the step decides -- so just where you
// are, the step picker, cues, and the way to its targets.
function renderLadderBuilderCard(w, ex, i) {
  const ladder = ladderById(ex.ladderId);
  if (!ladder) return '';
  const step = currentLadderStep(ladder.id);
  return `
    <div class="panel ladder-card">
      <div class="row" style="margin-bottom:6px;">
        <div style="flex:1; min-width:0;">
          <div class="ladder-tag">${LADDER_ICON_SVG} ${escapeHtml(ladder.name.toUpperCase())} LADDER</div>
          <div style="font-weight:700; margin-top:2px;">${escapeHtml(ex.name)}</div>
          <div class="ladder-dim" style="font-size:12px;">${escapeHtml(prescLabel(ladder.id, step))}${step.kind === 'hold' ? ' hold' : ''}</div>
        </div>
        <div style="display:flex; gap:4px; margin-left:6px;">
          <button class="icon-btn" ${i === 0 ? 'disabled style="opacity:.3"' : ''} onclick="moveRpEx('${w.id}','${ex.id}',-1)">${icon('up')}</button>
          <button class="icon-btn" ${i === w.exercises.length - 1 ? 'disabled style="opacity:.3"' : ''} onclick="moveRpEx('${w.id}','${ex.id}',1)">${icon('down')}</button>
          <button class="icon-btn" style="color:var(--bad)" onclick="removeRpEx('${w.id}','${ex.id}')">${icon('close')}</button>
        </div>
      </div>
      <label class="field" style="margin-bottom:6px;">
        <span class="lbl">CURRENT STEP (moves this ladder everywhere)</span>
        <select onchange="setLadderStep('${ladder.id}', this.value, 'set')">${stepOptionsHtml(ladder, step.id)}</select>
      </label>
      ${renderCuesRow('ex:' + w.id + ':' + ex.id)}
      <button class="btn btn-ghost btn-sm" onclick="openLadderInSetup('${ladder.id}')">TARGETS &amp; ALL STEPS &rsaquo;</button>
    </div>`;
}

// ---- The LADDERS screen (Builder -> LADDERS) ----
function openLadderInSetup(ladderId) {
  NAV.setupSubtab = 'ladders';
  if (!VIEW.ladderOpen) VIEW.ladderOpen = {};
  VIEW.ladderOpen[ladderId] = true;
  render();
}
function toggleLadderOpen(ladderId) {
  if (!VIEW.ladderOpen) VIEW.ladderOpen = {};
  if (VIEW.ladderOpen[ladderId]) delete VIEW.ladderOpen[ladderId];
  else VIEW.ladderOpen[ladderId] = true;
  render();
}
function ladderUsedIn(ladderId) {
  return (STATE.workouts || []).filter(w => (w.exercises || []).some(ex => ex.ladderId === ladderId));
}
function renderLadderStepRow(ladder, step, i, current) {
  const isCur = step.id === current.id;
  const t = stepTargets(ladder.id, step);
  const u = t.unlock;
  const autoUnlock = unlockIsAuto(u);
  const unlockVal = u ? (u.totalHold || u.hold || u.reps || '') : '';
  return `
    <div class="ladder-step ${isCur ? 'is-current' : ''} ${i < ladder.steps.indexOf(current) ? 'is-done' : ''}">
      <div class="ladder-step-head">
        <span class="ladder-step-n mono">${i + 1}</span>
        <div style="flex:1; min-width:0;">
          <div class="ladder-step-name">${escapeHtml(step.name)}</div>
          <div class="ladder-dim" style="font-size:11px;">${step.level ? 'OG ' + escapeHtml(step.level) + ' &middot; ' : ''}${escapeHtml(step.method || '')}</div>
          <div style="font-size:12px;">${escapeHtml(prescLabel(ladder.id, step))}${t.edited ? ' <span class="ladder-edited">edited</span>' : ''}${u ? ` &middot; unlock ${escapeHtml(unlockLabel(u, step))}` : ''}</div>
        </div>
        ${isCur ? '<span class="ladder-here">YOU</span>' : `<button class="btn btn-ghost btn-sm" onclick="setLadderStep('${ladder.id}','${step.id}','set')">SET</button>`}
      </div>
      ${isCur ? `
      <div class="ladder-edit">
        <div class="ladder-edit-grid">
          <label><span>SETS${step.perSide ? '/SIDE' : ''}</span><input type="number" min="1" step="1" value="${t.sets}" onchange="updateLadderTarget('${ladder.id}','${step.id}','sets',this.value)"></label>
          <label><span>${step.kind === 'hold' ? 'MIN SEC' : 'MIN REPS'}</span><input type="number" min="1" step="1" value="${t.lo}" onchange="updateLadderTarget('${ladder.id}','${step.id}','lo',this.value)"></label>
          <label><span>${step.kind === 'hold' ? 'MAX SEC' : 'MAX REPS'}</span><input type="number" min="1" step="1" value="${t.hi}" onchange="updateLadderTarget('${ladder.id}','${step.id}','hi',this.value)"></label>
          ${autoUnlock ? `<label><span>UNLOCK ${u.totalHold ? 'TOTAL S' : u.hold ? 'SEC' : 'REPS'}</span><input type="number" min="1" step="1" value="${unlockVal}" onchange="updateLadderTarget('${ladder.id}','${step.id}','unlock',this.value)"></label>` : ''}
        </div>
        ${t.edited ? `<button class="btn btn-ghost btn-sm" onclick="resetLadderTargets('${ladder.id}','${step.id}')">RESET TO BLUEPRINT</button>` : ''}
        <label class="ladder-setup"><span>SETUP</span>
          <input type="text" value="${escapeHtml(ladderSetup(ladder.id, step.id))}" placeholder="e.g. rings at hip height"
            onchange="setLadderSetup('${ladder.id}','${step.id}', this.value)"></label>
        ${step.cues && step.cues.length ? `<details class="ladder-cues"><summary>BLUEPRINT CUES (${step.cues.length})</summary><ul>${step.cues.map(c => `<li>${escapeHtml(c)} <span class="cue-std">†</span></li>`).join('')}</ul></details>` : ''}
      </div>` : ''}
    </div>`;
}
function renderLaddersScreen() {
  const groups = [];
  LADDERS.forEach(l => { if (!groups.includes(l.group)) groups.push(l.group); });
  return `
    <div class="panel">
      <div class="subtle-label" style="margin-bottom:4px;">SKILL LADDERS</div>
      <div class="ladder-dim" style="font-size:12px; line-height:1.45;">Progress by variation, then reps, seconds or setup. Put a ladder in any workout from the Workout builder (+ ADD LADDER); moving a step here moves it in every workout. † = standard coaching cue.</div>
    </div>
    ${groups.map(g => `
      <div class="subtle-label" style="margin:14px 0 6px;">${escapeHtml(g.toUpperCase())}</div>
      ${LADDERS.filter(l => l.group === g).map(l => {
        const cur = currentLadderStep(l.id);
        const i = ladderStepIndex(l, cur);
        const open = !!(VIEW.ladderOpen && VIEW.ladderOpen[l.id]);
        const used = ladderUsedIn(l.id);
        return `
        <div class="panel ladder-screen-card">
          <button class="ladder-screen-head" onclick="toggleLadderOpen('${l.id}')" aria-expanded="${open}">
            <div style="flex:1; min-width:0; text-align:left;">
              <div style="font-weight:700;">${escapeHtml(l.name)}</div>
              <div class="ladder-dim" style="font-size:12px;">Step ${i + 1}/${l.steps.length}: ${escapeHtml(cur.name)}${used.length ? ` &middot; in ${used.length} workout${used.length === 1 ? '' : 's'}` : ''}</div>
            </div>
            <div class="ladder-progress" aria-hidden="true">${l.steps.map((s, k) => `<i class="${k < i ? 'done' : k === i ? 'cur' : ''}"></i>`).join('')}</div>
            <span class="ex-fold-chev">${open ? '&#9652;' : '&#9662;'}</span>
          </button>
          ${open ? `
            ${l.note ? `<div class="ladder-dim" style="font-size:12px; margin:6px 0 8px;">${escapeHtml(l.note)}</div>` : ''}
            ${l.steps.map((s, k) => renderLadderStepRow(l, s, k, cur)).join('')}` : ''}
        </div>`;
      }).join('')}`).join('')}`;
}
