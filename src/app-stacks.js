// ================= STACKS: several workouts done as one =================
//
// A Stack is a saved, ordered group of workouts -- "Push Day" = Warmup A -> Mobility B ->
// Strength Push -> Zone 2 -- built once in BUILDER > STACKS and placed in a rotation like a
// single workout. It is the day-level twin of a superset (exercises grouped inside a workout).
//
// STATE.stacks: [{ id, name, workoutIds: [workoutId, ...], createdAt }]
//   Order is the order you do them in. A workout may sit in several Stacks. Deleting a workout
//   drops it from every Stack (deleteWorkout).
//
// ---- How it rides in a plan ----
// A plan entry { kind: 'stack', refId: stackId }. rawPlannedWorkoutsOn() EXPANDS it into one
// ordinary { kind: 'workout' } entry per member, each tagged with `stackEntryId` + `stackId`.
// That is deliberate: every reader of a day's workouts -- completion, Home, the Day view, swaps,
// the calendar, the weekly review -- keeps working with no idea Stacks exist, and each member
// still logs to its OWN history (its own session ordinal, its own progression). Only the WORKOUTS
// grid looks at the tag, to draw one tile for the group.
//
// ---- The combined screen ----
// NAV.trainView.mode 'stack' lists the members, each a collapsible header. ONE member is open
// at a time: every logging handler reads the open workout's cycle from NAV.trainView.cycle, and
// each member has its own cycle, so opening a member is what points those handlers at it. The
// first unfinished member opens by default; finished ones show a check.

// The mark that tells a Stack from a workout of the same name, everywhere a Stack is named.
// <option> text can't hold an SVG, so the planner's dropdown uses STACK_GLYPH instead.
const STACK_GLYPH = '\u2630';
function stackMark() { return `<span class="stack-mark" title="Stack" aria-label="Stack" role="img">${icon('stack')}</span>`; }
function allStacks() { return Array.isArray(STATE.stacks) ? STATE.stacks : (STATE.stacks = []); }
function stackById(id) { return id ? (allStacks().find(s => s.id === id) || null) : null; }
// Members that still exist, in order.
function stackMembers(s) { return ((s && s.workoutIds) || []).map(id => getWorkout(id)).filter(Boolean); }

// ---- Plan expansion ----
function expandStackPlanEntries(entries) {
  const out = [];
  (entries || []).forEach(e => {
    if (!e || e.kind !== 'stack') { out.push(e); return; }
    const s = stackById(e.refId);
    if (!s) return;
    stackMembers(s).forEach((w, i) => out.push({
      id: e.id + ':' + i, kind: 'workout', refId: w.id, minutes: null,
      stackId: s.id, stackEntryId: e.id,
    }));
  });
  return out;
}

// A day's planned workouts with each Stack folded back into ONE item, in plan order:
//   { kind: 'workout', workout } | { kind: 'stack', stack, entryId, members: [workout, ...] }
// For the places that list a day for a person to read (Home, the Calendar Day view, Compare
// days). Counting and completion keep reading the flat member list.
function dayWorkoutItems(entries) {
  const out = [], seen = {};
  (entries || []).forEach(e => {
    if (!e || e.kind !== 'workout' || !e.refId) return;
    const w = getWorkout(e.refId);
    if (!w) return;
    if (!e.stackEntryId) { out.push({ kind: 'workout', workout: w }); return; }
    if (seen[e.stackEntryId]) { seen[e.stackEntryId].members.push(w); return; }
    const s = stackById(e.stackId);
    if (!s) { out.push({ kind: 'workout', workout: w }); return; }
    out.push(seen[e.stackEntryId] = { kind: 'stack', stack: s, entryId: e.stackEntryId, members: [w] });
  });
  return out;
}
// From a day card (Home / Day view) straight into the combined Stack screen, the way
// openTodayWorkout() goes straight into a workout's log.
function openTodayStack(stackId, dateStr, entryId) {
  if (!stackById(stackId)) return;
  resetTransientUi();
  NAV.currentTab = 'train';
  NAV.fitnessSubtab = 'workouts';
  openStackLog(stackId, dateStr, entryId);
}

// ---- Builder ----
function createStack() {
  const s = { id: uid(), name: 'Stack ' + (allStacks().length + 1), workoutIds: [], createdAt: Date.now() };
  allStacks().push(s);
  VIEW.stackEditId = s.id;
  saveState(); render();
}
function renameStack(id, value) {
  const s = stackById(id);
  if (!s) return;
  s.name = String(value || '').trim() || s.name;
  saveState(); render();
}
function addStackMember(id, workoutId) {
  const s = stackById(id);
  if (!s || !workoutId || !getWorkout(workoutId)) { render(); return; }
  s.workoutIds.push(workoutId);
  saveState(); render();
}
function removeStackMember(id, idx) {
  const s = stackById(id);
  if (!s) return;
  s.workoutIds.splice(idx, 1);
  saveState(); render();
}
function moveStackMember(id, idx, delta) {
  const s = stackById(id);
  if (!s) return;
  const j = idx + delta;
  if (j < 0 || j >= s.workoutIds.length) return;
  const [m] = s.workoutIds.splice(idx, 1);
  s.workoutIds.splice(j, 0, m);
  saveState(); render();
}
function deleteStack(id) {
  const s = stackById(id);
  if (!s) return;
  showConfirm(`Delete the stack \u201c${s.name}\u201d? Its workouts and their history stay; it comes off any rotation day it's on.`, () => {
    STATE.stacks = allStacks().filter(x => x !== s);
    allExercisePlans().forEach(plan => {
      Object.keys(plan).forEach(d => { if (Array.isArray(plan[d])) plan[d] = plan[d].filter(e => !(e.kind === 'stack' && e.refId === id)); });
    });
    if (VIEW.stackEditId === id) VIEW.stackEditId = null;
    saveState(); showToast('Stack deleted'); render();
  });
}
function toggleStackEdit(id) { VIEW.stackEditId = VIEW.stackEditId === id ? null : id; render(); }

// A <select> of every workout, grouped by type -- the same grouping the rotation planner uses.
function stackWorkoutOptions() {
  return ['weights', 'cardio', 'mobility', 'warmup'].map(type => {
    const list = workoutsByType(type);
    if (!list.length) return '';
    return `<optgroup label="${WORKOUT_TYPE_LABELS[type]}">${list.map(w => `<option value="${w.id}">${escapeHtml(w.name)}</option>`).join('')}</optgroup>`;
  }).join('');
}
function renderStacksBuilder() {
  const list = allStacks();
  const cards = list.map(s => {
    const members = (s.workoutIds || []).map(id => getWorkout(id));
    const open = VIEW.stackEditId === s.id;
    const summary = members.filter(Boolean).map(w => escapeHtml(w.name)).join(' \u2192 ') || 'No workouts yet';
    if (!open) {
      return `<button class="panel stack-card" onclick="toggleStackEdit('${s.id}')">
        <div class="row"><span style="font-weight:700;">${stackMark()} ${escapeHtml(s.name)}</span>
          <span class="subtle-label" style="margin:0;">${members.filter(Boolean).length} WORKOUT${members.filter(Boolean).length === 1 ? '' : 'S'}</span></div>
        <div class="phase-cal-note" style="margin-top:4px;">${summary}</div>
      </button>`;
    }
    const rows = members.map((w, i) => w ? `
      <div class="stack-member-row">
        <span class="stack-member-n">${i + 1}</span>
        <span class="stack-member-name">${escapeHtml(w.name)} <i>${escapeHtml(WORKOUT_TYPE_LABELS[w.type] || '')}</i></span>
        <button class="icon-btn" ${i === 0 ? 'disabled' : ''} onclick="moveStackMember('${s.id}',${i},-1)" aria-label="Move ${escapeHtml(w.name)} up">${icon('up')}</button>
        <button class="icon-btn" ${i === members.length - 1 ? 'disabled' : ''} onclick="moveStackMember('${s.id}',${i},1)" aria-label="Move ${escapeHtml(w.name)} down">${icon('down')}</button>
        <button class="icon-btn" style="color:var(--bad);" onclick="removeStackMember('${s.id}',${i})" aria-label="Remove ${escapeHtml(w.name)}">${icon('close')}</button>
      </div>` : '').join('');
    return `<div class="panel stack-card stack-card-open">
      <label class="field"><span class="lbl">Stack name</span>
        <input type="text" value="${escapeHtml(s.name)}" onchange="renameStack('${s.id}', this.value)"></label>
      <div class="subtle-label" style="margin:10px 0 6px;">IN ORDER</div>
      <div class="stack">${rows || `<div class="phase-cal-note">Add the workouts you do together, in the order you do them.</div>`}</div>
      <label class="field" style="margin-top:10px;"><span class="lbl">Add a workout</span>
        <select aria-label="Add a workout to ${escapeHtml(s.name)}" onchange="addStackMember('${s.id}', this.value)">
          <option value="">Choose\u2026</option>${stackWorkoutOptions()}
        </select></label>
      <div style="display:flex; gap:6px; margin-top:10px;">
        <button class="btn btn-sm" onclick="toggleStackEdit('${s.id}')">DONE</button>
        <button class="btn btn-sm btn-danger" onclick="deleteStack('${s.id}')">DELETE STACK</button>
      </div>
    </div>`;
  }).join('');
  return `<div style="margin-top:14px;">
    <div class="phase-cal-note" style="margin-bottom:10px;">A stack is workouts you do back to back \u2014 warm-up, mobility, lifting, cardio \u2014 opened together on one screen. Put it on a rotation day like any workout.</div>
    <div class="stack">${cards}</div>
    <button class="btn btn-primary" style="margin-top:12px;" onclick="createStack()">+ NEW STACK</button>
  </div>`;
}

// ---- Status ----
// Done only when every member is done; partial once any member has something in it.
function stackDayStatus(members, dateStr) {
  const st = members.map(w => sessionStatus(w, dateStr));
  if (st.length && st.every(x => x === 'done')) return 'done';
  return st.some(x => x !== 'empty') ? 'partial' : 'empty';
}

// ---- The combined screen ----
// The members as that DAY has them: a swap on the date replaces a member there, the same as it
// would a lone workout. `planEntryId` names which placement of the Stack (a day could hold two);
// without one, or if the day no longer holds it, the Stack's own list.
function stackScreenMembers(tv) {
  const s = stackById(tv.stackId);
  if (!s) return [];
  const fromDay = tv.planEntryId
    ? plannedWorkoutsOn(tv.date).filter(e => e.stackEntryId === tv.planEntryId).map(e => getWorkout(e.refId)).filter(Boolean)
    : [];
  return fromDay.length ? fromDay : stackMembers(s);
}
function openStackLog(stackId, dateStr, planEntryId) {
  const s = stackById(stackId);
  if (!s) return;
  const date = dateStr || todayStr();
  NAV.trainView = { mode: 'stack', stackId, planEntryId: planEntryId || null, date, workoutId: null, cardioId: null, cycle: null, openMemberId: null };
  const first = stackScreenMembers(NAV.trainView).find(w => sessionStatus(w, date) !== 'done');
  if (first) pointTrainViewAt(first, date);
  render();
  window.scrollTo(0, 0);
}
// Aims the logging handlers at one member: its cycle on this date, its log created and dated --
// the same thing openSession() does for a single workout.
function pointTrainViewAt(w, date) {
  const cycle = sessionCycleFor(w.id, date);
  const isCardio = w.type === 'cardio';
  const log = isCardio ? getCardioLog(cycle, w.id) : getLog(cycle, w.id);
  if (!log.date) { log.date = date; saveState(); }
  Object.assign(NAV.trainView, {
    openMemberId: w.id, cycle,
    workoutId: isCardio ? null : w.id, cardioId: isCardio ? w.id : null,
  });
}
function toggleStackMember(workoutId) {
  const tv = NAV.trainView;
  if (tv.mode !== 'stack') return;
  if (tv.openMemberId === workoutId) {
    Object.assign(tv, { openMemberId: null, workoutId: null, cardioId: null, cycle: null });
  } else {
    const w = getWorkout(workoutId);
    if (w) pointTrainViewAt(w, tv.date);
  }
  render();
}
// The open member's own log screen, minus its BACK row and title (the stack header has both).
function renderStackMemberBody(w) {
  if (w.type === 'cardio') return renderCardioLog(w.id);
  return w.t1 ? renderWorkoutLog(w.id) : renderRpWorkoutLog(w.id);
}
function stackMemberIcon(w) {
  return w.type === 'cardio' ? cardioIcon(w) : (w.t1 ? workoutIcon(w) : rpWorkoutIcon(w));
}
function renderStackLog() {
  const tv = NAV.trainView;
  const s = stackById(tv.stackId);
  if (!s) { NAV.trainView = GRID_VIEW(); return renderTrainScreen(); }
  const members = stackScreenMembers(tv);
  const done = members.filter(w => sessionStatus(w, tv.date) === 'done').length;
  const blocks = members.map((w, i) => {
    const st = sessionStatus(w, tv.date);
    const open = tv.openMemberId === w.id;
    const mark = st === 'done' ? icon('check') : `<span class="stack-step-n">${i + 1}</span>`;
    return `<div class="stack-member${open ? ' open' : ''} stack-member-${st}">
      <button class="stack-member-head" aria-expanded="${open}" onclick="toggleStackMember('${w.id}')">
        <span class="stack-step">${mark}</span>
        <span class="stack-member-title">${escapeHtml(w.name)}<i>${escapeHtml(WORKOUT_TYPE_LABELS[w.type] || '')}${st === 'partial' ? ' \u00b7 in progress' : st === 'done' ? ' \u00b7 done' : ''}</i></span>
        <span class="stack-chev">${open ? '&#9662;' : '&#9656;'}</span>
      </button>
      ${open ? `<div class="stack-member-body">${renderStackMemberBody(w)}</div>` : ''}
    </div>`;
  }).join('');
  return `
    <div class="screen">
      <div class="row" style="margin-bottom:6px;">
        <button class="btn btn-ghost btn-sm" onclick="backToGrid()">&#8249; BACK</button>
      </div>
      <div class="section-title" style="margin-top:6px;">${stackMark()} ${escapeHtml(s.name)}</div>
      <div class="subtle-label">STACK \u00b7 ${escapeHtml(tv.date)} \u00b7 ${done} of ${members.length} done</div>
      <div class="stack" style="margin-top:12px;">${blocks || `<div class="empty-state">This stack has no workouts yet. Add some under Builder &rarr; Stacks.</div>`}</div>
    </div>`;
}
// Inside the combined screen a member's own screen drops its BACK button and big title.
function inStackView() { return NAV.trainView && NAV.trainView.mode === 'stack'; }
