// app-phase-screen.js -- the Phases tab on Phases & Blocks (docs/PHASE_BLOCKS_SPEC.md, stage 3a).
//
// CURRENT shows the active Phase: its name and start, where the plan lands, then two TRACKS --
// nutrition and training -- each a row of block cards. Tap a card to edit that block; EDIT PLAN /
// EDIT MEALS open the existing planners on that block. PAST lists Phases that have ended (3c adds
// their start -> end summaries). The guided NEW PHASE flow is stage 3b.
//
// Everything reads through the program model (app-programs.js) and the compatibility lookups in
// app-phases.js, so a block is edited in place: the planners resolve the block's own plan object via
// exercisePlanInEffect() / mealPlanInEffect() and write straight into it.

const PHASES_SUBTABS = [['current', 'CURRENT'], ['past', 'PAST']];
// Keys that ride in on saved nav snapshots from the old screen.
const PHASES_SUBTAB_ALIAS = { goal: 'current', compose: 'current', workouts: 'current', meals: 'current', archived: 'past' };
function setPhasesSubtab(t) { NAV.phasesSubtab = PHASES_SUBTAB_ALIAS[t] || t; render(); }

// ---------------- Lookups ----------------
// Any block in any program, by id: { program, track, block, index } or null.
function programBlockById(id) {
  for (const program of (STATE.programs || [])) {
    for (const track of ['nutrition', 'training']) {
      const blocks = (program[track] && program[track].blocks) || [];
      const index = blocks.findIndex(b => b.id === id);
      if (index >= 0) return { program, track, block: blocks[index], index };
    }
  }
  return null;
}
// The old name, still used by the weight-goal and calorie setters (app-weight-plan.js / app-phases.js).
function anyPhaseById(id) { const r = programBlockById(id); return r ? r.block : null; }
// A block's dated entry (startDate, endDate, state...) in the active Phase, in the old entry shape.
function blockEntry(id) {
  const r = programBlockById(id);
  if (!r) return null;
  const tl = r.track === 'nutrition' ? phaseTimeline() : trainingTimeline();
  return tl.find(e => e.block.id === id) || null;
}
function programTrackEnd(program, track) {
  const tl = programTrackTimeline(program, track);
  if (!tl.length) return null;
  const last = tl[tl.length - 1];
  return last.perpetual ? null : last.endDate;
}
// The day the Phase is over: the later of its two tracks (an open-ended track never ends).
function programEndDate(program) {
  const a = programTrackEnd(program, 'nutrition');
  const b = programTrackEnd(program, 'training');
  const hasN = program.nutrition.blocks.length, hasT = program.training.blocks.length;
  if ((hasN && a == null) || (hasT && b == null)) return null;
  return [a, b].filter(Boolean).sort().pop() || null;
}

// ---------------- OUT OF PHASE ----------------
// Past the end of the active Phase with nothing after it: calories hold at maintenance (no nutrition
// block covers today, so calorieTargetForDate() falls to TDEE) and the last training plan carries on.
// Shown on the Phases screen and the workout screen until dismissed for a week.
const OUT_OF_PHASE_DISMISS_DAYS = 7;
function outOfPhaseState() {
  const p = activeProgram();
  const today = todayStr();
  if (!p) return { out: true, endedOn: null };
  const end = programEndDate(p);
  if (!end || today <= end) return null;
  return { out: true, endedOn: end, program: p };
}
function dismissOutOfPhase() {
  STATE.settings.outOfPhaseUntil = shiftDate(todayStr(), OUT_OF_PHASE_DISMISS_DAYS);
  saveState(); render();
}
// Adds weeks to the last block of each finite track so the Phase reaches today + n weeks.
function extendActivePhase(weeks) {
  const p = activeProgram();
  if (!p) return;
  const target = shiftDate(todayStr(), (weeks || 4) * 7);
  ['nutrition', 'training'].forEach(track => {
    const tl = programTrackTimeline(p, track);
    if (!tl.length) return;
    const last = tl[tl.length - 1];
    if (last.perpetual) return;
    const need = Math.ceil((daysBetween(last.startDate, target) + 1) / 7);
    if (need > last.block.weeks) last.block.weeks = Math.min(PHASE_MAX_WEEKS * 2, need);
  });
  delete STATE.settings.outOfPhaseUntil;
  saveState(); render();
  showToast('Phase extended to ' + fmtGoalDate(programEndDate(p) || target));
}
function renderOutOfPhaseBanner(where) {
  const s = outOfPhaseState();
  if (!s) return '';
  const until = STATE.settings && STATE.settings.outOfPhaseUntil;
  if (until && todayStr() < until) return '';
  return `
    <div class="panel out-of-phase" role="status">
      <div class="out-of-phase-head">OUT OF PHASE</div>
      <div class="out-of-phase-body">${s.endedOn
        ? `Your Phase ended ${fmtGoalDate(s.endedOn)}. Calories are holding at maintenance and your last training plan carries on until you plan what's next.`
        : 'No Phase is running. Calories hold at maintenance until you plan one.'}</div>
      <div class="out-of-phase-actions">
        ${where !== 'phases' ? `<button class="btn btn-sm btn-primary" onclick="goToPhases()">PLAN NEXT PHASE</button>` : ''}
        ${s.endedOn ? `<button class="btn btn-sm" onclick="extendActivePhase(4)">EXTEND 4 WEEKS</button>` : ''}
        <button class="btn btn-sm btn-ghost" onclick="dismissOutOfPhase()">DISMISS FOR A WEEK</button>
      </div>
    </div>`;
}
function goToPhases() { NAV.currentTab = 'train'; NAV.fitnessSubtab = 'phases'; NAV.phasesSubtab = 'current'; render(); }

// ---------------- Mutations ----------------
function renameActivePhase(value) {
  const p = activeProgram();
  if (!p) return;
  p.name = String(value || '').trim() || 'My plan';
  saveState(); render();
}
// The shortest a block may be: a current block can't end before today, and a past block can't change.
function blockMinWeeks(entry) {
  if (!entry || entry.state !== 'current') return 1;
  return Math.max(1, Math.ceil((daysBetween(entry.startDate, todayStr()) + 1) / 7));
}
function updateBlockLabel(id, value) {
  const b = anyPhaseById(id);
  if (!b) return;
  b.label = String(value || '').trim() || b.label;
  saveState(); render();
}
// '' / 'open' makes the LAST block open-ended; anything else is a length in weeks.
function updateBlockWeeks(id, value) {
  const r = programBlockById(id);
  const e = blockEntry(id);
  if (!r || (e && e.state === 'past')) return;
  const blocks = r.program[r.track].blocks;
  if (value === 'open' || value === '') {
    if (r.index !== blocks.length - 1) { showToast('Only the last block can run open-ended'); render(); return; }
    r.block.weeks = null;
  } else {
    const n = Math.round(Number(value));
    if (!(n >= 1)) { render(); return; }
    const min = blockMinWeeks(e);
    if (n < min) showToast(`It's already in week ${min}`);
    r.block.weeks = Math.min(PHASE_MAX_WEEKS, Math.max(min, n));
  }
  saveState(); render();
}
function stepBlockWeeks(id, delta) {
  const b = anyPhaseById(id);
  if (!b) return;
  updateBlockWeeks(id, String((b.weeks == null ? PHASE_DEFAULT_WEEKS : b.weeks) + delta));
}
function setTrainingBlockKind(id, kind) {
  const r = programBlockById(id);
  if (!r || r.track !== 'training' || !TRAINING_BLOCK_KINDS.some(k => k.key === kind)) return;
  const b = r.block;
  b.kind = kind;
  if (kind === 'deload') { if (!b.exercisePlan) b.planFrom = 'previous'; }
  if (kind === 'training' && !b.exercisePlan) {
    // Becoming a real training block: start from the plan it was running.
    const src = planSourceEntry(programTrackTimeline(r.program, 'training'), Math.max(0, r.index - 1));
    b.exercisePlan = src && src.block.exercisePlan ? copyRotationPlan(src.block.exercisePlan, rotationDaysOf(src.block)) : EMPTY_WEEK_PLAN();
    b.workoutRotationDays = src ? rotationDaysOf(src.block) : ROTATION_DAYS_DEFAULT;
    b.rotationAnchorDays = 0;
    delete b.planFrom;
  }
  saveState(); render();
}
// A new block after `id`, continuing what that block does. Inserting after an open-ended block
// fixes its length first (to where it has got to, or the default), and the new block is open-ended.
function insertBlockAfter(id, kind) {
  const r = programBlockById(id);
  if (!r) return;
  const blocks = r.program[r.track].blocks;
  const src = r.block;
  const e = blockEntry(id);
  let newWeeks = kind === 'deload' ? 1 : PHASE_DEFAULT_WEEKS;
  if (src.weeks == null) {
    src.weeks = e && e.state === 'current' ? blockMinWeeks(e) : PHASE_DEFAULT_WEEKS;
    if (kind !== 'deload') newWeeks = null;
  }
  // Where the new block starts, so a copied rotation can CONTINUE from the day the old one reached
  // rather than restarting at day 1 (an A/rest/B/rest split shouldn't hiccup at a block boundary).
  const srcTl = programTrackTimeline(r.program, r.track);
  const srcEntry = srcTl[r.index];
  const newStart = srcEntry && srcEntry.endDate ? shiftDate(srcEntry.endDate, 1) : todayStr();
  let nb;
  if (r.track === 'nutrition') {
    nb = Object.assign(deepCopy(src), { id: uid(), label: src.label, weeks: newWeeks, mealAnchorDays: 0, calorieSetOn: src.calorieTarget != null ? todayStr() : null });
    if (mealRotationOf(src) === 'workout' && src.mealPlan) {
      nb.mealPlan = copyMealPlan(src.mealPlan, mealSlotsOf(src), pgMealSlotFor(srcEntry, newStart));
    }
  } else if (kind === 'deload') {
    nb = newTrainingBlock({ kind: 'deload', label: 'Deload', weeks: 1, exercisePlan: undefined, planFrom: 'previous', deloadStyle: deepCopy(src.deloadStyle) });
    delete nb.exercisePlan; delete nb.workoutRotationDays; delete nb.rotationAnchorDays;
  } else {
    const plan = planSourceEntry(srcTl, r.index);
    nb = newTrainingBlock({
      label: 'Block ' + (blocks.filter(b => b.kind === 'training').length + 1),
      weeks: newWeeks,
      exercisePlan: plan && plan.block.exercisePlan
        ? copyRotationPlan(plan.block.exercisePlan, rotationDaysOf(plan.block), trainingSlotFor(plan, newStart))
        : EMPTY_WEEK_PLAN(),
      workoutRotationDays: plan ? rotationDaysOf(plan.block) : ROTATION_DAYS_DEFAULT,
      deloadStyle: deepCopy(src.deloadStyle),
    });
  }
  // A perpetual block must stay last: anything inserted after a finite block before a perpetual
  // tail is fine; inserting after the last block makes the new one last.
  blocks.splice(r.index + 1, 0, nb);
  UI.blockOpen = nb.id;
  saveState(); render();
}
function addBlockToTrack(track, kind) {
  const p = activeProgram();
  if (!p) return;
  const blocks = p[track].blocks;
  if (!blocks.length) {
    blocks.push(track === 'nutrition' ? newNutritionBlock({ weeks: null }) : newTrainingBlock({ weeks: null }));
    saveState(); render(); return;
  }
  insertBlockAfter(blocks[blocks.length - 1].id, kind);
}
// Only a block that hasn't started can go: deleting one in progress or finished would rewrite the
// dates of everything you've already done.
function deleteBlock(id) {
  const r = programBlockById(id);
  const e = blockEntry(id);
  if (!r) return;
  if (e && e.state !== 'future') { showToast('Only a block that hasn’t started can be deleted'); return; }
  const blocks = r.program[r.track].blocks;
  if (blocks.length === 1) { showToast('A track needs at least one block'); return; }
  showConfirm(`Delete “${r.block.label}”? Everything after it moves up by ${r.block.weeks || 0} week${r.block.weeks === 1 ? '' : 's'}.`, () => {
    const wasLast = r.index === blocks.length - 1;
    blocks.splice(r.index, 1);
    if (wasLast && r.block.weeks == null && blocks.length) blocks[blocks.length - 1].weeks = null;
    UI.blockOpen = null;
    saveState(); render();
  });
}
function setTrainingRotationDays(id, value) {
  const b = anyPhaseById(id);
  const e = blockEntry(id);
  if (!b || rotationIsLocked(e)) { showToast('You’ve trained in this block, so its rotation is fixed. Add a new block to change it.'); render(); return; }
  const n = Math.round(Number(value));
  if (!(n >= ROTATION_DAYS_MIN && n <= ROTATION_DAYS_MAX)) { render(); return; }
  b.exercisePlan = copyRotationPlan(b.exercisePlan || EMPTY_WEEK_PLAN(), n);
  b.workoutRotationDays = n;
  saveState(); render();
}
function setBlockMealRotation(id, mode) {
  const b = anyPhaseById(id);
  if (!b || !MEAL_ROTATIONS.includes(mode)) return;
  const n = mode === 'workout' ? (Number(b.mealRotationDays) || ROTATION_DAYS_DEFAULT) : 7;
  b.mealPlan = copyMealPlan(b.mealPlan, n);
  b.mealRotation = mode;
  b.mealRotationDays = n;
  saveState(); render();
}
function setBlockMealRotationDays(id, value) {
  const b = anyPhaseById(id);
  const n = Math.round(Number(value));
  if (!b || !(n >= ROTATION_DAYS_MIN && n <= ROTATION_DAYS_MAX)) { render(); return; }
  b.mealPlan = copyMealPlan(b.mealPlan, n);
  b.mealRotationDays = n;
  saveState(); render();
}
function updateBlockDeloadLever(id, key, value) {
  const b = anyPhaseById(id);
  if (!b) return;
  const v = Math.max(DELOAD_PCT_MIN, Math.min(DELOAD_PCT_MAX, Math.round(Number(value) || DELOAD_STYLE_DEFAULT[key])));
  b.deloadStyle = Object.assign({}, deloadStyleOf(b), { [key]: v });
  saveState(); render();
}
function toggleBlockDeloadAccessories(id) {
  const b = anyPhaseById(id);
  if (!b) return;
  const st = deloadStyleOf(b);
  b.deloadStyle = Object.assign({}, st, { accExercises: !st.accExercises });
  saveState(); render();
}
function toggleBlockKeepNutrition(id) {
  const b = anyPhaseById(id);
  if (!b) return;
  b.keepNutrition = !b.keepNutrition;
  saveState(); render();
}
// Open a block's plan in the existing planner, scoped to a date inside it.
function editBlockPlan(id) {
  const r = programBlockById(id);
  const e = blockEntry(id);
  if (!r || !e) return;
  let target = r;
  let te = e;
  if (r.track === 'training' && !r.block.exercisePlan) {
    // A Deload runs the plan before it -- edit that one.
    const src = planSourceEntry(programTrackTimeline(r.program, 'training'), r.index);
    if (!src) { showToast('This block has no plan of its own'); return; }
    target = programBlockById(src.block.id);
    te = blockEntry(src.block.id);
  }
  const date = te.state === 'current' ? todayStr() : (te.startDate > todayStr() || te.state === 'past' ? te.startDate : todayStr());
  if (target.track === 'training') VIEW.plannerDate = date; else VIEW.mealPlannerDate = date;
  VIEW.phasePlanEdit = { track: target.track, id: target.block.id };
  UI.blockOpen = null;
  render();
}
function closeBlockPlan() { VIEW.phasePlanEdit = null; render(); }
function openBlock(id) { UI.blockOpen = id; VIEW.phasePlanEdit = null; render(); }
function closeBlock() { UI.blockOpen = null; render(); }

// ---------------- Screen ----------------
function renderPhasesScreen() {
  const raw = PHASES_SUBTAB_ALIAS[NAV.phasesSubtab] || NAV.phasesSubtab;
  const sub = PHASES_SUBTABS.some(([k]) => k === raw) ? raw : 'current';
  const body = sub === 'past' ? renderPastPhasesTab() : renderCurrentPhaseTab();
  return `<div class="screen">
    <div class="section-title">Phases</div>
    ${subNav(PHASES_SUBTABS.map(([key, label]) =>
      `<button class="${sub === key ? 'active' : ''}" onclick="setPhasesSubtab('${key}')">${label}</button>`).join(''))}
    ${body}
  </div>`;
}

function blockStateChip(state) {
  const t = { past: 'DONE', current: 'NOW', future: 'NEXT' }[state];
  return t ? `<span class="phase-chip phase-chip-${state}">${t}</span>` : '';
}
function blockWhen(e) {
  return e.perpetual
    ? `${fmtGoalDate(e.startDate)} → open`
    : `${fmtGoalDate(e.startDate)} – ${fmtGoalDate(e.endDate)} · ${e.weeks} wk`;
}
function nutritionKindLabel(b) {
  const k = NUTRITION_BLOCK_KINDS.find(x => x.key === b.kind);
  return k ? k.label : 'No target';
}
function trainingKindLabel(b) {
  const k = TRAINING_BLOCK_KINDS.find(x => x.key === b.kind);
  return k ? k.label : 'Training';
}
function nutritionBlockLine(e) {
  const b = e.block;
  const g = phaseWeightGoal(b);
  const rate = g && g.direction !== 'maintain' ? `${fmt(Math.abs(Number(g.ratePctPerWeek) || 0), 2)} %bw/wk` : '';
  const kcal = b.calorieTarget != null ? `${Math.round(b.calorieTarget)} kcal` : 'kcal: TDEE';
  return [rate, kcal].filter(Boolean).join(' · ');
}
function trainingBlockLine(e) {
  const b = e.block;
  if (b.kind === 'activeRest') return 'light activity · maintenance calories';
  if (b.kind === 'deload') {
    const st = deloadStyleOf(b);
    return `sets ${st.setsPct}% · reps ${st.repsPct}% · weight ${st.weightPct}%${b.keepNutrition ? '' : ' · maintenance kcal'}`;
  }
  const n = weekPlanCount(b.exercisePlan);
  return n.workouts || n.practice
    ? `${n.workouts} workout${n.workouts === 1 ? '' : 's'}${n.practice ? ' + ' + n.practice + ' practice' : ''} over ${rotationDaysOf(b)} days`
    : 'no workouts planned yet';
}
function renderBlockCard(e) {
  const b = e.block;
  const isN = e.track === 'nutrition';
  return `
    <button class="block-card block-${isN ? 'n' : 't'}-${b.kind} phase-state-${e.state}" onclick="openBlock('${b.id}')">
      <div class="block-card-top">
        <span class="block-kind">${escapeHtml(isN ? nutritionKindLabel(b) : trainingKindLabel(b))}</span>
        ${blockStateChip(e.state)}
      </div>
      <div class="block-label">${escapeHtml(b.label || '')}</div>
      <div class="block-when">${blockWhen(e)}</div>
      <div class="block-line">${escapeHtml(isN ? nutritionBlockLine(e) : trainingBlockLine(e))}</div>
    </button>`;
}
function renderTrack(title, track, timeline) {
  const live = timeline.filter(e => e.state !== 'past');
  const done = timeline.length - live.length;
  return `
    <div class="row" style="margin:20px 0 8px;">
      <div class="subtle-label" style="margin-bottom:0;">${title}</div>
      <div style="display:flex; gap:6px;">
        ${track === 'training' ? `<button class="btn btn-sm btn-ghost" onclick="addBlockToTrack('training','deload')">+ DELOAD</button>` : ''}
        <button class="btn btn-sm" onclick="addBlockToTrack('${track}')">+ BLOCK</button>
      </div>
    </div>
    ${done ? `<div class="phase-cal-note" style="margin:0 0 6px;">${done} finished block${done === 1 ? '' : 's'} earlier in this Phase.</div>` : ''}
    <div class="block-track">${live.map(renderBlockCard).join('') || emptyState('No blocks.')}</div>`;
}
function renderCurrentPhaseTab() {
  if (VIEW.phasePlanEdit && programBlockById(VIEW.phasePlanEdit.id)) return renderBlockPlanEditor();
  const p = activeProgram();
  if (!p) {
    return `${renderOutOfPhaseBanner('phases')}${emptyState('No Phase yet.')}`;
  }
  const nTl = phaseTimeline();
  const tTl = trainingTimeline();
  const end = programEndDate(p);
  const weekNo = Math.floor(daysBetween(p.startDate, todayStr()) / 7) + 1;
  const totalWeeks = end ? Math.round((daysBetween(p.startDate, end) + 1) / 7) : null;
  return `
    ${renderStartWeightPrompt()}
    ${renderOutOfPhaseBanner('phases')}
    ${renderExtremeCutNotice()}
    <div class="panel phase-head">
      <input class="phase-name-input" value="${escapeHtml(p.name || 'My plan')}" aria-label="Phase name"
        onchange="renameActivePhase(this.value)">
      <div class="phase-head-meta">Started ${fmtGoalDate(p.startDate)}${todayStr() >= p.startDate ? ` · week ${weekNo}${totalWeeks ? ' of ' + totalWeeks : ''}` : ''}${end ? ` · ends ${fmtGoalDate(end)}` : ' · open-ended'}</div>
      ${renderPhaseSummary(phasePlanSummary())}
    </div>
    ${renderTrack('NUTRITION', 'nutrition', nTl)}
    ${renderTrack('TRAINING', 'training', tTl)}
    ${renderBlockEditorModal()}`;
}
function renderPastPhasesTab() {
  const past = (STATE.programs || []).filter(p => ['ended', 'archived'].includes(programStatusOf(p)));
  if (!past.length) {
    return `<div style="margin-top:18px;">${emptyState('Nothing here yet — a Phase lands in PAST once it has ended.')}</div>`;
  }
  return `<div class="stack" style="margin-top:14px;">${past.map(p => `
    <div class="panel"><div style="font-weight:700;">${escapeHtml(p.name || 'Phase')}</div>
      <div class="phase-cal-note">${p.startDate ? fmtGoalDate(p.startDate) : ''}${programEndDate(p) ? ' – ' + fmtGoalDate(programEndDate(p)) : ''}</div></div>`).join('')}</div>`;
}

// ---------------- Block editor (bottom sheet) ----------------
function renderBlockEditorModal() {
  if (!UI.blockOpen) return '';
  const r = programBlockById(UI.blockOpen);
  const e = r && blockEntry(UI.blockOpen);
  if (!r || !e) return '';
  const b = r.block;
  const past = e.state === 'past';
  const isLast = r.index === r.program[r.track].blocks.length - 1;
  const isN = r.track === 'nutrition';
  return `
    <div class="modal-overlay phase-modal" onclick="if(event.target===this) closeBlock()">
      <div class="phase-modal-box block-editor phase-state-${e.state}" role="dialog" aria-label="Edit block">
        <div class="phase-modal-head">
          <input type="text" class="phase-label" value="${escapeHtml(b.label || '')}" aria-label="Block name"
                 ${past ? 'disabled' : ''} onchange="updateBlockLabel('${b.id}', this.value)">
          ${blockStateChip(e.state)}
          <button class="icon-btn" onclick="closeBlock()" title="Close" aria-label="Close">${icon('close')}</button>
        </div>
        <div class="phase-modal-body">
        <div class="phase-when">${isN ? 'Nutrition' : 'Training'} block · ${blockWhen(e)}</div>
        ${past ? '<div class="phase-cal-note">A finished block keeps what it ran.</div>' : `
        <div class="phase-controls">
          <label class="field"><span class="lbl">Weeks</span>
            <span style="display:flex; gap:4px; align-items:center;">
              <button class="btn btn-sm" onclick="stepBlockWeeks('${b.id}',-1)" ${b.weeks == null ? 'disabled' : ''}>&minus;</button>
              <input type="number" min="${blockMinWeeks(e)}" max="${PHASE_MAX_WEEKS}" step="1" style="width:64px; text-align:center;"
                value="${b.weeks == null ? '' : b.weeks}" ${b.weeks == null ? 'placeholder="open"' : ''}
                onchange="updateBlockWeeks('${b.id}', this.value)">
              <button class="btn btn-sm" onclick="stepBlockWeeks('${b.id}',1)">+</button>
            </span></label>
          ${isLast ? `<button class="btn btn-sm ${b.weeks == null ? 'btn-primary' : ''}" style="align-self:flex-end;"
            onclick="updateBlockWeeks('${b.id}', ${b.weeks == null ? `'${PHASE_DEFAULT_WEEKS}'` : `'open'`})">${b.weeks == null ? 'OPEN-ENDED' : 'MAKE OPEN-ENDED'}</button>` : ''}
        </div>`}
        ${isN ? renderNutritionBlockBody(e, past) : renderTrainingBlockBody(e, past)}
        ${past ? '' : `
        <div class="block-actions">
          ${isN ? `<button class="btn btn-sm" onclick="editBlockPlan('${b.id}')">EDIT MEALS</button>`
                : (b.kind !== 'activeRest' ? `<button class="btn btn-sm" onclick="editBlockPlan('${b.id}')">EDIT PLAN</button>` : '')}
          <button class="btn btn-sm" onclick="insertBlockAfter('${b.id}')">+ BLOCK AFTER</button>
          ${!isN ? `<button class="btn btn-sm" onclick="insertBlockAfter('${b.id}','deload')">+ DELOAD AFTER</button>` : ''}
          ${e.state === 'future' ? `<button class="btn btn-sm btn-danger" onclick="deleteBlock('${b.id}')">DELETE</button>` : ''}
        </div>`}
        </div>
      </div>
    </div>`;
}
function renderNutritionBlockBody(e, past) {
  const b = e.block;
  const mode = mealRotationOf(b);
  return `
    ${past ? '' : renderWeightPhaseBody(e)}
    <div class="phase-controls" style="margin-top:10px;">
      <label class="field"><span class="lbl">Meals follow</span>
        <select ${past ? 'disabled' : ''} onchange="setBlockMealRotation('${b.id}', this.value)">
          <option value="week"${mode === 'week' ? ' selected' : ''}>The week</option>
          <option value="workout"${mode === 'workout' ? ' selected' : ''}>A rotation</option>
        </select></label>
      ${mode === 'workout' ? `<label class="field"><span class="lbl">Rotation (days)</span>
        <input type="number" min="${ROTATION_DAYS_MIN}" max="${ROTATION_DAYS_MAX}" step="1" value="${mealSlotsOf(b)}" ${past ? 'disabled' : ''}
          onchange="setBlockMealRotationDays('${b.id}', this.value)"></label>` : ''}
    </div>`;
}
function renderTrainingBlockBody(e, past) {
  const b = e.block;
  const locked = rotationIsLocked(e);
  const st = deloadStyleOf(b);
  const mis = b.exercisePlan ? rotationMisalignment(e) : null;
  return `
    <div class="phase-controls" style="margin-top:6px;">
      <label class="field"><span class="lbl">Type</span>
        <select ${past ? 'disabled' : ''} onchange="setTrainingBlockKind('${b.id}', this.value)">
          ${TRAINING_BLOCK_KINDS.filter(k => k.key !== 'retest').map(k => `<option value="${k.key}"${b.kind === k.key ? ' selected' : ''}>${k.label}</option>`).join('')}
        </select></label>
      ${b.exercisePlan ? `<label class="field"><span class="lbl">Rotation (days)</span>
        <input type="number" min="${ROTATION_DAYS_MIN}" max="${ROTATION_DAYS_MAX}" step="1" value="${rotationDaysOf(b)}"
          ${locked || past ? 'disabled' : ''} onchange="setTrainingRotationDays('${b.id}', this.value)"></label>` : ''}
    </div>
    ${b.exercisePlan && locked && !past ? `<div class="phase-cal-note">You’ve trained in this block, so its rotation is fixed — the plan’s days are keyed to it. Add a block after it to change it.</div>` : ''}
    ${mis ? `<div class="phase-cal-note">${mis.rotationDays} days doesn't divide into ${mis.weeks} weeks — the final pass stops ${mis.lastRotationDays} day${mis.lastRotationDays === 1 ? '' : 's'} in.</div>` : ''}
    <div class="phase-cal-note">${escapeHtml(trainingBlockLine(e))}</div>
    ${b.kind === 'deload' ? `
      <div class="deload-levers">
        ${DELOAD_LEVERS.map(l => `
          <label class="field"><span class="lbl">${l.label} %</span>
            <input type="number" min="${DELOAD_PCT_MIN}" max="${DELOAD_PCT_MAX}" step="5" value="${st[l.key]}" ${past ? 'disabled' : ''}
              onchange="updateBlockDeloadLever('${b.id}','${l.key}',this.value)"></label>`).join('')}
      </div>
      <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:8px;">
        <button class="btn btn-sm" ${past ? 'disabled' : ''} onclick="toggleBlockDeloadAccessories('${b.id}')">ACC EXERCISES: ${st.accExercises ? 'ON' : 'OFF'}</button>
        <button class="btn btn-sm" ${past ? 'disabled' : ''} onclick="toggleBlockKeepNutrition('${b.id}')">CALORIES: ${b.keepNutrition ? 'KEEP MY TARGET' : 'MAINTENANCE'}</button>
      </div>
      <div class="phase-cal-note">Runs the plan before it, lighter. P-Zero workouts opt out by default — that program already deloads as it goes.</div>` : ''}
    ${b.kind === 'activeRest' ? `
      <div style="margin-top:8px;"><button class="btn btn-sm" ${past ? 'disabled' : ''} onclick="toggleBlockKeepNutrition('${b.id}')">CALORIES: ${b.keepNutrition ? 'KEEP MY TARGET' : 'MAINTENANCE'}</button></div>
      <div class="phase-cal-note">Walking, an easy bike, a kickabout — the absence of a workout. Put a Deload before it so you re-sensitise first.</div>` : ''}`;
}

// The planner for one block, inside the Phases screen.
function renderBlockPlanEditor() {
  const ed = VIEW.phasePlanEdit;
  const e = blockEntry(ed.id);
  if (!e) { VIEW.phasePlanEdit = null; return renderCurrentPhaseTab(); }
  const isN = ed.track === 'nutrition';
  return `
    <div class="compose-selected phase-state-${e.state}">
      <div class="row" style="align-items:center; gap:8px;">
        <div style="min-width:0;">
          <div style="display:flex; align-items:center; gap:8px;">
            <span class="phase-label-static">${escapeHtml(e.block.label || '')}</span>${blockStateChip(e.state)}
          </div>
          <div class="phase-closed-sum" style="margin-top:4px;">${isN ? 'Meal plan' : 'Workout plan'} · ${blockWhen(e)}</div>
        </div>
        <button class="btn btn-sm btn-ghost" onclick="closeBlockPlan()">DONE</button>
      </div>
    </div>
    ${isN ? renderMealPlanTab({ scope: false }) : renderExercisePlanTab({ scope: false })}`;
}

// The block of each track covering today (or carried past the end), for the many places that just
// want "the plan I'm on now". Null only before the Phase starts.
function currentTrainingBlock(dateStr) {
  const r = programBlockOrCarried('training', dateStr || todayStr());
  return r ? r.entry.block : null;
}
function currentNutritionBlock(dateStr) {
  const r = programBlockOrCarried('nutrition', dateStr || todayStr());
  return r ? r.entry.block : null;
}
