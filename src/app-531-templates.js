// ================= 5/3/1 TEMPLATES (BUILDER > PROGRAMS) =================
//
// Makes an ordinary Program: four workouts, one main lift each, with the leader, the anchor and the
// accessory buckets set up and the movements left for you to pick. Nothing stays linked to the template
// afterwards, so everything can be changed. Sets, reps and schedules only; never the books' text.
//
// 3 days a week runs the four lifts in turn, so each comes round every 9 or 10 days. The pattern repeats
// after 12 sessions, which is exactly 4 weeks, so it's stored as a 28-day loop and the weekdays never move.
const TEMPLATES_531 = {
  bbb: { label: 'Boring But Big', note: '5 x 10 after the main sets. Size, and the most soreness.' },
  bbs: { label: 'Boring But Strong', note: '10 x 5 with the first-set weight. Strength, and a bit easier to recover from than BBB.' },
  ssl: { label: 'Second Set Last', note: '5 x 5 with the second-set weight. Heavier, fewer reps.' },
  fsl: { label: 'First Set Last', note: '5 x 5 with the first-set weight. The easiest to recover from, good when time is short.' },
  '5x5': { label: '5x5/3/1', main: '5x5', extra: 'none', note: 'The last main weight for 5 x 5, and no extra sets. Set each training max to 80%. The book only runs it 2 + 1.' },
  sst: { label: 'Simplest Strength', note: 'Three extra sets, lighter 10s in week 1 down to heavier 5s in week 3. A good change after BBB.' },
  lev: { label: 'Leviathan', main: 'lev', extra: 'fsl', note: 'A single at your training max every session, then extra sets. Starts with 5 x 5 First Set Last; in each workout you can switch a lift to BBB, Boring But Strong, Second Set Last or a Widowmaker. Strong, but taxing.' },
  svr: { label: 'SVR II', main: 'svr', extra: 'svr', note: 'Changes weekly: PR set and Widowmaker, then BBB, then Second Set Last. Hard on all four lifts at once, so the book suggests 3 days a week.' },
  tap: { label: 'Spinal Tap (5s Pro)', main: 'tap', extra: 'none', note: 'Nine sets of 5 in three waves, with accessories between sets if you like. Best when you\u2019re already in good shape. 2 or 3 cycles.' },
  prep: { label: 'Prep and Fat Loss', extra: 'fsl', sets2: 7, between: 'list', order: '351', noAnchor: true, note: 'Six weeks to get leaner without losing much strength. 5 x 5 First Set Last (7 x 5 in the second cycle), with an accessory set after every main set, and mostly easy cardio. Use 85% for the training max. For experienced lifters; the first two weeks are rough.' },
};
const ANCHORS_531 = {
  'pr-fsl':    { label: 'PR sets + First Set Last', main: 'pr', extra: 'fsl', note: 'The standard choice. Push the last main set, then easy extra sets.' },
  '5s-fsl':    { label: '5s Pro + First Set Last (easier)', main: '5spro', extra: 'fsl', note: 'Nothing all out. Good if the leader left you tired.' },
  'pr-jok-fsl': { label: 'PR sets + Jokers + First Set Last', main: 'pr', extra: 'fsl', jokers: true, order: '351', note: 'The most chances to lift heavy. For when you feel fresh and strong.' },
  '5s-jok-fsl': { label: '5s Pro + Jokers + First Set Last', main: '5spro', extra: 'fsl', jokers: true, order: '351', note: 'Heavier sets when you feel good, without any all-out reps.' },
  'pr-widow':  { label: 'PR sets + Widowmaker', main: 'pr', extra: 'widow', note: 'One lighter set of 20 after the PR set. Short, but brutal, mostly on squats.' },
  'pr-none':   { label: 'Original 5/3/1: PR sets only', main: 'pr', extra: 'none', note: 'The shortest workouts: the main sets and accessories.' },
  'beyond-fsl': { label: 'Beyond + First Set Last (experienced)', main: 'beyond', extra: 'fsl', jokers: true, note: 'Up to your training max every week. For experienced lifters with a training max they trust.' },
  '5x5a':      { label: '5x5/3/1: 5 x 3, 5 x 5, 5 x 2', main: '5x5a', extra: 'none', note: 'Five heavy top sets each week, a little lighter on reps than the leader.' },
  '5x5b':      { label: '5x5/3/1: up to 100%', main: '5x5b', extra: 'none', note: 'Works up to your full training max in weeks 1 and 3, with 5 x 5 between.' },
  'pr-sst':    { label: 'PR sets + Simplest Strength', main: 'pr', extra: 'sst', note: 'PR sets with three extra sets that get heavier each week. More work than most anchors.' },
  'lev':       { label: 'Leviathan: single, then a PR set', main: 'leva', extra: 'none', note: 'A single at your training max, then an all-out set. Heavy and short.' },
  'svr1':      { label: 'SVR II: Widowmaker, 5 x 5, Jokers', main: 'svra', extra: 'svrw', jokers: true, note: 'A different challenge each week: a set of 15–20, then 5 x 5, then Jokers. The harder of the two.' },
  'svr2':      { label: 'SVR II: Widowmaker, Second Set Last, Jokers', main: 'svr', extra: 'svrw2', jokers: true, note: 'A different challenge each week, with lighter sets in week 2. The easier of the two.' },
  'tap':       { label: 'Spinal Tap: 9 sets of 3', main: 'tapa', extra: 'none', jokers: true, note: 'Nine heavy triples every week, with a PR set if you have it.' },
};
// The anchors the book lists after each leader: the same seven nearly everywhere. First Set Last leaves out the
// one that would repeat it, and the 5x5/3/1 anchors only go with the 5x5/3/1 leader.
// Leviathan, SVR II and Spinal Tap each have their own. Simplest Strength is also an anchor, after BBB or First Set Last.
const ANY_531 = ['pr-fsl', '5s-fsl', 'pr-jok-fsl', '5s-jok-fsl', 'pr-widow', 'pr-none', 'beyond-fsl'];
const PAIRS_531 = { 
  bbb: ANY_531.concat('pr-sst'), bbs: ANY_531, ssl: ANY_531, sst: ANY_531, fsl: ANY_531.filter(k => k !== '5s-fsl').concat('pr-sst'),
  '5x5': ['5x5a', '5x5b'].concat(ANY_531), lev: ['lev'], svr: ['svr1', 'svr2'], tap: ['tap'], prep: ANY_531,
};
const LIFTS_531 = [['bb-back-squat', 'Squat'], ['bb-bench', 'Bench'], ['bb-deadlift', 'Deadlift'], ['bb-overhead-press', 'Press']];
const DAYS_531 = {
  4: { loop: 7, on: [0, 1, 3, 4] },
  3: { loop: 28, on: Array.from({ length: 12 }, (_, i) => Math.floor(i / 3) * 7 + (i % 3) * 2) },
};

function openTemplates531() { VIEW.tpl531 = VIEW.tpl531 ? null : { key: 'bbb', days: 4, leaders: 2, anchors: 1, anchor: 'pr-fsl' }; render(); }
function setTemplate531(field, value) {
  const t = VIEW.tpl531;
  const T = TEMPLATES_531[value], P = PROGRAMS_531[value];
  if (field === 'key') {
    t.cardio = null;   // a full program comes with its own; a leader's starts at none
    if (P) Object.assign(t, { key: value, leaders: P.leaders[0], anchors: P.anchors[0], version: P.versions ? Object.keys(P.versions)[0] : null });
    else if (PROGRAMS_531[t.key]) Object.assign(t, { leaders: 2, anchors: 1 });
    else if (!T.noAnchor) t.anchors = t.anchors || 1;
    if (P) { render(); return; }
  }
  t[field] = ['days', 'leaders', 'anchors'].includes(field) ? Number(value) : value;
  // A new leader that doesn't go with the anchor you had brings its own.
  if (field === 'key' && !PAIRS_531[value].includes(t.anchor)) t.anchor = PAIRS_531[value][0];
  render();
}
// Three leaders lock the anchors to two; going back down restores what you had.
function templateAnchors531(t) { return t.leaders === 3 && (!PROGRAMS_531[t.key] || PROGRAMS_531[t.key].anchors[0]) ? 2 : t.anchors; }
function templateBlocks531(t) {
  const T = TEMPLATES_531[t.key], A = ANCHORS_531[t.anchor];
  return {
    leader: { main: T.main || '5spro', cap: null, jokers: false, order: T.order || null, between: T.between || '', extra: Object.assign(extra531(T.extra || t.key), T.sets2 ? { sets2: T.sets2 } : {}) },
    anchor: { main: A.main, cap: null, jokers: !!A.jokers, order: A.order || null, extra: extra531(A.extra) },
  };
}
function createTemplate531() {
  if (PROGRAMS_531[VIEW.tpl531.key]) return createProgram531();
  const t = VIEW.tpl531, label = TEMPLATES_531[t.key].label, D = DAYS_531[t.days];
  const name = allWorkoutPrograms().some(p => p.name === label) ? wpFreshName(label, allWorkoutPrograms()) : label;
  const made = LIFTS_531.map(([liftId, short]) => {
    const w = createWorkout('weights', STYLE_531), l = liftById(liftId), ex = mains531(w)[0], plan = defaultPlan531();
    plan.type = `la-${t.leaders}-${templateAnchors531(t)}`;
    Object.assign(plan.blocks, templateBlocks531(t));
    w.name = `${name}: ${short}`;
    if (l) Object.assign(ex, { liftId, name: l.name, muscle: l.muscle });
    ex.plan531 = plan;
    return w;
  });
  const days = Array.from({ length: D.loop }, () => []);
  D.on.forEach((d, i) => { days[d].push({ id: uid(), kind: 'workout', refId: made[i % made.length].id }); });
  addCardio531(t, days);
  VIEW.tpl531 = null;
  const p = Object.assign(addWorkoutProgram(name, days), { tpl: t.key });
  p.weeks = program531Weeks(p);
  saveState(); render();
  showToast(`Made ${name}. Next, add accessories for the leader and the anchor`);
  return p;
}
// How many calendar days one week of the 5/3/1 plan takes in a program: 7, or 9 1/3 at 3 days a week.
function program531Pace(p) {
  const m = wpMain531(p);
  if (!m) return 7;
  const n = p.days.reduce((c, day) => c + expandStackPlanEntries(day).filter(e => e.refId === m.w.id).length, 0);
  return n ? p.days.length / n : 7;
}
function program531Weeks(p) { return Math.ceil(Math.round(weeks531(plan531(wpMain531(p).ex.plan531)).length * program531Pace(p)) / 7); }

function renderTemplates531() {
  const t = VIEW.tpl531;
  if (!t) return '';
  const sel = (lbl, f, list) => `<label class="field"><span class="lbl">${lbl}</span><select onchange="setTemplate531('${f}',this.value)">${options531(list, t[f])}</select></label>`;
  const names = o => Object.keys(o).map(k => [k, o[k].label]);
  const top = `<label class="field"><span class="lbl">${PROGRAMS_531[t.key] ? 'Program' : 'Leader'}</span><select onchange="setTemplate531('key',this.value)">
      <optgroup label="Pick a leader">${options531(names(TEMPLATES_531), t.key)}</optgroup><optgroup label="Full programs">${options531(names(PROGRAMS_531), t.key)}</optgroup></select></label>`;
  const buttons = `<div class="run-btns"><button class="btn btn-primary" onclick="createTemplate531()">CREATE</button>
        <button class="btn btn-ghost" onclick="openTemplates531()">CANCEL</button></div>`;
  if (PROGRAMS_531[t.key]) return `<div class="panel run-form" style="margin-top:12px;"><b>New from a 5/3/1 template</b><div style="margin-top:8px;">${top}</div>${renderProgramForm531(t, sel)}${buttons}</div>`;
  const good = PAIRS_531[t.key], rest = Object.keys(ANCHORS_531).filter(k => !good.includes(k));
  return `<div class="panel run-form" style="margin-top:12px;">
      <b>New from a 5/3/1 template</b>
      <div style="margin-top:8px;">${top}</div>
      ${describeBlock531(templateBlocks531(t).leader, 'leader', TEMPLATES_531[t.key].note)}
      ${templateAnchors531(t) ? `<label class="field"><span class="lbl">Anchor</span><select onchange="setTemplate531('anchor',this.value)">
        <optgroup label="Recommended after ${TEMPLATES_531[t.key].label}">${options531(good.map(k => [k, '\u2605 ' + ANCHORS_531[k].label]), t.anchor)}</optgroup>
        ${rest.length ? `<optgroup label="Others">${options531(rest.map(k => [k, ANCHORS_531[k].label]), t.anchor)}</optgroup>` : ''}</select></label>
      <div class="phase-cal-note" style="margin-bottom:8px;">${good.includes(t.anchor) ? '<b class="rec-531">\u2605 RECOMMENDED</b>' : `Not one the book lists for ${TEMPLATES_531[t.key].label}, but you can use it.`}</div>${describeBlock531(templateBlocks531(t).anchor, 'anchor', ANCHORS_531[t.anchor].note)}` : ''}
      <div class="grid-531 g3">${sel('Leader cycles', 'leaders', [['1', '1'], ['2', '2'], ['3', '3']])}
        <label class="field"><span class="lbl">Anchor cycles</span><select ${t.leaders === 3 ? 'disabled' : ''} onchange="setTemplate531('anchors',this.value)">${options531((TEMPLATES_531[t.key].noAnchor ? [['0', 'None']] : []).concat([['1', '1'], ['2', '2']]), templateAnchors531(t))}</select></label>
        ${sel('Days a week', 'days', [['4', '4'], ['3', '3']])}</div>
      ${t.leaders === 3 ? '<div class="phase-cal-note" style="margin-bottom:8px;">3 leaders always go with 2 anchors.</div>' : ''}
      <div class="phase-cal-note">${t.days === 3 ? 'Squat, bench, deadlift and press take turns over 3 days, so each comes round every 9 or 10 days. Start on a Monday for Mon, Wed, Fri.'
        : 'Squat, bench, deadlift and press each get a day. You can change which weekdays when you start.'}</div>
      ${renderCardioForm531(t)}
      ${buttons}
    </div>`;
}

// ---- Accessory schemes: sets x reps per movement ----
// ex.planned marks a movement with a scheme. Ones added before this had none, and keep logging row by row.
function assistPlanned531(moves) {
  return moves.filter(e => e.planned).reduce((t, e) => e.setType === 'hold' ? { lo: t.lo + e.sets * HOLD_REPS_531, hi: t.hi + e.sets * HOLD_REPS_531 }
    : { lo: t.lo + e.sets * e.repMin, hi: t.hi + e.sets * e.repMax }, { lo: 0, hi: 0 });
}
function setAssistScheme531(workoutId, exId, field, val) {
  const ex = getRpExercise(getWorkout(workoutId), exId), n = Math.round(Number(val));
  if (!ex.planned) Object.assign(ex, { planned: true, sets: 3, repMin: 10, repMax: 15 });
  ex[field] = Math.max(1, Math.min(field === 'sets' ? 10 : 100, n || 1));
  if (ex.repMax < ex.repMin) { if (field === 'repMin') ex.repMax = ex.repMin; else ex.repMin = ex.repMax; }
  saveState(); render();
}
function renderAssistScheme531(w, ex) {
  if (ex.setType === 'timed') return `<div class="assist-scheme"><label><span>As many reps as you can in</span><select aria-label="Test length for ${escapeHtml(ex.name || 'this movement')}" onchange="setTimedLength('${w.id}','${ex.id}',this.value)">${options531([['300', '5 minutes'], ['600', '10 minutes']], String(timedSec(ex)))}</select></label></div>`;
  const hold = ex.setType === 'hold', box = (f, lbl) => `<label><span>${lbl}</span><input type="number" inputmode="numeric" min="1" aria-label="${lbl} for ${escapeHtml(ex.name || 'this movement')}" placeholder="\u2013" value="${ex.planned ? ex[f] : ''}" onchange="setAssistScheme531('${w.id}','${ex.id}','${f}',this.value)"></label>`;
  return `<div class="assist-scheme">${box('sets', 'Sets')}${hold ? '' : box('repMin', 'Reps from') + box('repMax', 'to')}</div>`;
}
function setTimedLength(workoutId, exId, val) { getRpExercise(getWorkout(workoutId), exId).timeSec = Number(val) || REP_TEST_SEC; saveState(); render(); }
// Sets to lay out today: half on a light week or a deload.
function assistSets531(workout, ex, cycle) {
  if (!ex.planned) return 1;
  const light = workoutDeloadState(cycle, workout.id).on || mains531(workout).some(m => session531(workout, m, cycle).week.kind !== 'work');
  return light ? Math.ceil(ex.sets / 2) : ex.sets;
}
function assistTargetLine531(ex, entry, sets) {
  if (!ex.planned) return '';
  const hold = ex.setType === 'hold', done = entry.sets.filter(isLogged531);
  const top = !hold && (ex.resType || 'weight') === 'weight' && done.length >= ex.sets && done.every(s => Number(s.reps) >= ex.repMax);
  return `<div class="target-line">Target: <span class="tv">${sets}&times;${hold ? holdTargetSec(ex) + 's' : ex.repMin === ex.repMax ? ex.repMin : ex.repMin + '\u2013' + ex.repMax}</span>${top ? ` &middot; every set hit ${ex.repMax}, so add a little weight next time` : ''}</div>`;
}

// What a 5/3/1 program still needs before it's ready: a training max per main lift, and accessories.
function renderNeeds531(p) {
  const list = wpWorkouts(p).filter(is531Workout), names = a => a.map(w => `<button class="link-btn" onclick="editWorkout('${w.id}')">${escapeHtml(w.name.replace(/^.*: /, ''))}</button>`).join(', ');
  const noMax = list.filter(w => mains531(w).some(ex => !ex.liftId || !tm531Lb(ex.liftId, shiftDate(todayStr(), 1)))), bareIn = s => list.filter(w => !(w.noAssist || []).includes(s) && slots531(w).includes(s) && !Object.keys(ASSIST_531).some(c => assistOf531(w, c, s).length)), bare = bareIn('L1'), bareA = bareIn('A1');
  const lines = [[noMax, 'Needs a training max'], [bare, 'No leader accessories yet'], [bareA, 'No anchor accessories yet']].filter(x => x[0].length);
  return lines.length ? `<div class="phase-cal-note" style="margin-bottom:8px;">${lines.map(([a, l]) => `${l}: ${names(a)}.`).join('<br>')}</div>` : '';
}
