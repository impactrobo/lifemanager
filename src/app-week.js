// ================= WEEK: the Wellness front page =================
//
// TODAY on top, then the week's days as headers that open, then what the week adds up to so far. A day is two columns:
// EXERCISE and MEALS, each a list of thin buttons with a + at the bottom.
//
// Exercise  the day's plan (phase + running programs), workouts you added to that date, and anything logged without a plan.
//           STATE.extraWorkouts: [{ id, date, kind: 'workout' | 'stack', refId }] -- added with +. plannedWorkoutsOn()
//           appends them, so Home and the Calendar see them too. Adding one starts no session: an empty log dated ahead
//           would take a session number and put progress out of order.
// Meals     planned meals with a box to tick, then whatever else you ate. Ticking copies the meal into that day's food
//           log, so its calories count; `pid` on the copied items is the plan slot it came from. Unticking takes it out.

// ---------------- Workouts you added to a day ----------------
function extraWorkoutsOn(dateStr) { return (STATE.extraWorkouts || []).filter(x => x.date === dateStr && (x.kind === 'stack' ? stackById(x.refId) : getWorkout(x.refId))); }
function extraPlanEntries(dateStr) { return expandStackPlanEntries(extraWorkoutsOn(dateStr).map(x => ({ id: x.id, kind: x.kind, refId: x.refId, minutes: null }))).map(e => Object.assign(e, { extra: true })); }
function addExtraWorkout(dateStr, kind, refId) {
  (STATE.extraWorkouts || (STATE.extraWorkouts = [])).push({ id: uid(), date: dateStr, kind, refId });
  UI.addWorkoutOn = null;
  saveState(); render();
}
function removeExtraWorkout(id) { STATE.extraWorkouts = (STATE.extraWorkouts || []).filter(x => x.id !== id); saveState(); render(); }

// ---------------- One day ----------------
// [{ name, status, open: onclick, stack, swapped, extraId }], in plan order, then sessions logged without a plan.
function weekWorkoutsOn(dateStr) {
  const planned = plannedWorkoutsOn(dateStr).filter(e => e.kind === 'workout' && e.refId), seen = {}, ids = new Set(), out = [];
  const extraOf = id => (STATE.extraWorkouts || []).some(x => x.id === id) ? id : null;
  planned.forEach(e => {
    const w = getWorkout(e.refId);
    if (!w) return;
    ids.add(w.id);
    const s = e.stackEntryId && stackById(e.stackId);
    if (!s) { out.push({ name: w.name, status: sessionStatus(w, dateStr), open: openWorkoutCall(w, dateStr), swapped: !!e.swappedFrom, extraId: extraOf(e.id) }); return; }
    if (seen[e.stackEntryId]) { seen[e.stackEntryId].members.push(w); return; }
    out.push(seen[e.stackEntryId] = { name: s.name, stack: true, members: [w], open: `openStackLog('${s.id}','${dateStr}','${e.stackEntryId}')`, extraId: extraOf(e.stackEntryId) });
  });
  out.forEach(x => { if (x.stack) x.status = stackDayStatus(x.members, dateStr); });
  workoutIdsLoggedOn(dateStr).forEach(id => {
    const w = !ids.has(id) && getWorkout(id), status = w && sessionStatus(w, dateStr);
    if (w && status !== 'empty') out.push({ name: w.name, status, open: openWorkoutCall(w, dateStr) });
  });
  return out;
}
function openWorkoutCall(w, dateStr) { return `${w.type === 'cardio' ? 'openCardioLog' : 'openWorkoutLog'}('${w.id}','${dateStr}')`; }
function foodLogOn(dateStr) { return STATE.diet.foodLog[dateStr] || []; }   // dietLogEntriesFor() creates the day; drawing shouldn't
// { planned: [{ pid, meal, items | null }], other: [{ group } | { single }] }
function weekMealsOn(dateStr) {
  const log = foodLogOn(dateStr);
  const planned = plannedMealsOn(dateStr).map(e => ({ pid: e.id, meal: STATE.diet.meals.find(m => m.id === e.mealId) })).filter(x => x.meal)
    .map(x => { const items = log.filter(i => i.pid === x.pid); return Object.assign(x, { items: items.length ? items : null }); });
  const shown = new Set(planned.map(x => x.pid));
  return { planned, other: dietLogGroups(log.filter(i => !i.pid || !shown.has(i.pid))) };
}
function tickPlannedMeal(dateStr, pid) {
  const x = weekMealsOn(dateStr).planned.find(m => m.pid === pid);
  if (!x) return;
  const undo = () => { STATE.diet.foodLog[dateStr] = foodLogOn(dateStr).filter(i => i.pid !== pid); saveState(); render(); };
  if (!x.items) { NAV.dietLogDate = dateStr; logMealItems(x.meal.items, x.meal.name, pid); saveState(); render(); return; }
  const amounts = l => JSON.stringify(l.map(i => [i.foodId, Number(i.qty), i.unit]));
  if (amounts(x.items) === amounts(x.meal.items)) undo();
  else showConfirm(`You changed the amounts in “${x.meal.name}”. Untick it and lose those changes?`, undo);
}
function calText(items) { return Math.round(computeMealTotals(items).cal || 0).toLocaleString(); }

function renderDayColumns(dateStr) {
  const day = JSON.stringify(dateStr).replace(/"/g, "'"), off = dayOffFor(dateStr), eff = exercisePlanInEffect(dateStr), works = weekWorkoutsOn(dateStr), meals = weekMealsOn(dateStr);
  const mark = { done: `<i class="day-mark done">${icon('check')}</i>`, partial: '<i class="day-mark partial" role="img" aria-label="Started"></i>', empty: '' };
  const exercise = works.map(x => `<div class="wk-row">
      <button class="day-item ${x.status}" onclick="${x.open}"><span>${x.swapped ? '<span class="swap-mark" title="Swapped for this day">\u21c4</span> ' : ''}${x.stack ? stackMark() + ' ' : ''}${escapeHtml(x.name)}</span>${mark[x.status]}</button>
      ${x.extraId && x.status === 'empty' ? `<button class="day-x" aria-label="Remove ${escapeHtml(x.name)} from this day" onclick="removeExtraWorkout('${x.extraId}')">${icon('close')}</button>` : ''}</div>`).join('');
  const rest = off ? `OFF \u00b7 ${escapeHtml(off.label)}` : works.length ? '' : eff.source === 'activeRest' ? 'Light activity' : eff.source === 'activeRestDeload' ? 'Deload week' : 'Rest';
  const planned = meals.planned.map(x => `<div class="wk-row">
      <button class="day-tick" role="checkbox" aria-checked="${!!x.items}" aria-label="Ate ${escapeHtml(x.meal.name)}" onclick="tickPlannedMeal(${day},'${x.pid}')"><i>${x.items ? icon('check') : ''}</i></button>
      <button class="day-item ${x.items ? 'done' : ''}" onclick="openMealSheet(${day},'plan','${x.pid}')"><span>${escapeHtml(x.meal.name)}</span><small>${calText(x.items || x.meal.items)}</small></button></div>`).join('');
  const other = meals.other.map(x => {
    const items = x.group ? x.group.items : [x.single], f = x.single && foodById(x.single.foodId);
    if (x.single && !f) return '';
    return `<div class="wk-row"><button class="day-item done" onclick="openMealSheet(${day},'${x.group ? 'group' : 'single'}','${x.group ? x.group.id : x.single.id}')"><span>${escapeHtml(x.group ? x.group.name : f.name)}</span><small>${calText(items)}</small></button></div>`;
  }).join('');
  const log = foodLogOn(dateStr), target = calorieTargetForDate(dateStr), due = meals.planned.flatMap(x => x.meal.items);
  const total = log.length ? `<button class="day-total" onclick="openMealSheet(${day},'totals')"><b class="mono">${calText(log)}</b>${target ? ` of ${Math.round(target.calories).toLocaleString()}` : ''} cal<i>\u203a</i></button>`
    : due.length ? `<div class="day-total">${calText(due)} cal planned</div>` : target ? `<div class="day-total">Target ${Math.round(target.calories).toLocaleString()} cal</div>` : '';
  const add = (label, call) => `<button class="day-add" aria-label="${label}" onclick="${call}">+</button>`;
  return `<div class="day-cols">
      <div><div class="subtle-label">EXERCISE</div>${rest ? `<div class="day-rest${off ? ' dayoff-text' : ''}">${rest}</div>` : ''}${exercise}${add('Add a workout', `openAddWorkout(${day})`)}</div>
      <div><div class="subtle-label">MEALS</div>${planned}${other}${add('Add a meal', `openMealSheet(${day},'new')`)}${total}</div>
    </div>`;
}
function dayTitle(dateStr, long) {
  const d = new Date(dateStr + 'T12:00:00'), name = MEAL_PLAN_DAY_LABELS[d.getDay()];
  return long ? `${name} ${fmtGoalDate(dateStr)}` : `${name.slice(0, 3)} ${d.getDate()}`;
}
function toggleWeekDay(dateStr) { VIEW.weekOpen = Object.assign({}, VIEW.weekOpen, { [dateStr]: !(VIEW.weekOpen || {})[dateStr] }); render(); }
function dayMoreButton(dateStr) { return `<button class="btn btn-sm btn-ghost day-more" onclick="openDaySheet('${dateStr}')" aria-label="Day options" title="Day off / swap">\u22ef</button>`; }
function renderTodayPanel() {
  const t = todayStr();
  return `<div class="panel train-day today-panel${dayOffFor(t) ? ' train-day-off' : ''}">
    <div class="day-top"><b>TODAY</b><span>${dayTitle(t, true)}</span>${dayMoreButton(t)}</div>${renderDayColumns(t)}</div>`;
}
function renderWeekDay(dateStr, today) {
  const isToday = dateStr === today, open = !isToday && (VIEW.weekOpen || {})[dateStr], off = dayOffFor(dateStr), works = weekWorkoutsOn(dateStr), m = weekMealsOn(dateStr);
  const n = m.planned.length + m.other.length, ate = m.planned.filter(x => x.items).length + m.other.length;
  const sum = [off ? 'OFF' : '', works.map(x => (x.status === 'done' ? '\u2713 ' : '') + escapeHtml(x.name)).join(', ') || (off ? '' : 'Rest'), n ? (ate ? `${ate}/${n} meals` : `${n} meal${n === 1 ? '' : 's'}`) : ''].filter(Boolean).join(' \u00b7 ');
  return `<div class="panel train-day week-day${off ? ' train-day-off' : ''}${dateStr < today ? ' past' : ''}">
    <div class="week-day-top"><button class="week-day-head" ${isToday ? 'onclick="window.scrollTo(0, 0)"' : `aria-expanded="${!!open}" onclick="toggleWeekDay('${dateStr}')"`}>
      <b>${dayTitle(dateStr)}</b><span>${sum}</span>${isToday ? '<em class="phase-chip phase-chip-current">TODAY</em>' : `<i>${open ? '&#9652;' : '&#9662;'}</i>`}</button>${open ? dayMoreButton(dateStr) : ''}</div>
    ${open ? renderDayColumns(dateStr) : ''}</div>`;
}

// ---------------- The screen ----------------
function renderTrainScreen() {
  const today = todayStr(), now = mondayOf(today);
  if (!NAV.trainWeekStart) NAV.trainWeekStart = now;
  const weekStart = NAV.trainWeekStart, days = Array.from({ length: 7 }, (_, i) => shiftDate(weekStart, i));
  // WEEK X / Y is read off the phase covering the week's Monday; a perpetual phase has a number but no total.
  const entry = exercisePlanInEffect(weekStart).entry, weekNo = entry ? weekOfPhase(entry, weekStart) : null, weekTotal = entry && !entry.perpetual ? entry.weeks : null;
  const range = `${fmtGoalDate(weekStart)} &ndash; ${fmtGoalDate(days[6])}`;
  return `
    <div class="screen">
      <div class="section-title">Health &amp; Wellness</div>
      ${renderTodayPanel()}
      ${renderOutOfPhaseBanner('workouts')}${renderRetestBanner()}
      <div class="week-selector">
        <div>
          <div class="subtle-label">${entry ? escapeHtml(entry.phase.label) : weekStart === now ? 'THIS WEEK' : 'WEEK'}</div>
          <div class="cycle-label">${weekNo != null ? `WEEK ${weekNo}${weekTotal ? ` <span style="color:var(--text-faint); font-size:16px;">/ ${weekTotal}</span>` : ''}` : range}</div>
          ${weekNo != null ? `<div style="font-size:11px; color:var(--text-faint);">${range}</div>` : ''}
        </div>
        <div class="cycle-btns">
          <button onclick="changeTrainWeek(-1)" aria-label="Week before">&#8249;</button>
          <button onclick="changeTrainWeek(1)" aria-label="Week after">&#8250;</button>
        </div>
      </div>
      ${weekStart === now ? '' : '<button class="btn btn-sm btn-ghost" style="margin-bottom:10px;" onclick="NAV.trainWeekStart=null; render();">BACK TO THIS WEEK</button>'}
      ${renderRunStrip(weekStart)}
      <div class="week-days">${days.map(d => renderWeekDay(d, today)).join('')}</div>
      ${renderWeekOutput(weekStart)}
    </div>
    ${renderDaySheet()}${renderAddWorkoutSheet()}${renderMealSheet()}`;
}

// ---------------- What the week adds up to ----------------
// STARTING OUTPUT's layout (app-block-stats.js), with what you've done instead of what the block plans.
function weekOutput(weekStart) {
  const to = shiftDate(weekStart, 6), rows = computeVolumeForWeek(weekStart), cardio = { hiit: 0, liss: 0, n: 0, noTime: 0 };
  workoutsByType('cardio').forEach(w => logsForWorkoutBetween(w.id, weekStart, to).forEach(l => {
    const min = Number(l.actualMinutes) || 0;
    if (!min && !(Number(l.actualDistance) > 0)) return;
    cardio.n++; if (min) cardio[w.style === 'Interval' ? 'hiit' : 'liss'] += min; else cardio.noTime++;
  }));
  return { rows, cardio, sets: rows.reduce((t, r) => t + r.sets, 0) };
}
function toggleWeekOutput() { VIEW.weekOutputOpen = !VIEW.weekOutputOpen; render(); }
function renderWeekOutput(weekStart) {
  const { rows, cardio, sets } = weekOutput(weekStart), open = VIEW.weekOutputOpen, min = cardio.hiit + cardio.liss, r = Math.round;
  const sum = [sets ? `${r(sets)} sets` : '', min ? `${r(min)} min cardio` : ''].filter(Boolean).join(' \u00b7 ') || 'nothing logged yet';
  const head = `<button class="stats-head" aria-expanded="${!!open}" onclick="toggleWeekOutput()"><b>WEEK\u2019S OUTPUT</b><span>${sum}</span><i>${open ? '&#9650;' : '&#9660;'}</i></button>`;
  if (!open) return `<div class="block-stats">${head}</div>`;
  // Zones are facts about a number, not marks against you: the week still has days left in it.
  const line = m => {
    const v = rows.find(x => x.muscle === m) || { sets: 0, days: 0 }, lm = STATE.muscleLandmarks[m];
    const zone = !lm || !v.sets ? '' : v.sets < lm.mev ? 'below MEV' : v.sets > lm.mrv ? 'over MRV' : v.sets >= lm.mavLo && v.sets <= lm.mavHi ? 'in MAV' : 'above MEV';
    return `<div class="stats-row"${v.sets ? '' : ' style="opacity:.55;"'}><span><i style="background:${muscleColor(m)};"></i>${m}</span>${renderFreqBar(v.days || 0, lm)}<b class="mono">${v.sets}<small>${zone}</small></b></div>`;
  };
  return `<div class="block-stats">${head}
    <div class="phase-cal-note">What you\u2019ve logged, ${fmtGoalDate(weekStart)} to ${fmtGoalDate(shiftDate(weekStart, 6))}.</div>
    <div class="subtle-label">SETS PER MUSCLE</div>${MUSCLE_GROUPS.map(line).join('')}
    <div class="phase-cal-note">Small cells are days trained, with the suggested range outlined.</div>
    <div class="subtle-label">CARDIO MINUTES</div>
    <div class="stats-row"><span>HIIT</span><b class="mono">${r(cardio.hiit)}</b></div>
    <div class="stats-row"><span>LISS</span><b class="mono">${r(cardio.liss)}</b></div>
    <div class="stats-row"><span>Total</span><b class="mono">${r(min)}<small>${cardio.n} session${cardio.n === 1 ? '' : 's'}</small></b></div>
    ${cardio.noTime ? `<div class="phase-cal-note">${cardio.noTime} logged with distance only, so no minutes.</div>` : ''}
    <button class="btn btn-ghost btn-sm" style="margin-top:8px;" onclick="UI.landmarksOpen=!UI.landmarksOpen; render();">${UI.landmarksOpen ? 'HIDE LANDMARKS' : 'LANDMARKS'}</button>
    ${UI.landmarksOpen ? renderVolumeLandmarksSetup() : ''}</div>`;
}

// ---------------- + workout ----------------
function weekSheet(title, label, close, body, foot) {
  return `<div class="modal-overlay phase-modal" onclick="if(event.target===this) ${close}">
      <div class="phase-modal-box day-sheet" role="dialog" aria-label="${label}">
        <div class="phase-modal-head"><div class="phase-label" style="border:0;">${title}</div>
          <button class="icon-btn" onclick="${close}" title="Close" aria-label="Close">${icon('close')}</button></div>
        <div class="phase-modal-body">${body}</div>${foot ? `<div class="phase-modal-foot">${foot}</div>` : ''}</div></div>`;
}
function openAddWorkout(dateStr) { UI.addWorkoutOn = dateStr; render(); }
function renderAddWorkoutSheet() {
  const d = UI.addWorkoutOn;
  if (!d) return '';
  const there = new Set(plannedWorkoutsOn(d).map(e => e.refId).concat([...workoutIdsLoggedOn(d)].filter(id => { const w = getWorkout(id); return w && sessionStatus(w, d) !== 'empty'; })));
  const list = (label, kind, all) => all.length ? `<div class="subtle-label" style="margin:12px 0 6px;">${label}</div><div class="swap-list">${all.map(x =>
    `<button class="btn btn-sm swap-pick" onclick="addExtraWorkout('${d}','${kind}','${x.id}')">${escapeHtml(x.name)}</button>`).join('')}</div>` : '';
  const body = ['weights', 'cardio', 'mobility', 'warmup'].map(t => list(WORKOUT_TYPE_LABELS[t].toUpperCase(), 'workout', workoutsByType(t).filter(w => !there.has(w.id)))).join('')
    + list('STACKS', 'stack', allStacks().filter(s => stackMembers(s).length && !stackMembers(s).some(w => there.has(w.id))));
  return weekSheet(`Add a workout \u00b7 ${dayTitle(d)}`, 'Add a workout', 'UI.addWorkoutOn=null; render();',
    (body ? '<div class="phase-cal-note">Only for this day. Your plan stays the same.</div>' + body : '<div class="phase-cal-note">Nothing left to add. Build a workout first.</div>')
    + `<button class="btn btn-ghost btn-sm" style="margin-top:14px;" onclick="UI.addWorkoutOn=null; setFitnessSubtab('builder');">OPEN BUILDER</button>`);
}

// ---------------- Meals: one sheet, five views ----------------
// UI.mealSheet = { kind: 'plan' | 'group' | 'single' | 'new' | 'totals', id }, for the day in NAV.dietLogDate.
// 'new' is a meal made on the spot: VIEW.mealNow = { date, items, name, save }. Closing keeps it, so a stray tap loses nothing.
function openMealSheet(dateStr, kind, id) {
  NAV.dietLogDate = dateStr;
  VIEW.dietLogSearchQuery = ''; VIEW.dietLogActiveCategory = null;
  if (kind === 'new' && (!VIEW.mealNow || VIEW.mealNow.date !== dateStr)) VIEW.mealNow = { date: dateStr, items: [], name: '', save: false };
  UI.mealSheet = { kind, id: id || null };
  render();
}
function closeMealSheet() { UI.mealSheet = null; render(); }
function addFoodToMealNow(foodId) {
  const food = foodById(foodId);
  if (!food || !VIEW.mealNow) return;
  VIEW.mealNow.items.push({ id: uid(), foodId, ...startingPortion(food) });
  VIEW.dietLogActiveCategory = null; VIEW.dietLogSearchQuery = '';
  render();
}
function mealNowItem(id) { return VIEW.mealNow.items.find(x => x.id === id); }
function setMealNowQty(id, val) { mealNowItem(id).qty = val === '' ? '' : Number(val); render(); }
function setMealNowUnit(id, val) { const it = mealNowItem(id), food = foodById(it.foodId); if (food) it.qty = convertFoodQty(food, it.qty, it.unit, val); it.unit = val; render(); }
function dropMealNowItem(id) { VIEW.mealNow.items = VIEW.mealNow.items.filter(x => x.id !== id); render(); }
function keepMeal(name, items) {
  const now = nowDate().toISOString();
  STATE.diet.meals.push({ id: uid(), name, items: items.map(i => ({ id: uid(), foodId: i.foodId, qty: Number(i.qty) || 0, unit: i.unit })), createdAt: now, updatedAt: now });
}
function submitMealNow() {
  const m = VIEW.mealNow;
  if (!m || !m.items.length) return;
  const only = m.items.length === 1 && foodById(m.items[0].foodId), name = m.name.trim() || (only ? only.name : 'Quick meal');
  logMealItems(m.items, name);
  if (m.save) keepMeal(name, m.items);
  VIEW.mealNow = null; UI.mealSheet = null;
  saveState(); showToast(m.save ? 'Added, and saved to your meals' : 'Added'); render();
}
function saveLoggedMeal(g) {
  const items = foodLogOn(NAV.dietLogDate).filter(i => i.g === g);
  if (!items.length) return;
  keepMeal(items[0].gname || 'Meal', items);
  saveState(); showToast('Saved to your meals'); render();
}
function renderMealSheet() {
  const s = UI.mealSheet, d = NAV.dietLogDate;
  if (!s || !d) return '';
  const log = foodLogOn(d), sheet = (title, body, foot) => weekSheet(title, 'Meal', 'closeMealSheet()', body, foot);
  const sum = items => { const t = computeMealTotals(items); return `<div class="meal-sum"><b class="mono">${Math.round(t.cal || 0)} cal</b> P ${roundMacro(t.protein)}g \u00b7 C ${roundMacro(t.carb)}g \u00b7 F ${roundMacro(t.fat)}g</div>`; };
  if (s.kind === 'totals') return log.length ? sheet(`Food \u00b7 ${dayTitle(d)}`, renderDietTotals(d)) : '';
  if (s.kind === 'new') {
    const m = VIEW.mealNow;
    if (!m) return '';
    return sheet(`Add a meal \u00b7 ${dayTitle(d)}`, `
      ${STATE.diet.meals.length ? `<label class="field"><span class="lbl">One of your meals</span>
        <select onchange="if(this.value){UI.mealSheet=null; logSavedMeal(this.value);}"><option value="">Choose…</option>${STATE.diet.meals.map(x => `<option value="${x.id}">${escapeHtml(x.name)}</option>`).join('')}</select></label>` : ''}
      <label class="field" style="margin-bottom:8px;"><span class="lbl">${STATE.diet.meals.length ? 'Or add foods' : 'Add foods'}</span>
        <input type="text" placeholder="Search foods…" value="${escapeHtml(VIEW.dietLogSearchQuery)}" oninput="onLogSearchInput(this.value)"></label>
      <div id="dietLogFoodPicker">${VIEW.dietLogSearchQuery.trim() ? renderFoodSearchResults(VIEW.dietLogSearchQuery, 'addFoodToMealNow') : renderLogCategoryPicker()}</div>
      <div class="stack" style="margin-top:10px;">${m.items.map(i => renderFoodAmountRow(i, 'setMealNowQty', 'setMealNowUnit', 'dropMealNowItem')).join('')}</div>
      ${m.items.length ? `${sum(m.items)}
        <label class="field"><span class="lbl">Name (optional)</span><input type="text" value="${escapeHtml(m.name)}" placeholder="Quick meal" onchange="VIEW.mealNow.name=this.value"></label>
        <label class="meal-keep"><input type="checkbox" ${m.save ? 'checked' : ''} onchange="VIEW.mealNow.save=this.checked"> Save it to my meals too</label>` : ''}`,
      `<button class="btn btn-primary" style="flex:1;" ${m.items.length ? '' : 'disabled'} onclick="submitMealNow()">ADD TO ${d === todayStr() ? 'TODAY' : dayTitle(d).toUpperCase()}</button>`);
  }
  const plan = s.kind === 'plan' && weekMealsOn(d).planned.find(x => x.pid === s.id);
  if (plan && !plan.items) return sheet(escapeHtml(plan.meal.name), `${plan.meal.items.map(i => { const f = foodById(i.foodId); return f ? `<div class="row"><span>${escapeHtml(f.name)}</span><span class="mono">${i.qty} ${escapeHtml(foodAmountLabel(f, i.qty, i.unit))}</span></div>` : ''; }).join('')}${sum(plan.meal.items)}
      <div class="phase-cal-note">Planned. Tick it once you\u2019ve eaten it, then you can change the amounts.</div>`, `<button class="btn btn-primary" style="flex:1;" onclick="tickPlannedMeal('${d}','${s.id}')">I ATE THIS</button>`);
  const items = s.kind === 'single' ? log.filter(i => i.id === s.id) : plan ? plan.items : log.filter(i => i.g === s.id);
  if (!items.length) return '';
  const g = items[0].g, food = foodById(items[0].foodId);
  return sheet(escapeHtml(g ? items[0].gname || 'Meal' : food ? food.name : 'Food'), `<div class="stack">${items.map(renderLogItemRow).join('')}</div>${g ? sum(items) : ''}`,
    g ? `<button class="btn btn-ghost" style="color:var(--bad);" onclick="removeLogGroup('${g}')">REMOVE</button>${STATE.diet.meals.some(m => m.name === items[0].gname) ? '' : `<button class="btn" style="flex:1;" onclick="saveLoggedMeal('${g}')">SAVE TO MY MEALS</button>`}` : '');
}
