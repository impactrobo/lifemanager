// ================= RP BLOCKS: hypertrophy, metabolite, resensitization, active rest =================
//
// The RP version of leaders and anchors. Each run of an RP program is one block, and the program says which
// blocks come round: hypertrophy (1 to 3 times, all the same), metabolite, then a recovery block. The next one is
// filled in when you start a run, and any other can be picked.
//
//   program.rp  basics 1-3, meta true|false, recover 'resens'|'rest'|''    missing = 2, true, 'resens'
//   run.rp      block: key below (missing = 'b1'), pairs: { workoutId: [first exId, second exId] }
//
// A block changes the run's targets, never the saved workout: reps, sets, RIR, rest and supersets are worked
// out here each time. Its starting weights go through CHECK YOUR WEIGHTS like any other run's.
//   step    how much the weight goes up each week, from week 1's
//   weeks   [fewest, most, usual], deload included
const RP_BLOCKS = {
  basic:  { label: 'Hypertrophy', weeks: [RP_WEEKS_MIN, RP_WEEKS_MAX, 8], step: 0.02, rir: RP_RIR, add: 2,
    note: 'The main block. Sets, effort and weight build each week, then the last week is a deload.' },
  meta:   { label: 'Metabolite', weeks: [4, 6, 5], step: 0.025, rir: { 3: [3, 2, 1], 4: [3, 3, 2, 1], 5: [3, 3, 2, 2, 1] }, add: 1, rest: 60,
    note: 'Lighter weight, more reps, about a minute of rest, and a superset in each workout. Lifts set to 8 reps or fewer stay heavy, with normal rest.' },
  resens: { label: 'Resensitization', weeks: [3, 6, 4], step: 0.05, rir: { 2: [3, 3], 3: [3, 3, 2], 4: [3, 3, 2, 2], 5: [3, 3, 2, 2, 2] }, add: 0,
    note: 'Heavier weight, 5\u201310 reps and about two thirds of your sets. Sets stay the same each week and only the weight goes up. A break from high volume while you keep lifting heavy.' },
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
// [fewest, most] reps. Only a lift you load can trade weight for reps, and the other set types have their own rules.
function rpBlockReps(key, ex) {
  const lo = ex.repMin, hi = ex.repMax;
  if (key === 'rest') return ex.setType === 'hold' || ex.ladderId ? [lo, hi] : [5, 10];
  if ((ex.resType || 'weight') !== 'weight' || (ex.setType && ex.setType !== 'straight') || ex.ladderId || hi <= 8) return [lo, hi];
  if (key === 'meta' && lo < 20) { const a = Math.max(12, Math.round(lo * 1.5)); return [a, Math.min(30, Math.max(a + 3, Math.round(hi * 1.5)))]; }
  if (key === 'resens') return [Math.max(5, Math.min(7, Math.round(lo * 0.6))), Math.max(8, Math.min(10, Math.round(hi * 0.65)))];
  return [lo, hi];
}
function rpBlockSets(run, workout, ex, sets, date) {
  const key = rpBlockKey(run);
  if (key === 'rest') return rpRestKeeps(run, workout, ex, date) ? 2 : 0;
  if (ex.setType === 'giant') return ex.sets;   // goes up in weight, not sets
  if (key === 'resens') return Math.max(1, Math.round(sets * 2 / 3));
  // A pre-exhaust pair counts as 1.5 sets, so one more round keeps the week's total where it was.
  const pair = key === 'meta' && rpPair(run, workout);
  return pair && pair.includes(ex) && pair[0].muscle === pair[1].muscle && preExhausts(pair[0], pair[1]) ? sets + 1 : sets;
}
function rpRestSeconds(workout, log, ex) {
  const run = rpRunFor(workout, log.date || todayStr()), s = run && rpBlock(run).rest;
  return s && ex.repMax > 8 && !workoutDeloadState(trainCycle(), workout.id).on ? s : undefined;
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
function rpPair(run, workout) {
  const ids = ((run.rp && run.rp.pairs) || {})[workout.id], exs = (ids || []).map(id => workout.exercises.find(e => e.id === id));
  return exs.length === 2 && exs.every(Boolean) ? exs : null;
}
// Pairs worth offering, best first: an isolation lift then a compound for the same muscle, two isolation lifts for
// the same muscle, then a helper muscle before the compound (triceps before bench).
function rpPairChoices(workout) {
  const used = (workout.exerciseOrder || []).filter(l => l.length > 1).flat(), out = [];
  const list = workout.exercises.filter(e => e.muscle && !used.includes(e.id) && !e.ladderId && (!e.setType || e.setType === 'straight'));
  list.forEach(a => list.forEach(b => {
    if (a === b) return;
    const same = a.muscle === b.muscle, pre = preExhausts(a, b), both = same && !isCompoundEx(a) && !isCompoundEx(b) && list.indexOf(a) < list.indexOf(b);
    if (pre || both) out.push({ a, b, id: a.id + '|' + b.id, rank: pre && same ? 0 : both ? 1 : 2 });
  }));
  return out.sort((x, y) => x.rank - y.rank);
}
// One per workout, on a muscle that hasn't got one yet. A workout that has its own supersets is left alone.
function rpPairDefaults(p) {
  const out = {}, done = new Set();
  wpWorkouts(p).filter(rpIsLift).forEach(w => {
    reconcileExerciseOrder(w);
    if (w.exerciseOrder.some(l => l.length > 1)) return;
    const c = rpPairChoices(w).filter(x => x.rank < 2), pick = c.find(x => !done.has(x.b.muscle)) || c[0];
    if (pick) { out[w.id] = pick.id; done.add(pick.b.muscle); }
  });
  return out;
}
// The workout's order on a date, with the block's superset put together and active rest's left-out lifts gone.
function rpOrder(workout, date) {
  const order = workout.exerciseOrder || [], run = rpIsLift(workout) ? rpRunFor(workout, date) : null, key = run && rpBlockKey(run);
  if (key === 'rest') {
    const k = rpRestWeek(run, date)[workout.id];
    return order.map(l => l.filter(id => k && k.ids.includes(id))).filter(l => l.length);
  }
  const pair = key === 'meta' && rpPair(run, workout);
  if (!pair) return order;
  const ids = pair.map(e => e.id);
  if (ids.some(id => order.some(l => l.length > 1 && l.includes(id)))) return order;
  const at = order.findIndex(l => ids.includes(l[0]));
  return order.flatMap((l, i) => i === at ? [ids] : ids.includes(l[0]) ? [] : [l]);
}
function rpOrderNow(workout) {
  const log = STATE.logs[logKey(trainCycle(), workout.id)];
  return rpOrder(workout, (log && log.date) || todayStr());
}

// ---- Weight goes up by itself ----
function rpAutoOn(run, ex) { return !!run && rpBlock(run).step > 0 && (ex.resType || 'weight') === 'weight' && !['giant', 'hold', 'negative'].includes(ex.setType); }
function rpFirstLoad(log, exId) {
  const s = ((log.entries[exId] || {}).sets || []).find(x => x && Number(x.weight) > 0);
  return s ? Number(s.weight) : 0;
}
// The % is always of week 1's weight and rounded last, so steps too small to load add up instead of vanishing. Weeks
// you didn't train don't count. Type a different weight and the plan carries on from that one.
// `plain` is your last weight plus any change you confirmed since.
function rpAutoWeightLb(workout, ex, cycle, plain) {
  const log = STATE.logs[logKey(cycle, workout.id)], date = (log && log.date) || todayStr(), run = rpRunFor(workout, date);
  if (plain === null || !rpAutoOn(run, ex)) return plain;
  const step = rpBlock(run).step, past = rpSessions(run, date).filter(s => s.w === workout && s.cycle < cycle && rpFirstLoad(s.log, ex.id) && !((s.log.rp || {}).light || []).includes(ex.muscle)).reverse();
  if (!past.length) return plain;
  let base = 0, n = 0, week = 0;
  const plan = k => { const lb = base * (1 + step * k); return lb - base < (STATE.rounding || 2.5) / 2 ? base : round531(lb); };
  past.forEach(s => {
    const lb = rpFirstLoad(s.log, ex.id), wk = rpWeek(run, s.log.date).hard;
    if (week && wk > week) n++;
    if (!base || Math.abs(lb - plan(n)) > 0.05) base = lb / (1 + step * n);
    week = wk;
  });
  if (workoutDeloadState(cycle, workout.id).on) return round531(base);   // a deload is done with week 1's weight
  const last = past[past.length - 1], was = rpFirstLoad(last.log, ex.id);
  const held = ((log && log.rp && log.rp.light) || []).includes(ex.muscle) || (last.log.rp || {}).off || rpPerf(workout, last.log, last.cycle, ex.muscle) === 'missed';
  if (held || plain < was - 0.05 || rpWeek(run, date).hard <= week) return plain;
  return Math.max(plain, plan(n + 1));
}
function renderRpAuto(workout, ex, cycle, lb) {
  const last = lastLoggedLoad(workout.id, ex.id, cycle), up = last && lb !== null ? lb - last.weight : 0;
  return up > 0.05 ? `<div class="phase-cal-note rp-auto">Up ${fmt(lbToDisplay(up), 1)} ${weightUnitLabel()} from last time.</div>` : '';
}

// ---- Starting weights for a block ----
// From what you last did: weight, reps and reps in reserve give an estimate of your max, and the block's reps and week 1
// RIR turn that back into a weight. High-rep and metabolite sessions estimate badly, so a recent ordinary one is used first.
function rpStartLb(workout, ex, f) {
  const all = logsForWorkout(workout.id).filter(s => s.log.date && !logIsDeload(s.log) && !((s.log.rp || {}).light || []).includes(ex.muscle)).map(s => {
    const run = allProgramRuns().find(r => r.rp && r.startDate <= s.log.date && s.log.date <= runEnd(r) && runWorkoutIds(r).includes(workout.id));
    const top = (((s.log.entries[ex.id] || {}).sets) || []).filter(x => Number(x.weight) > 0 && Number(x.reps) > 0).map(x => {
      const reps = Number(x.reps) + (x.rir !== '' && x.rir !== undefined && x.rir !== null ? Number(x.rir) : Number(rpTargets(workout, s.cycle, s.log, ex).rir) || 0);
      return { reps, max: est531(x.weight, reps) };
    }).sort((a, b) => b.max - a.max)[0];
    return top && { date: s.log.date, max: top.max, good: top.reps <= RP_REF_REPS && !(run && rpBlockKey(run) === 'meta') };
  }).filter(Boolean).sort((a, b) => b.date.localeCompare(a.date));
  if (!all.length) return null;
  const good = all.filter(x => x.good && daysBetween(x.date, all[0].date) <= RP_REF_DAYS), ref = good.slice(0, 2).sort((a, b) => b.max - a.max)[0] || all[0];   // one bad last week doesn't decide it
  const [lo, hi] = rpBlockReps(f.block, ex), hard = f.weeks - 1, rir = ((rpBlockDef(f.block).rir[hard] || [3])[0]);
  const aim = ex.rirFixed ? Number(ex.targetRIR) || 0 : Math.max(f.comeback ? RP_COMEBACK_RIR : 0, ex.setType === 'myorep' ? Math.min(2, rir) : rir);
  const second = ((f.pairs || {})[workout.id] || '').split('|')[1] === ex.id;
  return ref.max / (1 + 0.0333 * ((lo + hi) / 2 + aim)) * (f.block === 'meta' && second ? RP_SECOND_X : 1);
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
    const c = rpPairChoices(w), on = f.pairs[w.id] || '';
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
