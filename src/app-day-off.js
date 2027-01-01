// app-day-off.js -- Phases & Blocks stage 5: OFF days and one-off workout SWAPS.
//
// OFF DAYS are the calendar's existing "Mark this day different -> Day off" (STATE.life.scheduleExceptions
// with scheduleId null) -- one mark, so the schedule, workouts, meals and calories can never disagree
// about whether you're off. Stage 5 adds a REASON to it:
//   holiday / travel / sick  -> calories at maintenance, planned workouts and meals skipped
//   custom                   -> you pick: calories (maintenance / the block's plan / a number) and
//                               workouts (skip / keep)
// An exception with no reason (made before stage 5, or from the calendar without one) behaves like
// a preset. A "use another schedule" exception is a differently-shaped day, not an OFF day, and
// changes nothing here. A rest day is SKIPPED: the rotation keeps its dates, it does not shift.
//
// SWAPS replace one planned workout on one date with another -- from the rotation or anything in
// the app. STATE.workoutSwaps: [{ id, date, fromId, toId }]. plannedWorkoutsOn() applies them, so
// the Daily grid, the Home day view and the review all see the same day.

const DAY_OFF_REASONS = [
  { key: 'holiday', label: 'Holiday' },
  { key: 'travel',  label: 'Travel' },
  { key: 'sick',    label: 'Sick' },
  { key: 'custom',  label: 'Custom' },
];

// ---------------- Reading ----------------
// The OFF day covering a date, with what it does resolved: { ex, reason, label, calories, training }
// calories: 'maintenance' | 'plan' | number ; training: 'skip' | 'keep'. Null when not off.
function dayOffFor(dateStr) {
  const ex = (STATE.life && STATE.life.scheduleExceptions || [])
    .find(e => !e.scheduleId && dateStr >= e.startDate && dateStr <= e.endDate);
  if (!ex) return null;
  const custom = ex.reason === 'custom';
  const r = DAY_OFF_REASONS.find(x => x.key === ex.reason);
  return {
    ex,
    reason: ex.reason || null,
    label: ex.label || (r ? r.label : 'Day off'),
    calories: custom ? (ex.calories == null ? 'maintenance' : ex.calories) : 'maintenance',
    training: custom ? (ex.training || 'skip') : 'skip',
  };
}
function dayOffSkipsWorkouts(dateStr) { const o = dayOffFor(dateStr); return !!(o && o.training === 'skip'); }

// What the OFF day says about calories, or null to let the blocks decide.
function dayOffCalories(dateStr) {
  const o = dayOffFor(dateStr);
  if (!o || o.calories === 'plan') return null;
  if (typeof o.calories === 'number' && o.calories > 0) return { calories: Math.round(o.calories), source: 'dayoff', label: o.label, entry: null };
  const m = maintenanceKcal();
  return m ? { calories: m.kcal, source: 'dayoff', label: o.label + ' · maintenance', entry: null } : null;
}

function swapsOn(dateStr) { return (STATE.workoutSwaps || []).filter(s => s.date === dateStr); }
function swapFor(dateStr, fromId) { return swapsOn(dateStr).find(s => s.fromId === fromId) || null; }
// The plan's entries for a day with swaps applied (refId replaced, swappedFrom kept for the UI).
function applySwaps(dateStr, entries) {
  const sw = swapsOn(dateStr);
  if (!sw.length) return entries;
  return entries.map(e => {
    const s = e.kind === 'workout' && sw.find(x => x.fromId === e.refId);
    return s ? Object.assign({}, e, { refId: s.toId, swappedFrom: s.fromId }) : e;
  });
}

// ---------------- Writing ----------------
function markDaysOff(start, end, reason, opts) {
  const s = start <= end ? start : end;
  const e = start <= end ? end : start;
  const o = opts || {};
  const ex = {
    id: uid(), startDate: s, endDate: e, scheduleId: null, skipAnchors: !!o.skipAnchors,
    label: (o.label || '').trim(), reason: DAY_OFF_REASONS.some(r => r.key === reason) ? reason : 'holiday',
    createdAt: Date.now(),
  };
  if (ex.reason === 'custom') {
    ex.calories = o.calories === 'plan' ? 'plan' : (Number(o.calories) > 0 ? Math.round(Number(o.calories)) : 'maintenance');
    ex.training = o.training === 'keep' ? 'keep' : 'skip';
  }
  STATE.life.scheduleExceptions.push(ex);
  saveState(); render();
  return ex;
}
function swapWorkout(dateStr, fromId, toId) {
  STATE.workoutSwaps = (STATE.workoutSwaps || []).filter(s => !(s.date === dateStr && s.fromId === fromId));
  if (toId && toId !== fromId && getWorkout(toId)) STATE.workoutSwaps.push({ id: uid(), date: dateStr, fromId, toId });
  saveState(); render();
}
function undoSwap(dateStr, fromId) { swapWorkout(dateStr, fromId, null); }

// ---------------- The Daily screen's day sheet (⋯) ----------------
function openDaySheet(dateStr) { UI.daySheet = dateStr; UI.daySheetForm = null; UI.daySheetSwap = null; render(); }
function closeDaySheet() { UI.daySheet = null; UI.daySheetForm = null; UI.daySheetSwap = null; render(); }
function openDayOffForm() { UI.daySheetForm = { reason: 'holiday', end: UI.daySheet, calories: 'maintenance', training: 'skip' }; render(); }
function setDayOffForm(field, value) { if (UI.daySheetForm) { UI.daySheetForm[field] = value; render(); } }
function saveDayOffForm() {
  const f = UI.daySheetForm, d = UI.daySheet;
  if (!f || !d) return;
  const end = inputVal('dayOffEnd') || f.end || d;
  const kcal = inputVal('dayOffKcal');
  markDaysOff(d, end, f.reason, {
    label: inputVal('dayOffNote'),
    calories: f.calories === 'number' ? kcal : f.calories,
    training: f.training,
  });
  UI.daySheetForm = null;
  showToast(d === end ? 'Day marked off' : 'Days marked off');
}
function openSwapPicker(fromId) { UI.daySheetSwap = fromId; render(); }
function chooseSwap(toId) {
  const d = UI.daySheet, from = UI.daySheetSwap;
  if (!d || !from) return;
  UI.daySheetSwap = null;
  swapWorkout(d, from, toId);
}

function renderDaySheet() {
  const d = UI.daySheet;
  if (!d) return '';
  const off = dayOffFor(d);
  const raw = rawPlannedWorkoutsOn(d).filter(e => e.kind === 'workout' && e.refId);
  const dt = new Date(d + 'T12:00:00');
  const title = `${MEAL_PLAN_DAY_LABELS[dt.getDay()]} ${fmtGoalDate(d)}`;
  let body;
  if (UI.daySheetSwap) body = renderSwapPicker(d, UI.daySheetSwap);
  else if (UI.daySheetForm) body = renderDayOffForm(d);
  else body = `
    ${off ? `<div class="dayoff-card">
        <div class="dayoff-head">OFF · ${escapeHtml(off.label)}</div>
        <div class="phase-cal-note">${dayOffEffectText(off)} · ${fmtExceptionRange(off.ex)}</div>
        <button class="btn btn-sm" onclick="deleteScheduleException('${off.ex.id}')">REMOVE</button>
      </div>`
      : `<button class="btn btn-block" onclick="openDayOffForm()">MARK OFF…</button>
         <div class="phase-cal-note">Holiday, travel, sick or custom — one day or a range.</div>`}
    <div class="subtle-label" style="margin:16px 0 6px;">WORKOUTS THIS DAY</div>
    ${raw.length ? raw.map(e => {
      const sw = swapFor(d, e.refId);
      const from = getWorkout(e.refId), to = sw ? getWorkout(sw.toId) : null;
      if (!from) return '';
      return `<div class="swap-row">
        <div class="swap-name">${to ? `<s>${escapeHtml(from.name)}</s> → <b>${escapeHtml(to.name)}</b>` : escapeHtml(from.name)}</div>
        ${to ? `<button class="btn btn-sm btn-ghost" onclick="undoSwap('${d}','${from.id}')">UNDO</button>` : ''}
        <button class="btn btn-sm" onclick="openSwapPicker('${from.id}')">SWAP</button>
      </div>`;
    }).join('') : '<div class="phase-cal-note">Nothing planned this day.</div>'}`;
  return `
    <div class="modal-overlay phase-modal" onclick="if(event.target===this) closeDaySheet()">
      <div class="phase-modal-box day-sheet" role="dialog" aria-label="Day options">
        <div class="phase-modal-head">
          <div class="phase-label" style="border:0;">${escapeHtml(title)}</div>
          <button class="icon-btn" onclick="closeDaySheet()" title="Close" aria-label="Close">${icon('close')}</button>
        </div>
        <div class="phase-modal-body">${body}</div>
      </div>
    </div>`;
}
function dayOffEffectText(o) {
  const kcal = o.calories === 'plan' ? 'calories as planned' : typeof o.calories === 'number' ? `${o.calories} cal` : 'maintenance calories';
  return `${kcal} · ${o.training === 'keep' ? 'workouts kept' : 'workouts and planned meals skipped'}`;
}
function renderDayOffForm(d) {
  const f = UI.daySheetForm;
  const custom = f.reason === 'custom';
  return `
    <div class="subtle-label" style="margin-bottom:8px;">MARK OFF</div>
    <div class="dayoff-reasons">${DAY_OFF_REASONS.map(r => `<button class="btn btn-sm${f.reason === r.key ? ' btn-primary' : ''}" onclick="setDayOffForm('reason','${r.key}')">${r.label.toUpperCase()}</button>`).join('')}</div>
    <div class="field-row" style="margin-top:10px;">
      <label class="field"><span class="lbl">From</span><input type="date" value="${d}" disabled></label>
      <label class="field"><span class="lbl">To</span><input type="date" id="dayOffEnd" value="${f.end || d}" min="${d}" onchange="UI.daySheetForm.end=this.value"></label>
    </div>
    ${custom ? `
    <div class="field-row">
      <label class="field"><span class="lbl">Calories</span>
        <select onchange="setDayOffForm('calories', this.value)">
          <option value="maintenance"${f.calories === 'maintenance' ? ' selected' : ''}>Maintenance</option>
          <option value="plan"${f.calories === 'plan' ? ' selected' : ''}>As planned</option>
          <option value="number"${f.calories === 'number' ? ' selected' : ''}>A number</option>
        </select></label>
      <label class="field"><span class="lbl">Workouts</span>
        <select onchange="setDayOffForm('training', this.value)">
          <option value="skip"${f.training === 'skip' ? ' selected' : ''}>Skip</option>
          <option value="keep"${f.training === 'keep' ? ' selected' : ''}>Keep</option>
        </select></label>
    </div>
    ${f.calories === 'number' ? `<label class="field"><span class="lbl">Calories/day</span><input type="number" id="dayOffKcal" step="10" min="0" inputmode="numeric"></label>` : ''}`
    : `<div class="phase-cal-note">Maintenance calories; planned workouts and meals skipped (the rotation keeps its dates).</div>`}
    <label class="field"><span class="lbl">Note (optional)</span><input type="text" id="dayOffNote" placeholder="e.g. Mexico trip"></label>
    <div style="display:flex; gap:6px;">
      <button class="btn btn-ghost" onclick="UI.daySheetForm=null; render();">CANCEL</button>
      <button class="btn btn-primary" style="flex:1;" onclick="saveDayOffForm()">SAVE</button>
    </div>`;
}
function renderSwapPicker(d, fromId) {
  const eff = exercisePlanInEffect(d);
  const inRotation = new Set();
  if (eff.plan) Object.values(eff.plan).forEach(slot => (slot || []).forEach(e => { if (e.kind === 'workout' && e.refId && e.refId !== fromId) inRotation.add(e.refId); }));
  liveRuns(d).forEach(r => runWorkoutIds(r).forEach(id => { if (id !== fromId) inRotation.add(id); }));
  const all = (STATE.workouts || []).filter(w => w.id !== fromId);
  const rot = all.filter(w => inRotation.has(w.id));
  const rest = all.filter(w => !inRotation.has(w.id));
  const btn = (w) => `<button class="btn btn-sm swap-pick" onclick="chooseSwap('${w.id}')">${escapeHtml(w.name)}</button>`;
  const from = getWorkout(fromId);
  return `
    <div class="subtle-label" style="margin-bottom:6px;">SWAP ${escapeHtml(from ? from.name : '')} FOR…</div>
    ${rot.length ? `<div class="phase-cal-note">From this rotation</div><div class="swap-list">${rot.map(btn).join('')}</div>` : ''}
    ${rest.length ? `<div class="phase-cal-note" style="margin-top:10px;">Any workout</div><div class="swap-list">${rest.map(btn).join('')}</div>` : ''}
    <button class="btn btn-ghost btn-sm" style="margin-top:12px;" onclick="UI.daySheetSwap=null; render();">BACK</button>`;
}
