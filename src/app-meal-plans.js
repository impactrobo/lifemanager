// ================= MEALS and MEAL PLANS (Builder > DIET) =================
//
// A meal plan stands on its own, the way a program does: a phase points at one (block.mealPlanId), so changing the plan
// changes what every phase using it has planned. A phase without one keeps its own days (block.mealPlan), as before.
//
// STATE.mealPlans: [{ id, name, tag, layout, week, split }]
//   tag     '' | 'cut' | 'bulk' | 'maint' -- a label to search and filter by. Nothing else reads it.
//   layout  'week' (week: { 0..6 } by weekday) or 'training' (split: { 0: training day, 1: rest day }).
//           Both are kept, so switching layout and back loses nothing.

const MEAL_PLAN_TAGS = [['cut', 'CUT'], ['bulk', 'BULK'], ['maint', 'MAINT']];
const MEAL_SPLIT_LABELS = ['Training day', 'Rest day'];
function mealPlanTagLabel(tag) { return (MEAL_PLAN_TAGS.find(t => t[0] === tag) || ['', ''])[1]; }
function allSavedMealPlans() { return Array.isArray(STATE.mealPlans) ? STATE.mealPlans : (STATE.mealPlans = []); }
function mealPlanById(id) { return id ? allSavedMealPlans().find(p => p.id === id) || null : null; }
function mealPlanDays(p) { return p.layout === 'training' ? p.split : p.week; }
function mealPlanSlots(p) { return p.layout === 'training' ? [0, 1] : MEAL_PLAN_DAY_ORDER.slice(); }
// Lifting or cardio planned makes it a training day; a warmup or mobility alone doesn't.
function isTrainingDay(dateStr) { return plannedWorkoutsOn(dateStr).some(e => { const w = e.kind === 'workout' && getWorkout(e.refId); return !!w && (w.type === 'weights' || w.type === 'cardio'); }); }
function mealPlanSlotOn(p, dateStr) { return p.layout === 'training' ? (isTrainingDay(dateStr) ? 0 : 1) : new Date(dateStr + 'T12:00:00').getDay(); }
// The plan open in Builder. The day editor (app-diet.js) writes to it instead of to the phase.
function editingMealPlan() { return NAV.currentTab === 'train' && NAV.fitnessSubtab === 'builder' && builderSection() === 'mealplans' ? mealPlanById(VIEW.mealPlanId) : null; }
function mealSlotLabel(day) {
  const p = editingMealPlan();
  return p ? (p.layout === 'training' ? MEAL_SPLIT_LABELS : MEAL_PLAN_DAY_LABELS)[day] : rotationSlotLabel(mealPlannerEntry(), day, 'meal');
}

function addMealPlan(name, over) {
  const p = Object.assign({ id: uid(), name, tag: '', layout: 'week', week: emptyRotationPlan(7), split: emptyRotationPlan(2), createdAt: Date.now() }, over);
  allSavedMealPlans().push(p);
  return p;
}
function openMealPlan(id) {
  ensureTab('train'); NAV.fitnessSubtab = 'builder'; NAV.setupPanel = 'meals'; NAV.healthSetupSubtab = 'plans';
  VIEW.mealPlanId = id;
  render(); window.scrollTo(0, 0);
}
function createMealPlan() { const p = addMealPlan('Meal plan ' + (allSavedMealPlans().length + 1)); saveState(); openMealPlan(p.id); }
function updateMealPlan(id, field, value) {
  const p = mealPlanById(id);
  if (!p) return;
  p[field] = field === 'name' ? String(value || '').trim() || p.name : value;
  saveState(); render();
}
function duplicateMealPlan(id) {
  const p = mealPlanById(id);
  if (!p) return;
  const c = addMealPlan(wpFreshName(p.name, allSavedMealPlans()), { tag: p.tag, layout: p.layout, week: copyMealPlan(p.week, 7), split: copyMealPlan(p.split, 2) });
  saveState(); showToast(`Made \u201c${c.name}\u201d`); openMealPlan(c.id);
}
function blocksUsingMealPlan(id) { return (STATE.programs || []).flatMap(p => ((p.nutrition && p.nutrition.blocks) || []).filter(b => b.mealPlanId === id)); }
function deleteMealPlan(id) {
  const p = mealPlanById(id), used = blocksUsingMealPlan(id);
  if (!p) return;
  showConfirm(`Delete the meal plan \u201c${p.name}\u201d?${used.length ? ' A phase is using it, and will go back to its own days.' : ''} Your meals stay.`, () => {
    used.forEach(b => { b.mealPlanId = null; });
    STATE.mealPlans = allSavedMealPlans().filter(x => x !== p);
    VIEW.mealPlanId = null;
    saveState(); showToast('Meal plan deleted'); render();
  });
}

// ---------------- In a phase ----------------
function setBlockMealPlan(blockId, planId) {
  const b = anyPhaseById(blockId);
  if (!b) return;
  b.mealPlanId = mealPlanById(planId) ? planId : null;
  saveState(); render();
}
function saveBlockMealsAsPlan(blockId) {
  const b = anyPhaseById(blockId);
  if (!b || !b.mealPlan) return;
  const name = b.label || 'Meal plan';
  const p = addMealPlan(allSavedMealPlans().some(x => x.name === name) ? wpFreshName(name, allSavedMealPlans()) : name, { week: copyMealPlan(b.mealPlan, 7) });
  b.mealPlanId = p.id;
  saveState(); showToast('Saved to Meal plans'); render();
}
function renderBlockMealPlanPicker(b) {
  const p = mealPlanById(b.mealPlanId), list = allSavedMealPlans();
  const opts = tag => list.filter(x => (x.tag || '') === tag).map(x => `<option value="${x.id}" ${x === p ? 'selected' : ''}>${escapeHtml(x.name)}</option>`).join('');
  const group = (tag, label) => { const o = opts(tag); return o ? `<optgroup label="${label}">${o}</optgroup>` : ''; };
  const own = !p && mealRotationOf(b) === 'week' && b.mealPlan && Object.values(b.mealPlan).some(d => d.some(e => e.mealId));
  return `<div class="panel" style="margin-bottom:14px;">
      <label class="field" style="margin-bottom:${p || own ? '10px' : '0'};"><span class="lbl">Meal plan</span>
        <select aria-label="Meal plan" onchange="setBlockMealPlan('${b.id}', this.value)"><option value="">Just for this phase</option>${MEAL_PLAN_TAGS.map(([t, l]) => group(t, l)).join('')}${group('', 'NO TAG')}</select></label>
      ${p ? `${renderMealPlanGlance(p)}<button class="btn btn-sm" style="margin-top:10px;" onclick="openMealPlan('${p.id}')">EDIT PLAN</button>` : ''}
      ${own ? `<button class="btn btn-sm" onclick="saveBlockMealsAsPlan('${b.id}')">SAVE AS A MEAL PLAN</button>` : ''}</div>`;
}

// ---------------- Lists ----------------
function mealsOfDay(entries) { return (entries || []).map(e => STATE.diet.meals.find(m => m.id === e.mealId)).filter(Boolean); }
function dayCal(entries) { return Math.round(computeMealTotals(mealsOfDay(entries).flatMap(m => m.items)).cal || 0); }
function renderMealPlanGlance(p) {
  const days = mealPlanDays(p), label = p.layout === 'training' ? MEAL_SPLIT_LABELS : MEAL_PLAN_DAY_LABELS.map(d => d.slice(0, 3));
  return `<div class="plan-glance">${mealPlanSlots(p).map(d => `<b>${label[d]}</b><span>${mealsOfDay(days[d]).map(m => escapeHtml(m.name)).join(', ') || '\u2014'}</span><small class="mono">${dayCal(days[d]) || ''}</small>`).join('')}</div>`;
}
function setMealPlanFilter(field, value) {
  VIEW.mealPlanFilter = Object.assign({ tag: '', q: '' }, VIEW.mealPlanFilter, { [field]: value });
  render();
}
function setMealPlanQuery(q) {
  VIEW.mealPlanFilter = Object.assign({ tag: '' }, VIEW.mealPlanFilter, { q });
  const box = document.getElementById('mealPlanResults');
  if (box) box.innerHTML = mealPlanResultsHtml();
}
function mealPlanResultsHtml() {
  const f = Object.assign({ tag: '', q: '' }, VIEW.mealPlanFilter), q = f.q.trim().toLowerCase();
  const list = allSavedMealPlans().filter(p => (!f.tag || p.tag === f.tag) && (!q || p.name.toLowerCase().includes(q) || mealPlanTagLabel(p.tag).toLowerCase() === q)).sort((a, b) => a.name.localeCompare(b.name));
  if (!list.length) return allSavedMealPlans().length ? '<div class="phase-cal-note">Nothing matches.</div>' : emptyState('No meal plans yet. A plan lays your meals out over a week, or over training and rest days, and any phase can use it.');
  return `<div class="stack">${list.map(p => {
    const days = mealPlanDays(p), cals = mealPlanSlots(p).map(d => dayCal(days[d])), filled = cals.filter(Boolean), lo = Math.min(...filled), hi = Math.max(...filled);
    return `<button class="panel stack-card" onclick="openMealPlan('${p.id}')"><div class="builder-card-top"><b>${escapeHtml(p.name)}</b>${p.tag ? `<em class="plan-tag">${mealPlanTagLabel(p.tag)}</em>` : ''}</div>
      <div class="phase-cal-note" style="margin-top:4px;">${p.layout === 'training' ? 'Training and rest days' : 'By day'}${filled.length ? ` \u00b7 ${lo === hi ? lo : `${lo}\u2013${hi}`} cal a day` : ' \u00b7 empty'}${blocksUsingMealPlan(p.id).length ? ' \u00b7 in a phase' : ''}</div></button>`;
  }).join('')}</div>`;
}
function renderMealPlansList() {
  const f = Object.assign({ tag: '', q: '' }, VIEW.mealPlanFilter), n = allSavedMealPlans().length;
  return `${builderHead('MEAL PLANS', 'createMealPlan()')}
    ${n > 1 ? `<div class="field-row"><input type="text" class="builder-search" style="flex:2;" placeholder="Search meal plans…" aria-label="Search meal plans" value="${escapeHtml(f.q)}" oninput="setMealPlanQuery(this.value)">
      <select aria-label="Tag" style="flex:1;" onchange="setMealPlanFilter('tag', this.value)"><option value="">All tags</option>${MEAL_PLAN_TAGS.map(([t, l]) => `<option value="${t}" ${t === f.tag ? 'selected' : ''}>${l}</option>`).join('')}</select></div>` : ''}
    <div id="mealPlanResults">${mealPlanResultsHtml()}</div>`;
}
function renderMealPlanPage(p) {
  const toggle = (field, opts) => `<div class="unit-toggle plan-opts">${opts.map(([v, l]) => `<button class="${(p[field] || '') === v ? 'active' : ''}" onclick="updateMealPlan('${p.id}','${field}','${v}')">${l}</button>`).join('')}</div>`;
  const clip = VIEW.mealPlanClipboard;
  return `<label class="field"><span class="lbl">Name</span><input type="text" value="${escapeHtml(p.name)}" onchange="updateMealPlan('${p.id}','name',this.value)"></label>
    <div class="subtle-label">TAG</div>${toggle('tag', [['', 'NONE']].concat(MEAL_PLAN_TAGS))}
    <div class="subtle-label" style="margin-top:14px;">LAID OUT</div>${toggle('layout', [['week', 'BY DAY'], ['training', 'TRAINING / REST']])}
    ${p.layout === 'training' ? '<div class="phase-cal-note" style="margin-top:6px;">A day with lifting or cardio planned is a training day.</div>' : ''}
    ${blocksUsingMealPlan(p.id).length ? `<div class="phase-cal-note" style="margin-top:6px;">Used in: ${blocksUsingMealPlan(p.id).map(b => escapeHtml(b.label || 'a phase')).join(', ')}. Changes here show there too.</div>` : ''}
    ${STATE.diet.meals.length ? '' : '<div class="phase-cal-note" style="margin-top:10px;">You have no meals yet. Make some under MEALS first.</div>'}
    ${clip ? `<div class="phase-cal-note" style="margin-top:10px;">Copied: ${escapeHtml(clip.label || '')}, ${clip.entries.length} meal${clip.entries.length === 1 ? '' : 's'}</div>` : ''}
    <div class="stack" style="margin:14px 0 20px;">${mealPlanSlots(p).map(renderMealPlanDay).join('')}</div>
    <div style="display:flex; gap:8px;"><button class="btn btn-sm" onclick="duplicateMealPlan('${p.id}')">&#10697; DUPLICATE</button><button class="btn btn-sm btn-danger" onclick="deleteMealPlan('${p.id}')">DELETE PLAN</button></div>`;
}

function setMealListQuery(q) {
  VIEW.mealListQuery = q;
  const box = document.getElementById('mealResults');
  if (box) box.innerHTML = mealResultsHtml();
}
function mealResultsHtml() {
  const q = (VIEW.mealListQuery || '').trim().toLowerCase(), all = STATE.diet.meals, list = all.filter(m => !q || (m.name || '').toLowerCase().includes(q)).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  return list.length ? `<div class="stack">${list.map(renderMealCard).join('')}</div>` : all.length ? '<div class="phase-cal-note">Nothing matches.</div>' : emptyState('No meals yet. Build one and it can go on any day or meal plan.');
}
function renderMealsList() {
  const foods = (STATE.diet.customFoods || []).length, supps = allSupplements().length;
  return `${builderHead('MEALS', 'startNewMeal()')}
    ${STATE.diet.meals.length > 5 ? `<input type="text" class="builder-search" placeholder="Search meals…" aria-label="Search meals" value="${escapeHtml(VIEW.mealListQuery || '')}" oninput="setMealListQuery(this.value)">` : ''}
    <div id="mealResults">${mealResultsHtml()}</div>
    <div class="subtle-label" style="margin:24px 0 8px;">MORE</div>
    <div class="stack"><button class="panel builder-row" onclick="setHealthSetupSubtab('myfoods')"><b>My foods</b><span>${foods || 'None yet'}</span></button>
      <button class="panel builder-row" onclick="setSetupPanel('supplements')"><b>Supplements</b><span>${supps || 'None yet'}</span></button></div>`;
}
// Back out of a meal being built: silent when nothing would be lost.
function leaveMealDraft() {
  const d = VIEW.mealBuilderDraft, saved = d && d.id && STATE.diet.meals.find(m => m.id === d.id), key = m => JSON.stringify([m.name, m.items.map(i => [i.foodId, Number(i.qty), i.unit])]);
  const go = () => { NAV.healthSetupSubtab = 'meals'; cancelMealDraft(); };
  if (!d || (saved ? key(saved) === key(d) : !d.items.length)) go();
  else showConfirm('Leave without saving this meal?', go);
}
