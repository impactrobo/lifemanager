// ================= PROGRAMS: a set of workouts saved as one repeatable plan =================
//
// A Program is which workouts fall on which day of a loop: "5/3/1 BBB" = Day 1 Squat + Light Cardio,
// Day 2 rest, Day 3 Bench... Everything on a day belongs together and lands together in every run.
// Built in BUILDER > PROGRAMS; BUILDER > ALL WORKOUTS uses them as folders.
//
// STATE.workoutPrograms: [{ id, name, weeks, days: [[{ id, kind: 'workout' | 'stack', refId }]], createdAt }]
//   weeks: how long a run lasts; null = no set end.
//   days: the loop. Any length, because a loop isn't always a week: GZCL every other day is 8 days.
//         An empty day is a rest day.
//
// NOT STATE.programs: that is the code's old name for PHASES (app-programs.js). Everything here says
// "workoutProgram" or starts with wp so the two can't be mixed up.
//
// Programs hold REFERENCES. A workout can sit in several; editing it changes it in all of them, and
// deleting a Program never deletes a workout. DUPLICATE is the way to experiment: it copies the
// workouts and Stacks too, so nothing you change in the copy reaches the original.
const WP_DAYS_DEFAULT = 7;
const WP_DAYS_MAX = 28;
const WP_WEEKS_MAX = 52;

function allWorkoutPrograms() { return Array.isArray(STATE.workoutPrograms) ? STATE.workoutPrograms : (STATE.workoutPrograms = []); }
function workoutProgramById(id) { return id ? (allWorkoutPrograms().find(p => p.id === id) || null) : null; }
function wpItemName(e) {
  const x = e.kind === 'stack' ? stackById(e.refId) : getWorkout(e.refId);
  return x ? x.name : '';
}
// Every workout in a program once, in day order, Stacks opened up.
function wpWorkouts(p) {
  const out = [];
  p.days.forEach(day => day.forEach(e => (e.kind === 'stack' ? stackMembers(stackById(e.refId)) : [getWorkout(e.refId)])
    .forEach(w => { if (w && !out.includes(w)) out.push(w); })));
  return out;
}
function programsUsingWorkout(workoutId) { return allWorkoutPrograms().filter(p => wpWorkouts(p).some(w => w.id === workoutId)); }
function wpFreshName(name, list) {
  const base = String(name || 'Program').replace(/\s+v\d+$/i, ''), taken = new Set(list.map(x => x.name));
  let n = 2;
  while (taken.has(base + ' v' + n)) n++;
  return base + ' v' + n;
}

// ---- Create ----
function addWorkoutProgram(name, days) {
  const p = { id: uid(), name, weeks: null, days, createdAt: Date.now() };
  allWorkoutPrograms().push(p);
  VIEW.wpEditId = p.id;
  saveState(); render();
  return p;
}
function createWorkoutProgram() {
  return addWorkoutProgram('Program ' + (allWorkoutPrograms().length + 1), Array.from({ length: WP_DAYS_DEFAULT }, () => []));
}
// C25K and C2Triathlon as Programs: the same tagged workouts the Builder makes, laid out on their days. Their weeks
// are still read from how many of each you've done since the run started (freshBase), so nothing is stored here.
const RUN_PLANS = {
  C25K: { name: 'Couch to 5K', weeks: C25K_TOTAL_WEEKS, on: [0, 2, 4] },
  C2Triathlon: { name: 'Couch to Triathlon', weeks: C2TRI_TOTAL_WEEKS, on: [0, 1, 2, 3, 4, 5, 6] },
};
function createRunPlan(tag) {
  const P = RUN_PLANS[tag], have = allWorkoutPrograms().find(p => p.runPlan === tag);
  if (have) { openWorkoutProgram(have.id); showToast(`You already have ${have.name}`); return have; }
  generateProgramWorkouts(tag);   // tops up, so a set you already made is used as it is
  const list = programWorkouts(tag), days = Array.from({ length: 7 }, () => []);
  P.on.forEach((d, i) => days[d].push({ id: uid(), kind: 'workout', refId: list[i].id }));
  const p = addWorkoutProgram(P.name, days);
  p.weeks = P.weeks; p.runPlan = tag;
  saveState(); render();
  showToast(`Made ${P.name}: ${P.weeks} weeks`);
  return p;
}
// The rotation you're on now, kept as a Program. Practice (skills) stays out: it isn't training.
function wpDaysFromPlan() {
  const eff = exercisePlanInEffect(todayStr()), plan = eff.plan || {};
  const n = eff.slotEntry ? rotationDaysOf(eff.slotEntry.phase) : planSlotCount(plan);
  const days = Array.from({ length: n }, (_, d) => (plan[d] || [])
    .filter(e => e.refId && (e.kind === 'stack' ? stackById(e.refId) : e.kind === 'workout' && getWorkout(e.refId)))
    .map(e => ({ id: uid(), kind: e.kind, refId: e.refId })));
  return days.some(d => d.length) ? days : null;
}
function saveCurrentPlanAsProgram() {
  const days = wpDaysFromPlan();
  if (!days) { showToast('Your current plan has no workouts in it'); return null; }
  return addWorkoutProgram('Program ' + (allWorkoutPrograms().length + 1), days);
}
// C25K-style workouts are shared, not copied: their week-by-week text belongs to the tagged original.
function duplicateWorkoutProgram(id) {
  const src = workoutProgramById(id);
  if (!src) return null;
  const made = {}, madeStacks = {};
  const copyW = (wid) => {
    const w = getWorkout(wid);
    if (!w || w.programTag) return wid;
    return made[wid] || (made[wid] = copyWorkout(w).id);
  };
  const copyS = (sid) => {
    if (madeStacks[sid]) return madeStacks[sid];
    const s = stackById(sid);
    if (!s) return sid;
    const c = { id: uid(), name: wpFreshName(s.name, allStacks()), workoutIds: stackMembers(s).map(w => copyW(w.id)), createdAt: Date.now() };
    allStacks().push(c);
    return (madeStacks[sid] = c.id);
  };
  const days = src.days.map(day => day.map(e => Object.assign({ id: uid(), kind: e.kind, refId: e.kind === 'stack' ? copyS(e.refId) : copyW(e.refId) }, e.when ? { when: e.when } : {})));
  const p = { id: uid(), name: wpFreshName(src.name, allWorkoutPrograms()), weeks: src.weeks, rp: src.rp ? Object.assign({}, src.rp) : null, days, createdAt: Date.now() };
  if (src.tpl) Object.assign(p, { tpl: src.tpl });
  allWorkoutPrograms().splice(allWorkoutPrograms().indexOf(src) + 1, 0, p);
  VIEW.wpEditId = p.id;
  saveState(); render();
  showToast(`Made \u201c${p.name}\u201d with its own copies of the workouts`);
  return p;
}

// ---- Edit ----
function wpUnlocked(p) {
  if (!wpLocked(p)) return true;
  showToast('This program has been run, so its days are fixed. DUPLICATE it to change them.');
  render();
  return false;
}
function updateWorkoutProgram(id, field, value) {
  const p = workoutProgramById(id);
  if (!p) return;
  if (field === 'name') p.name = String(value || '').trim() || p.name;
  else if (field === 'weeks' && p.rp) p.weeks = rpClampWeeks(value, 'b1');
  else if (field === 'weeks') { const n = Math.round(Number(value)); p.weeks = n > 0 ? Math.min(WP_WEEKS_MAX, n) : null; }
  saveState(); render();
}
function addWpDay(id) {
  const p = workoutProgramById(id);
  if (!p || p.days.length >= WP_DAYS_MAX) return;
  if (!wpUnlocked(p)) return;
  p.days.push([]);
  saveState(); render();
}
function removeWpDay(id, d) {
  const p = workoutProgramById(id);
  if (!p || p.days.length <= 1) return;
  if (!wpUnlocked(p)) return;
  const go = () => { p.days.splice(d, 1); saveState(); render(); };
  if (p.days[d].length) showConfirm(`Remove Day ${d + 1} and what\u2019s on it from this program? The workouts themselves stay.`, go);
  else go();
}
// The whole day moves, so what's linked on it stays linked.
function moveWpDay(id, d, delta) {
  const p = workoutProgramById(id), j = d + delta;
  if (!p || j < 0 || j >= p.days.length) return;
  if (!wpUnlocked(p)) return;
  const [day] = p.days.splice(d, 1);
  p.days.splice(j, 0, day);
  saveState(); render();
}
function addWpItem(id, d, value) {
  const p = workoutProgramById(id), sep = String(value || '').indexOf(':');
  if (!p || !p.days[d] || sep < 1) { render(); return; }
  if (!wpUnlocked(p)) return;
  const kind = value.slice(0, sep) === 'stack' ? 'stack' : 'workout', refId = value.slice(sep + 1);
  // The rotation planner's rule: one lifting workout appears once in a loop.
  if (kind === 'workout' && !workoutRepeatable(getWorkout(refId)) && p.days.some(day => day.some(e => e.kind === 'workout' && e.refId === refId))) {
    showToast('That workout is already in this program'); render(); return;
  }
  p.days[d].push({ id: uid(), kind, refId });
  saveState(); render();
}
function removeWpItem(id, d, entryId) {
  const p = workoutProgramById(id);
  if (!p || !p.days[d]) return;
  if (!wpUnlocked(p)) return;
  p.days[d] = p.days[d].filter(e => e.id !== entryId);
  saveState(); render();
}
// A deleted workout or Stack comes out of every program it was in.
function dropFromWorkoutPrograms(kind, refId) {
  allWorkoutPrograms().forEach(p => { p.days = p.days.map(day => day.filter(e => !(e.kind === kind && e.refId === refId))); });
}
function deleteWorkoutProgram(id) {
  const p = workoutProgramById(id);
  if (!p) return;
  showConfirm(`Delete the program \u201c${p.name}\u201d? ${latestRun(id) && runEnd(latestRun(id)) >= todayStr() ? 'It\u2019s running now, and will stop. ' : ''}Its workouts and their history stay.`, () => {
    dropRunsOfProgram(p);
    STATE.workoutPrograms = allWorkoutPrograms().filter(x => x !== p);
    if (VIEW.wpEditId === id) VIEW.wpEditId = null;
    saveState(); showToast('Program deleted'); render();
  });
}
function toggleWpEdit(id) { VIEW.runForm = null; VIEW.wpEditId = VIEW.wpEditId === id ? null : id; render(); }

// ---- BUILDER > PROGRAMS ----
function wpSummary(p) {
  const on = p.days.filter(d => d.length).length;
  return `${p.rp ? 'RP &middot; ' : ''}${p.days.length > 7 && p.days.length % 7 === 0 ? p.days.length / 7 + '-week' : p.days.length + '-day'} loop, ${on} training day${on === 1 ? '' : 's'}${p.weeks ? ` &middot; ${p.weeks} week${p.weeks === 1 ? '' : 's'}` : ''}`;
}
function wpItemOptions() {
  const stacks = allStacks();
  return (stacks.length ? `<optgroup label="Stacks">${stacks.map(s => `<option value="stack:${s.id}">${STACK_GLYPH} ${escapeHtml(s.name)}</option>`).join('')}</optgroup>` : '')
    + ['weights', 'cardio', 'mobility', 'warmup'].map(type => {
      const list = workoutsByType(type);
      return list.length ? `<optgroup label="${WORKOUT_TYPE_LABELS[type]}">${list.map(w => `<option value="workout:${w.id}">${escapeHtml(w.name)}</option>`).join('')}</optgroup>` : '';
    }).join('');
}
function renderWpDay(p, day, d) {
  const n = p.days.length, locked = wpLocked(p);
  return `<div class="wp-day">
      <div class="wp-day-head"><b>DAY ${d + 1}</b>${day.length ? '' : '<span>Rest</span>'}
        ${locked ? '' : `<button class="icon-btn" ${d === 0 ? 'disabled' : ''} onclick="moveWpDay('${p.id}',${d},-1)" aria-label="Move Day ${d + 1} earlier">${icon('up')}</button>
        <button class="icon-btn" ${d === n - 1 ? 'disabled' : ''} onclick="moveWpDay('${p.id}',${d},1)" aria-label="Move Day ${d + 1} later">${icon('down')}</button>
        <button class="icon-btn" ${n === 1 ? 'disabled' : ''} onclick="removeWpDay('${p.id}',${d})" aria-label="Remove Day ${d + 1}">${icon('close')}</button>`}</div>
      ${day.map(e => { const name = escapeHtml(wpItemName(e)), w = e.kind === 'workout' ? getWorkout(e.refId) : null;
        return `<div class="wp-item">${w ? `<button class="link-btn wp-item-name" onclick="editWorkout('${w.id}')">${name}</button><i>${escapeHtml(WORKOUT_TYPE_LABELS[w.type] || '')}</i>`
          : `<span class="wp-item-name">${stackMark()} ${name}</span><i>Stack</i>`}
          ${renderWhen531(p, d, e, w, locked)}
          ${locked ? '' : `<button class="icon-btn" onclick="removeWpItem('${p.id}',${d},'${e.id}')" aria-label="Take ${name} off Day ${d + 1}">${icon('close')}</button>`}</div>`; }).join('')}
      ${locked ? '' : `<select aria-label="Add to Day ${d + 1}" onchange="addWpItem('${p.id}',${d},this.value)">
        <option value="">${day.length ? '+ Add another to this day' : '+ Add a workout'}</option>${wpItemOptions()}
      </select>`}
    </div>`;
}
// Loops past two weeks fold into weeks: 28 day cards in a row is too long to scroll.
function toggleWpWeek(key) { if (!VIEW.wpWeeksOpen.delete(key)) VIEW.wpWeeksOpen.add(key); render(); }
function renderWpDays(p) {
  if (p.days.length <= 14) return p.days.map((day, d) => renderWpDay(p, day, d)).join('');
  return Array.from({ length: Math.ceil(p.days.length / 7) }, (_, k) => {
    const days = p.days.slice(k * 7, k * 7 + 7), key = p.id + ':' + k, open = VIEW.wpWeeksOpen.has(key);
    return `<div class="wp-day"><button class="wp-folder-head" aria-expanded="${open}" onclick="toggleWpWeek('${key}')"><b>WEEK ${k + 1}</b>
        <span>${days.flat().map(e => escapeHtml(wpItemName(e).replace(/^.*: /, ''))).join(', ') || 'Rest'}</span><i>${open ? '&#9650;' : '&#9660;'}</i></button>
      ${open ? days.map((day, d) => renderWpDay(p, day, k * 7 + d)).join('') : ''}</div>`;
  }).join('');
}
function renderWorkoutProgramsBuilder() {
  const cards = allWorkoutPrograms().map(p => {
    if (VIEW.wpEditId !== p.id) {
      return `<button class="panel stack-card" aria-expanded="false" onclick="toggleWpEdit('${p.id}')">
        <div style="font-weight:700;">${escapeHtml(p.name)}</div>
        ${wpRunNote(p) ? `<div class="run-note">${wpRunNote(p)}</div>` : ''}<div class="phase-cal-note" style="margin-top:4px;">${wpSummary(p)}</div>
        <div class="phase-cal-note" style="margin-top:2px;">${wpWorkouts(p).map(w => escapeHtml(w.name)).join(', ') || 'No workouts yet'}</div>
      </button>`;
    }
    return `<div class="panel stack-card stack-card-open">
      ${renderRunBox(p)}
      <div class="field-row">
        <label class="field" style="flex:2;"><span class="lbl">Program name</span>
          <input type="text" value="${escapeHtml(p.name)}" onchange="updateWorkoutProgram('${p.id}','name',this.value)"></label>
        <label class="field" style="flex:1;"><span class="lbl">${p.rp ? 'Weeks per block' : 'Weeks'}</span>
          ${p.rp ? rpWeeksSelect(p.weeks, `updateWorkoutProgram('${p.id}','weeks',this.value)`) : `<input type="number" inputmode="numeric" min="1" max="${WP_WEEKS_MAX}" step="1" placeholder="Ongoing" value="${p.weeks || ''}" onchange="updateWorkoutProgram('${p.id}','weeks',this.value)">`}</label>
      </div>
      ${guideProgram(p)}
      ${renderNeedsGz(p)}
      ${wpMain531(p) && !p.rp ? renderNeeds531(p) : renderRpSettings(p)}
      <div class="phase-cal-note" style="margin-bottom:8px;">${wpSummary(p)}. Workouts on the same day always come round together.${wpLocked(p) ? ' It\u2019s been run, so the days are fixed. DUPLICATE it to change them.' : ''}</div>
      ${renderWpDays(p)}
      ${p.days.length < WP_DAYS_MAX && !wpLocked(p) ? `<button class="btn btn-ghost btn-sm" onclick="addWpDay('${p.id}')">+ ADD DAY</button>` : ''}
      <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:12px;">
        <button class="btn btn-sm" onclick="toggleWpEdit('${p.id}')">DONE</button>
        <button class="btn btn-sm" onclick="duplicateWorkoutProgram('${p.id}')">&#10697; DUPLICATE</button>
        <button class="btn btn-sm btn-danger" onclick="deleteWorkoutProgram('${p.id}')">DELETE PROGRAM</button>
      </div>
    </div>`;
  }).join('');
  return `<div style="margin-top:14px;">
    <div class="phase-cal-note" style="margin-bottom:10px;">A program is a set of workouts and the days they fall on, saved together so you can repeat it. DUPLICATE copies the workouts too, so you can experiment safely.</div>
    <div class="stack">${cards}</div>
    <div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:12px;">
      <button class="btn btn-primary" onclick="createWorkoutProgram()">+ NEW PROGRAM</button>
      ${wpDaysFromPlan() ? '<button class="btn" onclick="saveCurrentPlanAsProgram()">SAVE MY CURRENT PLAN</button>' : ''}
      <button class="btn" onclick="openTemplates531()">5/3/1 TEMPLATES</button>
      <button class="btn" onclick="openTemplatesGz()">GZCL PROGRAMS</button>
      <button class="btn" onclick="createRunPlan('C25K')">COUCH TO 5K</button>
      <button class="btn" onclick="createRunPlan('C2Triathlon')">COUCH TO TRIATHLON</button>
    </div>
    ${renderTemplates531()}${renderTemplatesGz()}
  </div>`;
}

// ---- Folders in BUILDER > ALL WORKOUTS, and the workout picker ----
function toggleWpFolder(id) { if (!VIEW.wpFoldersOpen.delete(id)) VIEW.wpFoldersOpen.add(id); render(); }
function renderWpFolder(id, name, list, body) {
  const open = VIEW.wpFoldersOpen.has(id);
  return `<div class="panel wp-folder">
      <button class="wp-folder-head" aria-expanded="${open}" onclick="toggleWpFolder('${id}')"><b>${escapeHtml(name)}</b>
        <span>${list.length} workout${list.length === 1 ? '' : 's'}</span><i>${open ? '&#9650;' : '&#9660;'}</i></button>
      ${open ? body : ''}
    </div>`;
}
// Null with no programs: the plain by-type list is the better screen then.
function renderWpFolders(byType) {
  const programs = allWorkoutPrograms();
  if (!programs.length) return null;
  const filed = new Set(programs.flatMap(p => wpWorkouts(p).map(w => w.id)));
  const other = STATE.workouts.filter(w => !filed.has(w.id));
  return `<div class="stack" style="margin-top:12px;">${programs.map(p => { const list = wpWorkouts(p);
    return renderWpFolder(p.id, p.name, list, list.length ? `<div class="stack">${list.map(renderWorkoutCard).join('')}</div>` : '<div class="phase-cal-note">No workouts yet.</div>'); }).join('')}
    ${other.length ? renderWpFolder('other', 'Other workouts', other, byType(other)) : ''}</div>`;
}
// The Builder's workout dropdown, grouped the same way. A shared workout is listed once, under its
// first program, so the dropdown never has two rows for one thing.
function wpWorkoutOptions(list, selectedId) {
  const opt = w => `<option value="${w.id}" ${w.id === selectedId ? 'selected' : ''}>${list.indexOf(w) + 1} \u2014 ${escapeHtml(w.name)}</option>`;
  const seen = new Set();
  const groups = allWorkoutPrograms().map(p => {
    const mine = wpWorkouts(p).filter(w => list.includes(w) && !seen.has(w));
    mine.forEach(w => seen.add(w));
    return mine.length ? `<optgroup label="${escapeHtml(p.name)}">${mine.map(opt).join('')}</optgroup>` : '';
  }).join('');
  const rest = list.filter(w => !seen.has(w));
  return groups && rest.length ? `${groups}<optgroup label="Other workouts">${rest.map(opt).join('')}</optgroup>` : groups + rest.map(opt).join('');
}
function renderWpUsedIn(w) {
  const on = programsUsingWorkout(w.id);
  if (!on.length) return '';
  const names = on.map(p => escapeHtml(p.name)).join(', ');
  return `<div class="phase-cal-note" style="margin:6px 0 10px;">${on.length === 1 ? `In the program ${names}.` : `Used in ${on.length} programs: ${names}. Changes here show in all of them; DUPLICATE makes a separate copy.`}</div>`;
}
