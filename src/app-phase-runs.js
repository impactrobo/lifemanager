// ================= PROGRAMS IN A PHASE (Phases screen) =================
//
// A phase shows every program run that falls inside it and can add one with the same START form Builder uses. The run is
// still an ordinary run (app-program-runs.js). run.phaseId says which phase it started in, so it moves when that phase's
// start moves, and a run that hasn't started goes when the phase is ended or deleted. A run already going carries on.

// The phase a date falls in, or null between phases.
function phaseForRun(dateStr) {
  const p = programForDate(dateStr), end = p && programEndDate(p);
  return p && (!end || dateStr <= end) ? p : null;
}
function phaseRuns(phase) {
  if (!phase || !allProgramRuns().length) return [];
  const end = programEndDate(phase) || WP_NO_END, t = runTimeline();
  return allProgramRuns().map(run => ({ run, program: workoutProgramById(run.programId), end: t.byRun.get(run.id).end }))
    .filter(x => x.program && x.run.startDate <= end && x.end >= phase.startDate)
    .sort((a, b) => a.run.startDate.localeCompare(b.run.startDate));
}
function shiftRunsOfPhase(phaseId, delta) {
  const today = todayStr(), move = d => { const x = shiftDate(d, delta); return x < today ? today : x; };
  allProgramRuns().filter(r => r.phaseId === phaseId && !r.endedOn).forEach(r => {
    r.startDate = move(r.startDate);
    (r.orders || []).forEach(o => { o.from = move(o.from); });
  });
}
function waitingRunsOfPhase(phaseId) { return allProgramRuns().filter(r => r.phaseId === phaseId && r.startDate > todayStr()); }
function dropWaitingRuns(phaseId) { const gone = waitingRunsOfPhase(phaseId); if (gone.length) STATE.programRuns = allProgramRuns().filter(r => !gone.includes(r)); }
function waitingRunsNote(phaseId) {
  const n = waitingRunsOfPhase(phaseId).length;
  return n ? ` ${n} program${n === 1 ? ' that hasn\u2019t' : 's that haven\u2019t'} started yet will be cancelled.` : '';
}

// ---------------- Adding one ----------------
function openPhaseAddRun(phaseId) { VIEW.runForm = null; UI.phaseAddRun = phaseId; render(); }
function closePhaseAddRun() { VIEW.runForm = null; UI.phaseAddRun = null; render(); }
// Starts with the phase, or today once it's under way. A second lifting program queues up behind the first.
function pickPhaseProgram(programId) {
  const phase = programById(UI.phaseAddRun), p = workoutProgramById(programId);
  if (!phase || !p) return;
  openRunForm(programId);
  const f = VIEW.runForm;
  if (!f) return;   // empty, or already running: openRunForm said so
  const end = programEndDate(phase), today = todayStr();
  let start = phase.startDate > today ? phase.startDate : today;
  if (wpLifts(p)) {
    const last = phaseRuns(phase).filter(x => wpLifts(x.program) && x.end !== WP_NO_END).map(x => x.end).sort().pop();
    if (last && last >= start && (!end || last < end)) start = shiftDate(last, 1);
  }
  f.startDate = start;
  if (!f.weeks && end) f.weeks = Math.max(1, Math.ceil((daysBetween(start, end) + 1) / 7));
  runFormPhaseFields(f);
  // Picked as this phase's training: it stands in for lifting already planned there, unless you untick it.
  if (f.hasPhase && wpLifts(p)) f.replacesPhase = true;
  render();
}
function renderRunPhaseNote(f) {
  const phase = phaseForRun(f.startDate), end = phase && programEndDate(phase);
  if (!end || !f.weeks) return '';
  const over = Math.ceil(daysBetween(end, shiftDate(f.startDate, f.weeks * 7 - 1)) / 7);
  return over > 0 ? `<div class="phase-cal-note" style="margin:6px 0;">Ends ${over} week${over === 1 ? '' : 's'} after ${escapeHtml(phase.name || 'this Phase')} does.</div>` : '';
}
function renderPhaseAddRun() {
  const phase = programById(UI.phaseAddRun);
  if (!phase) return '';
  const close = 'closePhaseAddRun()', f = VIEW.runForm, chosen = f && workoutProgramById(f.programId);
  if (chosen) return weekSheet(escapeHtml(chosen.name), 'Start a program', close, renderRunForm(chosen));
  const list = allWorkoutPrograms().filter(p => p.days.some(d => d.length)), today = todayStr();
  const busy = p => { const r = latestRun(p.id); return !!r && runEnd(r) >= today; };
  return weekSheet(`Add a program to ${escapeHtml(phase.name || 'this Phase')}`, 'Add a program', close, `<div class="stack">${list.map(p =>
    `<button class="panel builder-row" ${busy(p) ? 'disabled' : ''} onclick="pickPhaseProgram('${p.id}')"><b>${escapeHtml(p.name)}</b><span>${busy(p) ? wpRunNote(p) : escapeHtml(kindText(programKind(p)))}</span></button>`).join('')}</div>
    ${list.length ? '' : '<div class="phase-cal-note">You have no programs yet.</div>'}
    <button class="btn btn-sm btn-block" style="margin-top:12px;" onclick="UI.phaseAddRun=null; openWorkoutProgram(null); openBuilderNew();">+ MAKE A NEW PROGRAM IN BUILDER</button>`);
}

// ---------------- On the phase ----------------
function renderPhasePrograms(phase) {
  const runs = phaseRuns(phase), today = todayStr(), phaseEnd = programEndDate(phase);
  const row = ({ run, program, end }) => {
    const state = end < today ? 'past' : run.startDate > today ? 'future' : 'current';
    const rest = state === 'current' ? runWeekText(run, today) : '', rp = program.rp && run.rp ? `: ${rpBlockName(program, rpBlockKey(run))}` : '';
    return `<button class="panel builder-row phase-run" onclick="openWorkoutProgram('${program.id}')"><b>${escapeHtml(program.name + rp)}<em>${fmtGoalDate(run.startDate)} \u2013 ${end === WP_NO_END ? 'ongoing' : fmtGoalDate(end)}${rest ? ' \u00b7 ' + rest : ''}${phaseEnd && end !== WP_NO_END && end > phaseEnd ? ' \u00b7 runs past this Phase' : ''}</em></b>${blockStateChip(state)}</button>`;
  };
  return `<div class="row" style="margin:20px 0 8px;"><div class="subtle-label" style="margin-bottom:0;">PROGRAMS</div>
      ${phaseEnd && phaseEnd < today ? '' : `<button class="btn btn-sm" onclick="openPhaseAddRun('${phase.id}')">+ PROGRAM</button>`}</div>
    ${runs.length ? `<div class="stack">${runs.map(row).join('')}</div>` : '<div class="track-empty">None yet. Add one from Builder, or plan your own workouts in a training block below.</div>'}`;
}
function renderPhaseBarRuns(phase, span) {
  const pct = d => Math.max(0, Math.min(100, d / span * 100));
  return phaseRuns(phase).map(({ run, program, end }) => {
    const from = Math.max(0, daysBetween(phase.startDate, run.startDate)), open = end === WP_NO_END, to = open ? span : daysBetween(phase.startDate, end) + 1;
    return `<div class="pbar-row pbar-row-program"><div class="pbar-seg pbar-program${open ? ' pbar-open' : ''}" style="left:${pct(from)}%; width:${pct(to) - pct(from)}%;" title="${escapeHtml(program.name)}"><span>${escapeHtml(program.name)}</span></div></div>`;
  }).join('');
}
