// ================= BUILDER: the front door to everything you make =================
//
// One row, two halves: TRAINING (Programs, Exercises) and DIET (Meals, Meal plans). Each opens on a list with one
// + NEW. Tapping something opens it as its own page, with a way back; the row hides while a page is open.
//
// Where you are is still the older trio (setupPanel / setupSubtab / healthSetupSubtab), so links and saved positions keep
// working; builderSection() reads them. WHICH item is open lives in VIEW and rides in history as NAV.builderItem.

function builderSection() {
  if (NAV.setupPanel === 'meals') return NAV.healthSetupSubtab === 'plans' ? 'mealplans' : 'meals';
  if (NAV.setupPanel === 'supplements') return 'meals';
  return ['programs', 'builder', 'viewWorkouts', 'stacks'].includes(NAV.setupSubtab) ? 'programs' : 'exercises';
}
// A section button always lands on that section's list.
function openBuilderSection(key) {
  clearBuilderItem();
  NAV.setupPanel = key === 'meals' || key === 'mealplans' ? 'meals' : 'workouts';
  if (key === 'programs') NAV.setupSubtab = 'programs';
  else if (key === 'exercises') NAV.setupSubtab = 'tm';
  else NAV.healthSetupSubtab = key === 'mealplans' ? 'plans' : 'meals';
  render();
}
function clearBuilderItem() { VIEW.wpEditId = null; VIEW.stackEditId = null; VIEW.exerciseId = null; VIEW.mealPlanId = null; VIEW.runForm = null; VIEW.tpl531 = null; VIEW.tplGz = null; }
function builderOpenWorkout() { return NAV.setupSubtab === 'builder' ? getWorkout(VIEW.builderSelected[VIEW.builderType]) : null; }
// 'program:<id>' and so on, or null on a list.
function builderItemKey() {
  if (NAV.currentTab !== 'train' || NAV.fitnessSubtab !== 'builder') return null;
  const s = builderSection(), w = s === 'programs' && builderOpenWorkout();
  if (w) return 'workout:' + w.id;
  if (s === 'programs') return VIEW.wpEditId ? 'program:' + VIEW.wpEditId : VIEW.stackEditId ? 'stack:' + VIEW.stackEditId : null;
  if (s === 'exercises') return VIEW.exerciseId && NAV.setupSubtab !== 'ladders' ? 'exercise:' + VIEW.exerciseId : null;
  return s === 'mealplans' && VIEW.mealPlanId ? 'mealplan:' + VIEW.mealPlanId : null;
}
function restoreBuilderItem(key) {
  const [kind, id] = String(key || '').split(/:(.*)/s), w = kind === 'workout' && getWorkout(id);
  if (w) { VIEW.builderType = w.type; VIEW.builderSelected[w.type] = id; return; }   // the program behind it stays open
  clearBuilderItem();
  if (kind === 'program') VIEW.wpEditId = id;
  else if (kind === 'stack') VIEW.stackEditId = id;
  else if (kind === 'exercise') VIEW.exerciseId = id;
  else if (kind === 'mealplan') VIEW.mealPlanId = id;
}

function renderFitnessSetup() {
  const s = builderSection(), page = renderBuilderPage(s);
  if (page) return `<div class="screen"><button class="btn btn-ghost btn-sm builder-back" onclick="${page.back}">&#8249; ${escapeHtml(page.to)}</button>${page.body}</div>${renderBuilderNewSheet()}`;
  const btn = (key, label) => `<button class="${s === key ? 'active' : ''}" ${s === key ? 'aria-current="true"' : ''} onclick="openBuilderSection('${key}')">${label}</button>`;
  const body = s === 'programs' ? renderTrainingList() : s === 'exercises' ? renderExerciseList() : s === 'meals' ? renderMealsList() : renderMealPlansList();
  return `<div class="screen">
      <div class="section-title">Builder</div>
      <div class="builder-nav">
        <div><span class="subtle-label">TRAINING</span><div class="unit-toggle">${btn('programs', 'PROGRAMS')}${btn('exercises', 'EXERCISES')}</div></div>
        <div><span class="subtle-label">DIET</span><div class="unit-toggle">${btn('meals', 'MEALS')}${btn('mealplans', 'MEAL PLANS')}</div></div>
      </div>
      ${body}
    </div>${renderBuilderNewSheet()}`;
}
// { back, to, body } when something is open, or null.
function renderBuilderPage(s) {
  if (s === 'programs') {
    const w = builderOpenWorkout(), p = workoutProgramById(VIEW.wpEditId), st = stackById(VIEW.stackEditId);
    if (w) return { back: 'closeBuilderWorkout()', to: p && wpWorkouts(p).includes(w) ? p.name : 'PROGRAMS', body: renderWorkoutBuilder() };
    const list = { back: "openBuilderSection('programs')", to: 'PROGRAMS' };
    if (VIEW.tpl531 || VIEW.tplGz) return Object.assign(list, { body: renderTemplates531() + renderTemplatesGz() });
    if (p) return Object.assign(list, { body: renderProgramPage(p) });
    if (st) return Object.assign(list, { body: renderStackPage(st) });
  }
  if (s === 'exercises') {
    const list = { back: "openBuilderSection('exercises')", to: 'EXERCISES' }, l = liftById(VIEW.exerciseId);
    if (NAV.setupSubtab === 'ladders') return Object.assign(list, { body: renderLaddersScreen() });
    if (l) return Object.assign(list, { body: renderExercisePage(l) });
  }
  const meals = { back: "openBuilderSection('meals')", to: 'MEALS' };
  if (s === 'meals' && NAV.setupPanel === 'supplements') return Object.assign(meals, { body: renderSupplements() });
  if (s === 'meals' && NAV.healthSetupSubtab === 'myfoods') return Object.assign(meals, { body: renderMyFoodsTab() });
  if (s === 'meals' && NAV.setupPanel === 'meals' && NAV.healthSetupSubtab === 'builder' && VIEW.mealBuilderDraft) return { back: 'leaveMealDraft()', to: 'MEALS', body: renderMealBuilderForm() };
  const plan = s === 'mealplans' && mealPlanById(VIEW.mealPlanId);
  return plan ? { back: "openBuilderSection('mealplans')", to: 'MEAL PLANS', body: renderMealPlanPage(plan) } : null;
}
function closeBuilderWorkout() {
  const w = builderOpenWorkout(), p = workoutProgramById(VIEW.wpEditId);
  if (!p || !w || !wpWorkouts(p).includes(w)) clearBuilderItem();
  NAV.setupSubtab = 'programs';
  render();
}

// ---------------- Type and format ----------------
// Type is what kind of work it is; format is the method. Anything finer (Jacked & Tan, BBB) is the name's job.
function workoutFormat(w) {
  if (w.type === 'weights') return isFreeEntry(w) ? 'Free' : is531Workout(w) ? '5/3/1' : isGzWorkout(w) || w.t1 ? 'GZCL' : 'RP';
  if (w.type !== 'cardio') return '';
  return w.programTag === 'C25K' ? 'Couch to 5K' : w.programTag ? 'Triathlon' : w.style === 'Interval' ? 'Intervals' : 'Steady';
}
// A program is the type it's mostly for: any lifting makes it Strength. Its format is its commonest one.
function programKind(p) {
  const list = wpWorkouts(p), type = ['weights', 'cardio', 'mobility', 'warmup'].find(t => list.some(w => w.type === t)) || '';
  const n = {};
  list.filter(w => w.type === type).forEach(w => { const f = workoutFormat(w); if (f) n[f] = (n[f] || 0) + 1; });
  return { type, format: Object.keys(n).sort((a, b) => n[b] - n[a])[0] || (p.rp ? 'RP' : '') };
}
function kindText(k) { return [k.type ? WORKOUT_TYPE_LABELS[k.type] : '', k.format].filter(Boolean).join(' \u00b7 '); }
function oneOffWorkouts() {
  const filed = new Set(allWorkoutPrograms().flatMap(p => wpWorkouts(p).map(w => w.id)));
  return STATE.workouts.filter(w => !filed.has(w.id));
}

// ---------------- PROGRAMS: programs, one-offs, stacks ----------------
function setBuilderFilter(field, value) {
  VIEW.builderFilter = Object.assign({ type: '', format: '', q: '' }, VIEW.builderFilter, { [field]: value }, field === 'type' ? { format: '' } : {});
  render();
}
function setBuilderQuery(q) {
  VIEW.builderFilter = Object.assign({ type: '', format: '' }, VIEW.builderFilter, { q });
  const box = document.getElementById('trainingResults');   // patched, so the search box keeps the keyboard
  if (box) box.innerHTML = trainingResultsHtml();
}
function renderTrainingList() {
  const f = Object.assign({ type: '', format: '', q: '' }, VIEW.builderFilter);
  const kinds = allWorkoutPrograms().map(programKind).concat(oneOffWorkouts().map(w => ({ type: w.type, format: workoutFormat(w) })));
  const types = ['weights', 'cardio', 'mobility', 'warmup'].filter(t => t === f.type || kinds.some(k => k.type === t));
  const formats = [...new Set(kinds.filter(k => k.format && (!f.type || k.type === f.type)).map(k => k.format))].sort();
  const many = allWorkoutPrograms().length + STATE.workouts.length > 1;
  return `${builderHead('PROGRAMS', 'openBuilderNew()')}
    ${many ? `<input type="text" class="builder-search" placeholder="Search programs and workouts…" aria-label="Search programs and workouts" value="${escapeHtml(f.q)}" oninput="setBuilderQuery(this.value)">
    <div class="field-row">
      <select aria-label="Type" onchange="setBuilderFilter('type', this.value)"><option value="">All types</option>${types.map(t => `<option value="${t}" ${t === f.type ? 'selected' : ''}>${WORKOUT_TYPE_LABELS[t]}</option>`).join('')}</select>
      <select aria-label="Format" onchange="setBuilderFilter('format', this.value)"><option value="">All formats</option>${formats.map(x => `<option ${x === f.format ? 'selected' : ''}>${x}</option>`).join('')}</select>
    </div>` : ''}
    <div id="trainingResults">${trainingResultsHtml()}</div>`;
}
function builderHead(label, call) {
  return `<div class="row builder-head"><div class="subtle-label" style="margin-bottom:0;">${label}</div><button class="btn btn-sm btn-primary" onclick="${call}">+ NEW</button></div>`;
}
function trainingResultsHtml() {
  const f = Object.assign({ type: '', format: '', q: '' }, VIEW.builderFilter), q = f.q.trim().toLowerCase();
  const fits = (name, k) => (!q || name.toLowerCase().includes(q)) && (!f.type || k.type === f.type) && (!f.format || k.format === f.format);
  const order = ['weights', 'cardio', 'mobility', 'warmup', ''], sortKey = (k, name) => order.indexOf(k.type) + k.format + '\u0000' + name.toLowerCase();
  const running = p => { const r = latestRun(p.id); return r && runEnd(r) >= todayStr() ? 0 : 1; };
  const programs = allWorkoutPrograms().filter(p => fits(p.name, programKind(p)))
    .sort((a, b) => running(a) - running(b) || sortKey(programKind(a), a.name).localeCompare(sortKey(programKind(b), b.name)));
  const kind = w => ({ type: w.type, format: workoutFormat(w) }), byKind = (a, b) => sortKey(kind(a), a.name).localeCompare(sortKey(kind(b), b.name));
  const ones = oneOffWorkouts().filter(w => fits(w.name, kind(w))).sort(byKind);
  // Workouts inside a program only turn up when you search for one.
  const inside = q ? STATE.workouts.filter(w => !oneOffWorkouts().includes(w) && fits(w.name, kind(w))).sort(byKind) : [];
  const stacks = allStacks().filter(s => !f.format && (!q || s.name.toLowerCase().includes(q)) && (!f.type || stackMembers(s).some(w => w.type === f.type)));
  const block = (label, html) => html ? `<div class="subtle-label" style="margin:20px 0 8px;">${label}</div><div class="stack">${html}</div>` : '';
  const row = (w, note) => `<button class="panel builder-row" ${entityAttr('workout', w.id)} onclick="editWorkout('${w.id}')"><b>${escapeHtml(w.name)}</b><span>${escapeHtml(note || kindText(kind(w)))}</span></button>`;
  const html = (programs.length ? `<div class="stack">${programs.map(renderProgramCard).join('')}</div>` : '')
    + block('ONE-OFF WORKOUTS', ones.map(w => row(w, '')).join(''))
    + block('INSIDE A PROGRAM', inside.map(w => row(w, programsUsingWorkout(w.id).map(p => p.name).join(', '))).join(''))
    + block('STACKS', stacks.map(renderStackCard).join(''));
  if (html) return html;
  return allWorkoutPrograms().length + STATE.workouts.length ? '<div class="phase-cal-note" style="margin-top:14px;">Nothing matches.</div>'
    : emptyState('Nothing here yet. Start with + NEW: a ready-made program, your own, or one workout.');
}
function renderProgramCard(p) {
  const note = wpRunNote(p);
  return `<button class="panel stack-card" onclick="toggleWpEdit('${p.id}')">
      <div class="builder-card-top"><b>${escapeHtml(p.name)}</b><span>${escapeHtml(kindText(programKind(p)))}</span></div>
      ${note ? `<div class="run-note">${note}</div>` : ''}<div class="phase-cal-note" style="margin-top:4px;">${wpSummary(p)}</div>
    </button>`;
}

// ---------------- + NEW (programs, one-offs, stacks) ----------------
// UI.builderNew: 'menu', or { programId, day } when the new workout goes on a program's day.
function openBuilderNew(where) { UI.builderNew = where || 'menu'; UI.builderStylePickerOpen = UI.builderPresetPickerOpen = false; render(); }
function closeBuilderNew() { UI.builderNew = null; UI.builderStylePickerOpen = UI.builderPresetPickerOpen = false; render(); }
function pickNewType(type) { VIEW.builderType = type; UI.builderStylePickerOpen = true; render(); }
// Every way of making a workout ends here: onto its program day if it was made from one, then open.
function showNewWorkout(w) {
  const on = UI.builderNew && UI.builderNew.programId ? UI.builderNew : null, p = on && workoutProgramById(on.programId);
  if (p && p.days[on.day]) p.days[on.day].push({ id: uid(), kind: 'workout', refId: w.id });
  else if (UI.builderNew) clearBuilderItem();
  VIEW.builderType = w.type;
  VIEW.builderSelected[w.type] = w.id;
  UI.builderNew = null; UI.builderStylePickerOpen = UI.builderPresetPickerOpen = false;
  NAV.setupPanel = 'workouts'; NAV.setupSubtab = 'builder';
  saveState(); render();
}
function renderBuilderNewSheet() {
  const close = 'closeBuilderNew()', type = VIEW.builderType;
  if (UI.builderPresetPickerOpen) return weekSheet('From a preset', 'New workout', close, renderPresetPicker(type));
  if (UI.builderStylePickerOpen) {
    const styles = type === 'weights' ? WEIGHTS_STYLES : type === 'cardio' ? CARDIO_STYLES : null;
    return weekSheet(`New ${escapeHtml(WORKOUT_TYPE_LABELS[type].toLowerCase())} workout`, 'New workout', close, `<div class="stack">
        ${styles ? styles.map(s => `<button class="btn btn-block" onclick="finishNewWorkout('${s}')">${escapeHtml(s)}</button>`).join('') : '<button class="btn btn-block" onclick="finishNewWorkout(null)">Start blank</button>'}
        ${presetsForType(type).length ? '<button class="btn btn-block" onclick="openPresetPicker()">From a preset\u2026</button>' : ''}</div>`);
  }
  if (!UI.builderNew) return '';
  const b = (label, call) => `<button class="btn" onclick="${call}">${label}</button>`, group = (label, html) => `<div class="subtle-label" style="margin:14px 0 8px;">${label}</div><div class="builder-new">${html}</div>`;
  const types = ['weights', 'cardio', 'mobility', 'warmup'].map(t => b(WORKOUT_TYPE_LABELS[t], `pickNewType('${t}')`)).join('');
  if (UI.builderNew.programId) return weekSheet('New workout', 'New workout', close, group('WHAT KIND?', types));
  const run = call => `UI.builderNew=null; clearBuilderItem(); NAV.setupSubtab='programs'; ${call}`;
  return weekSheet('New', 'New', close,
    group('PROGRAM FROM A TEMPLATE', b('5/3/1', run('openTemplates531()')) + b('GZCL', run('openTemplatesGz()')) + b('Couch to 5K', run("createRunPlan('C25K')")) + b('Couch to triathlon', run("createRunPlan('C2Triathlon')")))
    + group('YOUR OWN PROGRAM', b('Blank program', run('createWorkoutProgram()')) + (wpDaysFromPlan() ? b('Save my current plan', run('saveCurrentPlanAsProgram()')) : ''))
    + group('ONE-OFF WORKOUT', types)
    + group('SEVERAL WORKOUTS BACK TO BACK', b('Stack', run('createStack()'))));
}

// ---------------- EXERCISES ----------------
// Yours: anything with a max, in a workout, or that you made.
function myLifts() {
  const ids = new Set((Array.isArray(STATE.lifts) ? STATE.lifts : []).map(l => l.id));
  liftsWithMaxes().forEach(l => ids.add(l.id));
  Object.keys(tm531All()).forEach(id => { if (tm531Of(id)) ids.add(id); });
  (STATE.workouts || []).forEach(w => workoutLiftIds(w).forEach(id => ids.add(id)));
  return allLifts().filter(l => ids.has(l.id));
}
function workoutLiftIds(w) {
  return [...(w.exercises || []), w.t1, w.t2a, w.t2b, w.t2c, ...(w.t3 || [])].filter(s => s && s.liftId && s.enabled !== false).map(s => s.liftId);
}
function exerciseListLifts() { return VIEW.exAll ? allLifts() : myLifts(); }
function setExAll(on) { VIEW.exAll = on; VIEW.tmFilter = null; render(); }
function setExQuery(q) {
  VIEW.exQuery = q;
  const box = document.getElementById('exerciseResults');
  if (box) box.innerHTML = exerciseResultsHtml();
}
function openExercise(id) {
  VIEW.exerciseId = id;
  ensureTab('train'); NAV.fitnessSubtab = 'builder'; NAV.setupPanel = 'workouts'; NAV.setupSubtab = 'tm';
  render(); window.scrollTo(0, 0);
}
function renderExerciseList() {
  return `${UI.newExercise ? renderNewExerciseBlock() : builderHead('EXERCISES', 'openNewExercise()')}
    ${renderMissingMaxesAlert()}
    <input type="text" class="builder-search" placeholder="Search all exercises…" aria-label="Search exercises" value="${escapeHtml(VIEW.exQuery || '')}" oninput="setExQuery(this.value)">
    <div id="exerciseResults">${exerciseResultsHtml()}</div>
    <div class="subtle-label" style="margin:24px 0 8px;">MORE</div>
    <button class="panel builder-row" onclick="setSetupSubtab('ladders')"><b>Skill ladders</b><span>${LADDERS.length} ladders, easiest to hardest</span></button>
    ${renderRoundingPanel()}`;
}
function exerciseResultsHtml() {
  const q = (VIEW.exQuery || '').trim();
  const rows = list => `<div class="stack ex-rows">${list.map(renderExerciseRow).join('')}</div>`;
  if (q) {
    const words = liftNameWords(q), hit = l => { const n = `${l.name} ${l.short || ''} ${liftNickname(l.id)} ${l.muscle || ''}`.toLowerCase(); return words.every(x => n.includes(x)); };
    const mine = new Set(myLifts().map(l => l.id)), found = allLifts().filter(hit).sort((a, b) => (mine.has(b.id) ? 1 : 0) - (mine.has(a.id) ? 1 : 0) || a.name.localeCompare(b.name));
    return (found.length ? rows(found.slice(0, 60)) : '<div class="phase-cal-note">No match.</div>')
      + (liftByExactName(q) ? '' : `<button class="btn btn-sm btn-block" style="margin-top:8px;" onclick="openNewExercise(${jsArg(q)})">+ CREATE \u201c${escapeHtml(q)}\u201d</button>`);
  }
  const lifts = exerciseListLifts();
  return `<div class="unit-toggle ex-scope"><button class="${VIEW.exAll ? '' : 'active'}" onclick="setExAll(false)">MINE</button><button class="${VIEW.exAll ? 'active' : ''}" onclick="setExAll(true)">ALL ${allLifts().length}</button></div>
    ${lifts.length ? renderLiftGroupControls(lifts) + renderLiftGroups(rows) : emptyState('Exercises you use, make or have a max for show here. Search, or look through ALL.')}`;
}
function renderExerciseRow(l) {
  const e = liftMaxes()[l.id] || {}, tm = (e.t1 || e.t2) ? liftTmLb(l.id, e.t1 ? 't1' : 't2', todayStr()) : tm531Of(l.id) ? tm531Lb(l.id, todayStr()) : 0, nick = liftNickname(l.id);
  return `<button class="panel builder-row" id="exrow-${l.id}" onclick="openExercise('${l.id}')"><i style="background:${l.muscle ? muscleColor(l.muscle) : 'var(--border)'};"></i><b>${escapeHtml(l.name)}${nick ? ` <em>${escapeHtml(nick)}</em>` : ''}</b><span>${tm ? `TM ${fmtWeight(tm)}` : (VIEW.exQuery || '').trim() || tmGroupBy() !== 'muscle' ? escapeHtml(l.muscle || '') : ''}</span></button>`;
}

// One exercise: what you've done with it, its maxes, and the details you keep on it.
function renderExercisePage(l) {
  const best = bestForLift(l.id, null), e = liftMaxes()[l.id] || {}, unit = weightUnitLabel(), lu = muscleLU(l.muscle);
  const set = s => `${fmtWeight(s.weightLb)} ${unit} \u00d7 ${s.reps}`;
  const byDay = [];
  (best ? best.sets : []).forEach(s => { const d = byDay.find(x => x.date === s.date && x.id === s.workoutId); if (d) d.sets.push(s); else if (byDay.length < 5) byDay.push({ date: s.date, id: s.workoutId, name: s.workoutName, sets: [s] }); });
  const stat = (label, s) => s ? `<div class="row"><span>${label}</span><span><b class="mono">${set(s)}</b> <small>${fmtGoalDate(s.date)}</small></span></div>` : '';
  const used = (STATE.workouts || []).filter(w => workoutLiftIds(w).includes(l.id));
  return `<div class="builder-title"><i style="background:${l.muscle ? muscleColor(l.muscle) : 'var(--border)'};"></i><b>${escapeHtml(l.name)}</b></div>
    <div class="phase-cal-note" style="margin-bottom:14px;">${escapeHtml(l.muscle || 'No muscle set')}${lu ? ` \u00b7 ${lu === 'core' ? 'core' : lu + ' body'}` : ''}${liftIsCustom(l.id) ? ' \u00b7 yours' : ''}</div>
    <div class="subtle-label">BEST</div>
    <div class="panel ex-stats">${best ? `${stat('Heaviest', best.heaviest)}${stat('For 5 or more', best.bestAtReps(5))}${stat('For 10 or more', best.bestAtReps(10))}${stat('Most reps', best.mostReps)}
      <div class="phase-cal-note">${best.sessions} day${best.sessions === 1 ? '' : 's'} logged</div>` : '<div class="phase-cal-note">No weighted sets logged yet.</div>'}</div>
    ${byDay.length ? `<div class="subtle-label">RECENT</div><div class="panel ex-stats">${byDay.map(d => `<div class="ex-recent"><b>${fmtGoalDate(d.date)}</b> <small>${escapeHtml(d.name)}</small><div class="mono">${d.sets.map(s => `${fmtWeight(s.weightLb)}\u00d7${s.reps}`).join(', ')}</div></div>`).join('')}</div>` : ''}
    <div class="subtle-label">TRAINING MAX</div>
    <div class="panel" id="liftmax-${l.id}">${tm531Of(l.id) ? `<div class="mono" style="font-weight:700; margin-bottom:6px;">5/3/1</div>${renderTmEditor531(l.id)}` : ''}
      ${e.t1 ? renderLiftMaxRow(l, 't1') : ''}${e.t2 ? renderLiftMaxRow(l, 't2') : ''}
      ${e.t1 || e.t2 || tm531Of(l.id) ? '' : '<div class="phase-cal-note">Only needed if a program sets its weights from a max.</div>'}
      <div style="display:flex; gap:8px; margin-top:10px;">${e.t1 ? '' : `<button class="btn btn-ghost btn-sm" onclick="addLiftMaxScheme('${l.id}','t1')">+ T1 MAX</button>`}${e.t2 ? '' : `<button class="btn btn-ghost btn-sm" onclick="addLiftMaxScheme('${l.id}','t2')">+ T2 MAX</button>`}</div></div>
    <div class="subtle-label">DETAILS</div>
    <div class="panel">${liftIsCustom(l.id) ? `<div class="field-row"><label class="field" style="flex:2;"><span class="lbl">Name</span><input type="text" value="${escapeHtml(l.name)}" onchange="updateCustomLift('${l.id}','name',this.value)"></label>
        <label class="field" style="flex:1;"><span class="lbl">Muscle</span><select onchange="updateCustomLift('${l.id}','muscle',this.value)">${l.muscle ? '' : '<option value="">None</option>'}${MUSCLE_GROUPS.map(m => `<option ${m === l.muscle ? 'selected' : ''}>${m}</option>`).join('')}</select></label></div>` : ''}
      ${renderLiftNicknameRow(l.id)}${renderCuesRow('lift:' + l.id)}</div>
    ${used.length ? `<div class="subtle-label">USED IN</div><div class="stack">${used.map(w => `<button class="panel builder-row" onclick="editWorkout('${w.id}')"><b>${escapeHtml(w.name)}</b><span>${escapeHtml(programsUsingWorkout(w.id).map(p => p.name).join(', ') || kindText({ type: w.type, format: workoutFormat(w) }))}</span></button>`).join('')}</div>` : ''}
    ${liftIsCustom(l.id) && !used.length && !best ? `<button class="btn btn-sm btn-danger" style="margin-top:16px;" onclick="deleteCustomLift('${l.id}')">DELETE EXERCISE</button>` : ''}`;
}
// The name is copied into workout slots, so a rename follows it there. Logs point at the slot, and keep their history.
function updateCustomLift(id, field, value) {
  const l = (STATE.lifts || []).find(x => x.id === id);
  if (!l) return;
  const v = String(value || '').trim(), old = l[field];
  if (field === 'name') {
    const other = v && liftByExactName(v);
    if (!v || (other && other.id !== id)) { showToast(v ? `\u201c${v}\u201d already exists` : 'It needs a name'); render(); return; }
    if (l.short === old) l.short = v;
  }
  l[field] = v || null;
  STATE.workouts.forEach(w => (w.exercises || []).concat(w.t3 || []).forEach(s => { if (s && s.liftId === id && s[field] === old) s[field] = l[field]; }));
  saveState(); render();
}
function deleteCustomLift(id) {
  showConfirm(`Delete \u201c${liftName(id)}\u201d?`, () => {
    STATE.lifts = STATE.lifts.filter(l => l.id !== id);
    delete liftMaxes()[id];
    VIEW.exerciseId = null;
    saveState(); showToast('Exercise deleted'); render();
  });
}
