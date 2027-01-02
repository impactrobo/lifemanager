// ================= RP BLOCKS: hypertrophy, metabolite, resensitization, active rest =================
//
// The RP version of leaders and anchors. Each run of an RP program is one block, and the program says which
// blocks come round: hypertrophy (1 to 3 times, all the same), metabolite, then a recovery block. The next one is
// filled in when you start a run, and any other can be picked.
//
//   program.rp  basics 1-3, meta true|false, recover 'resens'|'rest'|''    missing = 2, true, 'resens'
//   run.rp      block: key below (missing = 'b1'), pairs: { workoutId: [first exId, second exId] }
//               ex: { exId: { sets, reps: [lo, hi], swap: liftId, lb } } for metabolite and resensitization: what you
//               settled on when you started the block (reps only if they differ from the workout's). lb is a swapped-in lift's starting weight.
//
// A swapped-in lift is logged as that day's SUB (app-ex-subs.js, with `block` set), so each lift keeps its own history and
// the old one is back when the block ends. log.noSwap[exId] = you did the usual one that day.
//
// A block changes the run's targets, never the saved workout: reps, sets, RIR, rest and supersets are worked
// out here each time. Its starting weights go through CHECK YOUR WEIGHTS like any other run's.
//   step    how much the weight goes up each week, from week 1's
//   weeks   [fewest, most, usual], deload included
const RP_BLOCKS = {
  basic:  { label: 'Hypertrophy', weeks: [RP_WEEKS_MIN, RP_WEEKS_MAX, 8], step: 0.02, rir: RP_RIR, add: 2,
    note: 'The main block. Sets, effort and weight build each week, then the last week is a deload.' },
  meta:   { label: 'Metabolite', weeks: [4, 6, 5], step: 0.025, rir: { 3: [3, 2, 1], 4: [3, 3, 2, 1], 5: [3, 3, 2, 2, 1] }, add: 1, rest: 60,
    note: 'Lighter weight, more reps, about a minute of rest, and a superset in each workout. A good time to move some sets to isolation and machine lifts at 20\u201330 reps.' },
  resens: { label: 'Resensitization', weeks: [3, 6, 4], step: 0.05, rir: { 2: [3, 3], 3: [3, 3, 2], 4: [3, 3, 2, 2], 5: [3, 3, 2, 2, 2] }, add: 0,
    note: 'Just enough sets to keep your muscle, with heavier weight. A good time to move towards compound lifts at 5\u201310 reps. Sets never go up, and come down if you\u2019re not recovering.' },
  rest:   { label: 'Active rest', weeks: [1, 2, 1], step: 0, rir: {}, add: 0,
    note: 'Each muscle once a week: 2 easy sets at half the weight. Skipping the gym is fine too. Best when you feel worn out, like after a long diet. Your other lifting programs deload with it.' },
};
const RP_SECOND_X = 0.8;   // the second lift of a metabolite superset starts this much lighter
const RP_REF_DAYS = 70, RP_REF_REPS = 15;
function rpBlockKey(run) { return (run.rp && run.rp.block) || 'b1'; }
function rpBlockDef(key) { return RP_BLOCKS[key] || RP_BLOCKS.basic; }
function rpBlock(run) { return rpBlockDef(rpBlockKey(run)); }
function rpBuilds(run) { return rpBlock(run).add > 0; }   // sets go up, so there's a check-in
function rpBlockName(p, key) { const d = rpBlockDef(key); return d === RP_BLOCKS.basic && (rpSequence(p).includes('b2') || key !== 'b1') ? `${d.label} ${key[1]}` : d.label; }
function rpClampWeeks(n, key) {
  const [lo, hi, usual] = rpBlockDef(key).weeks;
  return Math.max(lo, Math.min(hi, Math.round(Number(n)) || usual));
}
function rpSequence(p) {
  const r = p.rp || {};
  return ['b1', 'b2', 'b3'].slice(0, r.basics || 2).concat(r.meta === false ? [] : ['meta'], r.recover === '' ? [] : [r.recover || 'resens']);
}
// A block you stopped partway comes up again; active rest can end whenever you like.
function rpNextBlock(p, prev) {
  const seq = rpSequence(p);
  if (!prev || !prev.rp) return seq[0];
  const was = rpBlockKey(prev);
  if (prev.endedOn && was !== 'rest') return was;
  const i = seq.indexOf(was);
  if (i >= 0) return seq[(i + 1) % seq.length];
  return was === 'meta' && seq.includes('resens') ? 'resens' : was === 'meta' && seq.includes('rest') ? 'rest' : was[0] === 'b' && seq.includes('meta') ? 'meta' : seq[0];
}
function rpBlockWeeks(p, key) { return rpClampWeeks(rpBlockDef(key) === RP_BLOCKS.basic ? p.weeks : null, key); }

// ---- What a block does to one exercise ----
const RP_BANDS = [{ key: 'heavy', label: '5\u201310', reps: [5, 10] }, { key: 'mid', label: '10\u201320', reps: [10, 20] }, { key: 'light', label: '20\u201330', reps: [20, 30] }];
const MACHINE_LIFT = /machine|smith|cable|leg press|hack squat|pec deck|pulldown/i;
function rpBandOf(reps) { const mid = (reps[0] + reps[1]) / 2; return mid < 10 ? 'heavy' : mid < 20 ? 'mid' : 'light'; }
function rpLightKind(ex) { return !isCompoundEx(ex) || MACHINE_LIFT.test(ex.name || ''); }
// The exercise as its block has it: another lift, if you swapped it.
function rpSwapTo(ex, liftId) {
  const l = liftId && liftById(liftId);
  return l ? Object.assign({}, ex, { liftId: l.id, name: l.name, resType: l.res || 'weight', kind: undefined }) : ex;
}
function rpOwn(rp, exId) { return (rp && rp.ex && rp.ex[exId]) || null; }
function rpEff(rp, ex) { return rpSwapTo(ex, (rpOwn(rp, ex.id) || {}).swap); }
// Your own reps, in every block, unless you pick others when you start it. Active rest is always 5-10 easy ones.
function rpBlockReps(rp, ex) {
  const o = rpOwn(rp, ex.id);
  if (o && o.reps) return o.reps;
  return rp && rp.block === 'rest' && ex.setType !== 'hold' && !ex.ladderId ? [5, 10] : [ex.repMin, ex.repMax];
}
// The three ranges as a dropdown, plus whatever you have now if it's something else.
function rpBandOptions(reps, other) {
  const at = RP_BANDS.find(b => b.reps[0] === reps[0] && b.reps[1] === reps[1]);
  return RP_BANDS.map(b => `<option value="${b.key}" ${b === at ? 'selected' : ''}>${b.label} reps</option>`).join('') + other(!at);
}
function renderRpRepsPick(w, ex) {
  const custom = VIEW.customReps === ex.id || !RP_BANDS.some(b => b.reps[0] === ex.repMin && b.reps[1] === ex.repMax);
  const box = (field, label) => `<div><div style="font-size:9px; color:var(--text-faint); margin-bottom:3px;">${label}</div><input type="number" min="1" step="1" value="${ex[field]}" onchange="updateRpExField('${w.id}','${ex.id}','${field}',this.value)"></div>`;
  return `<div style="grid-column: span 2;"><div style="font-size:9px; color:var(--text-faint); margin-bottom:3px;">REPS</div>
      <select aria-label="Reps" onchange="setRpRepBand('${w.id}','${ex.id}',this.value)">${rpBandOptions(custom ? [0, 0] : [ex.repMin, ex.repMax], on => `<option value="custom" ${on ? 'selected' : ''}>Custom</option>`)}</select></div>
    ${custom ? `<div style="grid-column: span 4; display:grid; grid-template-columns:1fr 1fr; gap:6px;">${box('repMin', 'REP MIN')}${box('repMax', 'REP MAX')}</div>` : ''}`;
}
function setRpRepBand(workoutId, exId, key) {
  const ex = getRpExercise(getRpWorkout(workoutId), exId), b = RP_BANDS.find(x => x.key === key);
  VIEW.customReps = b ? null : exId;
  if (b) [ex.repMin, ex.repMax] = b.reps;
  saveState(); render();
}
function rpBlockSets(run, workout, ex, sets, date) {
  if (rpBlockKey(run) === 'rest') return rpRestKeeps(run, workout, ex, date) ? 2 : 0;
  const o = rpOwn(run.rp, ex.id);
  return o ? o.sets : ex.setType === 'giant' ? ex.sets : sets;
}
function rpRestSeconds(workout, log, ex) {
  const run = rpRunFor(workout, log.date || todayStr()), s = run && rpBlock(run).rest;
  return s && rpBandOf(rpBlockReps(run.rp, ex)) !== 'heavy' && !workoutDeloadState(trainCycle(), workout.id).on ? s : undefined;
}

// ---- Active rest: which exercises are left in, one per muscle a week ----
function rpRestWeek(run, date) {
  const p = workoutProgramById(run.programId), at = Math.max(0, Math.floor(daysBetween(run.startDate, date) / 7)) * 7, order = runOrderOn(run, p, date);
  const keep = {}, taken = new Set();
  for (let i = 0; i < 7; i++) {
    expandStackPlanEntries(p.days[order[(at + i) % p.days.length]] || []).forEach(e => {
      const w = getWorkout(e.refId);
      if (!rpIsLift(w) || keep[w.id]) return;
      const mine = keep[w.id] = { day: shiftDate(run.startDate, at + i), ids: [] };
      rpMuscles(w).filter(m => !taken.has(m)).forEach(m => {
        const list = w.exercises.filter(x => x.muscle === m), ex = list.find(x => x.setType !== 'giant');
        if (ex) { taken.add(m); mine.ids.push(ex.id); }
      });
    });
  }
  return keep;
}
function rpRestKeeps(run, workout, ex, date) { const k = rpRestWeek(run, date)[workout.id]; return !!k && k.ids.includes(ex.id); }
// Takes the deload bar's place: active rest has no levers to move.
function rpRestBar(cycle, w) {
  const log = w && STATE.logs[logKey(cycle, w.id)], date = (log && log.date) || todayStr(), run = rpRunFor(w, date);
  if (!run || rpBlockKey(run) !== 'rest') return '';
  const k = rpRestWeek(run, date)[w.id], out = w.exercises.filter(e => !k || !k.ids.includes(e.id)).map(e => escapeHtml(e.name || 'Untitled exercise'));
  return `<div class="deload-bar deload-bar-on"><div class="deload-bar-head"><span><span class="deload-flag">ACTIVE REST</span> 2 easy sets each, half the weight</span></div>
    <div class="phase-cal-note">${out.length ? `Left out this week: ${out.join(', ')}. ` : ''}This session won\u2019t count toward progression.</div></div>`;
}
// A lifting day with nothing left in it comes off the calendar.
function rpRestEntries(run, entries, date) {
  if (!run.rp || rpBlockKey(run) !== 'rest') return entries;
  const keep = rpRestWeek(run, date);
  return expandStackPlanEntries(entries).filter(e => { const w = getWorkout(e.refId), k = w && keep[w.id]; return !rpIsLift(w) || (!!k && k.ids.length > 0 && k.day === date); });
}

// ---- Metabolite supersets ----
// Pairs worth offering, best first: an isolation lift then a compound for the same muscle, two isolation lifts for
// the same muscle, then a helper muscle before the compound (triceps before bench).
function rpPairChoices(workout, rp) {
  const used = (workout.exerciseOrder || []).filter(l => l.length > 1).flat(), out = [];
  const list = workout.exercises.filter(e => e.muscle && !used.includes(e.id) && !e.ladderId && (!e.setType || e.setType === 'straight')).map(e => rpEff(rp, e));
  list.forEach((a, i) => list.forEach((b, j) => {
    if (i === j) return;
    const same = a.muscle === b.muscle, pre = preExhausts(a, b), both = same && !isCompoundEx(a) && !isCompoundEx(b) && i < j;
    if (pre || both) out.push({ a, b, id: a.id + '|' + b.id, rank: pre && same ? 0 : both ? 1 : 2 });
  }));
  return out.sort((x, y) => x.rank - y.rank);
}
// One per workout, on a muscle that hasn't got one yet. A workout that has its own supersets is left alone.
function rpPairDefaults(p, rp) {
  const out = {}, done = new Set();
  wpWorkouts(p).filter(rpIsLift).forEach(w => {
    reconcileExerciseOrder(w);
    if (w.exerciseOrder.some(l => l.length > 1)) return;
    const c = rpPairChoices(w, rp).filter(x => x.rank < 2), pick = c.find(x => !done.has(x.b.muscle)) || c[0];
    if (pick) { out[w.id] = pick.id; done.add(pick.b.muscle); }
  });
  return out;
}
// The workout's order on a date: the block's superset put together, and lifts with no sets in it gone.
function rpOrder(workout, date) {
  const order = workout.exerciseOrder || [], run = rpIsLift(workout) ? rpRunFor(workout, date) : null, key = run && rpBlockKey(run);
  if (!run) return order;
  const rest = key === 'rest' ? rpRestWeek(run, date)[workout.id] : null;
  const gone = id => key === 'rest' ? !(rest && rest.ids.includes(id)) : (rpOwn(run.rp, id) || {}).sets === 0;
  const ids = ((run.rp.pairs || {})[workout.id] || []).filter(id => order.some(l => l.length === 1 && l[0] === id));
  const at = ids.length === 2 ? order.findIndex(l => ids.includes(l[0])) : -1;
  return (at < 0 ? order : order.flatMap((l, i) => i === at ? [ids] : ids.includes(l[0]) ? [] : [l])).map(l => l.filter(id => !gone(id))).filter(l => l.length);
}
function rpOrderNow(workout) {
  const log = STATE.logs[logKey(trainCycle(), workout.id)];
  return rpOrder(workout, (log && log.date) || todayStr());
}

// ---- Swapped-in lifts on the day ----
// What was logged for an exercise in its run: the swapped-in lift's sets if it has one, else its own.
function rpEntryOf(run, log, ex) {
  if (!(rpOwn(run && run.rp, ex.id) || {}).swap) return log.entries[ex.id];
  const sub = exSubOf(log, ex.id);
  return sub && sub.block ? sub : undefined;
}
// Called before an exercise is drawn. Puts the block's lift in today's log and keeps its sets and weight up to date.
function rpPlaceSwap(workout, cycle, log, exId) {
  const date = log.date || todayStr(), run = rpIsLift(workout) ? rpRunFor(workout, date) : null, own = rpOwn(run && run.rp, exId), ex = own && own.swap && getRpExercise(workout, exId);
  let sub = exSubOf(log, exId);
  if (!ex || (sub && !sub.block) || (log.noSwap || {})[exId] || countLoggedSets(log.entries[exId]) > 0) return;
  const now = rpEff(run.rp, ex);
  if (now === ex) return;   // that lift has since been deleted
  if (!sub) {
    sub = { block: run.id, liftId: now.liftId, name: now.name, muscle: now.muscle || null, resType: now.resType, hold: false, holdSec: 20, forName: ex.name, target: 0, sets: [] };
    log.subs = Object.assign({}, log.subs, { [exId]: sub });
    delete log.entries[exId];
  }
  const t = rpTargets(workout, cycle, log, ex), dl = workoutDeloadState(cycle, workout.id);
  sub.target = dl.on ? deloadScaleCount(t.sets, dl.style.setsPct) : t.sets;
  while (sub.sets.length < sub.target) sub.sets.push({ weight: '', reps: '', rir: '' });
  const last = rpSessions(run, date).find(s => s.w === workout && rpFirstLoad(rpEntryOf(run, s.log, ex)));
  const lb = rpAutoWeightLb(workout, now, cycle, last ? rpFirstLoad(rpEntryOf(run, last.log, ex)) : own.lb || null);
  sub.lb = lb === null ? null : dl.on ? deloadScaleWeightLb(lb, dl.style.weightPct) : lb;
}
function rpSubLine(workout, cycle, log, exId) {
  const ex = getRpExercise(workout, exId), t = rpTargets(workout, cycle, log, ex), dl = workoutDeloadState(cycle, workout.id), n = x => dl.on ? deloadScaleCount(x, dl.style.repsPct) : x;
  const sub = exSubOf(log, exId), was = rpLastTargets(workout, cycle, log, ex), load = sub.lb && (sub.resType || 'weight') === 'weight';
  return `<div class="target-line">Target: ${load ? `<span class="tv">${fmtWeight(sub.lb)} ${weightUnitLabel()}</span>${weightMark(sub.lb, was.lb)} &middot; ` : ''}<span class="tv">${sub.target}${changeMark(sub.target, was.sets)}&times;${n(t.repMin)}-${n(t.repMax)}</span> @ RIR ${fmt(t.rir, 1)}${changeMark(t.rir, was.rir)}${dl.on ? ' <span class="deload-flag">DELOAD</span>' : t.light ? ' <span class="deload-flag">LIGHT</span>' : ''}</div>`;
}

// ---- Weight goes up by itself ----
function rpAutoOn(run, ex) { return !!run && rpBlock(run).step > 0 && (ex.resType || 'weight') === 'weight' && !['giant', 'hold', 'negative'].includes(ex.setType); }
function rpFirstLoad(entry) {
  const s = ((entry && entry.sets) || []).find(x => x && Number(x.weight) > 0);
  return s ? Number(s.weight) : 0;
}
// The % is always of week 1's weight and rounded last, so steps too small to load add up instead of vanishing. Weeks
// you didn't train don't count. Type a different weight and the plan carries on from that one.
// `plain` is your last weight plus any change you confirmed since.
function rpAutoWeightLb(workout, ex, cycle, plain) {
  const log = STATE.logs[logKey(cycle, workout.id)], date = (log && log.date) || todayStr(), run = rpRunFor(workout, date);
  if (plain === null || !rpAutoOn(run, ex)) return plain;
  const swap = (rpOwn(run.rp, ex.id) || {}).swap;
  if (swap && swap !== ex.liftId) return plain;   // the usual lift, on a day you didn't swap it
  const load = s => rpFirstLoad(rpEntryOf(run, s.log, ex));
  const step = rpBlock(run).step, past = rpSessions(run, date).filter(s => s.w === workout && s.cycle < cycle && load(s) && !((s.log.rp || {}).light || []).includes(ex.muscle)).reverse();
  if (!past.length) return plain;
  let base = 0, n = 0, week = 0;
  const plan = k => { const lb = base * (1 + step * k); return lb - base < (STATE.rounding || 2.5) / 2 ? base : round531(lb); };
  past.forEach(s => {
    const lb = load(s), wk = rpWeek(run, s.log.date).hard;
    if (week && wk > week) n++;
    if (!base || Math.abs(lb - plan(n)) > 0.05) base = lb / (1 + step * n);
    week = wk;
  });
  if (workoutDeloadState(cycle, workout.id).on) return round531(base);   // a deload is done with week 1's weight
  const last = past[past.length - 1], was = load(last);
  const held = ((log && log.rp && log.rp.light) || []).includes(ex.muscle) || (last.log.rp || {}).off || rpPerf(workout, last.log, last.cycle, ex.muscle) === 'missed';
  if (held || plain < was - 0.05 || rpWeek(run, date).hard <= week) return plain;
  return Math.max(plain, plan(n + 1));
}
// ---- Starting weights for a block ----
// From what you last did: weight, reps and reps in reserve give an estimate of your max, and the block's reps and week 1
// RIR turn that back into a weight. High-rep and metabolite sessions estimate badly, so a recent ordinary one is used first.
function rpStartLb(workout, ex, f) {
  const swap = (rpOwn(f, ex.id) || {}).swap, days = {};
  if (swap) liftSetHistory(swap, null).forEach(x => { const max = est531(x.weightLb, x.reps + 2); if (!days[x.date] || max > days[x.date].max) days[x.date] = { date: x.date, max, good: x.reps + 2 <= RP_REF_REPS }; });
  const all = swap ? Object.values(days).sort((a, b) => b.date.localeCompare(a.date)) : logsForWorkout(workout.id).filter(s => s.log.date && !logIsDeload(s.log) && !((s.log.rp || {}).light || []).includes(ex.muscle)).map(s => {
    const run = allProgramRuns().find(r => r.rp && r.startDate <= s.log.date && s.log.date <= runEnd(r) && runWorkoutIds(r).includes(workout.id));
    const top = (((s.log.entries[ex.id] || {}).sets) || []).filter(x => Number(x.weight) > 0 && Number(x.reps) > 0).map(x => {
      const reps = Number(x.reps) + (x.rir !== '' && x.rir !== undefined && x.rir !== null ? Number(x.rir) : Number(rpTargets(workout, s.cycle, s.log, ex).rir) || 0);
      return { reps, max: est531(x.weight, reps) };
    }).sort((a, b) => b.max - a.max)[0];
    return top && { date: s.log.date, max: top.max, good: top.reps <= RP_REF_REPS && !(run && rpBlockKey(run) === 'meta') };
  }).filter(Boolean).sort((a, b) => b.date.localeCompare(a.date));
  if (!all.length) return null;
  const good = all.filter(x => x.good && daysBetween(x.date, all[0].date) <= RP_REF_DAYS), ref = good.slice(0, 2).sort((a, b) => b.max - a.max)[0] || all[0];   // one bad last week doesn't decide it
  const [lo, hi] = rpBlockReps(f, ex), hard = f.weeks - 1, rir = ((rpBlockDef(f.block).rir[hard] || [3])[0]);
  const aim = ex.rirFixed ? Number(ex.targetRIR) || 0 : Math.max(f.comeback ? RP_COMEBACK_RIR : 0, ex.setType === 'myorep' ? Math.min(2, rir) : rir);
  const second = ((f.pairs || {})[workout.id] || '').split('|')[1] === ex.id;
  return ref.max / (1 + 0.0333 * ((lo + hi) / 2 + aim)) * (f.block === 'meta' && second ? RP_SECOND_X : 1);
}

// ---- ADJUST FOR THIS BLOCK: sets, reps and lifts, settled when you start it ----
function rpSetsUp(key) { return key === 'meta' || key === 'resens'; }
// Weekly sets per muscle with the form's numbers. pairs: count a pre-exhaust pair as the 1.5 it is.
function rpFormVolume(p, f, setsOf, pairs) {
  const out = {}, k = rpLoopFactor(p);
  p.days.forEach(day => expandStackPlanEntries(day).forEach(e => {
    const w = getWorkout(e.refId);
    if (!rpIsLift(w)) return;
    const [a, b] = ((pairs && f.pairs[w.id]) || '').split('|').map(id => w.exercises.find(x => x.id === id)), half = a && b && a.muscle === b.muscle && preExhausts(rpEff(f, a), rpEff(f, b));
    w.exercises.forEach(ex => { if (ex.muscle) out[ex.muscle] = (out[ex.muscle] || 0) + setsOf(ex) * (half && ex === b ? PRE_EX_X : setVolX(w, ex)) * k; });
  }));
  return out;
}
function rpProgramExs(p) { return [...new Set(wpWorkouts(p).filter(rpIsLift))].flatMap(w => w.exercises); }
// Starts from Hypertrophy's sets. Metabolite: muscles at MEV or more get 2 more a week, up to your limit. Resensitization:
// muscles above MV come down to it, keeping a set of each exercise. Everything else stays put.
function rpFillSets(p, f) {
  const start = rpStartShift(p, f.goal), was = f.ex || {}, exs = rpProgramExs(p);
  f.ex = {};
  exs.forEach(ex => { f.ex[ex.id] = Object.assign({}, was[ex.id], { sets: Math.max(1, ex.sets + (start[ex.id] || 0)) }); });
  const sets = ex => f.ex[ex.id].sets, vol = m => rpFormVolume(p, f, sets, true)[m] || 0;
  f.hyp = rpFormVolume(p, f, sets, false); f.touched = false;
  Object.keys(f.hyp).forEach(m => {
    const lm = (STATE.muscleLandmarks || {})[m], mine = exs.filter(e => e.muscle === m && e.setType !== 'giant');
    if (!lm || !mine.length) return;
    const bySets = d => mine.slice().sort((a, b) => d * (sets(a) - sets(b)))[0];
    if (f.block === 'meta') { const want = rpMetaWant(m, f); for (let i = 0; i < 8 && want - vol(m) >= 0.5; i++) f.ex[bySets(1).id].sets++; }
    else for (;;) {
      const x = f.ex[bySets(-1).id];
      if (x.sets <= 1 || vol(m) <= lm.mv) break;
      x.sets--;
      if (vol(m) < lm.mv - 0.01) { x.sets++; break; }
    }
  });
}
function rpMetaWant(m, f) {
  const now = f.hyp[m], lm = rpLandmark(m, f.goal);
  return now >= lm.mev - 0.01 && now > STATE.muscleLandmarks[m].mv ? Math.max(now, Math.min(now + RP_MUSCLE_WEEK_ADD, lm.mrv)) : now;
}
function rpFreshBlock(p, f) {
  Object.assign(f, { ex: {}, pairs: {}, open: {}, hyp: {} });
  if (!rpSetsUp(f.block)) return;
  if (f.block === 'meta') f.pairs = rpPairDefaults(p, f);
  rpFillSets(p, f);
}
function setRpSetup(field, exId, value) {
  const f = VIEW.runForm, p = workoutProgramById(f.programId), o = f.ex[exId];
  if (field === 'sets') { o.sets = Math.max(0, Math.min(RP_MUSCLE_SESSION_MAX, o.sets + value)); f.touched = true; }
  else if (field === 'reps') { const b = RP_BANDS.find(x => x.key === value); if (b) o.reps = b.reps; else delete o.reps; }
  else {
    o.swap = value || undefined; delete f.weights['swap:' + exId];
    wpWorkouts(p).filter(rpIsLift).forEach(w => { if (f.pairs[w.id] && !rpPairChoices(w, f).some(c => c.id === f.pairs[w.id])) f.pairs[w.id] = ''; });
    if (!f.touched) rpFillSets(p, f);
  }
  render();
}
function toggleRpSetup(muscle, open) { VIEW.runForm.open[muscle] = open; render(); }
function rpSetupSay(m, f, now) {
  const lm = STATE.muscleLandmarks[m], was = Math.round(f.hyp[m]), n = Math.round(now);
  if (f.block === 'meta') {
    const g = rpLandmark(m, f.goal);
    if (rpMetaWant(m, f) > f.hyp[m]) return n > was ? `You were at your MEV of ${g.mev} or more, so a little extra.` : 'Room for 2 more sets a week.';
    return f.hyp[m] >= g.mrv ? `Already at your limit of ${g.mrv}.` : 'Left as it was.';
  }
  return f.hyp[m] <= lm.mv ? `Already at or under your MV of ${lm.mv}.` : n > lm.mv ? `Your MV is ${lm.mv}. To get closer, take an exercise down to 0.` : `Down to your MV of ${lm.mv}, enough to keep what you\u2019ve built.`;
}
function renderRpSetup(p, f) {
  const now = rpFormVolume(p, f, ex => f.ex[ex.id].sets, true), exs = rpProgramExs(p), meta = f.block === 'meta', inUse = new Set(exs.map(e => rpEff(f, e).liftId));
  const suits = ex => meta ? rpLightKind(ex) : isCompoundEx(ex);
  const row = ex => {
    const o = f.ex[ex.id], e = rpEff(f, ex), name = escapeHtml(e.name || 'Untitled exercise'), reps = rpBlockReps(f, ex), own = [ex.repMin, ex.repMax], same = (a, b) => a[0] === b[0] && a[1] === b[1];
    const plain = (!ex.setType || ex.setType === 'straight') && !ex.ladderId, lifts = plain ? allLifts().filter(l => l.muscle === ex.muscle && l.id !== ex.liftId && !l.hold && (!inUse.has(l.id) || l.id === o.swap)) : [];
    const opts = list => list.map(l => `<option value="${l.id}" ${l.id === o.swap ? 'selected' : ''}>${escapeHtml(l.name)}</option>`).join(''), good = lifts.filter(suits), rest = lifts.filter(l => !suits(l));
    return `<div class="rp-setup-ex"><div class="rp-ex"><span>${name}<small>${isCompoundEx(e) ? 'Compound' : 'Isolation'}${o.swap ? `, for ${escapeHtml(ex.name)}` : ''}</small></span>
        ${ex.setType === 'giant' ? `<b class="mono">${giantGoal(ex)} reps</b>` : `<button class="icon-btn" ${o.sets <= 0 ? 'disabled' : ''} onclick="setRpSetup('sets','${ex.id}',-1)" aria-label="One set fewer of ${name}">&minus;</button>
        <b class="mono">${o.sets}</b><button class="icon-btn" onclick="setRpSetup('sets','${ex.id}',1)" aria-label="One more set of ${name}">+</button>`}</div>
      ${plain ? `<div class="grid-531"><select aria-label="Reps for ${name}" onchange="setRpSetup('reps','${ex.id}',this.value)">${rpBandOptions(reps, on => RP_BANDS.some(b => same(b.reps, own)) ? '' : `<option value="own" ${on ? 'selected' : ''}>${own.join('\u2013')} reps</option>`)}</select>
        <select aria-label="Swap ${escapeHtml(ex.name || 'exercise')}" onchange="setRpSetup('swap','${ex.id}',this.value)"><option value="">${o.swap ? 'Back to ' + escapeHtml(ex.name) : 'Swap it\u2026'}</option>${good.length ? `<optgroup label="\u2605 ${meta ? 'Isolation and machines' : 'Compounds'}">${opts(good)}</optgroup>` : ''}${rest.length ? `<optgroup label="Others">${opts(rest)}</optgroup>` : ''}</select></div>` : ''}</div>`;
  };
  return `<div class="subtle-label" style="margin:12px 0 2px;">ADJUST FOR THIS BLOCK</div>
    <div class="phase-cal-note" style="margin-bottom:6px;">Your Hypertrophy workouts stay as they are. Changes here, swaps included, are only for this block. Reps stay the same until you change them: use the targets to see where they should go.</div>
    ${renderRpMix(p, f)}
    ${MUSCLE_GROUPS.filter(m => f.hyp[m] && STATE.muscleLandmarks[m]).map(m => {
      const mine = exs.filter(e => e.muscle === m), was = Math.round(f.hyp[m]), n = Math.round(now[m] || 0), open = !!f.open[m];
      const off = mine.filter(e => f.ex[e.id].sets > 0 && !suits(rpEff(f, e))), could = off.length * 2 > mine.length && allLifts().some(l => l.muscle === m && suits(l) && !inUse.has(l.id));
      return `<div class="rp-setup"><button class="rp-drop" aria-expanded="${open}" onclick="toggleRpSetup(${jsArg(m)},${!open})"><span><b>${m}</b> <span class="mono">${was === n ? `${n} set${n === 1 ? '' : 's'}` : `${was} \u2192 ${n} sets`}</span></span><i>${open ? '&#9650;' : '&#9660;'}</i></button>
        <div class="phase-cal-note">${rpSetupSay(m, f, now[m] || 0)}${could ? ` Mostly ${meta ? 'compounds: try swapping one for an isolation or machine lift' : 'isolation: try swapping one for a compound'}.` : ''}</div>
        ${open ? mine.map(row).join('') : ''}</div>`;
    }).join('')}`;
}

// ---- Sets by rep range ----
// A guide to each block's split, in % of the week's sets. Hypertrophy is the RP book's starting split and metabolite its third
// block in a row. The book only says "mostly" 5-10 for resensitization; 75/25/0 is our number.
const RP_MIX = { basic: [25, 50, 25], meta: [15, 35, 50], resens: [75, 25, 0] };
const RP_MIX_RED = 10;   // points over the target before the number turns from orange to red
function rpMix(p, rp) {
  const out = { heavy: 0, mid: 0, light: 0, compound: 0, total: 0 }, k = rpLoopFactor(p);
  p.days.forEach(day => expandStackPlanEntries(day).forEach(e => {
    const w = getWorkout(e.refId);
    if (rpIsLift(w)) w.exercises.forEach(ex => {
      const o = rpOwn(rp, ex.id), n = (o ? o.sets : ex.sets) * k;
      if (ex.setType === 'hold') return;
      out[ex.setType === 'giant' ? 'mid' : rpBandOf(rpBlockReps(rp, ex))] += n; out.total += n;
      if (isCompoundEx(rpEff(rp, ex))) out.compound += n;
    });
  }));
  return out;
}
function renderRpMix(p, rp) {
  const x = rpMix(p, rp), def = rpBlockDef((rp && rp.block) || 'b1'), aim = def === RP_BLOCKS.meta ? RP_MIX.meta : def === RP_BLOCKS.resens ? RP_MIX.resens : RP_MIX.basic;
  if (!x.total) return '';
  const pct = n => Math.round(n / x.total * 100), sets = n => { const r = Math.round(n); return `${r} set${r === 1 ? '' : 's'}`; };
  const row = (b, i) => {
    const now = pct(x[b.key]), over = now - aim[i], cls = over > RP_MIX_RED ? 'far' : over > 0 ? 'over' : '';
    return `<tr><th scope="row">${b.label} reps <small>${sets(x[b.key])}</small></th><td>${aim[i]}%</td><td class="now ${cls}"${over > 0 ? ` aria-label="${now}%, ${over} over target"` : ''}>${now}%</td></tr>`;
  };
  return `<div class="rp-mix"><div class="subtle-label">SETS BY REP RANGE \u00b7 ${def.label.toUpperCase()}</div>
    <table><thead><tr><td></td><th scope="col">Target</th><th scope="col">Current</th></tr></thead><tbody>${RP_BANDS.map(row).join('')}</tbody></table>
    <div class="phase-cal-note">Compound ${sets(x.compound)}, isolation ${sets(x.total - x.compound)} a week.</div></div>`;
}

// ---- Pickers ----
function setRpPlan(id, field, value) {
  const p = workoutProgramById(id);
  if (!p || !p.rp) return;
  p.rp[field] = field === 'basics' ? Number(value) : field === 'meta' ? value === '1' : value;
  saveState(); render();
}
function renderRpPlan(p) {
  const seq = rpSequence(p), total = seq.reduce((n, k) => n + rpBlockWeeks(p, k), 0), sel = (v, l, on) => `<option value="${v}" ${on ? 'selected' : ''}>${l}</option>`;
  const basics = p.rp.basics || 2, recover = p.rp.recover === undefined ? 'resens' : p.rp.recover;
  return `<div class="subtle-label" style="margin-top:10px;">BLOCKS</div>
    <div class="grid-531">
      <label class="field"><span class="lbl">Hypertrophy blocks</span><select onchange="setRpPlan('${p.id}','basics',this.value)">${[1, 2, 3].map(n => sel(n, n === 2 ? '2 \u2605' : n, n === basics)).join('')}</select></label>
      <label class="field"><span class="lbl">Metabolite block</span><select onchange="setRpPlan('${p.id}','meta',this.value)">${sel('1', 'Yes \u2605', p.rp.meta !== false)}${sel('0', 'No', p.rp.meta === false)}</select></label>
    </div>
    <label class="field"><span class="lbl">Recovery block</span><select onchange="setRpPlan('${p.id}','recover',this.value)">${sel('resens', 'Resensitization \u2605', recover === 'resens')}${sel('rest', 'Active rest', recover === 'rest')}${sel('', 'None', recover === '')}</select></label>
    <ol class="rp-seq">${seq.map(k => `<li><b>${rpBlockName(p, k)}</b><span>${rpBlockWeeks(p, k)} week${rpBlockWeeks(p, k) === 1 ? '' : 's'}</span></li>`).join('')}</ol>
    <div class="phase-cal-note" style="margin-bottom:10px;">${total} weeks in all. Each block is its own run. When one ends the next is filled in, and you can pick a different one.</div>`;
}
function renderRpBlockPick(p, f) {
  const seq = rpSequence(p), next = rpNextBlock(p, latestRun(p.id)), rest = ['b1', 'meta', 'resens', 'rest'].filter(k => !seq.includes(k));
  const opt = k => `<option value="${k}" ${k === f.block ? 'selected' : ''}>${k === next ? '\u2605 ' : ''}${rpBlockName(p, k)}</option>`;
  const shown = f.block !== 'meta' ? '' : wpWorkouts(p).filter(rpIsLift).map(w => {
    const c = rpPairChoices(w, f), on = f.pairs[w.id] || '';
    if (!c.length) return '';
    return `<label class="field"><span class="lbl">Superset in ${escapeHtml(w.name)}</span><select onchange="setRunForm('pair',['${w.id}',this.value])"><option value="">None</option>${c.map(x =>
      `<option value="${x.id}" ${x.id === on ? 'selected' : ''}>${escapeHtml(x.a.name)} \u2192 ${escapeHtml(x.b.name)}</option>`).join('')}</select></label>`;
  }).join('');
  return `<label class="field"><span class="lbl">Block</span><select aria-label="Block" onchange="setRunForm('block',this.value)"><optgroup label="This program">${seq.map(opt).join('')}</optgroup>${rest.length ? `<optgroup label="Others">${rest.map(opt).join('')}</optgroup>` : ''}</select></label>
    <div class="phase-cal-note" style="margin-bottom:8px;">${rpBlockDef(f.block).note}${f.block === seq[0] && latestRun(p.id) ? ' A new cycle is also a good time to swap some exercises.' : ''}</div>
    ${shown ? `${shown}<div class="phase-cal-note" style="margin-bottom:8px;">Do both with no rest between. The second one starts about 20% lighter.</div>` : ''}`;
}
function endRpRest(id) {
  const r = runById(id);
  showConfirm('End active rest? You can start the next block today.', () => { r.endedOn = shiftDate(todayStr(), -1); saveState(); render(); });
}
