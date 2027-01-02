// app-train-log.js -- Training: the plan grid and every kind of workout logging (weights, cardio, RP-style), supersets, rest auto-start, quick-add.
//
// One part of the former single app.js (see docs/ARCHITECTURE.md > "Source layout"). These are
// plain classic <script>s loaded in a fixed order by index.html -- NOT modules. Top-level
// `function` declarations are therefore global, so a function in any file may call a function in
// any other regardless of order. What load order DOES constrain is anything that runs while the
// file is being evaluated -- a `const` initializer, an addEventListener call -- since that can
// only reach what earlier files have already defined. src/app-boot.js runs the startup sequence
// and must stay last.
// ================= PROGRAM STRUCTURE (Builder -> Workouts -> General) =================
// Program Style (weights) and cardio's own style are now per-workout choices made in Workout
// Builder, not a single Plan-tab setting — see DATA_MODEL.md / createWorkout().
//
// What's left here is the program cycle length alone. Units moved to the app-wide Settings screen
// (they govern labs and body weight as much as a barbell) and the rounding increment moved to lead
// MAXES (it exists solely to turn a training max into a loadable bar, so it belongs beside the
// number it rounds). Each aspect went to where it's actually used rather than staying in a drawer
// named after none of them.
// Leads the MAXES pane (see renderExerciseSetup). Its own function rather than inline markup so the
// label stays honest: it rounds TARGET weights, which only exist because a training max computed
// them, and it follows the display unit rather than being a second place to choose one.
function renderRoundingPanel() {
  return `
    <div class="subtle-label" style="margin-bottom:10px;">ROUNDING</div>
    <div class="panel">
      <label class="field" style="margin-bottom:0;">
        <span class="lbl">Rounding increment (${weightUnitLabel()})</span>
        <input type="number" step="0.25" value="${fmt(lbToDisplay(STATE.rounding),2)}" onchange="updateRounding(this.value)">
      </label>
      <div style="font-size:11px;color:var(--text-faint); margin-top:8px;">Every target weight below rounds to the nearest increment — e.g. 2.5 lb or 1 kg plates. Change units in Settings.</div>
    </div>`;
}
// renderPlan() and STATE.program.cycles are gone.
//
// `cycles` was a single global "the program is N weeks long", and it was the last survivor of the
// pre-phases model. Rotations took its two remaining consumers: the WORKOUTS week counter is
// derived from the phase covering the date, and Set Volume is a real calendar week. That left a
// number you could still type into which governed nothing at all -- the most dangerous kind of
// setting, since it looks like it works.
//
// Its one honest use, warning that a program needs more weeks than you have, moved to the auto-fill
// picker, where it compares against the PHASE's length. That's where the question is actually
// asked, and the phase is what actually decides the answer.


function workoutCompletion(cycle, workout) {
  const log = STATE.logs[logKey(cycle, workout.id)];
  if (!log) return 'empty';
  // A deload with accessories off hides the T3s, so they can't be what's left to do.
  const dl = workoutDeloadState(cycle, workout.id);
  const enabledTiers = enabledTierKeys(workout).filter(k => !(dl.on && deloadDropsEntry(k.indexOf('t3_') === 0, dl.style)));
  if (enabledTiers.length === 0) return 'empty';
  // Weight is often left at its pre-filled target and never explicitly re-typed, so
  // completion is judged by reps logged (the actual "I did this set" signal), not weight.
  const filled = enabledTiers.filter(tk => entryOrSubHasReps(log, exSubEntryKey(workout, tk)) || entryOrSubHasReps(log, tk));
  if (filled.length === 0) return 'empty';
  if (filled.length === enabledTiers.length) return 'done';
  return 'partial';
}
function enabledTierKeys(workout) {
  // Tolerates a missing tier: a tierless workout reaching here once threw at boot on every launch
  // (see the unified-model migration in migrateState()). A missing tier is simply not enabled.
  const keys = [];
  ['t1', 't2a', 't2b', 't2c'].forEach(k => {
    const t = workout[k];
    if (t && t.enabled && t.liftId) keys.push(k);
  });
  (workout.t3 || []).forEach((t, i) => { if (t && t.enabled && t.name) keys.push('t3_' + i); });
  if (workout.t1) (workout.exercises || []).forEach(ex => keys.push(ex.id));   // Free Entry
  return keys;
}
// ---- exercises[]-shaped workouts (Hypertrophy/Free Entry/Mobility/Warmup) equivalents of
// workoutCompletion/enabledTierKeys/workoutIcon above ----
function rpWorkoutCompletion(cycle, workout) {
  const log = STATE.logs[logKey(cycle, workout.id)];
  if (!log || workout.exercises.length === 0) return 'empty';
  if (is531Workout(workout)) return completion531(log, workout, cycle);
  if (isGzWorkout(workout)) return completionGz(log, workout, cycle);
  const filled = workout.exercises.filter(ex => entryOrSubHasReps(log, ex.id));
  if (filled.length === 0) return 'empty';
  const due = rpRunFor(workout, log.date || todayStr()) ? rpOrder(workout, log.date || todayStr()).flat() : null;   // an RP block can leave lifts out
  if (due ? due.every(k => entryOrSubHasReps(log, k)) : filled.length === workout.exercises.length) return 'done';
  return 'partial';
}
function rpWorkoutIcon(workout) {
  const withMuscle = workout.exercises.find(ex => ex.muscle);
  return withMuscle ? muscleIcon(withMuscle.muscle) : '';
}

// Renders one workout-type section (grid of cells + a small summary line) for renderTrainGrid.
// `list` is workoutsByType(type); `openFn` is the click handler name. Weights workouts branch
// per-item on shape (GZCL tiers vs exercises[]) since style is chosen per-workout now.
// The full library of one type, every tile opening a session on `dateStr`. This used to take a
// cycle and read each workout's log at that one number; it takes a DATE now, because each workout
// counts its own sessions and the only thing two workouts share is the calendar. The "logged this
// week N / M" footer went with the change -- the week view above says that per day.
function renderTrainSection(type, list, dateStr, openFn) {
  if (list.length === 0) {
    return `<div class="empty-state" style="padding:16px 10px;">
      <div style="font-size:12px;">No ${WORKOUT_TYPE_LABELS[type].toLowerCase()} workouts yet — add one under <b style="color:var(--text)">Builder &rarr; Workouts &rarr; Workout</b>.</div>
    </div>`;
  }
  const cells = list.map((w, i) => {
    const isCardio = type === 'cardio';
    const isGzcl = !!w.t1;
    const status = sessionStatus(w, dateStr);
    const hasContent = isCardio ? true : (isGzcl ? enabledTierKeys(w).length > 0 : w.exercises.length > 0);
    const flair = (status === 'empty' && hasContent) ? (isCardio ? 'unfinished-cardio' : 'unfinished-weight') : '';
    const ic = isCardio ? cardioIcon(w) : (isGzcl ? workoutIcon(w) : rpWorkoutIcon(w));
    return `<div class="workout-cell ${status} ${flair} ${!hasContent ? 'empty-slot' : ''}" onclick="${openFn}('${w.id}','${dateStr}')">
      <div class="wnum">${i + 1}</div>
      <div class="wname">${escapeHtml(w.name)}</div>
      ${ic ? `<div class="cell-icon">${ic}</div>` : ''}
    </div>`;
  }).join('');
  return `<div class="workout-grid">${cells}</div>`;
}
// DAILY (labelled "DIET & EXERCISE" until 2026-09-18). The tab is the LOG: what you did today, on
// both fronts -- which is what the name now says, leaving the two subjects to the strip. Meals arrived
// here when DIET dissolved, because logging a meal and logging a session are the same act at the
// same moment of the day, and the only reason they sat on separate tabs is that one of them used to
// share a tab with the targets it's measured against. Those went to PHASES / MEAL PLAN, where
// they're planned; what's left is the log, and the log belongs with the other log.
function setTrainLogTab(t) { NAV.trainLogTab = t; render(); }
function renderTrainScreen() {
  const tab = NAV.trainLogTab === 'meals' ? 'meals' : 'exercise';
  const btn = (key, label) =>
    `<button class="${tab === key ? 'active' : ''}" onclick="setTrainLogTab('${key}')">${label}</button>`;
  const strip = subNav(btn('exercise', 'EXERCISE') + btn('meals', 'MEALS'), { marginTop: false });
  if (tab === 'meals') {
    return `<div class="screen">
      <div class="section-title">Health &amp; Wellness</div>
      ${strip}
      ${renderDietLog()}
    </div>`;
  }
  // renderTrainGrid() returns its own complete `.screen` with the title already in it -- splice the
  // strip in after that title rather than wrapping, so the page has one header, not two. Same move
  // renderFitnessSetup() makes with its panel switcher.
  return renderTrainGrid().replace('</div>', '</div>' + strip + renderOutOfPhaseBanner('workouts') + renderRetestBanner());
}
function renderTrainGrid() {
  const weights = workoutsByType('weights');
  const cardio = workoutsByType('cardio');
  const mobility = workoutsByType('mobility');
  const warmup = workoutsByType('warmup');

  if (weights.length === 0 && cardio.length === 0 && mobility.length === 0 && warmup.length === 0) {
    return `
      <div class="screen">
        <div class="section-title">Health &amp; Wellness</div>
        <div class="empty-state">
          <div class="big">${icon('lock')}</div>
          No workouts yet.<br>
          Head to <b style="color:var(--text)">Builder &rarr; Workouts &rarr; Workout</b> to build your first one.
        </div>
      </div>`;
  }

  // A CALENDAR WEEK, Monday-first, with real dates. The rotation is how a plan is AUTHORED; the
  // week is how it's read -- you want to know what's on Thursday, not what's in slot 3. Each day
  // shows whatever the rotation puts there, and a workout that lands twice in one week on a short
  // rotation shows twice, as two separate sessions.
  if (!NAV.trainWeekStart) NAV.trainWeekStart = mondayOf(todayStr());
  const weekStart = NAV.trainWeekStart;
  const today = todayStr();
  const days = Array.from({ length: 7 }, (_, i) => shiftDate(weekStart, i));

  // WEEK X / Y is DERIVED from the date -- the motivating part of the old counter without the part
  // you had to remember to press, and it can't drift from the calendar because it is the calendar.
  // Read off the phase covering the week's Monday; a perpetual phase has a week number but no total.
  const entry = exercisePlanInEffect(weekStart).entry;
  const weekNo = entry ? weekOfPhase(entry, weekStart) : null;
  const weekTotal = entry && !entry.perpetual ? entry.weeks : null;

  const typeIcon = { weights: 'exercise', cardio: 'progress', mobility: 'mobility', warmup: 'warmup' };
  const section = (type, list, openFn) => list.length === 0 ? '' : `
    <div class="section-title" style="font-size:17px; margin-top:0; display:flex; align-items:center; gap:6px;"><span class="ic">${icon(typeIcon[type])}</span>${WORKOUT_TYPE_LABELS[type]}</div>
    ${renderTrainSection(type, list, today, openFn)}
    <div class="divider"></div>`;

  return `
    <div class="screen">
      <div class="section-title">Health &amp; Wellness</div>
      <div class="week-selector">
        <div>
          <div class="subtle-label">${entry ? escapeHtml(entry.phase.label) : 'THIS WEEK'}</div>
          <div class="cycle-label">${weekNo != null
            ? `WEEK ${weekNo}${weekTotal ? ` <span style="color:var(--text-faint); font-size:16px;">/ ${weekTotal}</span>` : ''}`
            : `${fmtGoalDate(weekStart)} <span style="color:var(--text-faint); font-size:16px;">&ndash; ${fmtGoalDate(days[6])}</span>`}</div>
          ${weekNo != null ? `<div style="font-size:11px; color:var(--text-faint);">${fmtGoalDate(weekStart)} &ndash; ${fmtGoalDate(days[6])}</div>` : ''}
        </div>
        <div class="cycle-btns">
          <button onclick="changeTrainWeek(-1)">&#8249;</button>
          <button onclick="changeTrainWeek(1)">&#8250;</button>
        </div>
      </div>
      ${renderRunStrip(weekStart)}
      <div class="stack" style="margin-bottom:16px;">${days.map(d => renderTrainDay(d, today)).join('')}</div>
      <div class="divider"></div>
      <div class="subtle-label" style="margin-bottom:4px;">ALL WORKOUTS</div>
      <div style="font-size:11px; color:var(--text-dim); margin-bottom:10px;">Log a session that wasn't on the plan — it files under today.</div>
      ${section('weights', weights, 'openWorkoutLog')}
      ${section('cardio', cardio, 'openCardioLog')}
      ${section('mobility', mobility, 'openWorkoutLog')}
      ${section('warmup', warmup, 'openWorkoutLog')}
      ${/* Set Volume lives HERE, not in the builder. It is a reading you take DURING a phase --
            "am I under MEV on back this week" -- so it belongs beside the sessions that answer it,
            not on the screen where you configure landmarks once and leave. */''}
      <div class="divider"></div>
      ${renderSetVolumeSection()}
    </div>
    ${renderDaySheet()}`;
}
// One day of the week: what the rotation puts there, each tile opening THAT day's session.
function renderTrainDay(dateStr, today) {
  const eff = exercisePlanInEffect(dateStr);
  const planned = plannedWorkoutsOn(dateStr).filter(e => e.kind === 'workout' && e.refId);
  const d = new Date(dateStr + 'T12:00:00');
  const label = `${MEAL_PLAN_DAY_LABELS[d.getDay()].slice(0, 3)} ${d.getDate()}`;
  const isToday = dateStr === today;
  // A Stack's members arrive as consecutive entries sharing a stackEntryId (see
  // expandStackPlanEntries); they draw as ONE tile that opens the combined screen.
  const seenStack = new Set();
  const tiles = planned.map(e => {
    if (e.stackEntryId) {
      if (seenStack.has(e.stackEntryId)) return '';
      seenStack.add(e.stackEntryId);
      const s = stackById(e.stackId);
      const members = planned.filter(x => x.stackEntryId === e.stackEntryId).map(x => getWorkout(x.refId)).filter(Boolean);
      if (!s || !members.length) return '';
      const st = stackDayStatus(members, dateStr);
      const lead = members.find(m => m.type === 'weights') || members[0];
      const ic = stackMemberIcon(lead) || members.map(stackMemberIcon).find(Boolean) || icon('exercise');
      return `<div class="workout-cell stack-cell ${st}" onclick="openStackLog('${s.id}','${dateStr}','${e.stackEntryId}')">
      <div class="wname">${stackMark()} ${escapeHtml(s.name)} <span class="stack-cell-count" title="${members.length} workouts">\u00d7${members.length}</span></div>
      ${ic ? `<div class="cell-icon">${ic}</div>` : ''}
    </div>`;
    }
    const w = getWorkout(e.refId);
    if (!w) return '';
    const status = sessionStatus(w, dateStr);
    const openFn = w.type === 'cardio' ? 'openCardioLog' : 'openWorkoutLog';
    const ic = w.type === 'cardio' ? cardioIcon(w) : (w.t1 ? workoutIcon(w) : rpWorkoutIcon(w));
    return `<div class="workout-cell ${status}${e.swappedFrom ? ' swapped' : ''}" onclick="${openFn}('${w.id}','${dateStr}')">
      <div class="wname">${e.swappedFrom ? '<span class="swap-mark" title="Swapped for this day">\u21c4</span> ' : ''}${escapeHtml(w.name)}</div>
      ${ic ? `<div class="cell-icon">${ic}</div>` : ''}
    </div>`;
  }).join('');
  const off = dayOffFor(dateStr);
  const rest = off ? `OFF \u00b7 ${escapeHtml(off.label)}`
             : eff.source === 'activeRest' ? 'light activity'
             : eff.source === 'activeRestDeload' ? 'deload week' : 'rest';
  return `<div class="panel train-day${off ? ' train-day-off' : ''}" style="padding:10px 12px;${isToday ? ' border-color:var(--accent);' : ''}">
    <div class="row" style="margin-bottom:${tiles ? '8px' : '0'};">
      <span style="font-size:13px; font-weight:700;">${label}</span>
      <span style="display:flex; gap:6px; align-items:center;">
        ${off && tiles ? `<span class="dayoff-chip">OFF</span>` : ''}
        ${isToday ? '<span class="phase-chip phase-chip-current">TODAY</span>' : ''}
        <button class="btn btn-sm btn-ghost day-more" onclick="openDaySheet('${dateStr}')" aria-label="Day options" title="Off day / swap">\u22ef</button>
      </span>
    </div>
    ${tiles ? `<div class="workout-grid">${tiles}</div>` : `<div class="${off ? 'dayoff-text' : ''}" style="font-size:11px; color:var(--text-faint);">${rest}</div>`}
  </div>`;
}
// Done / partial / empty for a workout on a date, read off that date's session if there is one.
// A cardio session counts as done once something was actually performed in it -- the date alone
// no longer signals that, since every session is dated the moment it's opened.
function sessionStatus(w, dateStr) {
  const s = findLogOn(w.id, dateStr);
  if (!s) return 'empty';
  if (w.type === 'cardio') {
    const l = s.log;
    return (Number(l.actualMinutes) > 0 || Number(l.actualDistance) > 0) ? 'done' : 'empty';
  }
  return w.t1 ? workoutCompletion(s.cycle, w) : rpWorkoutCompletion(s.cycle, w);
}
// Leaving WORKOUTS drops whatever log was open, so coming back lands on the grid rather than
// resuming a half-finished session you navigated away from. setFitnessSubtab() calls through here.
const GRID_VIEW = () => ({ mode: 'grid', workoutId: null, cardioId: null, date: null, cycle: null });
function resetTrainViewForSubtab(t) {
  if (t === 'workouts') NAV.trainView = GRID_VIEW();
}

// The cycle of the session currently open. It used to be STATE.currentCycle -- one global counter
// you advanced by hand with a pair of arrows -- and it is now derived ONCE, when a session is
// opened, from which workout and which date: the workout's existing session on that date, or one
// past its last. Derived at open rather than on every read because getLog() creates on read, and
// re-deriving after the create would return N+1 forever.
function trainCycle() { return NAV.trainView.cycle; }

// The one way in. Every opener resolves the session ordinal for (workout, date), creates the log
// if it's new, and stamps the date -- the date IS what identifies the session from now on, so a
// log without one couldn't be found again.
function openSession(mode, id, dateStr) {
  const date = dateStr || todayStr();
  const cycle = sessionCycleFor(id, date);
  const log = mode === 'cardioLog' ? getCardioLog(cycle, id) : getLog(cycle, id);
  if (!log.date) { log.date = date; saveState(); }
  NAV.trainView = {
    mode,
    workoutId: mode === 'cardioLog' ? null : id,
    cardioId: mode === 'cardioLog' ? id : null,
    date, cycle,
  };
  render();
  window.scrollTo(0, 0);
}
// Auto-detects shape (GZCL tiers vs exercises[]) so the same handler works for weights,
// mobility, and warmup workouts alike.
function openWorkoutLog(workoutId, dateStr) {
  const w = getWorkout(workoutId);
  openSession((w && w.t1) ? 'log' : 'rpLog', workoutId, dateStr);
}
function openCardioLog(cardioId, dateStr) { openSession('cardioLog', cardioId, dateStr); }
function backToGrid() {
  NAV.trainView = GRID_VIEW();
  render();
}
// The week the WORKOUTS screen is showing. Unbounded in both directions: back to look, forward to
// see what the rotation puts where.
function changeTrainWeek(delta) {
  NAV.trainWeekStart = shiftDate(NAV.trainWeekStart || mondayOf(todayStr()), delta * 7);
  render();
}

// ================= TRAIN: CARDIO LOG =================
function renderCardioLog(cardioId) {
  const cardio = getCardioWorkout(cardioId);
  const cycle = trainCycle();
  const clog = getCardioLog(cycle, cardioId);
  const isC25K = cardio.programTag === 'C25K';
  const isC2Tri = cardio.programTag === 'C2Triathlon';
  const slotIdx = cardio.programSlotIdx || 0;
  // Counted from this run's start, so C25K run again opens at week 1.
  const week = cycle - (isC25K || isC2Tri ? freshBase(cardioId, cycle) : 0);
  const c25kText = isC25K ? c25kSession(week, slotIdx) : null;
  const c25kWeek = Math.min(Math.max(week, 1), C25K_TOTAL_WEEKS);
  const c2triText = isC2Tri ? c2triSession(week, slotIdx) : null;
  const c2triWeek = Math.min(Math.max(week, 1), C2TRI_TOTAL_WEEKS);

  let prescriptionHtml = '';
  if (c25kText) {
    prescriptionHtml = `
      <div class="panel" style="border-color:var(--accent-dim); background:var(--accent-soft); margin-bottom:14px;">
        <div class="subtle-label" style="margin-bottom:4px;">C25K WEEK ${c25kWeek}${week > C25K_TOTAL_WEEKS ? ' (holding at final week — program ran past 9 weeks)' : ''}</div>
        <div style="font-size:14px; line-height:1.5;">${escapeHtml(c25kText)}</div>
      </div>`;
  } else if (c2triText) {
    prescriptionHtml = `
      <div class="panel" style="border-color:var(--accent-dim); background:var(--accent-soft); margin-bottom:14px;">
        <div class="subtle-label" style="margin-bottom:4px;">C2TRIATHLON WEEK ${c2triWeek}${week > C2TRI_TOTAL_WEEKS ? ' (holding at final week — program ran past 16 weeks)' : ''}</div>
        <div style="font-size:14px; line-height:1.5;">${escapeHtml(c2triText)}</div>
      </div>`;
  }

  const isInterval = cardio.style === 'Interval';
  const hasTarget = isInterval ? !!cardio.rounds : (cardio.targetMinutes || cardio.targetDistance || cardio.targetCalories);
  const targetHtml = !hasTarget ? '' : isInterval
    ? `<div class="panel" style="margin-bottom:14px;"><div class="subtle-label" style="margin-bottom:4px;">TARGET</div><div style="font-size:14px;">${cardio.rounds} rounds &middot; ${cardio.workSeconds || 0}s work / ${cardio.restSeconds || 0}s rest</div></div>`
    : `<div class="panel" style="margin-bottom:14px;"><div class="subtle-label" style="margin-bottom:4px;">TARGET</div><div style="font-size:14px;">${[cardio.targetMinutes ? cardio.targetMinutes + ' min' : null, cardio.targetDistance ? cardio.targetDistance + ' ' + (cardio.targetDistanceUnit || 'mi') : null, cardio.targetCalories ? cardio.targetCalories + ' cal' : null].filter(Boolean).join(' &middot; ')}</div></div>`;

  const actualsHtml = isInterval
    ? `<label class="field" style="margin-top:10px;"><span class="lbl">Rounds Completed</span><input type="number" min="0" step="1" value="${clog.actualRounds ?? ''}" onchange="updateCardioLogField('${cardioId}','actualRounds',this.value)"></label>`
    : `<div class="field-row" style="margin-top:10px;">
        <label class="field"><span class="lbl">Minutes</span><input type="number" min="0" step="1" value="${clog.actualMinutes ?? ''}" onchange="updateCardioLogField('${cardioId}','actualMinutes',this.value)"></label>
        <label class="field"><span class="lbl">Distance (${cardio.targetDistanceUnit || 'mi'})</span><input type="number" min="0" step="0.1" value="${clog.actualDistance ?? ''}" onchange="updateCardioLogField('${cardioId}','actualDistance',this.value)"></label>
        <label class="field"><span class="lbl">Calories</span><input type="number" min="0" step="1" value="${clog.actualCalories ?? ''}" onchange="updateCardioLogField('${cardioId}','actualCalories',this.value)"></label>
      </div>${cardio.targetCalories != null ? `<div style="font-size:11px; color:var(--text-faint); margin-top:4px;">Auto-filled from this workout's Calories target — edit it if this session actually burned something different.</div>` : ''}`;

  return `
    <div class="screen">
      ${inStackView() ? '' : `<div class="row" style="margin-bottom:6px;">
        <button class="btn btn-ghost btn-sm" onclick="backToGrid()">&#8249; BACK</button>
      </div>
      <div class="section-title" style="margin-top:6px;">${escapeHtml(cardio.name)}</div>`}
      <div class="subtle-label">SESSION ${cycle} &middot; ${escapeHtml(cardio.style || 'Cardio')}${cardio.programTag ? ' &middot; ' + cardio.programTag : ''}</div>
      ${prescriptionHtml}
      ${cardio.hint ? `<div class="note-531" style="font-size:13px;">${escapeHtml(cardio.hint)}</div>` : ''}
      ${targetHtml}
      ${isInterval && cardio.rounds ? renderIntervalStartPanel(cardioId) : ''}
      <label class="field">
        <span class="lbl">Date</span>
        <input type="date" value="${clog.date || ''}" onchange="updateCardioLogDate('${cardioId}', this.value)">
      </label>
      ${actualsHtml}
      <label class="field" style="margin-top:10px;">
        <span class="lbl">Notes</span>
        <textarea placeholder="${escapeHtml(notesPlaceholder(cardioId, trainCycle(), 'How it felt, pace, terrain...'))}" onchange="updateCardioLogNotes('${cardioId}', this.value)">${escapeHtml(clog.notes || '')}</textarea>
      </label>
    </div>`;
}
function updateCardioLogDate(cardioId, val) {
  const clog = getCardioLog(trainCycle(), cardioId);
  clog.date = val;
  saveState();
}
// Numeric actuals (minutes/distance/calories/rounds) — blank clears back to null rather than 0,
// so an unlogged field reads as "not logged" rather than a real zero.
function updateCardioLogField(cardioId, field, val) {
  const clog = getCardioLog(trainCycle(), cardioId);
  clog[field] = val === '' ? null : Number(val);
  saveState();
}
function updateCardioLogNotes(cardioId, val) {
  const clog = getCardioLog(trainCycle(), cardioId);
  clog.notes = val;
  saveState();
}

// ================= TRAIN: RP-STYLE WORKOUT LOG =================
// RP-style exercises carry no training max — like GZCL's T3 accessories, weight is
// whatever was last logged for that exercise, carried forward with any queued
// adjustments. Progression is driven by RIR (how many reps were left in the tank)
// against the exercise's target RIR, rather than an AMRAP-set rep count.
function rpExHistoryBaseWeightLb(workoutId, exId, targetCycle) {
  return t3HistoryBaseWeightLb(workoutId, exId, targetCycle);
}
// Ring height ('ring' resistance): the notch this set used last session -- the same set number if it
// was logged, else that session's first set. Pre-fills the NOTCH box and is saved with the reps.
function lastRingNotch(workoutId, exId, targetCycle, idx) {
  for (let c = targetCycle - 1; c >= 1; c--) {
    const log = progressionLogFor(c, workoutId);
    const sets = log && log.entries[exId] && log.entries[exId].sets;
    if (!sets) continue;
    const pick = [sets[idx], sets[0]].find(x => x && x.weight !== '' && x.weight !== undefined && x.weight !== null);
    if (pick) return pick.weight;
  }
  return '';
}
function rpExEffectiveWeightLb(workoutId, ex, cycle) {
  return rpAutoWeightLb(getWorkout(workoutId), ex, cycle, loadWithChangesLb(workoutId, ex.id, ex.adjustments, cycle));
}
function computeRpSuggestion(entry, ex, isDeload) {
  if (ex && ex.setType === 'giant' && !isDeload) return giantSuggestion(entry, ex, giantGoal(ex));
  // Timed schemes progress by seconds, reps or a harder variation -- not by load, so no weight call.
  if (ex && ex.setType === 'hold') return { eligible: false, missed: false, note: 'Progress a hold by adding seconds, then a harder variation.' };
  if (ex && ex.setType === 'negative') return { eligible: false, missed: false, note: 'Progress negatives by adding reps, then slowing the lowering.' };
  // A deload reads the CURRENT entry, not history, so progressionLogFor() can't protect it: high RIR
  // at deliberately reduced volume would otherwise come back as "sets felt easy, add weight".
  if (isDeload) return { eligible: false, missed: false, note: 'Deload — no suggestion from a week you meant to take easy.' };
  const ring = ex && ex.resType === 'ring';
  const harder = ring ? 'moving the rings a notch harder' : 'adding weight';
  const thing = ring ? 'ring height' : 'weight';
  const logged = entry.sets.filter(s => s.reps !== '' && s.reps !== undefined);
  if (logged.length === 0) return { eligible: false, missed: false, note: 'Log your sets (reps + RIR) to get a suggestion.' };
  const withRir = logged.filter(s => s.rir !== '' && s.rir !== undefined && s.rir !== null);
  if (withRir.length === 0) return { eligible: false, missed: false, note: 'Log an RIR on at least one set to get a suggestion.' };
  const avgRIR = withRir.reduce((sum, s) => sum + Number(s.rir), 0) / withRir.length;
  const target = Number(ex.targetRIR) || 0;
  const diff = avgRIR - target;
  const avgRIRStr = fmt(avgRIR, 1);
  // In an RP program the weight already goes up each week, so this is only about going further than that.
  if (ex.auto && diff < 1.5) return { eligible: false, missed: diff <= -1, avgRIR, note: `Averaged ${avgRIRStr} RIR vs a target of ${target}${diff <= -1 ? '. Harder than planned, so type in a lighter weight next time if it keeps happening.' : ', right on track. The weight goes up by itself through the program.'}` };
  if (diff >= 1.5) {
    return { eligible: true, missed: false, avgRIR, note: `Averaged ${avgRIRStr} RIR vs a target of ${target} — sets felt easy. Consider ${ex.auto ? 'adding more than the planned increase' : harder} next time.` };
  }
  if (diff <= -1) {
    return { eligible: false, missed: true, avgRIR, note: `Averaged ${avgRIRStr} RIR vs a target of ${target} — that ran hotter than planned. Hold this ${thing}, or trim a set next time if it keeps happening.` };
  }
  return { eligible: false, missed: false, avgRIR, note: `Averaged ${avgRIRStr} RIR vs a target of ${target} — right on track. Hold this ${thing} and rep range.` };
}
function renderRpExerciseBlock(workout, cycle, log, ex) {
  if (is531Main(ex)) return render531Block(workout, cycle, log, ex);
  if (isGz(ex)) return renderGzBlock(workout, cycle, log, ex);
  const entryKey = ex.id;
  const subbed = exSubIntercept(workout, cycle, log, entryKey);
  if (subbed !== null) return subbed;
  if (!log.entries[entryKey]) log.entries[entryKey] = { sets: [], applied: false, appliedDeltaLb: null, appliedAdjustmentId: null };
  const entry = log.entries[entryKey];
  if (entry.applied === undefined) entry.applied = false;
  // A deload scales the TARGETS this block shows and never the saved workout, so turning it off
  // brings the real numbers back exactly. Both counts floor at 1 -- see deloadScaleCount().
  const dl = workoutDeloadState(cycle, workout.id);
  // In an RP program the sets and RIR move week to week; anywhere else rp is just the workout's own numbers.
  const rp = rpTargets(workout, cycle, log, ex);
  const tSets = dl.on ? deloadScaleCount(rp.sets, dl.style.setsPct) : rp.sets;
  const tRepMin = dl.on ? deloadScaleCount(rp.fullMin, dl.style.repsPct) : rp.repMin;
  const tRepMax = dl.on ? deloadScaleCount(rp.fullMax, dl.style.repsPct) : rp.repMax;
  // Rows only ever GROW to match the target, so cutting it mid-session never deletes a set you
  // already did -- an honest record of a session that started full and got cut short.
  while (entry.sets.length < tSets) entry.sets.push({ weight: '', reps: '', rir: '' });
  giantRows(workout, cycle, log, ex, entry);
  const myoEnd = myoStop(ex, entry), [tally, tallyGoal] = blockTally(workout, cycle, log, ex, entry, tSets);

  const baseLb = rpExEffectiveWeightLb(workout.id, ex, cycle);
  const effectiveLb = (dl.on && baseLb !== null) ? deloadScaleWeightLb(baseLb, dl.style.weightPct) : baseLb;
  const needsSeed = effectiveLb === null, topLb = needsSeed ? null : topWeight(ex, entry, effectiveLb);
  if (needsSeed) {
    const anchorW = entry.sets[0] ? entry.sets[0].weight : '';
    for (let i = 1; i < entry.sets.length; i++) entry.sets[i].weight = anchorW;
  }

  const was = rpLastTargets(workout, cycle, log, ex), setsMark = changeMark(tSets, was.sets);
  const load = !needsSeed && (ex.resType || 'weight') === 'weight' ? `<span class="tv">${fmtWeight(topLb)} ${weightUnitLabel()}</span>${weightMark(baseLb, was.lb)} &middot; ` : '';
  const mColor = muscleColor(ex.muscle);
  const setTypeInfo = RP_SET_TYPES[ex.setType] || RP_SET_TYPES.straight;
  const isBand = ex.resType === 'band';
  const isBW = ex.resType === 'bodyweight';
  const isRing = ex.resType === 'ring';
  const isHold = ex.setType === 'hold';
  const isNeg = ex.setType === 'negative';
  const holdRunningIdx = (typeof HOLD_TIMER !== 'undefined' && HOLD_TIMER && HOLD_TIMER.workoutId === workout.id && HOLD_TIMER.entryKey === entryKey) ? HOLD_TIMER.idx : -1;
  const last = dl.on ? null : lastSameLoad(workout.id, entryKey, log, entry.sets.map((s, i) => s.weight !== '' && s.weight !== undefined ? s.weight
    : isRing ? lastRingNotch(workout.id, entryKey, cycle, i) : isBand || isBW || needsSeed ? '' : topLb), ex.resType || 'weight');

  const setsHtml = entry.sets.map((s, i) => {
    const isSeedAnchor = needsSeed && i === 0;
    const isSeedMirror = needsSeed && i > 0;
    if (closedRow(myoEnd, i, s)) return renderClosedRow(i);
    let wVal;
    const ringPrefill = isRing && (s.weight === '' || s.weight === undefined);
    if (isRing) {
      wVal = ringPrefill ? lastRingNotch(workout.id, entryKey, cycle, i) : s.weight;
    } else if (isBand || isBW) {
      wVal = s.weight !== '' && s.weight !== undefined ? s.weight : '';
    } else if (isSeedMirror) {
      wVal = s.weight !== '' && s.weight !== undefined ? lbToDisplay(s.weight) : '';
    } else if (needsSeed) {
      wVal = s.weight !== '' && s.weight !== undefined ? lbToDisplay(s.weight) : '';
    } else {
      wVal = s.weight !== '' && s.weight !== undefined ? lbToDisplay(s.weight) : lbToDisplay(topLb);
    }
    const wDisplay = (isBand || isBW || isRing) ? wVal : (wVal === '' ? '' : fmt(wVal, 1));
    const repsVal = s.reps !== '' && s.reps !== undefined ? s.reps : '';
    const rirVal = s.rir !== '' && s.rir !== undefined && s.rir !== null ? s.rir : '';
    return `<div>
      ${isSeedAnchor && !isBand && !isBW && !isRing ? setLabelRow('SEED', 'var(--reset-text)', 2) : ''}
      ${rowLabelRp(ex, i)}
      <div class="set-row-rp">
        <div class="setnum">${i+1}</div>
        ${isBand
          ? renderBandSelect(`updateRpSet('${workout.id}','${entryKey}',${i},'weight',this.value)`, wDisplay)
          : isRing
          ? `<input type="number" inputmode="numeric" step="1" placeholder="notch" aria-label="Ring height (notch) for set ${i + 1}" value="${escapeHtml(String(wDisplay))}"
              ${ringPrefill && wDisplay !== '' ? 'style="opacity:.65;" title="Last session\'s notch \u2014 saved when you log reps"' : ''}
              onchange="updateRpSet('${workout.id}','${entryKey}',${i},'weight',this.value)">`
          : isBW
          ? `<input type="text" placeholder="+/- wt" value="${escapeHtml(String(wDisplay))}" onchange="updateRpSet('${workout.id}','${entryKey}',${i},'weight',this.value)">`
          : `<input type="number" inputmode="decimal" step="0.5" placeholder="wt" value="${wDisplay}"
              ${isSeedAnchor ? 'style="border-color:var(--reset-border); background:var(--reset-bg); font-weight:700;"' : ''}
              ${isSeedMirror ? 'readonly style="opacity:.65;"' : ''}
              onchange="updateRpSet('${workout.id}','${entryKey}',${i},'weight',this.value)">`}
        <input type="number" inputmode="numeric" min="0" step="1" placeholder="${isHold ? 'sec' : 'reps'}" value="${repsVal}"
          onchange="updateRpSet('${workout.id}','${entryKey}',${i},'reps',this.value)">
        ${isHold
          ? `<button class="btn btn-ghost btn-sm hold-btn${holdRunningIdx === i ? ' running' : ''}" aria-label="${holdRunningIdx === i ? 'Stop hold timer' : 'Start hold timer'} for set ${i + 1}"
              onclick="${holdRunningIdx === i ? 'stopHoldTimerEarly()' : `startHoldTimer('${workout.id}','${entryKey}',${i})`}">${holdRunningIdx === i ? '&#9632;' : '&#9654;'}</button>`
          : `<input type="number" inputmode="decimal" step="0.5" min="0" max="5" placeholder="RIR" value="${rirVal}"
          onchange="updateRpSet('${workout.id}','${entryKey}',${i},'rir',this.value)">`}
        <div></div>
        ${last ? lastRepsMark(last.reps[i]) : ''}
      </div>
      ${entry.showTempo && !isHold ? `<div class="set-tempo-row"><span>Set ${i + 1} tempo</span>${renderTempoInput(`updateSetTempo('${workout.id}','${entryKey}',${i},this.value)`, s.tempo || '')}</div>` : ''}
    </div>`;
  }).join('');

  const sugg = rp.light ? { eligible: false, missed: false, note: 'Light session: no weight change from this one.' }
    : computeRpSuggestion(entry, Object.assign({}, ex, { targetRIR: rp.rir, auto: rpAutoOn(rp.run, ex) }), dl.on);
  const displayedDelta = entry.applied ? entry.appliedDeltaLb : null;

  return `
    <div class="tier-block${exBlockClass(workout.id, entryKey, tally, tallyGoal)}${ex.ladderId ? ' ladder-block' : ''}" ${mColor ? `style="border-left: 4px solid ${mColor};"` : ''}>
      ${ex.ladderId ? renderLadderBadge(ex) : ''}
      <div class="tier-head done-keep" ${mColor ? `style="background:${hexToRgba(mColor, 0.14)};"` : ''}>
        ${exBlockHead(workout.id, entryKey, `
        <div>
          <div class="tname">${escapeHtml(ex.name || 'Untitled exercise')}</div>
          <div class="tmove">${setTypeInfo.label}${ex.muscle ? ` <span style="background:${mColor}; color:#1a1a1a; padding:1px 7px; border-radius:10px; font-size:10px; font-weight:700; margin-left:4px;">${ex.muscle}</span>` : ''}</div>
        </div>`, tally, tallyGoal)}
      </div>
      ${exBlockCollapsed(workout.id, entryKey) ? '' : `
      <div class="tier-body${ex.setType === 'giant' ? ' done-keep' : ''}">
        ${ex.ladderId ? renderLadderPanel(workout, log, ex, entry) : ''}
        ${renderCuesRow('ex:' + workout.id + ':' + ex.id)}
        ${needsSeed && !isBand && !isBW && !isRing && !isHold && !isNeg
          ? `<div class="target-line" style="color:var(--reset-text); font-weight:600;">First time logging this — enter your working weight for Set 1; the rest will match it.</div>`
          : isHold
          ? `<div class="target-line">Target: <span class="tv">${tSets}&times;${holdTargetSec(ex)}s hold</span>${setsMark}${dl.on ? ' <span class="deload-flag">DELOAD</span>' : ''} &middot; <span style="color:var(--text-faint);">&#9654; runs a 3-2-1, then counts down</span></div>`
          : isNeg
          ? `<div class="target-line">Target: <span class="tv">${tSets}&times;${tRepMin}-${tRepMax} negatives</span>${setsMark} &middot; ${negativeTargetSec(ex)}s down each${ex.tempo ? ' &middot; tempo ' + tempoChip(ex.tempo) : ''}${dl.on ? ' <span class="deload-flag">DELOAD</span>' : ''}</div>`
          : SET_TYPE_NOTE[ex.setType] ? targetLineRp(ex, { sets: tSets, lo: tRepMin, hi: tRepMax, done: entry.sets }, rp.rir, tallyGoal, dl.on ? ' <span class="deload-flag">DELOAD</span>' : rp.light ? ' <span class="deload-flag">LIGHT</span>' : '', was, load)
          : `<div class="target-line">Target: ${load}<span class="tv">${tSets}${setsMark}&times;${tRepMin}-${tRepMax}</span> @ RIR ${fmt(rp.rir,1)}${changeMark(rp.rir, was.rir)}${ex.tempo ? ' &middot; tempo ' + tempoChip(ex.tempo) : ''}${
              dl.on && rp.run && rpBlockKey(rp.run) === 'rest' ? '' : dl.on ? ` <span class="deload-flag">DELOAD</span> <span style="color:var(--text-faint); font-weight:500;">was ${rp.sets}&times;${rp.fullMin}-${rp.fullMax}</span>` : rp.light ? ' <span class="deload-flag">LIGHT</span>' : ''}</div>`}
        <div class="set-row-rp" style="margin-bottom:8px; opacity:.6;">
          <div></div><div style="font-size:10px;color:var(--text-faint); font-weight:700;">${isBand ? 'BAND' : isRing ? 'NOTCH' : 'WEIGHT'}${isBand ? ` <button class="link-btn" onclick="toggleBandEditor('${entryKey}')">${UI.bandEditorFor === entryKey ? 'done' : 'edit'}</button>` : ''}</div><div style="font-size:10px;color:var(--text-faint); font-weight:700;">${isHold ? 'SEC' : 'REPS'}</div><div style="font-size:10px;color:var(--text-faint); font-weight:700;">${isHold ? 'TIMER' : 'RIR'}</div><div></div>
        </div>
        ${isBand && UI.bandEditorFor === entryKey ? renderBandEditor() : ''}
        ${setsHtml}
        ${lastTotalLine(last, isHold ? 'sec' : '')}
        ${dl.on || rp.light ? '' : renderGiantFeel(workout, ex, entry, tallyGoal)}
        ${renderSetExtrasFooter(workout.id, entryKey, entry, { tempo: isHold ? '' : ex.tempo, perSetTempo: !isHold, negSec: isNeg ? negativeTargetSec(ex) : null })}
        <div style="display:flex; gap:8px; flex-wrap:wrap; margin:8px 0 0;">
          ${myoEnd >= 0 ? '' : `<button class="btn btn-ghost btn-sm" onclick="addRpSet('${workout.id}','${entryKey}')">+ ADD SET</button>`}
          ${entry.sets.length > 1 ? `<button class="btn btn-ghost btn-sm" style="color:var(--bad)" onclick="removeRpSet('${workout.id}','${entryKey}',${entry.sets.length - 1})">&minus; REMOVE LAST SET</button>` : ''}
          ${nextRepeatableSetIndex(entry) >= 0 && myoEnd < 0 ? `<button class="btn btn-ghost btn-sm" onclick="repeatLastRpSet('${workout.id}','${entryKey}')">${icon('repeat')} REPEAT LAST SET</button>` : ''}
        </div>
        ${entry.applied ? `
        <div class="suggestion-box applied done-keep">
          <div>
            <div class="sugtext">Weight change queued for next workout</div>
            <div class="sugval">${displayedDelta >= 0 ? '+' : ''}${fmt(lbToDisplay(displayedDelta),1)} ${weightUnitLabel()}</div>
          </div>
          <button class="btn btn-sm" style="background:var(--good); color:#0c1b12; border-color:var(--good);" onclick="undoRpSuggestion('${workout.id}','${entryKey}')" title="Tap to undo">SET! (tap to undo)</button>
        </div>
        <div style="font-size:11px; color:var(--text-faint); margin-top:6px;">Locked in for next time — tap SET! to undo if you made a mistake.</div>`
        : sugg.eligible && !isBand && !isBW && !isRing ? `
        <div class="suggestion-box done-keep">
          <div><div class="sugtext">${sugg.note}</div></div>
          <div style="display:flex; align-items:center; gap:8px;">
            <input type="number" step="0.5" placeholder="lb" value="" id="rpsugg_${workout.id}_${entryKey}" style="width:64px;">
            <button class="btn btn-good btn-sm" onclick="applyRpSuggestion('${workout.id}','${entryKey}')">APPLY</button>
          </div>
        </div>`
        : `<div style="font-size:11px; ${sugg.missed ? 'color:var(--bad); font-weight:600;' : 'color:var(--text-faint);'} margin-top:6px;">${sugg.note}</div>`}
      </div>`}
    </div>`;
}
// This week's sets against the landmarks, for the muscles the workout's RP-style exercises train.
function renderWeekVolumeLine(workout, log) {
  // The calendar week this session sits in -- "this week so far" meant a cycle when the cycle was
  // a global weekly counter, and means a week now that it isn't.
  const setVol = computeVolumeForWeek(mondayOf(log.date || todayStr()));
  const bumpedMuscles = new Set(workout.exercises.map(e => e.muscle).filter(Boolean));
  return bumpedMuscles.size > 0 ? `
    <div class="panel" style="margin-bottom:10px;">
      <div class="subtle-label" style="margin-bottom:6px;">THIS WEEK SO FAR</div>
      <div style="display:flex; flex-wrap:wrap; gap:8px 16px;">
        ${[...bumpedMuscles].map(m => {
          const lm = STATE.muscleLandmarks[m];
          const sets = (setVol.find(d => d.muscle === m) || {sets:0}).sets;
          const zone = !lm ? '' : (sets < lm.mev ? 'below MEV' : sets > lm.mrv ? 'over MRV' : sets >= lm.mavLo && sets <= lm.mavHi ? 'in MAV range' : 'above MEV');
          return `<span style="font-size:12px; color:var(--text-dim);">${m} <b class="mono" style="color:var(--text)">${sets}</b> sets${lm ? ` <span style="color:var(--text-faint);">(${zone})</span>` : ''}</span>`;
        }).join('')}
      </div>
    </div>` : '';
}
function renderRpWorkoutLog(workoutId) {
  const workout = getRpWorkout(workoutId);
  const cycle = trainCycle();
  const log = getRpLog(cycle, workoutId);

  if (rpCheckDue(workout, log)) return renderRpCheckin(workout, log);

  const volLine = renderWeekVolumeLine(workout, log);

  let blocks = is531Workout(workout) ? render531LogBlocks(workout, cycle, log)
    : isGzWorkout(workout) ? renderGzLogBlocks(workout, cycle, log)
    : (reconcileExerciseOrder(workout), renderListLines(workout, cycle, log, rpOrder(workout, log.date || todayStr())));
  if (!blocks && workout.exercises.length && rpRestBar(cycle, workout)) blocks = '<div class="empty-state">Nothing to do here this week. Rest up.</div>';
  if (!blocks) {
    blocks = `<div class="empty-state"><div class="big">${icon('lock')}</div>No exercises assigned to this slot yet.<br>Go to Builder &rarr; Workouts &rarr; Workout to configure it.</div>`;
  }

  return `
    <div class="screen">
      <div class="row" style="margin-bottom:6px;">
        ${inStackView() ? '<span></span>' : `<button class="btn btn-ghost btn-sm" onclick="backToGrid()">&#8249; BACK</button>`}
        <button class="btn btn-ghost btn-sm" onclick="clearRpWorkoutLog('${workoutId}')" style="color:var(--bad)">CLEAR</button>
      </div>
      ${inStackView() ? '' : `<div class="section-title" style="margin-top:6px;">${escapeHtml(workout.name)}</div>`}
      <div class="subtle-label">SESSION ${cycle} &middot; ${log.date || 'not dated'}</div>
      ${renderRpSessionBar(workout, log)}
      ${renderWorkoutDeloadControl(cycle, workoutId)}
      ${renderWorkoutModdedControl(cycle, workoutId)}
      <label class="field" style="margin-top:10px;">
        <span class="lbl">Date</span>
        <input type="date" value="${log.date || todayStr()}" onchange="updateRpLogDate('${workoutId}', this.value)">
      </label>
      <div class="row" style="margin:10px 0 0;">
        <span class="subtle-label" style="margin:0;">EXERCISES</span>
        ${renderCollapseAllControl(workoutId)}
      </div>
      <div class="divider"></div>
      ${volLine}
      ${blocks}
      ${renderRpFinish(workout, log)}
      <div class="divider"></div>
      <label class="field">
        <span class="lbl">Notes</span>
        <textarea placeholder="${escapeHtml(notesPlaceholder(workoutId, trainCycle(), 'How did it feel? Anything to remember for next time...'))}" onchange="updateRpLogNotes('${workoutId}', this.value)">${escapeHtml(log.notes || '')}</textarea>
      </label>
    </div>`;
}
function updateRpSet(workoutId, exId, idx, field, value) {
  const log = getRpLog(trainCycle(), workoutId);
  // Stamped the first time anything is written, which freezes what actually happened. Deriving it
  // from dates later would mean extending a phase silently rewrote which past sessions counted.
  stampDeloadOnLog(log, workoutId);
  const entry = log.entries[exId];
  if (!entry.sets[idx]) entry.sets[idx] = { weight: '', reps: '', rir: '' };
  const workout = getRpWorkout(workoutId);
  const ex = getRpExercise(workout, exId);
  const isRing = !!ex && ex.resType === 'ring';
  const isNumericWeight = ex && ex.resType !== 'band' && ex.resType !== 'bodyweight' && !isRing;
  let justFilledReps = false;
  if (field === 'weight') {
    // A ring notch is a plain number, not a load: no unit conversion.
    entry.sets[idx].weight = value === '' ? '' : isRing ? Number(value) : (isNumericWeight ? displayToLb(value) : value);
  }
  else if (field === 'reps') {
    const wasBlank = entry.sets[idx].reps === '' || entry.sets[idx].reps === undefined;
    entry.sets[idx].reps = sanitizeReps(value);
    justFilledReps = wasBlank && entry.sets[idx].reps !== '';
    // The NOTCH box shows last session's notch until you change it; logging reps saves what it showed.
    const w0 = entry.sets[idx].weight;
    if (isRing && justFilledReps && (w0 === '' || w0 === undefined)) {
      const last = lastRingNotch(workoutId, exId, trainCycle(), idx);
      if (last !== '') entry.sets[idx].weight = last;
    } else if (justFilledReps && (w0 === '' || w0 === undefined)) {
      entry.sets[idx].weight = topWeight(ex, entry, shownWeightLb(workout, log, exId, trainCycle()));   // save the load it was showing
    }
  }
  else entry.sets[idx].rir = value === '' ? '' : Number(value);
  stampVolX(workout, ex, entry, log.date || todayStr());
  saveState();
  if (justFilledReps && restTimerSettings().autoStart && restsAfter(ex, entry, idx) && supersetRoundComplete(workout, log, exId, idx)) startRestTimer(rpRestSeconds(workout, log, ex));
  render();
}
function repeatLastRpSet(workoutId, exId) {
  const log = getRpLog(trainCycle(), workoutId);
  const entry = log.entries[exId];
  const nextIdx = nextRepeatableSetIndex(entry);
  if (nextIdx === -1) return;
  const src = entry.sets[nextIdx - 1], w = getRpWorkout(workoutId), ex = getRpExercise(w, exId);
  entry.sets[nextIdx].weight = src.weight;
  entry.sets[nextIdx].reps = src.reps;
  entry.sets[nextIdx].rir = src.rir;
  stampVolX(w, ex, entry, log.date || todayStr());
  saveState();
  if (restTimerSettings().autoStart && restsAfter(ex, entry, nextIdx) && supersetRoundComplete(w, log, exId, nextIdx)) startRestTimer(rpRestSeconds(w, log, ex));
  render();
}
function addRpSet(workoutId, exId) {
  const log = getRpLog(trainCycle(), workoutId);
  const ex = getRpExercise(getRpWorkout(workoutId), exId);
  if (ex && myoStop(ex, log.entries[exId]) >= 0) return;   // a set under 5 ended it
  log.entries[exId].sets.push({ weight: '', reps: '', rir: '' });
  saveState(); render();
}
function removeRpSet(workoutId, exId, idx) {
  const log = getRpLog(trainCycle(), workoutId);
  log.entries[exId].sets.splice(idx, 1);
  saveState(); render();
}
function applyRpSuggestion(workoutId, exId) {
  const log = getRpLog(trainCycle(), workoutId);
  const entry = log.entries[exId];
  if (entry.applied) return;
  const input = document.getElementById(`rpsugg_${workoutId}_${exId}`);
  const deltaLb = displayToLb(input.value || 0);
  const workout = getRpWorkout(workoutId);
  const ex = getRpExercise(workout, exId);
  if (!Array.isArray(ex.adjustments)) ex.adjustments = [];
  const adjId = uid();
  ex.adjustments.push({ id: adjId, fromCycle: trainCycle() + 1, deltaLb });
  entry.applied = true;
  entry.appliedDeltaLb = deltaLb;
  entry.appliedAdjustmentId = adjId;
  saveState();
  showToast(`Queued: ${ex.name} +${fmt(lbToDisplay(deltaLb),1)} ${weightUnitLabel()} starting next workout`);
  render();
}
function undoRpSuggestion(workoutId, exId) {
  const log = getRpLog(trainCycle(), workoutId);
  const entry = log.entries[exId];
  if (!entry.applied) return;
  const workout = getRpWorkout(workoutId);
  const ex = getRpExercise(workout, exId);
  if (Array.isArray(ex.adjustments) && entry.appliedAdjustmentId) {
    ex.adjustments = ex.adjustments.filter(a => a.id !== entry.appliedAdjustmentId);
  }
  entry.applied = false;
  entry.appliedDeltaLb = null;
  entry.appliedAdjustmentId = null;
  saveState();
  showToast('Undone — back to suggestion');
  render();
}
function updateRpLogDate(workoutId, val) {
  const log = getRpLog(trainCycle(), workoutId);
  log.date = val;
  saveState();
}
function updateRpLogNotes(workoutId, val) {
  const log = getRpLog(trainCycle(), workoutId);
  log.notes = val;
  saveState();
}
function clearRpWorkoutLog(workoutId) {
  showConfirm('Clear all logged data for this workout this week?', () => {
    delete STATE.logs[logKey(trainCycle(), workoutId)];
    getLog(trainCycle(), workoutId).date = NAV.trainView.date || todayStr();   // or what you re-log has no day
    saveState();
    render();
  });
}

// ================= TRAIN: WORKOUT LOG =================
function renderSingleExerciseBlock(workout, cycle, log, key) {
  if (key === 't1') {
    const tierKey = workout.t1.variant === 'ultra' ? 'ultra' : 't1';
    const subbed = exSubIntercept(workout, cycle, log, tierKey);
    if (subbed !== null) return subbed;
    return renderTierBlock(workout, cycle, log, tierKey, workout.t1.liftId);
  }
  if (key === 't2a' || key === 't2b' || key === 't2c') {
    const subbed = exSubIntercept(workout, cycle, log, key);
    if (subbed !== null) return subbed;
    return renderTierBlock(workout, cycle, log, key, workout[key].liftId);
  }
  if (key.indexOf('t3_') === 0) {
    // T3 IS the accessory tier -- it's absent from the training-max config precisely because it
    // carries no TM, which is what makes it accessory work. So "Acc Exercises: Off" drops exactly
    // these, with no marking and no ambiguity anywhere else.
    const dl = workoutDeloadState(cycle, workout.id);
    if (dl.on && deloadDropsEntry(true, dl.style)) return '';
    const subbed = exSubIntercept(workout, cycle, log, key);
    if (subbed !== null) return subbed;
    const idx = parseInt(key.split('_')[1], 10);
    return renderT3Block(workout, cycle, log, idx, workout.t3[idx].name);
  }
  const ex = (workout.exercises || []).find(e => e.id === key);   // Free Entry's RP and ladder exercises
  return ex ? renderRpExerciseBlock(workout, cycle, log, ex) : '';
}
// ---- Collapsing an exercise block ----
//
// A long session is a lot of scrolling to reach the one movement you're on, which is exactly the
// friction behind cutting a workout short in the first place. Collapsing folds a block down to its
// header plus a progress summary.
//
// PER VIEW, not saved: this is "what's expanded on my screen right now", which is no more a fact
// about the workout than a scroll position is. It lives on VIEW, so it survives re-renders and
// navigating away and back within the session, and resets on reload.
//
// Supersets keep their container. The group box and its label are structural -- they say these
// movements are performed together -- so collapsing happens to the MEMBERS inside it, never to the
// group. A superset with both members collapsed still reads as one superset.
function exBlockKey(workoutId, entryKey) { return workoutId + ':' + entryKey; }
function exBlockCollapsed(workoutId, entryKey) { return !!VIEW.logCollapsed[exBlockKey(workoutId, entryKey)]; }
function toggleExBlock(workoutId, entryKey) {
  const k = exBlockKey(workoutId, entryKey);
  if (VIEW.logCollapsed[k]) delete VIEW.logCollapsed[k]; else VIEW.logCollapsed[k] = true;
  render();
}
// Collapse/expand every block in this session at once. The button offers whichever action would
// change more blocks, so one tap always does something visible.
function setAllExBlocks(workoutId, collapsed) {
  const workout = getWorkout(workoutId) || getRpWorkout(workoutId);
  if (!workout) return;
  entryKeysOfWorkout(workout).forEach(k => {
    if (collapsed) VIEW.logCollapsed[exBlockKey(workoutId, k)] = true;
    else delete VIEW.logCollapsed[exBlockKey(workoutId, k)];
  });
  render();
}
// Every log-entry key a workout can produce, whatever its shape.
function entryKeysOfWorkout(workout) {
  if (is531Workout(workout)) return blockKeys531(workout);
  if (isGzWorkout(workout)) return gzExercises(workout, trainCycle()).map(e => e.id);
  if ((isFreeEntry(workout) && workout.t1) || isListWorkout(workout)) reconcileExerciseOrder(workout);
  if (Array.isArray(workout.exerciseOrder) && workout.exerciseOrder.length) {
    return workout.exerciseOrder.reduce((a, line) => a.concat(line), []);
  }
  return (workout.exercises || []).map(e => e.id);
}
function renderCollapseAllControl(workoutId) {
  const workout = getWorkout(workoutId) || getRpWorkout(workoutId);
  if (!workout) return '';
  const keys = entryKeysOfWorkout(workout);
  if (keys.length < 2) return '';   // nothing to fold away
  const openCount = keys.filter(k => !exBlockCollapsed(workoutId, k)).length;
  const collapse = openCount > 0;
  return `<button class="btn btn-ghost btn-sm" onclick="setAllExBlocks('${workoutId}',${collapse})">
    ${collapse ? 'COLLAPSE ALL' : 'EXPAND ALL'}</button>`;
}
// How far through an exercise you are. Sets with reps filled in are the ones that happened, the
// same definition countLoggedSets() uses everywhere else -- so a collapsed block can never disagree
// with the one underneath it.
//
// `x / total` rather than prose, because the useful question while folded is "how much is left",
// and a fraction answers it at a glance where "3 of 4 sets" has to be read.
function exBlockProgress(entry, targetSets) {
  const done = countLoggedSets(entry);
  const total = targetSets || ((entry && entry.sets) ? entry.sets.length : 0);
  return { done, total, complete: total > 0 && done >= total, started: done > 0 };
}
function exBlockSummary(entry, targetSets) {
  const p = exBlockProgress(entry, targetSets);
  if (!p.total) return p.started ? String(p.done) : '';
  return p.done + ' / ' + p.total;
}
// Wraps a block's own head content with the fold control. Each renderer keeps its own header markup
// -- the name, the muscle chip, the plate row -- and this only adds the count, the tick and the
// chevron.
//
// The count shows whether the block is folded or not: mid-session you scroll past a block you left
// half-finished, and "2 / 4" in its header is exactly the thing that sends you back to it. The tick
// appears only when it's complete, and the whole block dims with it (see .is-done) -- finished work
// should stop competing for attention with work still to do.
function exBlockHead(workoutId, entryKey, inner, entry, targetSets, opts) {
  const collapsed = exBlockCollapsed(workoutId, entryKey);
  const p = exBlockProgress(entry, targetSets);
  return `${inner}
    ${opts && opts.sub ? '' : exSubButton(workoutId, entryKey, entry)}
    <div class="ex-fold done-keep" onclick="event.stopPropagation(); toggleExBlock('${workoutId}','${entryKey}')"
         role="button" tabindex="0" aria-expanded="${!collapsed}" aria-label="${collapsed ? 'Expand' : 'Collapse'} this exercise"
         onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();toggleExBlock('${workoutId}','${entryKey}');}">
      ${p.complete ? `<span class="ex-fold-check">${icon('check')}</span>` : ''}
      <span class="ex-fold-sum${p.complete ? ' ex-fold-sum-done' : ''}">${exBlockSummary(entry, targetSets)}</span>
      <span class="ex-fold-chev">${collapsed ? '&#9662;' : '&#9652;'}</span>
    </div>`;
}
// The class list for a block, carrying both its fold state and its completion.
function exBlockClass(workoutId, entryKey, entry, targetSets) {
  const p = exBlockProgress(entry, targetSets);
  return (exBlockCollapsed(workoutId, entryKey) ? ' tier-block-collapsed' : '') + (p.complete ? ' is-done' : '');
}

function renderSupersetGroup(workout, cycle, log, keys, supersetNumber) {
  const showPrimary = hasMixedTiers(keys, workout);
  const complete = isSupersetComplete(workout, cycle, log, keys);
  const members = keys.map((k, i) => `<div class="superset-member">${showPrimary && i === 0 ? '<div class="superset-primary-tag">PRIMARY</div>' : ''}${renderSingleExerciseBlock(workout, cycle, log, k)}</div>`).join('');
  return `
    <div class="superset-group ${complete ? 'superset-complete' : ''}">
      <div class="superset-label">SUPERSET ${supersetNumber}${pairTag(workout, keys, rpRunFor(workout, log.date || todayStr())) === 'PRE-EX' ? ' &middot; PRE-EXHAUST' : ''}${complete ? ' <span class="superset-done-tag">&#10003; DONE</span>' : ''}</div>
      ${members}
    </div>`;
}
function renderWorkoutLog(workoutId) {
  const workout = getWorkout(workoutId);
  const cycle = trainCycle();
  const log = getLog(cycle, workoutId);
  reconcileExerciseOrder(workout);

  let tierBlocks = '';
  let supersetCounter = 0;
  workout.exerciseOrder.forEach(line => {
    if (line.length === 1) {
      tierBlocks += renderSingleExerciseBlock(workout, cycle, log, line[0]);
    } else {
      supersetCounter++;
      tierBlocks += renderSupersetGroup(workout, cycle, log, line, supersetCounter);
    }
  });

  if (!tierBlocks) {
    tierBlocks = `<div class="empty-state"><div class="big">${icon('lock')}</div>No movements assigned to this slot yet.<br>Go to Builder &rarr; Workouts &rarr; Workout to configure it.</div>`;
  }

  return `
    <div class="screen">
      <div class="row" style="margin-bottom:6px;">
        ${inStackView() ? '<span></span>' : `<button class="btn btn-ghost btn-sm" onclick="backToGrid()">&#8249; BACK</button>`}
        <button class="btn btn-ghost btn-sm" onclick="clearWorkoutLog('${workoutId}')" style="color:var(--bad)">CLEAR</button>
      </div>
      ${inStackView() ? '' : `<div class="section-title" style="margin-top:6px;">${escapeHtml(workout.name)}</div>`}
      ${workout.style === 'P-Zero (GZCL)' ? '<div class="cat-note"><b>CAT:</b> Compensatory Acceleration Training. Explosive tempo!</div>' : ''}
      <div class="subtle-label">SESSION ${cycle} &middot; ${todayOrDate(log)}</div>
      ${renderWorkoutDeloadControl(cycle, workoutId)}
      ${renderWorkoutModdedControl(cycle, workoutId)}
      <label class="field" style="margin-top:10px;">
        <span class="lbl">Date</span>
        <input type="date" id="logDate" value="${log.date || todayStr()}" onchange="updateLogDate('${workoutId}', this.value)">
      </label>
      <div class="row" style="margin:10px 0 0;">
        <span class="subtle-label" style="margin:0;">EXERCISES</span>
        ${renderCollapseAllControl(workoutId)}
      </div>
      <div class="divider"></div>
      ${Array.isArray(workout.exercises) ? renderWeekVolumeLine(workout, log) : ''}
      ${tierBlocks}
      <div class="divider"></div>
      <label class="field">
        <span class="lbl">Notes</span>
        <textarea id="logNotes" placeholder="${escapeHtml(notesPlaceholder(workoutId, trainCycle(), 'How did it feel? Anything to remember for next time...'))}" onchange="updateLogNotes('${workoutId}', this.value)">${escapeHtml(log.notes || '')}</textarea>
      </label>
    </div>`;
}
function todayOrDate(log) { return log.date || 'not dated'; }

// What a T1/T2 slot asks for today. The log screen shows it and updateSet() saves it, so a set
// logged by its reps alone records the weight that was on screen.
// Display-time only: the stage scheme and the training max are never edited, so turning the
// deload off restores these exactly. Both counts floor at 1 -- see deloadScaleCount().
function tierTarget(workout, cycle, log, tierKey, liftId) {
  const { stage, needsReset } = computeStageState(workout.id, tierKey, cycle);
  const stageDef = TIER_SCHEMES[tierKey].stages[stage];
  // As of this SESSION's date. A training max is dated -- the LIFT is shared across workouts that
  // each count their own sessions, so the session ordinal says nothing about which queued
  // increases had come due by the time you trained.
  const baseTargetLb = targetWeightLb(tierKey, liftId, log.date || todayStr());
  const dl = workoutDeloadState(cycle, workout.id);
  return {
    stage, needsReset, stageDef, baseTargetLb, dl,
    tSets: dl.on ? deloadScaleCount(stageDef.sets, dl.style.setsPct) : stageDef.sets,
    tReps: dl.on ? deloadScaleCount(stageDef.reps, dl.style.repsPct) : stageDef.reps,
    targetLb: dl.on ? deloadScaleWeightLb(baseTargetLb, dl.style.weightPct) : baseTargetLb,
  };
}
// T1/T2 set weights are fixed, so the weight you enter on a reset has to become the new starting point:
// it's queued as a training max change, dated like any other. Without it the next session would go
// straight back to the weight you just failed. Re-run on every edit, so it's only ever queued once.
function syncResetMax(workout, log, entryKey) {
  const entry = log.entries[entryKey], liftId = TIER_SCHEMES[entryKey] ? liftIdForLogEntry(workout, entryKey) : null;
  const m = liftId ? liftMax(liftId, entryKey) : null;
  if (!entry || !m) return;
  if (entry.resetAdjId) m.adjustments = (m.adjustments || []).filter(a => a.id !== entry.resetAdjId);
  delete entry.resetAdjId;
  const t = tierTarget(workout, trainCycle(), log, entryKey, liftId), lb = Number(entry.sets[0] && entry.sets[0].weight) || 0;
  if (!t.needsReset || t.dl.on || !lb || !t.baseTargetLb) return;
  const date = log.date || todayStr();
  entry.resetAdjId = uid();
  m.adjustments = (m.adjustments || []).concat({ id: entry.resetAdjId, fromDate: date, deltaLb: lb / TIER_SCHEMES[entryKey].intensity - liftTmLb(liftId, entryKey, date) });
}
// The weight a blank T1/T2 set is showing, or '' when it has nothing to suggest: no training max, or
// a reset, where you enter the weight yourself.
function shownTierWeightLb(workout, log, entryKey) {
  const t = tierTarget(workout, trainCycle(), log, entryKey, liftIdForLogEntry(workout, entryKey));
  return !t.needsReset && t.targetLb > 0 ? t.targetLb : '';
}
// The same for any exercise that logs a load: T1/T2, T3 and RP. '' = the box is blank, or holds
// something that isn't a load (ring notch, band, bodyweight). 5/3/1 main lifts do their own.
function shownWeightLb(workout, log, entryKey, cycle) {
  if (!workout) return '';
  if (TIER_SCHEMES[entryKey]) return shownTierWeightLb(workout, log, entryKey);
  let lb = null;
  if (entryKey.indexOf('t3_') === 0) {
    const idx = Number(entryKey.slice(3)), slot = (workout.t3 || [])[idx];
    if (!slot || slot.resType === 'ring' || computeT3StageState(workout.id, entryKey, cycle).needsReset) return '';
    lb = t3EffectiveWeightLb(workout, idx, entryKey, cycle);
  } else {
    const ex = (workout.exercises || []).find(e => e.id === entryKey);
    if (!ex || is531Main(ex) || isGz(ex) || (ex.resType || 'weight') !== 'weight') return '';
    lb = rpExEffectiveWeightLb(workout.id, ex, cycle);
  }
  if (lb === null) return '';
  const dl = workoutDeloadState(cycle, workout.id);
  return dl.on ? deloadScaleWeightLb(lb, dl.style.weightPct) : lb;
}
function renderTierBlock(workout, cycle, log, tierKey, liftId) {
  const scheme = TIER_SCHEMES[tierKey];
  const entryKey = tierKey;
  const { stage: stageIdx, needsReset, stageDef, baseTargetLb, dl, tSets, tReps, targetLb } = tierTarget(workout, cycle, log, tierKey, liftId);

  if (!log.entries[entryKey]) {
    log.entries[entryKey] = { sets: [], applied: false, appliedDeltaLb: null };
  }
  const entry = log.entries[entryKey];
  entry.stage = stageIdx; // stashed for reference/display only — computeStageState is authoritative
  if (entry.applied === undefined) entry.applied = false;

  // ensure sets array length matches the target
  while (entry.sets.length < tSets) entry.sets.push({ weight: '', reps: '' });
  // Never below what's already logged. The unconditional slice was safe while the target came only
  // from a fixed stage scheme; a deload can lower it mid-session, and cutting the target must not
  // delete a set you actually did.
  let lastLogged = -1;
  entry.sets.forEach((s, i) => { if (s.reps !== '' && s.reps !== undefined) lastLogged = i; });
  entry.sets = entry.sets.slice(0, Math.max(tSets, lastLogged + 1));

  if (needsReset) {
    // Sets 2+ always mirror Set 1's weight in the actual data, not just on screen
    const anchorW = entry.sets[0].weight;
    for (let i = 1; i < entry.sets.length; i++) entry.sets[i].weight = anchorW;
  }

  const plates = scheme.stages.map((s, i) => `<div class="plate ${i === stageIdx ? 'active' : ''}">${i+1}</div>`).join('');

  const resetAnchorLb = needsReset ? entry.sets[0].weight : null;

  const setsHtml = entry.sets.map((s, i) => {
    const isLast = i === tSets - 1;
    // No AMRAP on a deload: an all-out set is the opposite of the week's intent, and its extra reps
    // would feed amrapSuggestionLb() a number earned at reduced volume.
    const isAmrap = stageDef.amrapLast && isLast && !dl.on;
    const targetReps = tReps;
    const isResetAnchor = needsReset && i === 0;
    const isResetMirror = needsReset && i > 0;

    let wVal;
    if (isResetMirror) {
      wVal = resetAnchorLb !== '' && resetAnchorLb !== undefined && resetAnchorLb !== null ? lbToDisplay(resetAnchorLb) : '';
    } else if (needsReset) {
      wVal = s.weight !== '' && s.weight !== undefined ? lbToDisplay(s.weight) : '';
    } else {
      wVal = s.weight !== '' && s.weight !== undefined ? lbToDisplay(s.weight) : lbToDisplay(targetLb);
    }
    const repsVal = s.reps !== '' && s.reps !== undefined ? s.reps : '';
    // Tap the circle to log the set as written. Not an AMRAP (the real count matters), and not a reset
    // set until you've entered its weight.
    const canTap = repsVal === '' && !isAmrap && !(needsReset && wVal === '');
    const amrapLb = needsReset ? resetAnchorLb : s.weight !== '' && s.weight !== undefined ? s.weight : targetLb;
    const amrapLast = isAmrap ? lastAmrapAt(liftId, amrapLb, log) : null;
    let hitClass = '', hitMark = '&middot;';
    if (s.reps !== '' && s.reps !== undefined) {
      const r = Number(s.reps);
      if (r >= targetReps) { hitClass = 'hit'; hitMark = '&#10003;'; }
      else { hitClass = 'miss'; hitMark = '&#10007;'; }
    }
    return `<div>
      ${isResetAnchor ? setLabelRow('RESET', 'var(--reset-text)', 2) : (isAmrap ? setLabelRow('AMRAP', 'var(--accent)', 3) : '')}
      <div class="set-row">
        <div class="setnum">${i+1}</div>
        <input type="number" inputmode="decimal" step="0.5" placeholder="wt" value="${wVal === '' ? '' : fmt(wVal,1)}"
          ${isResetAnchor ? 'style="border-color:var(--reset-border); background:var(--reset-bg); font-weight:700;"' : ''}
          ${isResetMirror ? 'readonly style="opacity:.65;"' : ''}
          ${/* Straight sets off the training max; with no max there's nothing to fix them at. */ !needsReset && targetLb > 0 ? 'readonly' : ''}
          onchange="updateSet('${workout.id}','${entryKey}',${i},'weight',this.value)">
        <input type="number" inputmode="numeric" min="0" step="1" placeholder="${targetReps}${isAmrap ? '+' : ''}" value="${repsVal}"
          ${isAmrap ? 'style="border-color:var(--accent);"' : ''}
          onchange="updateSet('${workout.id}','${entryKey}',${i},'reps',this.value)">
        ${canTap ? `<button class="hit-mark" aria-label="Log set ${i + 1} as written" onclick="updateSet('${workout.id}','${entryKey}',${i},'reps',${targetReps})">${hitMark}</button>`
          : `<div class="hit-mark ${hitClass}">${hitMark}</div>`}
        ${amrapLast ? lastRepsMark(amrapLast.reps) : ''}
      </div>
      ${lastAmrapLine(amrapLast, amrapLb)}
    </div>`;
  }).join('');

  const sugg = computeSuggestion(workout, tierKey, liftId, entry, stageDef);
  // Finished, or a set already missed. Not sooner: the AMRAP may still earn a suggestion.
  const offTarget = entry.sets.some((s, i) => s.reps !== '' && s.reps !== undefined && (i === entry.sets.length - 1 || Number(s.reps) < tReps));
  const appliedClass = entry.applied ? 'applied' : '';
  const displayedDelta = entry.applied ? entry.appliedDeltaLb : sugg.lb;
  const tierField = tierKeyToField(tierKey);
  // Straight off the lift. The muscle used to be stored on each of a category's four tier records
  // and synced by hand, so the colour on this block was a copy of a copy.
  const slotLift = liftById(liftId);
  const muscle = slotLift ? slotLift.muscle : null;
  const mColor = muscleColor(muscle);
  const blockStyle = mColor ? `style="border-left: 4px solid ${mColor};"` : '';
  const headStyle = mColor ? `style="background:${hexToRgba(mColor, 0.14)};"` : '';
  const repeatIdx = nextRepeatableSetIndex(entry);

  return `
    <div class="tier-block${exBlockClass(workout.id, entryKey, entry, tSets)}" ${blockStyle}>
      <div class="tier-head done-keep" ${headStyle}>
        ${exBlockHead(workout.id, entryKey, `
        <div>
          <div class="tname">${escapeHtml(liftLabel(liftId, tierField))}</div>
          <div class="tmove">${scheme.label}${muscle ? ` <span style="background:${mColor}; color:#1a1a1a; padding:1px 7px; border-radius:10px; font-size:10px; font-weight:700; margin-left:4px;">${muscle}</span>` : ''}</div>
        </div>
        <div class="plate-row">${plates}</div>`, entry, tSets)}
      </div>
      ${exBlockCollapsed(workout.id, entryKey) ? '' : `
      <div class="tier-body">
        ${renderCuesRow('lift:' + liftId)}
        ${needsReset
          ? `<div class="target-line" style="color:var(--reset-text); font-weight:600;">Reset triggered — missed Stage 3 last time. Enter a fresh working weight for Set 1; the rest will match it, and next time starts from it. Back to Stage 1: ${stageDef.sets}&times;${stageDef.reps}${stageDef.amrapLast ? ' (last set AMRAP)' : ''}</div>`
          : `<div class="target-line">Target: <span class="tv">${fmtWeight(targetLb)} ${weightUnitLabel()}</span>${dl.on ? '' : weightMark(targetLb, (lastLoggedLoad(workout.id, entryKey, cycle) || { weight: null }).weight)} &middot; ${tSets}&times;${tReps}${(stageDef.amrapLast && !dl.on) ? ' (last set AMRAP)' : ''}${stageDef.testNote ? ' &mdash; ' + stageDef.testNote : ''}${
              dl.on ? ` <span class="deload-flag">DELOAD</span> <span style="color:var(--text-faint); font-weight:500;">was ${fmtWeight(baseTargetLb)} &middot; ${stageDef.sets}&times;${stageDef.reps}</span>` : ''}</div>`
        }
        <div class="set-row" style="margin-bottom:8px; opacity:.6;">
          <div></div><div style="font-size:10px;color:var(--text-faint); font-weight:700;">WEIGHT</div><div style="font-size:10px;color:var(--text-faint); font-weight:700;">REPS</div><div></div>
        </div>
        ${setsHtml}
        ${renderSetExtrasFooter(workout.id, entryKey, entry, { tempo: tierTempo(workout, entryKey) })}
        ${repeatIdx >= 0 ? `<div style="margin:2px 0 10px;"><button class="btn btn-ghost btn-sm" onclick="repeatLastSet('${workout.id}','${entryKey}')">${icon('repeat')} REPEAT LAST SET</button></div>` : ''}
        ${entry.applied ? `
        <div class="suggestion-box applied">
          <div>
            <div class="sugtext">TM change queued for next workout</div>
            <div class="sugval">${displayedDelta >= 0 ? '+' : ''}${fmt(lbToDisplay(displayedDelta),1)} ${weightUnitLabel()}</div>
          </div>
          <button class="btn btn-sm" style="background:var(--good); color:#0c1b12; border-color:var(--good);" onclick="undoSuggestion('${workout.id}','${entryKey}','${liftId}')" title="Tap to undo">SET! (tap to undo)</button>
        </div>
        <div style="font-size:11px; color:var(--text-faint); margin-top:6px;">Locked in for next time — tap SET! to undo if you made a mistake.</div>`
        : sugg.eligible ? `
        <div class="suggestion-box">
          <div>
            <div class="sugtext">Suggested TM change (applies next workout)</div>
            <div class="sugval">+${fmt(lbToDisplay(sugg.lb),1)} ${weightUnitLabel()}</div>
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            <input type="number" step="0.5" value="${fmt(lbToDisplay(sugg.lb),1)}" id="sugg_${workout.id}_${entryKey}">
            <button class="btn btn-good btn-sm" onclick="applySuggestion('${workout.id}','${entryKey}','${liftId}')">APPLY</button>
          </div>
        </div>
        <div style="font-size:11px; color:var(--text-faint); margin-top:6px;">${sugg.note}</div>`
        : sugg.missed ? `<div style="font-size:11px; color:var(--bad); margin-top:6px; font-weight:600;">${sugg.note}</div>`
        : `<div style="font-size:11px; color:var(--text-faint); margin-top:6px;">${sugg.note}</div>`}
        ${/* The set weights are fixed, so this is how to move them when no increase was earned. */
          !entry.applied && !sugg.eligible && !needsReset && targetLb > 0 && offTarget ? `
        <div class="suggestion-box">
          <div><div class="sugtext">Change the training max next time?</div></div>
          <div style="display:flex; align-items:center; gap:8px;">
            <input type="number" step="0.5" placeholder="+/- ${weightUnitLabel()}" aria-label="Training max change for next time" value="" id="sugg_${workout.id}_${entryKey}">
            <button class="btn btn-sm" onclick="applySuggestion('${workout.id}','${entryKey}','${liftId}')">APPLY</button>
          </div>
        </div>` : ''}
      </div>`}
    </div>`;
}

function computeSuggestion(workout, tierKey, liftId, entry, stageDef) {
  const lastSet = entry.sets[entry.sets.length - 1];
  const isAmrap = stageDef.amrapLast;
  const tierGroup = tierGroupOf(tierKey);

  if (!isAmrap || lastSet.reps === '' || lastSet.reps === undefined) {
    return { lb: 0, eligible: false, missed: false, note: 'Log your AMRAP set to get a suggestion.' };
  }
  const extra = Number(lastSet.reps) - stageDef.reps;
  if (extra < 0) {
    return { lb: 0, eligible: false, missed: true, note: `Missed the AMRAP target by ${-extra} rep(s) — next workout moves to the next stage.` };
  }
  // Upper/lower is derived from the lift's muscle rather than read off a hand-set category flag.
  const bonus = amrapSuggestionLb(extra, liftLU(liftId), tierGroup);
  const lu = liftLU(liftId);
  return { lb: bonus, eligible: true, missed: false, note: `${extra} rep(s) over target on the AMRAP set (${lu ? lu + ' body' : 'unclassified'}, ${tierGroup}) → +${fmtLbShort(lbToDisplay(bonus))}${weightUnitLabel()} suggested.` };
}


// Accessories (T3) also progress through a 3-stage wave, but by TOTAL reps across all
// sets rather than a per-set target: Stage 1 = 60 total, Stage 2 = 45, Stage 3 = 30.
// Sets 1-4 are the "straight" sets; set 5+ are optional myorep bonus sets. Logging ANY
// reps in a myorep set signals the straight sets weren't enough to hit the total, so the
// following week's stage advances (or resets, if it happens again at Stage 3).
const T3_STAGE_TARGETS = [60, 45, 30];
function computeT3StageState(workoutId, entryKey, targetCycle) {
  let stage = 0;
  let needsReset = false;
  for (let c = freshBase(workoutId, targetCycle) + 1; c < targetCycle; c++) {
    needsReset = false;
    // Same trap as computeStageState, on the T3 stage ladder: reduced work would read as a failure.
    const log = progressionLogFor(c, workoutId);
    const entry = log && log.entries[entryKey];
    const hasData = entry && entry.sets && entry.sets.some(s => s.reps !== '' && s.reps !== undefined);
    if (!hasData) continue;
    const usedMyo = entry.sets.slice(4).some(s => s.reps !== '' && s.reps !== undefined && Number(s.reps) > 0);
    if (usedMyo) {
      if (stage === T3_STAGE_TARGETS.length - 1) {
        needsReset = true;
        stage = 0;
      } else {
        stage = stage + 1;
      }
    }
  }
  return { stage, needsReset };
}

function renderT3Block(workout, cycle, log, idx, name) {
  const entryKey = 't3_' + idx;
  const t3def = workout.t3[idx];
  const t3Mcolor = muscleColor(t3def.muscle);
  if (!log.entries[entryKey]) {
    log.entries[entryKey] = { sets: [{weight:'',reps:''},{weight:'',reps:''},{weight:'',reps:''},{weight:'',reps:''}], applied: false, appliedDeltaLb: null, appliedAdjustmentId: null };
  }
  const entry = log.entries[entryKey];
  if (entry.applied === undefined) entry.applied = false;

  const { stage: t3StageIdx, needsReset: stageNeedsReset } = computeT3StageState(workout.id, entryKey, cycle);
  // An accessory that's still being performed gets the same three scalings as anything else. T3 has
  // no `sets` field -- its four straight sets plus myoreps are the shape of the ladder itself -- so
  // the sets lever has nothing to act on here and the rep target carries the volume cut.
  const dl = workoutDeloadState(cycle, workout.id);
  const baseStageTarget = T3_STAGE_TARGETS[t3StageIdx];
  const stageTarget = dl.on ? deloadScaleCount(baseStageTarget, dl.style.repsPct) : baseStageTarget;
  // Ring height: the "weight" column holds a strap notch -- shown as typed, never unit-converted or
  // deload-scaled (a deload cuts the reps; a notch isn't a load to take a percentage of).
  const isRing = t3def.resType === 'ring';
  const baseEffectiveLb = isRing ? t3EffectiveRingNotch(workout, idx, entryKey, cycle) : t3EffectiveWeightLb(workout, idx, entryKey, cycle);
  const effectiveLb = (dl.on && baseEffectiveLb !== null && !isRing) ? deloadScaleWeightLb(baseEffectiveLb, dl.style.weightPct) : baseEffectiveLb;
  const shown = (v) => (v === '' || v === undefined || v === null) ? '' : (isRing ? v : lbToDisplay(v));
  const needsSeed = baseEffectiveLb === null || stageNeedsReset;

  if (needsSeed) {
    // mirror sets 2+ to set 1's weight, same pattern as the T1/T2 stage-3 reset
    const anchorW = entry.sets[0] ? entry.sets[0].weight : '';
    for (let i = 1; i < entry.sets.length; i++) entry.sets[i].weight = anchorW;
  }

  const totalReps = entry.sets.reduce((sum, s) => sum + (s.reps !== '' && s.reps !== undefined ? Number(s.reps) : 0), 0);
  const plates = T3_STAGE_TARGETS.map((tgt, i) => `<div class="plate ${i === t3StageIdx ? 'active' : ''}">${i+1}</div>`).join('');
  const achievement = computeT3Achievement(entry, stageTarget);
  const last = dl.on ? null : lastSameLoad(workout.id, entryKey, log,
    entry.sets.map(s => s.weight !== '' && s.weight !== undefined ? s.weight : needsSeed ? '' : effectiveLb), isRing ? 'ring' : 'weight');

  const setsHtml = entry.sets.map((s, i) => {
    const isSeedAnchor = needsSeed && i === 0;
    const isSeedMirror = needsSeed && i > 0;
    const isMyo = i >= 4;
    let wVal;
    const unlogged = s.weight === '' || s.weight === undefined;
    if (isSeedMirror || needsSeed) {
      wVal = unlogged ? '' : shown(s.weight);
    } else {
      wVal = unlogged ? shown(effectiveLb) : shown(s.weight);
    }
    const topLabel = isSeedAnchor
      ? setLabelRow(stageNeedsReset ? 'RESET' : '', 'var(--reset-text)', 2)
      : (isMyo ? setLabelRow('MYOREP SET', 'var(--myo)', 2) : '');

    // Per-set achievement indicator: green check on the set that first reached the
    // stage target within sets 1-2, yellow tilde if it took sets 3-4, red X on any
    // myorep set with reps entered. Non-achieving straight sets grey out (still fully
    // editable) once an achievement has been reached, to keep focus on what mattered.
    let hitMark = '&middot;', hitClass = '', rowGreyed = false;
    if (achievement.tier) {
      // Requisite reps already hit within the 4 straight sets — mark the achieving
      // set, and grey out everything else including myorep sets (no X mark for those,
      // since hitting it earlier means any myo entries after weren't actually needed).
      if (!isMyo && i === achievement.achievedAtIndex) {
        if (achievement.tier === 'green') { hitMark = '&#10003;'; hitClass = 'hit'; }
        else { hitMark = '~'; hitClass = 'tilde'; }
      } else {
        rowGreyed = true;
      }
    } else if (isMyo) {
      if (s.reps !== '' && s.reps !== undefined) { hitMark = '&#10007;'; hitClass = 'miss'; }
    }

    return `<div>
      ${topLabel}
      <div class="set-row ${rowGreyed ? 'set-greyed' : ''}">
        <div class="setnum">${i+1}</div>
        <input type="number" inputmode="${isRing ? 'numeric' : 'decimal'}" step="${isRing ? 1 : 0.5}" placeholder="${isRing ? 'notch' : 'wt'}"
          ${isRing ? `aria-label="Ring height (notch) for set ${i + 1}"` : ''} value="${wVal === '' ? '' : isRing ? escapeHtml(String(wVal)) : fmt(wVal,1)}"
          ${isSeedAnchor ? 'style="border-color:var(--reset-border); background:var(--reset-bg); font-weight:700;"' : ''}
          ${isSeedMirror ? 'readonly style="opacity:.65;"' : ''}
          ${/* Straight sets: the weight is set. It changes at the bottom of the block. */ !needsSeed && !isRing ? 'readonly' : ''}
          onchange="updateSet('${workout.id}','${entryKey}',${i},'weight',this.value)">
        <input type="number" inputmode="numeric" min="0" step="1" placeholder="reps" value="${s.reps !== '' && s.reps !== undefined ? s.reps : ''}"
          ${isMyo ? 'style="border-color:var(--myo);"' : ''}
          onchange="updateSet('${workout.id}','${entryKey}',${i},'reps',this.value)">
        <div class="hit-mark ${hitClass}">${hitMark}</div>
        ${last ? lastRepsMark(last.reps[i]) : ''}
      </div>
    </div>`;
  }).join('');

  const t3sugg = computeT3Suggestion(entry, stageTarget);
  const t3appliedClass = entry.applied ? 'applied' : '';
  const t3displayedDelta = entry.applied ? entry.appliedDeltaLb : null;
  const usedMyoThisWeek = entry.sets.slice(4).some(s => s.reps !== '' && s.reps !== undefined && Number(s.reps) > 0);

  let suggestionHtml = '';
  if (entry.applied) {
    suggestionHtml = `
      <div class="suggestion-box ${t3appliedClass}">
        <div>
          <div class="sugtext">${isRing ? 'Ring height queued for next workout' : 'Weight change queued for next workout'}</div>
          <div class="sugval">${isRing ? 'notch ' + escapeHtml(String(entry.appliedNotch)) : `${t3displayedDelta >= 0 ? '+' : ''}${fmt(lbToDisplay(t3displayedDelta),1)} ${weightUnitLabel()}`}</div>
        </div>
        <button class="btn btn-sm" style="background:var(--good); color:#0c1b12; border-color:var(--good);" onclick="undoT3Suggestion('${workout.id}','${entryKey}',${idx})" title="Tap to undo">SET! (tap to undo)</button>
      </div>
      <div style="font-size:11px; color:var(--text-faint); margin-top:6px;">Locked in for next time — tap SET! to undo if you made a mistake.</div>`;
  } else if (t3sugg.eligible) {
    suggestionHtml = `
      <div class="suggestion-box">
        <div>
          <div class="sugtext">Hit ${stageTarget}+ reps without needing myoreps — ${isRing ? 'move the rings a notch harder?' : 'increase?'}</div>
        </div>
        <div style="display:flex; align-items:center; gap:8px;">
          <input type="number" step="${isRing ? 1 : 0.5}" placeholder="${isRing ? 'notch' : '+ ' + weightUnitLabel()}" value="" id="t3sugg_${workout.id}_${entryKey}" style="width:64px;"${isRing ? ' aria-label="New notch"' : ''}>
          <button class="btn btn-good btn-sm" onclick="applyT3Suggestion('${workout.id}','${entryKey}',${idx})">APPLY</button>
        </div>
      </div>
      <div style="font-size:11px; color:var(--text-faint); margin-top:6px;">${isRing ? 'Which way is harder depends on the exercise and your straps, so you pick the notch.' : 'You choose the increase — accessory movements vary too much for a fixed suggestion.'}</div>`;
  } else if (usedMyoThisWeek) {
    suggestionHtml = `<div style="font-size:11px; color:var(--myo); margin-top:6px; font-weight:600;">Myorep set used — next workout moves to ${t3StageIdx === T3_STAGE_TARGETS.length - 1 ? (isRing ? 'a ring-height reset' : 'a weight reset') : 'Stage ' + (t3StageIdx + 2)}.</div>`;
  } else {
    suggestionHtml = `<div style="font-size:11px; color:var(--text-faint); margin-top:6px;">Target: ${stageTarget} total reps across your straight sets (1-4) to unlock a ${isRing ? 'ring-height' : 'weight-increase'} prompt.</div>`;
  }
  // The set weights are fixed, so this is the way to change them when the prompt above isn't offered.
  if (!isRing && !entry.applied && !t3sugg.eligible && countLoggedSets(entry) > 0) {
    suggestionHtml += `
      <div class="suggestion-box">
        <div><div class="sugtext">Change the weight next time?</div></div>
        <div style="display:flex; align-items:center; gap:8px;">
          <input type="number" step="0.5" placeholder="+/- ${weightUnitLabel()}" aria-label="Weight change for next time" value="" id="t3sugg_${workout.id}_${entryKey}" style="width:74px;">
          <button class="btn btn-sm" onclick="applyT3Suggestion('${workout.id}','${entryKey}',${idx})">APPLY</button>
        </div>
      </div>`;
  }

  return `
    <div class="tier-block${exBlockClass(workout.id, entryKey, entry, entry.sets.length)}" ${t3Mcolor ? `style="border-left: 4px solid ${t3Mcolor};"` : ''}>
      <div class="tier-head done-keep" ${t3Mcolor ? `style="background:${hexToRgba(t3Mcolor, 0.14)};"` : ''}>
        ${exBlockHead(workout.id, entryKey, `
        <div>
          <div class="tname">${escapeHtml(name)}</div>
          <div class="tmove">Accessory${t3def.muscle ? ` <span style="background:${t3Mcolor}; color:#1a1a1a; padding:1px 7px; border-radius:10px; font-size:10px; font-weight:700; margin-left:4px;">${t3def.muscle}</span>` : ''}</div>
        </div>
        <div class="plate-row">${plates}</div>`, entry, entry.sets.length)}
      </div>
      ${exBlockCollapsed(workout.id, entryKey) ? '' : `
      <div class="tier-body">
        ${renderCuesRow('t3:' + workout.id + ':' + idx)}
        ${needsSeed ? `<div class="target-line" style="color:var(--reset-text); font-weight:600;">${stageNeedsReset ? `Reset triggered — needed myoreps at Stage 3 last time. Enter a fresh ${isRing ? 'ring notch' : 'working weight'} for Set 1; the rest will match it. Back to Stage 1.` : `First time logging this — enter your ${isRing ? 'ring notch' : 'working weight'} for Set 1; the rest will match it.`}</div>` : `<div class="target-line">Target: <span class="tv">${stageTarget}</span> total reps (Stage ${t3StageIdx + 1})${
              dl.on ? ` <span class="deload-flag">DELOAD</span> <span style="color:var(--text-faint); font-weight:500;">was ${baseStageTarget}</span>` : ''}</div>`}
        <div class="set-row" style="margin-bottom:8px; opacity:.6;">
          <div></div><div style="font-size:10px;color:var(--text-faint); font-weight:700;">${isRing ? 'NOTCH' : 'WEIGHT'}</div><div style="font-size:10px;color:var(--text-faint); font-weight:700;">REPS</div><div></div>
        </div>
        ${setsHtml}
        ${lastTotalLine(last)}
        ${renderSetExtrasFooter(workout.id, entryKey, entry, { tempo: tierTempo(workout, entryKey) })}
        <div style="margin: 2px 0 12px;">
          <div class="row" style="margin-bottom:4px;">
            <span style="font-size:11px; color:var(--text-dim); font-weight:600; letter-spacing:0.03em;">TOTAL LOGGED</span>
            <span class="mono" style="font-size:13px; font-weight:700;">${totalReps} / ${stageTarget}</span>
          </div>
          <div style="background:var(--surface2); border-radius:20px; height:8px; overflow:hidden; border:1px solid var(--border-soft);">
            <div style="width:${Math.min(100, Math.round(totalReps / stageTarget * 100))}%; height:100%; background:${totalReps >= stageTarget ? 'var(--good)' : 'var(--accent)'}; border-radius:20px;"></div>
          </div>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="btn btn-ghost btn-sm" onclick="addT3Set('${workout.id}','${entryKey}')">+ ADD SET</button>
          ${entry.sets.length > 1 ? `<button class="btn btn-ghost btn-sm" style="color:var(--bad)" onclick="removeT3Set('${workout.id}','${entryKey}',${entry.sets.length - 1})">&minus; REMOVE LAST SET</button>` : ''}
          ${nextRepeatableSetIndex(entry) >= 0 ? `<button class="btn btn-ghost btn-sm" onclick="repeatLastSet('${workout.id}','${entryKey}')">${icon('repeat')} REPEAT LAST SET</button>` : ''}
        </div>
        ${suggestionHtml}
      </div>`}
    </div>`;
}

// Achievement tier for a T3 accessory, based on which set the cumulative reps first
// hit the stage target within: 'green' if reached within sets 1-2, 'yellow' if it took
// sets 3-4, null if the straight sets alone never got there.
function computeT3Achievement(entry, stageTarget) {
  let cumulative = 0;
  let achievedAtIndex = -1;
  const straightSets = entry.sets.slice(0, 4);
  for (let i = 0; i < straightSets.length; i++) {
    const r = straightSets[i].reps;
    if (r === '' || r === undefined) continue;
    cumulative += Number(r);
    if (cumulative >= stageTarget) { achievedAtIndex = i; break; }
  }
  let tier = null;
  if (achievedAtIndex === 0 || achievedAtIndex === 1) tier = 'green';
  else if (achievedAtIndex === 2 || achievedAtIndex === 3) tier = 'yellow';
  return { tier, achievedAtIndex };
}
function computeT3Suggestion(entry, stageTarget) {
  const achievement = computeT3Achievement(entry, stageTarget);
  const usedMyo = entry.sets.slice(4).some(s => s.reps !== '' && s.reps !== undefined && Number(s.reps) > 0);
  // A green check (hit within the first 2 sets) always unlocks the prompt, even if
  // myoreps got filled in anyway — yellow (took 3-4 sets) still requires no myo use.
  const eligible = achievement.tier === 'green' || (achievement.tier === 'yellow' && !usedMyo);
  return { eligible, achievement };
}

// ---- Superset completion (for greying out a finished pairing) ----
function isExerciseComplete(workout, cycle, log, key) {
  const sub = exSubOf(log, exSubEntryKey(workout, key));
  if (sub) return exSubComplete(sub);
  if (key === 't1' || key === 't2a' || key === 't2b' || key === 't2c') {
    const entry = log.entries[key];
    if (!entry || !entry.sets || entry.sets.length === 0) return false;
    const lastSet = entry.sets[entry.sets.length - 1];
    return lastSet.reps !== '' && lastSet.reps !== undefined;
  }
  if (key.indexOf('t3_') === 0) {
    const entry = log.entries[key];
    if (!entry) return false;
    const { stage } = computeT3StageState(workout.id, key, cycle);
    const stageTarget = T3_STAGE_TARGETS[stage];
    const totalReps = entry.sets.reduce((sum, s) => sum + (s.reps !== '' && s.reps !== undefined ? Number(s.reps) : 0), 0);
    return totalReps >= stageTarget;
  }
  const ex = (workout.exercises || []).find(e => e.id === key);
  if (is531Main(ex)) return progress531(log.entries[key], session531(workout, ex, cycle)).complete;
  if (isGz(ex)) return countLoggedSets(log.entries[key]) >= gzSetCount(workout, ex, cycle);
  if (ex && ex.assist) return countLoggedSets(log.entries[key]) >= (ex.setType === 'timed' ? 1 : assistSets531(workout, ex, cycle));
  if (ex) {
    const [tally, goal] = blockTally(workout, cycle, log, ex, log.entries[key], dayTargets(workout, cycle, log, ex).sets);
    return countLoggedSets(tally) >= goal;
  }
  return false;
}
function isSupersetComplete(workout, cycle, log, keys) {
  return keys.every(k => isExerciseComplete(workout, cycle, log, k));
}

// ---- Rest auto-start (opt-in, off by default -- see Setup -> General): superset-aware, so a
// paired T1+T3 (etc.) only starts rest once every member of the pairing has logged its round,
// not the instant the first one is entered.
// Which superset line (from workout.exerciseOrder) entryKey belongs to -- just [entryKey] if it
// isn't paired with anything.
function supersetLineFor(workout, entryKey) {
  if (!workout || !Array.isArray(workout.exerciseOrder)) return [entryKey];
  const line = rpOrderNow(workout).find(l => l.includes(entryKey));
  // Accessories done between main sets go by their gaps, not by any superset left from another cycle.
  const acc = line && is531Workout(workout) && !is531Main(getRpExercise(workout, entryKey));
  return !line || (acc && between531(workout, trainCycle())) ? [entryKey] : line;
}
// True once every member of entryKey's superset line has logged reps for round `idx`. A member
// with no set left at that index (it's already through all of its own sets) doesn't block the
// rest of the group from still triggering rest on their own later rounds.
function supersetRoundComplete(workout, log, entryKey, idx) {
  return supersetLineFor(workout, entryKey).every(k => {
    const entry = exSubOf(log, exSubEntryKey(workout, k)) || log.entries[k];
    if (!entry || !entry.sets[idx]) return true;
    return entry.sets[idx].reps !== '' && entry.sets[idx].reps !== undefined;
  });
}

// ---- Quick-add: repeat the last logged set's weight+reps (and RIR, for RP-style) into the next
// blank set, so identical straight sets don't need retyping every time.
function nextRepeatableSetIndex(entry) {
  if (!entry || !entry.sets || entry.sets.length < 2) return -1;
  let lastLoggedIdx = -1;
  for (let i = 0; i < entry.sets.length; i++) {
    if (entry.sets[i].reps !== '' && entry.sets[i].reps !== undefined) lastLoggedIdx = i;
  }
  if (lastLoggedIdx === -1) return -1;
  const nextIdx = lastLoggedIdx + 1;
  if (nextIdx >= entry.sets.length) return -1;
  if (entry.sets[nextIdx].reps !== '' && entry.sets[nextIdx].reps !== undefined) return -1;
  return nextIdx;
}
function repeatLastSet(workoutId, entryKey) {
  const log = getLog(trainCycle(), workoutId);
  const entry = log.entries[entryKey];
  const nextIdx = nextRepeatableSetIndex(entry);
  if (nextIdx === -1) return;
  const src = entry.sets[nextIdx - 1];
  entry.sets[nextIdx].weight = src.weight === '' || src.weight === undefined ? shownWeightLb(getWorkout(workoutId), log, entryKey, trainCycle()) : src.weight;
  entry.sets[nextIdx].reps = src.reps;
  saveState();
  if (restTimerSettings().autoStart && supersetRoundComplete(getWorkout(workoutId), log, entryKey, nextIdx)) startRestTimer();
  render();
}

// ---- event handlers for train tab ----
function updateSet(workoutId, entryKey, idx, field, value) {
  const log = getLog(trainCycle(), workoutId);
  stampDeloadOnLog(log, workoutId);
  const entry = log.entries[entryKey];
  if (!entry.sets[idx]) entry.sets[idx] = { weight: '', reps: '' };
  // A ring-height T3 stores a strap notch as typed -- no unit conversion.
  const workout = getWorkout(workoutId);
  const t3slot = entryKey.indexOf('t3_') === 0 && workout ? (workout.t3 || [])[Number(entryKey.slice(3))] : null;
  const isRing = !!(t3slot && t3slot.resType === 'ring');
  let justFilledReps = false;
  if (field === 'weight') {
    entry.sets[idx].weight = value === '' ? '' : isRing ? Number(value) : displayToLb(value);
    syncResetMax(workout, log, entryKey);
  }
  else {
    const wasBlank = entry.sets[idx].reps === '' || entry.sets[idx].reps === undefined;
    entry.sets[idx].reps = sanitizeReps(value);
    justFilledReps = wasBlank && entry.sets[idx].reps !== '';
    // The NOTCH box shows the notch to use until you change it; logging reps saves what it showed.
    const w0 = entry.sets[idx].weight;
    if (isRing && justFilledReps && (w0 === '' || w0 === undefined)) {
      const n = t3EffectiveRingNotch(workout, Number(entryKey.slice(3)), entryKey, trainCycle());
      if (n !== null && n !== '') entry.sets[idx].weight = n;
    } else if (justFilledReps && (w0 === '' || w0 === undefined)) {
      entry.sets[idx].weight = shownWeightLb(workout, log, entryKey, trainCycle());
    }
  }
  saveState();
  if (justFilledReps && restTimerSettings().autoStart && supersetRoundComplete(getWorkout(workoutId), log, entryKey, idx)) startRestTimer();
  render();
}
function addT3Set(workoutId, entryKey) {
  const log = getLog(trainCycle(), workoutId);
  log.entries[entryKey].sets.push({ weight: '', reps: '' });
  saveState(); render();
}
function removeT3Set(workoutId, entryKey, idx) {
  const log = getLog(trainCycle(), workoutId);
  log.entries[entryKey].sets.splice(idx, 1);
  saveState(); render();
}
function applySuggestion(workoutId, entryKey, liftId) {
  const log = getLog(trainCycle(), workoutId);
  const entry = log.entries[entryKey];
  if (entry.applied) return; // guard against double-apply
  const input = document.getElementById(`sugg_${workoutId}_${entryKey}`);
  const deltaLb = displayToLb(input.value);
  if (!deltaLb) { showToast('Enter how much to change it by'); return; }
  const m = ensureLiftMax(liftId, entryKey);
  const adjId = uid();
  // Dated to THIS session and applied strictly after it -- never affects the workout it was
  // earned in, and a second workout using the same LIFT picks it up at its own next session.
  // Dated rather than "cycle + 1" because the lift is shared: this workout's next ordinal means
  // nothing to another workout's count. Can't be queued twice for the same logged entry.
  m.adjustments.push({ id: adjId, fromDate: log.date || todayStr(), deltaLb });
  entry.applied = true;
  entry.appliedDeltaLb = deltaLb;
  entry.appliedAdjustmentId = adjId;
  saveState();
  showToast(`Queued: ${liftName(liftId, 'lift')} ${liftSchemeOf(entryKey).toUpperCase()} ${deltaLb > 0 ? '+' : ''}${fmt(lbToDisplay(deltaLb),1)} ${weightUnitLabel()} starting next workout`);
  render();
}
function undoSuggestion(workoutId, entryKey, liftId) {
  const log = getLog(trainCycle(), workoutId);
  const entry = log.entries[entryKey];
  if (!entry.applied) return;
  const m = liftMax(liftId, entryKey);
  if (m && Array.isArray(m.adjustments) && entry.appliedAdjustmentId) {
    m.adjustments = m.adjustments.filter(a => a.id !== entry.appliedAdjustmentId);
  }
  entry.applied = false;
  entry.appliedDeltaLb = null;
  entry.appliedAdjustmentId = null;
  saveState();
  showToast('Undone — back to suggestion');
  render();
}
function applyT3Suggestion(workoutId, entryKey, t3idx) {
  const log = getLog(trainCycle(), workoutId);
  const entry = log.entries[entryKey];
  if (entry.applied) return;
  const input = document.getElementById(`t3sugg_${workoutId}_${entryKey}`);
  const workout = getWorkout(workoutId);
  const t3def = workout.t3[t3idx];
  if (!Array.isArray(t3def.adjustments)) t3def.adjustments = [];
  const adjId = uid();
  if (t3def.resType === 'ring') {
    // An absolute notch, not a delta: see t3EffectiveRingNotch().
    const raw = input ? String(input.value || '').trim() : '';
    if (raw === '' || !isFinite(Number(raw))) { showToast('Enter the notch to move to'); return; }
    const notch = Number(raw);
    t3def.adjustments.push({ id: adjId, fromCycle: trainCycle() + 1, notch });
    entry.applied = true;
    entry.appliedNotch = notch;
    entry.appliedAdjustmentId = adjId;
    saveState();
    showToast(`Queued: ${t3def.name} at notch ${notch} starting next workout`);
    render();
    return;
  }
  const deltaLb = displayToLb(input.value || 0);
  if (!deltaLb) { showToast('Enter how much to change it by'); return; }
  t3def.adjustments.push({ id: adjId, fromCycle: trainCycle() + 1, deltaLb });
  entry.applied = true;
  entry.appliedDeltaLb = deltaLb;
  entry.appliedAdjustmentId = adjId;
  saveState();
  showToast(`Queued: ${t3def.name} ${deltaLb > 0 ? '+' : ''}${fmt(lbToDisplay(deltaLb),1)} ${weightUnitLabel()} starting next workout`);
  render();
}
function undoT3Suggestion(workoutId, entryKey, t3idx) {
  const log = getLog(trainCycle(), workoutId);
  const entry = log.entries[entryKey];
  if (!entry.applied) return;
  const workout = getWorkout(workoutId);
  const t3def = workout.t3[t3idx];
  if (Array.isArray(t3def.adjustments) && entry.appliedAdjustmentId) {
    t3def.adjustments = t3def.adjustments.filter(a => a.id !== entry.appliedAdjustmentId);
  }
  entry.applied = false;
  entry.appliedDeltaLb = null;
  entry.appliedNotch = null;
  entry.appliedAdjustmentId = null;
  saveState();
  showToast('Undone — back to suggestion');
  render();
}
function updateLogDate(workoutId, val) {
  const log = getLog(trainCycle(), workoutId);
  log.date = val;
  Object.keys(log.entries || {}).forEach(k => syncResetMax(getWorkout(workoutId), log, k));
  saveState();
}
function updateLogNotes(workoutId, val) {
  const log = getLog(trainCycle(), workoutId);
  log.notes = val;
  saveState();
}
function clearWorkoutLog(workoutId) {
  showConfirm('Clear all logged data for this workout this week?', () => {
    const log = getLog(trainCycle(), workoutId);
    Object.keys(log.entries || {}).forEach(k => { log.entries[k].sets = []; syncResetMax(getWorkout(workoutId), log, k); });
    delete STATE.logs[logKey(trainCycle(), workoutId)];
    getLog(trainCycle(), workoutId).date = NAV.trainView.date || todayStr();   // or what you re-log has no day
    saveState();
    render();
  });
}

// Renders a small label (RESET / AMRAP / MYO) aligned exactly over one column of a
// .set-row grid, so it lines up correctly regardless of viewport width.
function setLabelRow(text, color, col) {
  if (!text) return '';
  const cells = [1,2,3,4].map(c => c === col
    ? `<div style="font-size:9px; font-weight:800; color:${color}; letter-spacing:0.05em;">${text}</div>`
    : '<div></div>');
  return `<div class="set-row" style="margin-bottom:2px;">${cells.join('')}</div>`;
}

function escapeHtml(s) {
  if (s === null || s === undefined) return '';
  return String(s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
}
// A runtime string as a JS ARGUMENT inside an inline onclick="..." attribute.
//
// escapeHtml() is the wrong tool there and the failure is silent. An attribute value is HTML-decoded
// BEFORE the JS is parsed, so escapeHtml's `&#39;` turns back into an apostrophe and lands inside
// the JS string literal that was supposed to contain it:
//
//     onclick="removeOpenEntryTag('${escapeHtml(t)}')"   with t = rock'n'roll
//   → onclick="removeOpenEntryTag('rock&#39;n&#39;roll')"
//   → the parser hands JS:  removeOpenEntryTag('rock'n'roll')   ← SyntaxError, button does nothing
//
// That was live: a tag with an apostrophe could not be removed, and the only symptom was a console
// error nobody sees on a phone (2026-09-19).
//
// JSON.stringify produces the quotes and the escaping, so this is used WITHOUT quotes around it:
//
//     onclick="removeOpenEntryTag(${jsArg(t)})"
//
// The escapeHtml pass afterwards is still needed — it protects the attribute delimiter — but it now
// runs over a string that is already a valid JS literal, so decoding restores exactly that literal.
function jsArg(s) {
  return escapeHtml(JSON.stringify(s === null || s === undefined ? '' : String(s)));
}
function attachWorkoutLogHandlers(_workoutId) { /* using inline onclick/onchange, nothing extra needed */ }
// Setup is no longer one shared screen — each section with configurable parameters gets its
// own distinct page here, picked by NAV.setupContext (see openSetup()). Only that section's own
// parameters ever appear on it.
// The only remaining thing NAV.currentTab === 'setup' ever shows now — every other context this
// used to dispatch (Exercise/Notes/Schedule/Health) is a peer subtab within its own section
// instead (see openSetup()'s comment).
function renderSetup() {
  return renderHomeSetup();
}
// Exercise's own Setup: PLAN / MAXES / BUILDER / VIEW WORKOUTS / PLANNER / GENERAL. Nothing here
// applies outside Exercise — Rest Timer (the only thing GENERAL holds) is a training behavior,
// and the rest of these subtabs configure the weights/cardio/mobility/warmup workouts themselves.
// MAXES always shows both Training Maxes (per category) and Volume Landmarks (per muscle) now —
// Workout Style is chosen per-workout in Builder, so a plan can freely mix P-Zero (GZCL) and
// Hypertrophy-style workouts, and both kinds of target need somewhere to live.
function renderExerciseSetup() {
  let body = '';
  // Rounding LEADS this pane. It exists only to turn a training max into a weight you can actually
  // load on a bar, so every number below it is computed through it -- reading it first tells you
  // what the targets underneath are rounded to, instead of leaving you to find that in a drawer.
  // renderTMSetup() brings its own ROUNDING panel and heading -- it is the exercise library now,
  // not six fixed category buckets, so "TRAINING MAXES BY CATEGORY" described a shape that no
  // longer exists.
  if (NAV.setupSubtab === 'tm') body = renderTMSetup();
  else if (NAV.setupSubtab === 'builder') body = renderWorkoutBuilder();
  else if (NAV.setupSubtab === 'viewWorkouts') body = renderViewWorkouts();
  else if (NAV.setupSubtab === 'ladders') body = renderLaddersScreen();
  else if (NAV.setupSubtab === 'stacks') body = renderStacksBuilder();
  else if (NAV.setupSubtab === 'programs') body = renderWorkoutProgramsBuilder();
  // Anything else -- 'general', 'plan', 'planner', 'lifts' -- is a retired subtab riding in on a saved nav
  // snapshot, and lands on EXERCISES. GENERAL held the program cycle length, which rotations made
  // meaningless; its other tenants (units, rounding, rest behaviour) had already moved to where
  // each is used. A settings pane whose last setting governs nothing is not a settings pane.
  else body = renderTMSetup();

  // Three buttons. LINK NAMES is gone: it existed to reconcile free-text exercise names against the
  // library, and nothing types free text any more -- every slot names a real lift. A nickname on
  // the EXERCISES card covers the case it was really serving.
  return `<div class="screen">
    <div class="section-title">Builder</div>
    ${subNav(`
      <button class="${NAV.setupSubtab==='builder'?'active':''}" onclick="setSetupSubtab('builder')">WORKOUT</button>
      <button class="${NAV.setupSubtab==='viewWorkouts'?'active':''}" onclick="setSetupSubtab('viewWorkouts')">ALL WORKOUTS</button>
      <button class="${NAV.setupSubtab==='programs'?'active':''}" onclick="setSetupSubtab('programs')">PROGRAMS</button>
      <button class="${NAV.setupSubtab==='stacks'?'active':''}" onclick="setSetupSubtab('stacks')">STACKS</button>
      <button class="${NAV.setupSubtab==='tm'?'active':''}" onclick="setSetupSubtab('tm')">EXERCISES</button>
      <button class="${NAV.setupSubtab==='ladders'?'active':''}" onclick="setSetupSubtab('ladders')">LADDERS</button>
    `)}
    ${body}
  </div>`;
}

// BUILDER for the merged tab. Two PANELS rather than two tabs: building a workout and building a
// meal are the same act on different material, and they were only ever separate screens because
// they lived under separate tabs.
//
// Neither panel's own contents change -- each still renders its existing screen, with its existing
// subnav and its own existing subtab state (setupSubtab / healthSetupSubtab). Only the switch above
// them is new, which is why this merge costs no churn inside either one.
function renderFitnessSetup() {
  const panel = ['meals', 'supplements'].includes(NAV.setupPanel) ? NAV.setupPanel : 'workouts';
  // A segmented toggle, not loose buttons -- the same `.unit-toggle` control LB/KG uses. Buttons
  // sitting side by side read as independent actions; a segmented control reads as one choice with
  // several positions, which is what this is. It also does the real work of the screen: it cuts how
  // many subnav buttons you're choosing between at any moment.
  //
  // SUPPLEMENTS is a third POSITION here rather than a fourth tab inside DIET. It arrived as a tab
  // beside the meal builder on the reasoning that defining a regimen is the same act as building a
  // meal -- true, but it left DIET with four subnav buttons while this row had two, and a regimen
  // isn't a kind of food. Promoting it balances both rows and says what it is.
  const btn = (key, label) =>
    `<button class="${panel === key ? 'active' : ''}" onclick="setSetupPanel('${key}')">${label}</button>`;
  const switcher = `<div class="unit-toggle" style="margin:16px 0 4px; width:fit-content;">${btn('workouts', 'WORKOUT')}${btn('meals', 'DIET')}${btn('supplements', 'SUPPLEMENTS')}</div>`;
  // Every inner renderer returns a complete `.screen` with its own title -- splice the switcher in
  // just after that title rather than wrapping, so there's one header on the page, not two.
  const inner = panel === 'meals' ? renderHealthSetup()
              : panel === 'supplements' ? renderSupplementsPanel()
              : renderExerciseSetup();
  return inner.replace('</div>', '</div>' + switcher);
}
// The regimen with the screen chrome the other two panels bring themselves.
function renderSupplementsPanel() {
  return `<div class="screen">
    <div class="section-title">Builder</div>
    ${renderSupplements()}
  </div>`;
}
function setSetupPanel(p) { NAV.setupPanel = p; render(); }
// Home's own Setup: a full page (not a popup) for the app-wide Aesthetic/Accent Color choice, the
// LB/KG units choice and the Data controls (backup export/import, full reset) — nothing
// section-specific belongs here, only things that apply to the whole app.
//
// Units earned their place by that exact test: STATE.units governs body weight, measurements, lab
// results and barbell loads alike, so living under the exercise section's General pane meant an
// app-wide switch was reachable only from one section that happened to have a settings drawer.
function renderHomeSetup() {
  const defaultPage = STATE.settings.defaultPage || 'home';
  // No HEALTH & DIET: it merged into Health & Wellness, and a saved 'health' migrates to 'train'
  // on load (see migrateState()). PRODUCTIVITY is offered again -- it is a tile with its own
  // screens, so opening to it is a real choice.
  const pageOptions = [
    ['home', 'HOME'], ['schedule', 'PRODUCTIVITY'], ['train', 'HEALTH & FITNESS'],
    ['hobbies', 'HOBBIES'], ['notes', 'NOTES'], ['budget', 'FINANCIAL'],
  ];
  return `<div class="screen">
    <div class="section-title">Settings</div>
    <div class="subtle-label" style="margin:18px 0 10px;">DEFAULT PAGE</div>
    <div class="panel">
      <label class="field" style="margin-bottom:0;">
        <span class="lbl">Open to this page on launch</span>
        <select onchange="updateDefaultPage(this.value)">
          ${pageOptions.map(([val, label]) => `<option value="${val}" ${defaultPage === val ? 'selected' : ''}>${label}</option>`).join('')}
        </select>
      </label>
    </div>
    ${/* Handedness. Only the header moves today — the bottom bar is reachable either way and the
          in-screen controls are a much bigger sweep, so this is deliberately a first step rather
          than a half-finished one. See docs/ROADMAP.md. */ ''}
    <div class="subtle-label" style="margin:18px 0 10px;">HANDED</div>
    <div class="panel">
      <div class="row" style="margin-bottom:0;">
        <span class="lbl" style="margin-bottom:0;">Header buttons</span>
        <div class="unit-toggle">
          <button class="${handedness() === 'left' ? 'active' : ''}" onclick="setHandedness('left')">LEFTY</button>
          <button class="${handedness() === 'right' ? 'active' : ''}" onclick="setHandedness('right')">RIGHTY</button>
        </div>
      </div>
      <div style="font-size:11px; color:var(--text-faint); margin-top:8px;">Swaps Back/Forward with Home/Settings, so the pair you use most sits under your thumb. Only the top bar for now.</div>
    </div>
    ${/* How far an overspend follows you. The bar greys out the end of a month's income by what
          earlier months already spent; this decides how many earlier months get to do that. */ ''}
    <div class="subtle-label" style="margin:18px 0 10px;">OVERSPEND</div>
    <div class="panel">
      <div class="row" style="margin-bottom:0;">
        <span class="lbl" style="margin-bottom:0;">Carries forward</span>
        <div class="unit-toggle">
          <button class="${budgetCarryMode() === 'previous' ? 'active' : ''}" onclick="setBudgetCarryMode('previous')">ONE MONTH</button>
          <button class="${budgetCarryMode() === 'stacking' ? 'active' : ''}" onclick="setBudgetCarryMode('stacking')">STACKING</button>
        </div>
      </div>
      <div style="font-size:11px; color:var(--text-faint); margin-top:8px;">${budgetCarryMode() === 'stacking'
        ? 'A running debt: overspending adds to it, and a month that comes in under pays it down. It never goes below zero — you can clear it, not build credit. Honest, and harder to ignore.'
        : 'Only the month just gone greys out part of this month’s income. A bad month is paid for once.'}</div>
    </div>
    <div class="subtle-label" style="margin:18px 0 10px;">UNITS</div>
    <div class="panel">
      <div class="row" style="margin-bottom:0;">
        <span class="lbl" style="margin-bottom:0;">Weight &amp; length</span>
        <div class="unit-toggle">
          <button class="${STATE.units === 'lb' ? 'active' : ''}" onclick="setUnits('lb')">LB</button>
          <button class="${STATE.units === 'kg' ? 'active' : ''}" onclick="setUnits('kg')">KG</button>
        </div>
      </div>
      <div style="font-size:11px; color:var(--text-faint); margin-top:8px;">Applies everywhere a weight or a measurement is shown — body weight, measurements, lab results and lifts alike. Stored values never change; only how they're displayed.</div>
    </div>
    ${renderDailyTargetsSetting()}
    ${renderNaviPicker()}
    ${renderDebugClockSetting()}
    <div class="subtle-label" style="margin:18px 0 10px;">AESTHETIC</div>
    <div class="stack" id="aestheticOptions"></div>
    <div class="subtle-label" style="margin:22px 0 10px;">INTERFACE</div>
    <div class="panel">
      <button class="btn btn-block" onclick="resetUI()">RESET UI</button>
      <div style="font-size:11px; color:var(--text-faint); margin-top:8px;">Restores the default aesthetic/accent and Home screen's button and box layout — your logged data is never touched.</div>
    </div>
    <div class="subtle-label" style="margin:22px 0 10px;">DATA</div>
    <div class="panel">
      <div class="stack">
        <button class="btn btn-block" onclick="exportData()">EXPORT BACKUP (.json)</button>
        <button class="btn btn-block" onclick="document.getElementById('importFile').click()">IMPORT BACKUP</button>
        <input type="file" id="importFile" accept=".json" style="display:none" onchange="importData(event)">
        <button class="btn btn-danger btn-block" onclick="resetAllData()">RESET ALL DATA</button>
      </div>
    </div>
    <div class="subtle-label" style="margin:22px 0 10px;">CLOUD SYNC</div>
    <div class="panel">${renderCloudSyncPanel()}</div>
    ${renderCloudSyncModal()}
    <div class="subtle-label" style="margin:22px 0 10px;">REMINDER NOTIFICATIONS</div>
    <div class="panel">${renderReminderPushPanel()}</div>
    ${renderBuildStamp()}
  </div>`;
}
// Which build you are actually running. Read off the same <meta> stamp autoUpdate() compares, so it
// can't disagree with the thing that decides whether to reload -- and last on the page, because it
// is the answer to a question you only ask when something looks wrong.
function renderBuildStamp() {
  const meta = document.querySelector('meta[name="app-build"]');
  const build = meta ? (meta.getAttribute('content') || '') : '';
  if (!build) return '';
  return `
    <div style="margin:26px 0 0; text-align:center; font-family:var(--font-mono); font-size:10px;
                letter-spacing:0.08em; color:var(--text-faint);">
      LIFEMAN.EXE &middot; BUILD ${escapeHtml(build)}
    </div>`;
}
function updateDefaultPage(val) {
  STATE.settings.defaultPage = val;
  saveState();
  showToast('Default page updated');
}
// Only affects reminders created from this point forward -- like the charge name/amount case, an
// already-created reminder is independently editable and isn't silently rewritten by a later
// settings change.
function updateDefaultReminderTime(val) {
  STATE.settings.defaultReminderTime = val || '09:00';
  saveState();
}
// Notes has no Setup screen any more. It configured the twelve-colour tag palette, which the
// entry model retired: tags are freeform text now and colour is carried by the entry TYPE
// instead (see src/app-entries.js and docs/NOTES_SPEC.md).
function setSetupSubtab(t) { NAV.setupSubtab = t; render(); }
