// ================= RUNNING A PROGRAM (docs/PROGRAMS_SPEC.md, part 1) =================
//
// A Program (app-workout-programs.js) says which workouts fall on which day of a loop. A RUN puts it
// on the calendar. Any number can be live at once, each with its own start, length and week number.
//
// STATE.programRuns: [{ id, programId, startDate, weeks, deload, fresh, replacesPhase, orders, endedOn, closed }]
//   weeks          null = ongoing. Calendar weeks, whatever the loop length.
//   deload         the last week is a deload (see "Shared deloads").
//   fresh          sessions count from week 1 again (RUN AGAIN). False = a first run that carries on.
//   replacesPhase  the Phase's own workouts are hidden while this runs (practice stays).
//   orders         [{ from, order }]: which program day each slot of the loop holds, from a date on.
//                  Dated, so moving a weekday today doesn't rewrite last month's calendar.
//   rp             an RP program's goal, pushes, early deload and starting sets (app-rp-program.js).
//   phaseId        the Phase it started in, so it moves with that Phase (app-phase-runs.js).
//   endedOn        last day, when stopped early.   closed: the "what's next?" card was dismissed.
//   wids           only once its program is deleted: the workouts it held, so a fresh start survives.
//
// Nothing here stores a schedule. Days, weeks, ends and deloads are all worked out from these fields.
const WP_NO_END = '9999-12-31';
const RUN_CARRY_DAYS = 28;      // trained this recently = a first run offers to carry on
const RUN_DELOAD_MERGE = 14;    // another deload due within this many days is covered by this one

function allProgramRuns() { return Array.isArray(STATE.programRuns) ? STATE.programRuns : (STATE.programRuns = []); }
function runById(id) { return allProgramRuns().find(r => r.id === id) || null; }
function runsOfProgram(programId) { return allProgramRuns().filter(r => r.programId === programId).sort((a, b) => a.startDate.localeCompare(b.startDate)); }
function latestRun(programId) { return runsOfProgram(programId).pop() || null; }
// Once it has started, a program's order and pairings are fixed: DUPLICATE is how you change them.
function wpLocked(p) { return runsOfProgram(p.id).some(r => r.startDate <= todayStr()); }
function wpLifts(p) { return !!p && wpWorkouts(p).some(w => w.type === 'weights'); }
// The 5/3/1 plan a program follows, from its first main lift, or null.
function wpMain531(p) {
  for (const w of (p ? wpWorkouts(p) : [])) { const ex = is531Workout(w) && mains531(w)[0]; if (ex) return { w, ex }; }
  return null;
}

// ---- Shared deloads ----
// When one lifting program deloads, they all do. Another program whose own deload was due within two
// weeks has had it; any other picks up where it left off, so it finishes a week later. A 5/3/1 light
// week counts as its deload, but 5/3/1 already lightens that week itself.
// Walked in date order from the stored runs, so it always gives the same answer.
function runTimeline() {
  const weeksOf = r => r.weeks + ((r.rp && r.rp.pushes) || 0);
  const st = allProgramRuns().map(run => {
    const p = workoutProgramById(run.programId);
    if (!wpLifts(p)) return { run, shift: 0, sat: [], moved: [], due: [], kinds: null, lifts: false };
    const m = run.rp ? null : wpMain531(p), kinds = m ? weeks531(plan531(m.ex.plan531)).map(w => w.kind) : null;
    const due = [];
    // At 3 days a week a 5/3/1 week takes 9 1/3 days, so its light week lands later on the calendar.
    const pace = kinds ? program531Pace(p) / 7 : 1;
    if (kinds) for (let i = 0; i * pace < (run.weeks || 52); i++) { if (kinds[i % kinds.length] === 'light') due.push({ i: i * pace, light: true }); }
    else if (run.rp && rpBlockKey(run) === 'rest') for (let i = 0; i < run.weeks; i++) due.push({ i, light: false });   // easy all the way through
    else if (run.rp && run.rp.deloadFrom) due.push({ i: 0, on: run.rp.deloadFrom, light: false });
    else if (run.deload && run.weeks > 1) due.push({ i: weeksOf(run) - 1, light: false });
    return { run, shift: 0, sat: [], moved: [], due, kinds, lifts: true };
  });
  const at = (s, d) => d.on || shiftDate(s.run.startDate, Math.round((d.i + s.shift) * 7));
  const end = s => {
    const full = s.run.rp && s.run.rp.deloadFrom ? shiftDate(s.run.rp.deloadFrom, 6)
      : s.run.weeks ? shiftDate(s.run.startDate, (weeksOf(s.run) + s.shift) * 7 - 1) : WP_NO_END;
    return s.run.endedOn && s.run.endedOn < full ? s.run.endedOn : full;
  };
  const deloads = [];
  for (;;) {
    const next = st.filter(s => s.due.length).map(s => ({ s, from: at(s, s.due[0]) })).sort((a, b) => a.from.localeCompare(b.from))[0];
    if (!next) break;
    const d = next.s.due.shift();
    if (next.from > end(next.s)) continue;
    const from = next.from, full = shiftDate(from, 6), last = end(next.s), to = next.s.run.rp && rpBlockKey(next.s.run) === 'rest' && last < full ? last : full;
    deloads.push({ from, to, light: d.light, runId: next.s.run.id });
    st.forEach(o => {
      if (o === next.s || !o.lifts || o.run.startDate > from || from > end(o)) return;
      const soon = o.due.findIndex(x => daysBetween(from, at(o, x)) <= (x.light ? 6 : RUN_DELOAD_MERGE));
      // Its own light week is this same week: both stand. Its deload is covered: drop it.
      if (soon >= 0) { if (!o.due[soon].light) { o.due.splice(soon, 1); o.sat.push(from); } return; }
      // A light week of its own that began earlier and is still going covers it as well.
      if (deloads.some(x => x.runId === o.run.id && x.to >= from)) return;
      o.shift++; o.sat.push(from); o.moved.push(from);
    });
  }
  return { deloads, byRun: new Map(st.map(s => [s.run.id, { sat: s.sat, moved: s.moved, end: end(s) }])) };
}
function runEnd(run) { return runTimeline().byRun.get(run.id).end; }
function runLiveOn(run, dateStr) { return run.startDate <= dateStr && !!workoutProgramById(run.programId) && dateStr <= runEnd(run); }
function liveRuns(dateStr) {
  if (!allProgramRuns().length) return [];
  const t = runTimeline();
  return allProgramRuns().filter(r => r.startDate <= dateStr && workoutProgramById(r.programId) && dateStr <= t.byRun.get(r.id).end);
}
// Whether a workout is deloading on a date, from a program or from the Phase. Programs only ever
// lighten lifting: C25K and mobility carry on. GZCL sits out a Phase deload unless it's in a program.
function deloadDueFor(workout, dateStr) {
  if (!workout) return dateIsDeloadWeek(dateStr);
  if (workout.type === 'weights' && allProgramRuns().length
    && runTimeline().deloads.some(d => d.from <= dateStr && dateStr <= d.to && !(d.light && is531Workout(workout)))) return true;
  return dateIsDeloadWeek(dateStr) && (!workoutOptsOutOfTrailingDeload(workout)
    || liveRuns(dateStr).some(r => runWorkoutIds(r).includes(workout.id)));
}

// ---- What a run puts on a date ----
function runOrderOn(run, p, dateStr) {
  const o = (run.orders || []).filter(x => x.from <= dateStr).pop() || (run.orders || [])[0];
  return o && o.order.length === p.days.length ? o.order : p.days.map((_, i) => i);
}
function runEntriesOn(run, dateStr) {
  const p = workoutProgramById(run.programId), n = p.days.length;
  return rpRestEntries(run, entriesOn531(run, p, p.days[runOrderOn(run, p, dateStr)[daysBetween(run.startDate, dateStr) % n]] || [], dateStr), dateStr);
}
// The day's plan: the Phase's own entries, then each live program's. The same workout from two places
// is one session, so it shows once.
function mergeRunEntries(dateStr, phaseEntries) {
  const runs = liveRuns(dateStr);
  if (!runs.length) return phaseEntries;
  const out = [], seen = new Set();
  expandStackPlanEntries(runs.flatMap(r => runEntriesOn(r, dateStr))).forEach(e => {
    if (seen.has(e.refId)) return;
    seen.add(e.refId); out.push(e);
  });
  const hide = runs.some(r => r.replacesPhase);
  return phaseEntries.filter(e => e.kind === 'skill' || (!hide && !seen.has(e.refId))).concat(out);
}
function runWorkoutIds(run) {
  const p = workoutProgramById(run.programId);
  return p ? wpWorkouts(p).map(w => w.id) : (run.wids || []);
}
// How many of a workout's sessions came before the fresh run it's in, so C25K, 5/3/1 and the GZCL
// stages start over. 0 = count from the very first session, as without programs.
function freshBase(workoutId, cycle) {
  const runs = allProgramRuns();
  if (!runs.length) return 0;
  const log = STATE.logs[logKey(cycle, workoutId)], date = (log && log.date) || todayStr();
  const run = runs.filter(r => r.fresh && r.startDate <= date && runWorkoutIds(r).includes(workoutId))
    .sort((a, b) => a.startDate.localeCompare(b.startDate)).pop();
  return run ? logsForWorkout(workoutId).reduce((m, s) => s.log.date && s.log.date < run.startDate ? Math.max(m, s.cycle) : m, 0) : 0;
}

// ---- Where a run is ----
function runWeekText(run, dateStr) {
  const n = Math.floor(daysBetween(run.startDate, dateStr) / 7) + 1;
  return `Week ${n}${run.weeks ? ' of ' + Math.ceil((daysBetween(run.startDate, runEnd(Object.assign({}, run, { endedOn: null }))) + 1) / 7) : ''}`;
}
// "Leader 2 · 5s week · Anchor starts in 3 weeks". Read from your sessions, so a missed week doesn't skip ahead.
function run531Text(run) {
  const p = workoutProgramById(run.programId), m = wpMain531(p);
  if (!m) return '';
  const wks = weeks531(plan531(m.ex.plan531)), pos = pos531(m.w.id, m.ex, nextCycle531(m.w.id, m.ex));
  const anchor = wks.findIndex(w => w.block === 'anchor'), away = Math.round((anchor - pos) * program531Pace(p) / 7);
  return wks[pos].label + (away > 0 ? ` \u00b7 Anchor starts in ${away} week${away === 1 ? '' : 's'}` : '');
}
function renderRunStrip(weekStart) {
  const to = shiftDate(weekStart, 6), today = todayStr(), on = today >= weekStart && today <= to ? today : weekStart;
  const t = allProgramRuns().length ? runTimeline() : null;
  const live = t ? allProgramRuns().filter(r => workoutProgramById(r.programId) && r.startDate <= to && t.byRun.get(r.id).end >= weekStart) : [];
  const rows = live.map(r => {
    const p = workoutProgramById(r.programId), d = on < r.startDate ? r.startDate : on, pos = r.rp ? rpRunText(r, d) : d === today ? run531Text(r) : '';
    const dl = wpLifts(p) && t.deloads.some(x => x.from <= to && x.to >= weekStart);
    return `<button class="run-row" onclick="openWorkoutProgram('${p.id}')"><b>${escapeHtml(p.name)}</b>
      <span>${d > today && r.startDate > today ? `Starts ${fmtGoalDate(r.startDate)}` : runWeekText(r, d)}${dl ? ' \u00b7 deload' : ''}</span>${pos ? `<small>${escapeHtml(pos)}</small>` : ''}</button>${on === today ? renderRpRunButtons(r, false) : ''}`;
  }).join('');
  return (rows ? `<div class="panel run-strip">${rows}</div>` : '') + renderRunFinished() + renderRpLearned();
}
function renderRunFinished() {
  const today = todayStr();
  return allProgramRuns().filter(r => !r.closed && workoutProgramById(r.programId) && latestRun(r.programId) === r && runEnd(r) < today).map(r => {
    const p = workoutProgramById(r.programId);
    return `<div class="panel run-done"><b>${escapeHtml(p.name)}${p.rp && r.rp ? ': ' + rpBlockName(p, rpBlockKey(r)) : ''} is finished.</b> ${p.rp && r.rp ? `Next is ${rpBlockName(p, rpNextBlock(p, r))}.` : 'What\u2019s next?'}
      <div class="run-btns"><button class="btn btn-sm btn-primary" onclick="openWorkoutProgram('${p.id}'); openRunForm('${p.id}')">${p.rp && r.rp ? 'START NEXT BLOCK' : 'RUN AGAIN'}</button>
        <button class="btn btn-sm" onclick="openWorkoutProgram(null)">PICK ANOTHER</button>
        <button class="btn btn-sm btn-ghost" onclick="closeRun('${r.id}')">DISMISS</button></div></div>`;
  }).join('');
}
function closeRun(id) { const r = runById(id); if (r) r.closed = true; saveState(); render(); }
function openWorkoutProgram(id) {
  ensureTab('train'); NAV.fitnessSubtab = 'builder'; NAV.setupPanel = 'workouts'; NAV.setupSubtab = 'programs';
  VIEW.wpEditId = id; VIEW.runForm = null;
  render();
}

// ---- CHECK YOUR WEIGHTS ----
// One row per weight the program uses. Lifts on a training max get one row each (5/3/1 and GZCL keep
// separate maxes); everything else gets one per exercise. Bands, rings and bodyweight have no number.
//   ended      what the last run finished on
//   since      your best set of that lift after it, from any workout or plan
//   suggested  `ended` moved by how your strength has changed since, so it can be LOWER
// For an RP block (f is the start form) the suggestion is that block's week 1 weight.
function runWeightRows(p, prev, f) {
  if (p.rp && f && f.block === 'rest') return [];
  const prevEnd = prev ? runEnd(prev) : shiftDate(todayStr(), -1), rows = [], seen = new Set();
  const best = l => l.reduce((b, s) => !b || est531(s.weightLb, s.reps) > est531(b.weightLb, b.reps) ? s : b, null);
  const add = (key, liftId, name, sub, cur, ended, apply, blockLb) => {
    if (seen.has(key) || !(cur > 0)) return;
    seen.add(key);
    const sets = liftSetHistory(liftId, null).filter(s => s.reps <= 15);
    const after = sets.filter(s => s.date > prevEnd), newest = after.length ? after[0].date : '';
    const since = best(after.filter(s => daysBetween(s.date, newest) <= RUN_CARRY_DAYS));
    const before = best(sets.filter(s => s.date <= prevEnd && daysBetween(s.date, prevEnd) <= RUN_CARRY_DAYS));
    const ratio = since && before ? Math.min(1.1, Math.max(0.7, est531(since.weightLb, since.reps) / est531(before.weightLb, before.reps))) : null;
    rows.push({ key, name, sub, cur, ended, since, suggested: round531(blockLb ? blockLb * (ratio || 1) : ratio ? (ended || cur) * ratio : cur), apply });
  };
  const tmNow = todayStr(), tmFrom = shiftDate(tmNow, -1);
  wpWorkouts(p).filter(w => w.type === 'weights' && (prev || rpIsLift(w))).forEach(w => {
    const next = logsForWorkout(w.id).reduce((m, s) => Math.max(m, s.cycle), 0) + 1;
    const load = (entryKey, name, holder) => {
      const own = p.rp && f && rpIsLift(w) ? rpOwn(f, entryKey) : null;
      if (own && !own.sets) return;   // not in this block
      if (own && own.swap) {
        // Nothing to compare with yet, so any weight counts as a change and gets saved for the block.
        const e = rpEff(f, holder), lb = e.resType === 'weight' && rpStartLb(w, holder, f);
        if (lb) rows.push({ key: 'swap:' + entryKey, name: e.name, sub: `${w.name} \u00b7 ${rpBlockReps(f, holder).join('\u2013')} reps`, cur: 0, ended: null, since: null, suggested: round531(lb), apply: v => { own.lb = v; } });
        return;
      }
      const cur = loadWithChangesLb(w.id, entryKey, holder.adjustments, next);
      let ended = null;
      logsForWorkout(w.id).filter(s => s.log.date && s.log.date <= prevEnd && !logIsDeload(s.log)).sort((a, b) => a.cycle - b.cycle).forEach(s => {
        const set = ((s.log.entries[entryKey] || {}).sets || []).find(x => Number(x.weight) > 0);
        if (set) ended = Number(set.weight);
      });
      const block = p.rp && f && rpIsLift(w) && holder.setType !== 'giant' && holder.setType !== 'negative' ? rpStartLb(w, holder, f) : null;
      add(w.id + ':' + entryKey, liftIdForLogEntry(w, entryKey), name, block ? `${w.name} \u00b7 ${rpBlockReps(f, holder).join('\u2013')} reps` : w.name, cur, ended, lb => {
        holder.adjustments = (Array.isArray(holder.adjustments) ? holder.adjustments : []).concat({ id: uid(), fromCycle: next, deltaLb: lb - cur });
      }, block);
    };
    (w.exercises || []).forEach(ex => {
      if (is531Main(ex)) {
        const tm = ex.liftId && tm531Lb(ex.liftId, tmNow);
        if (tm) add('531:' + ex.liftId, ex.liftId, liftLabel(ex.liftId), '5/3/1 training max', tm, tm531Lb(ex.liftId, shiftDate(prevEnd, 1)), lb =>
          ensureTm531(ex.liftId).adjustments.push({ id: uid(), fromDate: tmFrom, deltaLb: lb - tm, at: Date.now() }));
      } else if (gzNeedsMax(ex)) {
        const id = gzMaxLift(ex), r = gzBase(ex), rm = id && gzRepMax(id, r, tmNow);
        if (rm) add('gz:' + id, id, liftLabel(id), `GZCL ${r}-rep max`, rm, gzRepMax(id, r, prevEnd), lb => setGzMax(id, tmNow, lb, r));
      } else if (!ex.assist /* 5/3/1 accessories just show the last weight used */ && (ex.resType || 'weight') === 'weight' && ex.setType !== 'hold') load(ex.id, ex.name || 'Exercise', ex);
    });
    if (!w.t1) return;
    [w.t1.variant === 'ultra' ? 'ultra' : 't1', 't2a', 't2b', 't2c'].forEach(tk => {
      const slot = tierGroupOf(tk) === 'T1' ? w.t1 : w[tk], pct = TIER_SCHEMES[tk].intensity;
      if (!slot || !slot.enabled || !slot.liftId || !liftMax(slot.liftId, tk)) return;
      const tm = liftTmLb(slot.liftId, tk, tmNow);
      add('gzcl:' + liftSchemeOf(tk) + ':' + slot.liftId, slot.liftId, liftLabel(slot.liftId), 'GZCL ' + tierKeyToField(tk), tm * pct, liftTmLb(slot.liftId, tk, shiftDate(prevEnd, 1)) * pct, lb => {
        const m = liftMax(slot.liftId, tk);
        m.adjustments = (m.adjustments || []).concat({ id: uid(), fromDate: tmFrom, deltaLb: lb / pct - tm });
      });
    });
    (w.t3 || []).forEach((t, i) => { if (t.enabled && t.name && (t.resType || 'weight') === 'weight') load('t3_' + i, t.name, t); });
  });
  return rows;
}
// Blank = take the suggestion. A weight that rounds to what you'd be given anyway changes nothing.
function applyRunWeights(rows, typed) {
  rows.forEach(r => {
    const t = typed[r.key], lb = t !== undefined && t !== '' && Number(t) > 0 ? displayToLb(t) : r.suggested;
    if (Math.abs(lb - round531(r.cur)) > 0.05) r.apply(lb);
  });
}

// ---- Start / RUN AGAIN form ----
function wpDefaultWeeks(p) {
  if (p.rp) return p.weeks || 8;
  if (p.weeks) return p.weeks;
  const m = wpMain531(p), tags = wpWorkouts(p).map(w => w.programTag);
  return m ? program531Weeks(p) : tags.includes('C25K') ? C25K_TOTAL_WEEKS : tags.includes('C2Triathlon') ? C2TRI_TOTAL_WEEKS : null;
}
function phaseWorkoutIdsOn(dateStr) { return phasePlannedOn(dateStr).filter(e => e.kind === 'workout' && e.refId).map(e => e.refId); }
function openRunForm(programId) {
  const p = workoutProgramById(programId);
  if (!p) return;
  if (!p.days.some(d => d.length)) { showToast('Add a workout to this program first'); return; }
  const prev = latestRun(programId), today = todayStr(), ids = wpWorkouts(p).map(w => w.id);
  if (prev && runEnd(prev) >= today) { showToast('This program is already running'); return; }
  const recent = ids.some(id => logsForWorkout(id).some(s => s.log.date && daysBetween(s.log.date, today) <= RUN_CARRY_DAYS));
  const block = p.rp ? rpNextBlock(p, prev) : null;
  VIEW.runForm = {
    programId, startDate: today, weeks: block ? rpBlockWeeks(p, block) : prev ? prev.weeks : wpDefaultWeeks(p),
 block,
    goal: p.rp ? p.rp.goal : null, comeback: !!(p.rp && p.rp.comeback),
    deload: p.rp ? true : prev ? !!prev.deload : wpLifts(p) && !wpMain531(p) && !wpWorkouts(p).some(w => w.t1 || isGzWorkout(w)),
    fresh: !!prev || !recent, canCarry: !prev && recent,
    // Starting the plan you're already on would list everything twice: see runFormPhaseFields().
    replacesPhase: false, hasPhase: false,
    order: prev ? runOrderOn(prev, p, today).slice() : p.days.map((_, i) => i), weights: {},
  };
  runFormPhaseFields(VIEW.runForm);
  if (block) rpFreshBlock(p, VIEW.runForm);
  render();
}
// What the Phase itself has planned in the run's first two weeks.
function runFormPhaseFields(f) {
  const mine = wpWorkouts(workoutProgramById(f.programId)).map(w => w.id);
  const inPhase = Array.from({ length: 14 }, (_, i) => phaseWorkoutIdsOn(shiftDate(f.startDate, i))).flat();
  f.hasPhase = inPhase.length > 0;
  f.replacesPhase = f.hasPhase && (!!f.replacesPhase || mine.some(id => inPhase.includes(id)));
}
function setRunForm(field, value) {
  const f = VIEW.runForm;
  if (field === 'weeks' && f.goal) f.weeks = rpClampWeeks(value, f.block);
  else if (field === 'block') { const p = workoutProgramById(f.programId); Object.assign(f, { block: value, weeks: rpBlockWeeks(p, value), weights: {} }); rpFreshBlock(p, f); }
  else if (field === 'pair') { f.pairs[value[0]] = value[1]; if (!f.touched) rpFillSets(workoutProgramById(f.programId), f); }
  else if (field === 'goal') { f.goal = value; if (rpSetsUp(f.block)) rpFillSets(workoutProgramById(f.programId), f); }
  else if (field === 'weeks') { const n = Math.round(Number(value)); f.weeks = n > 0 ? Math.min(WP_WEEKS_MAX, n) : null; }
  else if (field === 'startDate') { f.startDate = value || todayStr(); runFormPhaseFields(f); }
  else if (field === 'order') f.order = swapRunDay(f.order, value[0], value[1]);
  else f[field] = value;
  render();
}
function swapRunDay(order, day, slot) {
  const o = order.slice(), from = o.indexOf(day);
  [o[from], o[slot]] = [o[slot], o[from]];
  return o;
}
// Days both this and something else ask you to lift, over the next 8 weeks. A heads-up, never a block.
function runClashes(p, f) {
  const out = [], n = Math.min(56, (f.weeks || 8) * 7), lifts = e => { const w = getWorkout(e.refId); return w && w.type === 'weights'; };
  for (let i = 0; i < n; i++) {
    const d = shiftDate(f.startDate, i), mine = expandStackPlanEntries(p.days[f.order[i % p.days.length]] || []).filter(lifts);
    if (!mine.length) continue;
    const other = mergeRunEntries(d, f.replacesPhase ? [] : phasePlannedOn(d)).filter(e => e.kind === 'workout' && lifts(e) && !mine.some(m => m.refId === e.refId));
    if (other.length) out.push({ d, name: getWorkout(other[0].refId).name });
  }
  return out;
}
function startRun() {
  const f = VIEW.runForm, p = f && workoutProgramById(f.programId);
  if (!p) return;
  const prev = latestRun(p.id);
  if (prev || p.rp) applyRunWeights(runWeightRows(p, prev, f), f.weights);
  allProgramRuns().push({
    id: uid(), programId: p.id, startDate: f.startDate, weeks: f.weeks, deload: !!(f.deload && f.weeks > 1 && (p.rp || !wpMain531(p))), fresh: f.fresh,
    replacesPhase: f.replacesPhase, orders: [{ from: f.startDate, order: f.order }], endedOn: null, closed: false,
    phaseId: (phaseForRun(f.startDate) || { id: null }).id,
    rp: p.rp ? { goal: f.goal, comeback: f.comeback, pushes: 0, deloadFrom: null, start: rpStartShift(p, f.goal), block: f.block,
      pairs: Object.fromEntries(Object.entries(f.pairs).filter(x => x[1]).map(([w, v]) => [w, v.split('|')])),
      ex: Object.fromEntries(Object.entries(f.ex).map(([id, o]) => [id, Object.assign({}, o)])) } : null,
  });
  VIEW.runForm = null; UI.phaseAddRun = null;
  saveState(); render();
  showToast(f.startDate > todayStr() ? `${p.name} starts ${fmtGoalDate(f.startDate)}` : `${p.name} is running`);
}
function stopRun(id) {
  const r = runById(id), p = workoutProgramById(r.programId), today = todayStr();
  const planned = r.startDate > today;
  showConfirm(planned ? `Cancel this run of \u201c${p.name}\u201d before it starts?` : `Stop \u201c${p.name}\u201d now? Everything you logged stays.`, () => {
    if (r.startDate >= today) STATE.programRuns = allProgramRuns().filter(x => x !== r);
    else { r.endedOn = shiftDate(today, -1); r.closed = true; }
    saveState(); render();
  });
}
function moveRunDay(id, day, slot) {
  const r = runById(id), p = workoutProgramById(r.programId), from = r.startDate > todayStr() ? r.startDate : todayStr();
  const order = swapRunDay(runOrderOn(r, p, from), day, slot);
  r.orders = (r.orders || []).filter(o => o.from < from).concat({ from, order });
  saveState(); render();
}
// A deleted program's fresh start still counts for its workouts; the rest of its runs go with it.
function dropRunsOfProgram(p) {
  const ids = wpWorkouts(p).map(w => w.id), y = shiftDate(todayStr(), -1);
  STATE.programRuns = allProgramRuns().filter(r => r.programId !== p.id || (r.fresh && r.startDate <= y))
    .map(r => r.programId === p.id ? Object.assign({}, r, { wids: ids, endedOn: y }) : r);
}

// ---- On the program's card ----
function runDayPickers(p, startDate, order, onchange) {
  if (p.days.length > 7 && p.days.length % 7 === 0) return `<div class="phase-cal-note" style="margin:6px 0;">A ${p.days.length / 7}-week loop, so your weekdays stay the same. Training days in week 1: ${p.days.slice(0, 7).map((d, i) => d.length ? new Date(shiftDate(startDate, i) + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short' }) : '').filter(Boolean).join(', ')}.</div>`;
  if (p.days.length !== 7) return `<div class="phase-cal-note" style="margin:6px 0;">A ${p.days.length}-day loop, so the weekdays move each time round. Day 1 is ${fmtGoalDate(startDate)}.</div>`;
  const name = slot => MEAL_PLAN_DAY_LABELS[new Date(shiftDate(startDate, slot) + 'T12:00:00').getDay()];
  return p.days.map((day, k) => day.length ? `<label class="run-day"><span><b>DAY ${k + 1}</b> ${day.map(e => escapeHtml(wpItemName(e))).join(' + ')}</span>
      <select aria-label="Weekday for Day ${k + 1}" onchange="${onchange(k)}">${p.days.map((_, s) => `<option value="${s}" ${order[s] === k ? 'selected' : ''}>${name(s)}</option>`).join('')}</select></label>` : '').join('');
}
function renderRunForm(p) {
  const f = VIEW.runForm, prev = latestRun(p.id), lifts = wpLifts(p), clashes = lifts ? runClashes(p, f) : [];
  const rows = prev || p.rp ? runWeightRows(p, prev, f) : [], u = weightUnitLabel(), show = lb => fmt(lbToDisplay(lb), 1);
  const check = (field, label) => `<label class="run-check"><input type="checkbox" ${f[field] ? 'checked' : ''} onchange="setRunForm('${field}',this.checked)"> ${label}</label>`;
  return `<div class="run-form">
    ${p.rp ? renderRpBlockPick(p, f) : ''}
    <div class="field-row">
      <label class="field" style="flex:2;"><span class="lbl">Day 1 is</span><input type="date" value="${f.startDate}" onchange="setRunForm('startDate',this.value)"></label>
      <label class="field" style="flex:1;"><span class="lbl">Weeks</span>${p.rp ? rpWeeksSelect(f.weeks, "setRunForm('weeks',this.value)", f.block) : `<input type="number" inputmode="numeric" min="1" max="${WP_WEEKS_MAX}" placeholder="Ongoing" value="${f.weeks || ''}" onchange="setRunForm('weeks',this.value)">`}</label>
    </div>
    ${renderRunPhaseNote(f)}
    ${runDayPickers(p, f.startDate, f.order, k => `setRunForm('order',[${k},Number(this.value)])`)}
    ${f.canCarry ? `<label class="field"><span class="lbl">You\u2019ve done some of these lately</span><select onchange="setRunForm('fresh',this.value==='1')">
      <option value="0" ${f.fresh ? '' : 'selected'}>Carry on from where I am</option><option value="1" ${f.fresh ? 'selected' : ''}>Start at week 1</option></select></label>` : ''}
    ${p.rp ? renderRpRunFields(p, f) : ''}
    ${lifts && f.weeks > 1 && !p.rp && !wpMain531(p) ? check('deload', 'The last week is a deload') : ''}
    ${f.hasPhase ? check('replacesPhase', 'Hide my Phase\u2019s own workouts while this runs') : ''}
    ${clashes.length ? `<div class="phase-cal-note run-clash">Heads-up: ${clashes.length} day${clashes.length === 1 ? '' : 's'} in the first 8 weeks also ha${clashes.length === 1 ? 's' : 've'} other lifting, starting with ${escapeHtml(clashes[0].name)} on ${fmtGoalDate(clashes[0].d)}. Both will show.</div>` : ''}
    ${rows.length ? `<div class="subtle-label" style="margin:12px 0 2px;">CHECK YOUR WEIGHTS</div>
      <div class="phase-cal-note" style="margin-bottom:6px;">Grey is the suggestion. Leave it to accept, or type over it.${f.startDate > todayStr() ? ' These apply from your next session, even before this run starts.' : ''}</div>
      ${rows.map(r => `<label class="run-wt"><span><b>${escapeHtml(r.name)}</b><small>${escapeHtml(r.sub)}${r.ended ? ` \u00b7 ended at ${show(r.ended)}` : ''}${r.since ? `<br>since then: ${show(r.since.weightLb)} \u00d7 ${r.since.reps}, ${fmtGoalDate(r.since.date)}` : ''}</small></span>
        <input type="number" inputmode="decimal" step="any" aria-label="${escapeHtml(r.name)}, ${escapeHtml(r.sub)}, ${u}" placeholder="${show(r.suggested)}" value="${escapeHtml(String(f.weights[r.key] === undefined ? '' : f.weights[r.key]))}" onchange="VIEW.runForm.weights['${r.key}']=this.value"></label>`).join('')}` : ''}
    <div class="run-btns"><button class="btn btn-primary" onclick="startRun()">${prev && !p.rp ? 'RUN AGAIN' : 'START'}</button>
      <button class="btn btn-ghost" onclick="VIEW.runForm=null; render();">CANCEL</button></div>
  </div>`;
}
function wpRunNote(p) {
  const r = latestRun(p.id), today = todayStr();
  if (!r) return '';
  const end = runEnd(r);
  if (r.startDate > today) return `Starts ${fmtGoalDate(r.startDate)}`;
  if (end < today) return `Last run ended ${fmtGoalDate(end)}`;
  return `Running \u00b7 ${runWeekText(r, today)}${end === WP_NO_END ? '' : ` \u00b7 ends ${fmtGoalDate(end)}`}`;
}
function renderRunBox(p) {
  if (VIEW.runForm && VIEW.runForm.programId === p.id) return renderRunForm(p);
  const r = latestRun(p.id), today = todayStr(), live = r && runEnd(r) >= today;
  if (!live) return `<div class="run-btns" style="margin:0 0 10px;"><button class="btn btn-primary" onclick="openRunForm('${p.id}')">${r ? p.rp ? 'START NEXT BLOCK' : 'RUN AGAIN' : 'START THIS PROGRAM'}</button></div>`;
  const pos = r.startDate > today ? '' : r.rp ? rpRunText(r, today) : run531Text(r), from = r.startDate > today ? r.startDate : today;
  return `<div class="run-form"><b>${wpRunNote(p)}</b>${pos ? `<div class="phase-cal-note">${escapeHtml(pos)}</div>` : ''}
    ${runDayPickers(p, r.startDate, runOrderOn(r, p, from), k => `moveRunDay('${r.id}',${k},Number(this.value))`)}
    ${r.rp && rpBlockKey(r) !== 'rest' ? renderRpMix(p, r.rp) : ''}${renderRpRunButtons(r, true)}
    <div class="run-btns"><button class="btn btn-sm btn-danger" onclick="stopRun('${r.id}')">${r.startDate > today ? 'CANCEL RUN' : 'STOP NOW'}</button></div></div>`;
}
