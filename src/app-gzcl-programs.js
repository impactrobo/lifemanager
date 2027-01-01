// ================= GZCL PROGRAMS: the ready-made ones =================
//
// Makes ordinary Programs of GZCL workouts (app-gzcl.js). T1 and T2 come filled in from the published versions and can
// all be swapped; T3 is left for you, except GZCLP, which names its two back exercises.
// Numbers: the author's posts (swoleateveryheight.blogspot.com) where he gives them, Liftosaur's published versions for
// the weeks he only gives an example of. Where those disagree is noted in docs/PROGRAMS_SPEC.md.
/** @param {string} p @param {string} s @param {string} tier @param {string|null} liftId @param {any} [o] */
function gzSlot(p, s, tier, liftId, o) {
  const l = liftId && liftById(liftId), wk = (GZ[p].s[s] || []).find(Boolean) || [];
  return Object.assign(blankRpExercise(), { scheme: 'gz', gz: Object.assign({ p, s, tier }, o || {}), liftId: l ? l.id : null, name: l ? l.name : '', muscle: l ? l.muscle : null, resType: (l && l.res) || 'weight', sets: wk.length || 3 });
}
const SQ = 'bb-back-squat', BP = 'bb-bench', DL = 'bb-deadlift', OHP = 'bb-overhead-press';
// days: [name, [day of the loop], [[scheme, tier, lift, options]...], empty T3 slots]
const uhfDays = (five) => [
  ['Squat', [0], [['t1', 'T1', SQ], ['t2', 'T2', 'bb-incline-bench']], 3],
  ['Bench', [1], /** @type {any} */ ([['t1', 'T1', BP], ['psq', 'T2', 'bb-pause-squat', { of: SQ, wk: [1, 3] }], ['psq', 'T2', SQ, { wk: five ? [4, 5] : [4, 6] }]]).concat(five ? [] : [['psq', 'T2', 'bb-pause-squat', { of: SQ, wk: [7, 8] }]]), 3],
  ['Deadlift', [2], five ? [['dl', 'T1', 'bb-deficit-deadlift', { of: DL, wk: [1, 4], note: 'Stand on 3 inches in weeks 1 and 2, 2 inches in week 3, 1 inch in week 4.' }], ['dl', 'T1', DL, { wk: [5, 5] }], ['t2', 'T2', 'legs-up-bench', { of: BP }]]
    : [['t1', 'T1', 'bb-deficit-deadlift', { of: DL, off: -10, wk: [1, 6], note: 'Stand on 3 inches in weeks 1–3, 2 inches in weeks 4–6.' }], ['t1', 'T1', DL, { wk: [7, 9] }], ['t2', 'T2', 'legs-up-bench', { of: BP }]], 3],
  ['Sling Shot Bench', [4], [['t1', 'T1', 'sling-shot-bench', { of: BP, off: 5 }], ['pdl', 'T2', 'bb-pause-deadlift', { of: DL, wk: [1, 3] }], ['pdl', 'T2', DL, { wk: five ? [4, 5] : [4, 8] }]], 3],
  five ? ['Front Squat', [5], [['t1', 'T1', 'bb-front-squat'], ['t2', 'T2', 'bb-close-grip-bench', { of: BP, off: 5 }]], 3]
    : ['Safety Bar Squat', [5], [['t1', 'T1', 'safety-bar-squat', { of: SQ, off: -15 }], ['t2', 'T2', 'bb-close-grip-bench', { of: BP, off: 5 }]], 3],
];
/** @type {any} */
const PROGRAMS_GZ = {
  jt: { loop: 7, note: 'Size and work capacity, 4 days a week for 12 weeks. Each day you work up to a rep max, from 10 reps down to 1, then do back-off sets. You test a single in weeks 6 and 12. Plenty of sets, especially in the first three weeks.', days: [
    ['Squat', [0], [['t1', 'T1', SQ], ['t2', 'T2A', 'bb-deficit-deadlift', { of: DL }], ['m2', 'T2B', 'chest-supported-row']], 3],
    ['Bench', [1], [['t1', 'T1', BP], ['t2', 'T2A', 'bb-close-grip-bench', { of: BP }], ['m2', 'T2B', 'db-shoulder-press']], 3],
    ['Deadlift', [3], [['t1', 'T1', DL], ['t2', 'T2A', 'bb-front-squat'], ['m2', 'T2B', 'lat-pulldown']], 3],
    ['Overhead Press', [4], [['t1', 'T1', OHP], ['t2', 'T2A', 'bb-incline-bench'], ['m2', 'T2B', 'bb-push-press']], 3]] },
  rip: { loop: 7, note: 'Strength, 4 days a week for 12 weeks, and the usual next step after GZCLP. Weights go up two weeks and down one. Ten weeks of building, then a lighter week 11 and a new 1-rep max in week 12.', days: [
    ['Bench', [0], [['t1', 'T1', BP], ['t2', 'T2', 'bb-incline-bench']], 2],
    ['Squat', [1], [['t1', 'T1', SQ], ['t2', 'T2', 'bb-stiff-leg-deadlift']], 2],
    ['Overhead Press', [3], [['t1', 'T1', OHP], ['t2', 'T2', 'bb-close-grip-bench']], 2],
    ['Deadlift', [4], [['t1', 'T1', DL], ['t2', 'T2', 'bb-front-squat']], 2]] },
  uhf9: { loop: 7, note: 'Full body, 5 days a week for 9 weeks: one heavy lift and its opposite every day, in three-week waves. For people with at least a year of lifting. Run the 5-week version first if this is new to you.', days: uhfDays(false) },
  uhf5: { loop: 7, note: 'The short introduction to UHF: full body, 5 days a week for 5 weeks. For people with at least a year of lifting.', days: uhfDays(true) },
  lp: { loop: 28, note: 'For newer lifters: 3 days a week, four workouts taking turns, adding weight every session. Main lifts go from 5 × 3 to 6 × 2 to 10 × 1 as you miss reps, then you test a 5-rep max and start again. P-Zero is the open-ended version, and always keeps 4 sets.', days: [
    ['A1', [0, 9, 18], [['t1', 'T1', SQ], ['t2', 'T2', BP], ['t3', 'T3', 'lat-pulldown']], 0],
    ['B1', [2, 11, 21], [['t1', 'T1', OHP], ['t2', 'T2', DL], ['t3', 'T3', 'db-row']], 0],
    ['A2', [4, 14, 23], [['t1', 'T1', BP], ['t2', 'T2', SQ], ['t3', 'T3', 'lat-pulldown']], 0],
    ['B2', [7, 16, 25], [['t1', 'T1', DL], ['t2', 'T2', OHP], ['t3', 'T3', 'db-row']], 0]] },
};
function openTemplatesGz() { VIEW.tplGz = VIEW.tplGz ? null : { key: 'jt' }; VIEW.tpl531 = null; render(); }
function setTemplateGz(key) { VIEW.tplGz = { key }; render(); }
function createProgramGz() {
  const key = VIEW.tplGz.key, T = PROGRAMS_GZ[key], label = GZ[key].label;
  const name = allWorkoutPrograms().some(p => p.name === label) ? wpFreshName(label, allWorkoutPrograms()) : label;
  const days = Array.from({ length: T.loop }, () => []);
  T.days.forEach(([title, on, lifts, free]) => {
    const w = createWorkout('weights', STYLE_GZ);
    w.name = `${name}: ${title}`;
    w.exercises = lifts.map(([s, tier, id, o]) => gzSlot(key, s, tier, id, o)).concat(Array.from({ length: free }, () => gzSlot(key, 't3', 'T3', null)));
    on.forEach(d => days[d].push({ id: uid(), kind: 'workout', refId: w.id }));
  });
  VIEW.tplGz = null;
  const p = addWorkoutProgram(name, days);
  p.weeks = GZ[key].weeks;
  saveState(); render();
  showToast(`Made ${name}`);
  return p;
}
function renderTemplatesGz() {
  const t = VIEW.tplGz;
  if (!t) return '';
  const T = PROGRAMS_GZ[t.key], lift = ([, tier, id, o]) => `${tier} ${escapeHtml(liftName(id))}${o && o.wk ? ` (weeks ${o.wk[0] === o.wk[1] ? o.wk[0] : o.wk.join('–')})` : ''}`;
  return `<div class="panel run-form" style="margin-top:12px;"><b>New GZCL program</b>
    <label class="field" style="margin-top:8px;"><span class="lbl">Program</span><select onchange="setTemplateGz(this.value)">${options531(Object.keys(PROGRAMS_GZ).map(k => [k, GZ[k].label]), t.key)}</select></label>
    <div class="phase-cal-note" style="margin-bottom:8px;">${T.note}</div>
    <div class="sets-531">${T.loop === 7 ? 'THE WEEK' : 'THE WORKOUTS'} <span>${T.loop === 7 ? 'if it starts on a Monday' : 'Monday, Wednesday, Friday, in turn'}</span></div>
    <div class="week-531 week-gz">${T.days.map(([name, on, lifts]) => `<div><b>${name}</b><span>${T.loop === 7 ? MEAL_PLAN_DAY_LABELS[(on[0] + 1) % 7] + '<br>' : ''}${lifts.map(lift).join('<br>')}</span></div>`).join('')}</div>
    <div class="note-531">${t.key === 'lp' ? 'Swap any exercise after. Start light: an empty bar is fine.' : 'Swap any exercise after, and pick your own accessories (T3).'}</div>
    <div class="run-btns"><button class="btn btn-primary" onclick="createProgramGz()">CREATE</button><button class="btn btn-ghost" onclick="openTemplatesGz()">CANCEL</button></div>
  </div>`;
}
// On the program's card: what it still needs from you. Maxes once per lift, accessories once per workout.
function renderNeedsGz(p) {
  const list = wpWorkouts(p).filter(isGzWorkout);
  if (!list.length) return '';
  const all = list.flatMap(w => w.exercises.filter(ex => isGz(ex) && ex.liftId && gzNeedsMax(ex))), base = ex => gzBase(ex);
  const need = [...new Map(all.filter(ex => !gzMaxOn(gzMaxLift(ex), todayStr())).map(ex => [gzMaxLift(ex), base(ex)])).entries()];
  const open = list.filter(w => w.exercises.some(ex => isGz(ex) && !ex.liftId));
  return `${need.length ? `<div class="sets-531">YOUR MAXES <span>a recent hard set of each</span></div>${need.map(([id, b]) => renderGzMaxEditor(id, b)).join('')}` : ''}
    ${open.length ? `<div class="phase-cal-note" style="margin-bottom:8px;">Accessories to pick: ${open.map(w => `<button class="link-btn" onclick="editWorkout('${w.id}')">${escapeHtml(w.name.replace(p.name + ': ', ''))}</button>`).join(', ')}.</div>` : ''}`;
}
