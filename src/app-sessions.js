// ================= SESSIONS: several workouts done as one =================
//
// A Session is a saved, ordered group of workouts -- "Push Day" = Warmup A -> Mobility B ->
// Strength Push -> Zone 2 -- built once in BUILDER > SESSIONS and placed in a rotation like a
// single workout. It is the day-level twin of a superset (exercises grouped inside a workout).
//
// STATE.sessions: [{ id, name, workoutIds: [workoutId, ...], createdAt }]
//   Order is the order you do them in. A workout may sit in several Sessions. Deleting a workout
//   drops it from every Session (deleteWorkout).
//
// ---- How it rides in a plan ----
// A plan entry { kind: 'session', refId: sessionId }. rawPlannedWorkoutsOn() EXPANDS it into one
// ordinary { kind: 'workout' } entry per member, each tagged with `sessionEntryId` + `sessionId`.
// That is deliberate: every reader of a day's workouts -- completion, Home, the Day view, swaps,
// the calendar, the weekly review -- keeps working with no idea Sessions exist, and each member
// still logs to its OWN history (its own session ordinal, its own progression). Only the WORKOUTS
// grid looks at the tag, to draw one tile for the group.
//
// ---- The combined screen ----
// NAV.trainView.mode 'session' lists the members, each a collapsible header. ONE member is open
// at a time: every logging handler reads the open session's cycle from NAV.trainView.cycle, and
// each member has its own cycle, so opening a member is what points those handlers at it. The
// first unfinished member opens by default; finished ones show a check.

function allSessions() { return Array.isArray(STATE.sessions) ? STATE.sessions : (STATE.sessions = []); }
function sessionById(id) { return id ? (allSessions().find(s => s.id === id) || null) : null; }
// Members that still exist, in order.
function sessionMembers(s) { return ((s && s.workoutIds) || []).map(id => getWorkout(id)).filter(Boolean); }

// ---- Plan expansion ----
function expandSessionPlanEntries(entries) {
  const out = [];
  (entries || []).forEach(e => {
    if (!e || e.kind !== 'session') { out.push(e); return; }
    const s = sessionById(e.refId);
    if (!s) return;
    sessionMembers(s).forEach((w, i) => out.push({
      id: e.id + ':' + i, kind: 'workout', refId: w.id, minutes: null,
      sessionId: s.id, sessionEntryId: e.id,
    }));
  });
  return out;
}

// ---- Builder ----
function createSession() {
  const s = { id: uid(), name: 'Session ' + (allSessions().length + 1), workoutIds: [], createdAt: Date.now() };
  allSessions().push(s);
  VIEW.sessionEditId = s.id;
  saveState(); render();
}
function renameSession(id, value) {
  const s = sessionById(id);
  if (!s) return;
  s.name = String(value || '').trim() || s.name;
  saveState(); render();
}
function addSessionMember(id, workoutId) {
  const s = sessionById(id);
  if (!s || !workoutId || !getWorkout(workoutId)) { render(); return; }
  s.workoutIds.push(workoutId);
  saveState(); render();
}
function removeSessionMember(id, idx) {
  const s = sessionById(id);
  if (!s) return;
  s.workoutIds.splice(idx, 1);
  saveState(); render();
}
function moveSessionMember(id, idx, delta) {
  const s = sessionById(id);
  if (!s) return;
  const j = idx + delta;
  if (j < 0 || j >= s.workoutIds.length) return;
  const [m] = s.workoutIds.splice(idx, 1);
  s.workoutIds.splice(j, 0, m);
  saveState(); render();
}
function deleteSession(id) {
  const s = sessionById(id);
  if (!s) return;
  showConfirm(`Delete the session \u201c${s.name}\u201d? Its workouts and their history stay; it comes off any rotation day it's on.`, () => {
    STATE.sessions = allSessions().filter(x => x !== s);
    allExercisePlans().forEach(plan => {
      Object.keys(plan).forEach(d => { if (Array.isArray(plan[d])) plan[d] = plan[d].filter(e => !(e.kind === 'session' && e.refId === id)); });
    });
    if (VIEW.sessionEditId === id) VIEW.sessionEditId = null;
    saveState(); showToast('Session deleted'); render();
  });
}
function toggleSessionEdit(id) { VIEW.sessionEditId = VIEW.sessionEditId === id ? null : id; render(); }

// A <select> of every workout, grouped by type -- the same grouping the rotation planner uses.
function sessionWorkoutOptions() {
  return ['weights', 'cardio', 'mobility', 'warmup'].map(type => {
    const list = workoutsByType(type);
    if (!list.length) return '';
    return `<optgroup label="${WORKOUT_TYPE_LABELS[type]}">${list.map(w => `<option value="${w.id}">${escapeHtml(w.name)}</option>`).join('')}</optgroup>`;
  }).join('');
}
function renderSessionsBuilder() {
  const list = allSessions();
  const cards = list.map(s => {
    const members = (s.workoutIds || []).map(id => getWorkout(id));
    const open = VIEW.sessionEditId === s.id;
    const summary = members.filter(Boolean).map(w => escapeHtml(w.name)).join(' \u2192 ') || 'No workouts yet';
    if (!open) {
      return `<button class="panel session-card" onclick="toggleSessionEdit('${s.id}')">
        <div class="row"><span style="font-weight:700;">${escapeHtml(s.name)}</span>
          <span class="subtle-label" style="margin:0;">${members.filter(Boolean).length} WORKOUT${members.filter(Boolean).length === 1 ? '' : 'S'}</span></div>
        <div class="phase-cal-note" style="margin-top:4px;">${summary}</div>
      </button>`;
    }
    const rows = members.map((w, i) => w ? `
      <div class="session-member-row">
        <span class="session-member-n">${i + 1}</span>
        <span class="session-member-name">${escapeHtml(w.name)} <i>${escapeHtml(WORKOUT_TYPE_LABELS[w.type] || '')}</i></span>
        <button class="icon-btn" ${i === 0 ? 'disabled' : ''} onclick="moveSessionMember('${s.id}',${i},-1)" aria-label="Move ${escapeHtml(w.name)} up">${icon('up')}</button>
        <button class="icon-btn" ${i === members.length - 1 ? 'disabled' : ''} onclick="moveSessionMember('${s.id}',${i},1)" aria-label="Move ${escapeHtml(w.name)} down">${icon('down')}</button>
        <button class="icon-btn" style="color:var(--bad);" onclick="removeSessionMember('${s.id}',${i})" aria-label="Remove ${escapeHtml(w.name)}">${icon('close')}</button>
      </div>` : '').join('');
    return `<div class="panel session-card session-card-open">
      <label class="field"><span class="lbl">Session name</span>
        <input type="text" value="${escapeHtml(s.name)}" onchange="renameSession('${s.id}', this.value)"></label>
      <div class="subtle-label" style="margin:10px 0 6px;">IN ORDER</div>
      <div class="stack">${rows || `<div class="phase-cal-note">Add the workouts you do together, in the order you do them.</div>`}</div>
      <label class="field" style="margin-top:10px;"><span class="lbl">Add a workout</span>
        <select aria-label="Add a workout to ${escapeHtml(s.name)}" onchange="addSessionMember('${s.id}', this.value)">
          <option value="">Choose\u2026</option>${sessionWorkoutOptions()}
        </select></label>
      <div style="display:flex; gap:6px; margin-top:10px;">
        <button class="btn btn-sm" onclick="toggleSessionEdit('${s.id}')">DONE</button>
        <button class="btn btn-sm btn-danger" onclick="deleteSession('${s.id}')">DELETE SESSION</button>
      </div>
    </div>`;
  }).join('');
  return `<div style="margin-top:14px;">
    <div class="phase-cal-note" style="margin-bottom:10px;">A session is workouts you do back to back \u2014 warm-up, mobility, lifting, cardio \u2014 opened together on one screen. Put it on a rotation day like any workout.</div>
    <div class="stack">${cards}</div>
    <button class="btn btn-primary" style="margin-top:12px;" onclick="createSession()">+ NEW SESSION</button>
  </div>`;
}

// ---- Status ----
// Done only when every member is done; partial once any member has something in it.
function sessionDayStatus(members, dateStr) {
  const st = members.map(w => sessionStatus(w, dateStr));
  if (st.length && st.every(x => x === 'done')) return 'done';
  return st.some(x => x !== 'empty') ? 'partial' : 'empty';
}

// ---- The combined screen ----
// The members as that DAY has them: a swap on the date replaces a member there, the same as it
// would a lone workout. `planEntryId` names which placement of the Session (a day could hold two);
// without one, or if the day no longer holds it, the Session's own list.
function sessionScreenMembers(tv) {
  const s = sessionById(tv.sessionId);
  if (!s) return [];
  const fromDay = tv.planEntryId
    ? plannedWorkoutsOn(tv.date).filter(e => e.sessionEntryId === tv.planEntryId).map(e => getWorkout(e.refId)).filter(Boolean)
    : [];
  return fromDay.length ? fromDay : sessionMembers(s);
}
function openSessionLog(sessionId, dateStr, planEntryId) {
  const s = sessionById(sessionId);
  if (!s) return;
  const date = dateStr || todayStr();
  NAV.trainView = { mode: 'session', sessionId, planEntryId: planEntryId || null, date, workoutId: null, cardioId: null, cycle: null, openMemberId: null };
  const first = sessionScreenMembers(NAV.trainView).find(w => sessionStatus(w, date) !== 'done');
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
function toggleSessionMember(workoutId) {
  const tv = NAV.trainView;
  if (tv.mode !== 'session') return;
  if (tv.openMemberId === workoutId) {
    Object.assign(tv, { openMemberId: null, workoutId: null, cardioId: null, cycle: null });
  } else {
    const w = getWorkout(workoutId);
    if (w) pointTrainViewAt(w, tv.date);
  }
  render();
}
// The open member's own log screen, minus its BACK row and title (the session header has both).
function renderSessionMemberBody(w) {
  if (w.type === 'cardio') return renderCardioLog(w.id);
  return w.t1 ? renderWorkoutLog(w.id) : renderRpWorkoutLog(w.id);
}
function sessionMemberIcon(w) {
  return w.type === 'cardio' ? cardioIcon(w) : (w.t1 ? workoutIcon(w) : rpWorkoutIcon(w));
}
function renderSessionLog() {
  const tv = NAV.trainView;
  const s = sessionById(tv.sessionId);
  if (!s) { NAV.trainView = GRID_VIEW(); return renderTrainScreen(); }
  const members = sessionScreenMembers(tv);
  const done = members.filter(w => sessionStatus(w, tv.date) === 'done').length;
  const blocks = members.map((w, i) => {
    const st = sessionStatus(w, tv.date);
    const open = tv.openMemberId === w.id;
    const mark = st === 'done' ? icon('check') : `<span class="session-step-n">${i + 1}</span>`;
    return `<div class="session-member${open ? ' open' : ''} session-member-${st}">
      <button class="session-member-head" aria-expanded="${open}" onclick="toggleSessionMember('${w.id}')">
        <span class="session-step">${mark}</span>
        <span class="session-member-title">${escapeHtml(w.name)}<i>${escapeHtml(WORKOUT_TYPE_LABELS[w.type] || '')}${st === 'partial' ? ' \u00b7 in progress' : st === 'done' ? ' \u00b7 done' : ''}</i></span>
        <span class="session-chev">${open ? '&#9662;' : '&#9656;'}</span>
      </button>
      ${open ? `<div class="session-member-body">${renderSessionMemberBody(w)}</div>` : ''}
    </div>`;
  }).join('');
  return `
    <div class="screen">
      <div class="row" style="margin-bottom:6px;">
        <button class="btn btn-ghost btn-sm" onclick="backToGrid()">&#8249; BACK</button>
      </div>
      <div class="section-title" style="margin-top:6px;">${escapeHtml(s.name)}</div>
      <div class="subtle-label">SESSION \u00b7 ${escapeHtml(tv.date)} \u00b7 ${done} of ${members.length} done</div>
      <div class="stack" style="margin-top:12px;">${blocks || `<div class="empty-state">This session has no workouts yet. Add some under Builder &rarr; Sessions.</div>`}</div>
    </div>`;
}
// Inside the combined screen a member's own screen drops its BACK button and big title.
function inSessionView() { return NAV.trainView && NAV.trainView.mode === 'session'; }
