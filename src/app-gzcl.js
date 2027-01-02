// ================= GZCL PROGRAMS: Jacked & Tan 2.0, The Rippler, UHF, GZCLP =================
//
// A GZCL program workout (style 'GZCL') is a flat exercises[] workout, like RP and 5/3/1, whose every exercise has
//   ex.gz = { p: program, s: which set scheme in it, tier: 'T1'|'T2A'|..., wk?: [from, to], off?, of?, note? }
// P-Zero is a different thing and stays as it is: four sets in every stage, tiers in fixed slots (TIER_SCHEMES).
//
//   off / of   the weight comes from another lift's max, moved by this many % (a deficit deadlift off your deadlift,
//              10% lower). Picking a different exercise drops both, and the lift then uses its own max.
//   wk         only in these weeks: UHF goes from deficit to regular deadlifts partway.
//
// ---- Weights ----
// STATE.gzMax[liftId] = [{ from, weightLb, reps }], oldest first: your best set, in force from a date. A program's %
// is of your 2-rep or 5-rep max (GZ[p].base), worked out from that set. Separate from the P-Zero and 5/3/1 maxes.
// Rep-max sets have no set weight: you find it on the day, and the sets after it use it. GZCLP has no maxes at all;
// its weights follow from what you lifted last time (gzclpNext). Everything is prefilled and can be typed over.
//
// ---- Position ----
// The week is how many sessions of this workout you've done since the run began, plus one. Deloads don't count.
//
// ---- Sets ----
// A day's rows (gzToday) are k: 'rm' (work up to a rep max), 's' (as written), 'm' (as many as you can). A logged
// all-out set keeps max: true.
const STYLE_GZ = 'GZCL';
function isGzWorkout(w) { return !!w && w.style === STYLE_GZ && Array.isArray(w.exercises); }
function isGz(ex) { return !!(ex && ex.gz && GZ[ex.gz.p]); }

// Row builders. x(sets, reps, %, last set all-out). drop: % is of today's rep max. mrs(reps, more sets).
/** @param {number} n @param {number} reps @param {number} [pct] @param {boolean} [plus] @returns {any[]} */
const gx = (n, reps, pct, plus) => Array.from({ length: n }, (_, i) => ({ k: plus && i === n - 1 ? 'm' : 's', reps, pct }));
/** @param {number} reps @param {number} [hi] @returns {any[]} */
const grm = (reps, hi) => [{ k: 'rm', reps, hi: hi || reps }];
const gdrop = (n, reps, pct) => gx(n, reps, 0, true).map(r => Object.assign(r, { ofRm: pct }));
/** @param {number} reps @param {number} n @param {number} [hi] @returns {any[]} */
const mrs = (reps, n, hi) => grm(reps, hi).concat(Array.from({ length: n }, () => ({ k: 'm', reps: 0, ofRm: 100 })));
const same = (n, v) => Array.from({ length: n }, () => v);
const waves = (a) => gx(1, 3, a).concat(gx(1, 2, a + 2.5));
/** @param {number} n @param {number} reps @param {boolean} [plus] @returns {any[]} */
const auto = (n, reps, plus) => gx(n, reps, 0, plus).map(r => Object.assign(r, { auto: true }));

// One entry per week; null = not this week.
const GZ = {
  jt: { label: 'Jacked & Tan 2.0', weeks: 12, base: 2, s: {
    t1: [grm(10).concat(gx(3, 6, 70, true)), grm(8).concat(gx(3, 5, 75, true)), grm(6).concat(gx(3, 4, 80, true)), grm(4).concat(gx(3, 3, 82.5, true)), grm(2).concat(gx(4, 2, 85, true)), grm(1),
      grm(6).concat(gdrop(5, 3, 85)), grm(4).concat(gdrop(5, 2, 85)), grm(2).concat(gdrop(5, 1, 85)), grm(5).concat(gdrop(3, 2, 90)), grm(3).concat(gdrop(3, 1, 90)), grm(1)],
    t2: [gx(4, 10, 50), gx(4, 8, 60), gx(4, 6, 70), gx(5, 4, 75), gx(7, 2, 80), null, gx(5, 6, 70), gx(5, 5, 75), gx(5, 4, 80), gx(6, 3, 82.5), gx(7, 2, 85), null],
    m2: [mrs(15, 3), mrs(12, 3), mrs(10, 3), mrs(8, 3), mrs(6, 3), null, mrs(12, 3), mrs(10, 3), mrs(8, 3), mrs(6, 3), null, null],
    t3: [mrs(20, 3), mrs(18, 3), mrs(16, 3), mrs(14, 3), mrs(12, 3), mrs(10, 3), null, mrs(18, 3), mrs(16, 3), mrs(14, 3), mrs(12, 3), null] } },
  rip: { label: 'The Rippler', weeks: 12, base: 2, s: {
    t1: [gx(3, 5, 85), gx(4, 3, 90, true), gx(3, 4, 87.5), gx(5, 2, 92.5), gx(3, 4, 90, true), gx(4, 2, 95), gx(3, 3, 92.5), gx(9, 1, 97.5, true), gx(3, 2, 95, true), gx(1, 1, 100), gx(4, 2, 90, true), grm(1)],
    t2: [gx(5, 6, 80), gx(5, 5, 85), gx(5, 4, 90, true), gx(4, 6, 82.5), gx(4, 5, 87.5), gx(4, 4, 92.5, true), gx(3, 6, 85), gx(3, 5, 90), gx(3, 4, 95, true), gx(4, 3, 100, true), null, null],
    t3: [5, 5, 5, 4, 4, 4, 3, 3, 3, 2].map(n => gx(n, 10, 0).map(r => Object.assign(r, { k: 'm', auto: true }))).concat([null, null]) }, bases: { t2: 5 } },
  uhf9: { label: 'UHF, 9 weeks', weeks: 9, base: 2, s: {
    t1: [gx(3, 4, 85, true), gx(4, 3, 90, true), gx(5, 2, 95, true), waves(87.5).concat(gx(5, 1, 92.5, true)), waves(90).concat(gx(4, 1, 95, true)), waves(92.5).concat(gx(3, 1, 97.5, true)),
      gx(3, 3, 90, true), gx(5, 1, 92.5, true), waves(95).concat(gx(1, 1, 100))],
    t2: [gx(4, 10, 60, true), gx(4, 8, 65), gx(4, 6, 70), gx(5, 5, 75, true), gx(5, 4, 77.5), gx(5, 3, 80), gx(5, 2, 82.5, true), gx(10, 1, 85), null],
    psq: [gx(7, 3, 70, true), gx(8, 2, 75), gx(10, 1, 80), gx(5, 5, 77.5, true), gx(5, 4, 80), gx(5, 3, 82.5), gx(5, 2, 75, true), gx(10, 1, 77.5), null],
    pdl: [gx(7, 3, 70, true), gx(8, 2, 77), gx(10, 1, 82), gx(5, 5, 88.5, true), gx(5, 4, 91.5), gx(5, 3, 93.5), gx(5, 2, 97, true), gx(10, 1, 100), null],
    t3: [mrs(12, 4, 15), mrs(12, 4, 15), mrs(10, 3, 12), mrs(10, 3, 12), mrs(8, 2, 10), mrs(8, 2, 10), mrs(6, 1, 8), mrs(6, 1, 8), grm(10)] } },
  uhf5: { label: 'UHF, 5 weeks', weeks: 5, base: 2, s: {
    t1: [gx(3, 4, 85, true), gx(4, 3, 90, true), gx(1, 3, 87.5).concat(gx(1, 2, 92.5), gx(3, 1, 97.5, true)), gx(5, 1, 95, true), gx(1, 3, 90).concat(gx(1, 2, 95), gx(1, 1, 100, true))],
    dl: [gx(3, 4, 75, true), gx(4, 3, 80, true), gx(5, 2, 85, true), gx(1, 3, 87.5).concat(gx(1, 2, 92.5), gx(3, 1, 97.5, true)), gx(1, 3, 90).concat(gx(1, 2, 95), gx(1, 1, 100, true))],
    t2: [gx(4, 10, 60, true), gx(4, 8, 65), gx(4, 6, 70), gx(5, 5, 75, true), gx(1, 1, 55, true)],
    psq: [gx(7, 3, 70, true), gx(8, 2, 75), gx(10, 1, 80, true), gx(5, 5, 77.5, true), gx(1, 1, 60, true)],
    pdl: [gx(7, 3, 60, true), gx(8, 2, 65), gx(10, 1, 70, true), gx(5, 5, 75, true), gx(1, 1, 55, true)],
    t3: [mrs(12, 4, 15), mrs(12, 4, 15), mrs(8, 3, 10), mrs(6, 2, 8), grm(10)] } },
  // No weeks: each lift moves on by what you did last time. stages: [sets, reps, last set all-out].
  lp: { label: 'GZCLP', weeks: null, stages: { t1: [[5, 3, true], [6, 2, true], [10, 1, true]], t2: [[3, 10], [3, 8], [3, 6]] }, s: { t1: same(1, gx(5, 3)), t2: same(1, gx(3, 10)), t3: same(1, auto(3, 15, true)) } },
};
function gzBase(ex) { const P = GZ[ex.gz.p]; return (P.bases && P.bases[ex.gz.s]) || P.base; }
function gzNeedsMax(ex) { return isGz(ex) && ex.gz.p !== 'lp' && GZ[ex.gz.p].s[ex.gz.s].some(wk => wk && wk.some(r => r.pct)); }
function gzMaxLift(ex) { return ex.gz.of || ex.liftId; }

// ---- Maxes ----
function gzMaxAll() { return STATE.gzMax || (STATE.gzMax = {}); }
function gzMaxOn(liftId, dateStr) {
  const list = (liftId && gzMaxAll()[liftId]) || [];
  return list.filter(m => m.from <= dateStr).pop() || list[0] || null;
}
function gzRepMax(liftId, reps, dateStr) {
  const m = gzMaxOn(liftId, dateStr), est = m ? est531(m.weightLb, m.reps) : 0;
  return est ? (reps <= 1 ? est : est / (1 + reps * 0.0333)) : null;
}
function setGzMax(liftId, from, weightLb, reps) {
  const list = (gzMaxAll()[liftId] || []).filter(m => m.from !== from);
  if (weightLb > 0) list.push({ from, weightLb, reps: Math.max(1, Math.min(20, Math.round(Number(reps)) || 1)) });
  list.sort((a, b) => a.from.localeCompare(b.from));
  if (list.length) gzMaxAll()[liftId] = list; else delete gzMaxAll()[liftId];
}
function updateGzMax(liftId, field, val) {
  const m = gzMaxOn(liftId, todayStr()) || { weightLb: 0, reps: 2 };
  if (field === 'weightLb' && val === '') delete gzMaxAll()[liftId];
  else setGzMax(liftId, todayStr(), field === 'weightLb' ? displayToLb(val) : m.weightLb, field === 'reps' ? val : m.reps);
  if (field === 'reps' && !m.weightLb) { showToast('Enter the weight first'); return; }
  saveState(); render();
}
// Your best set of a lift in the last 12 weeks, by estimated max.
function bestSetGz(liftId) {
  return liftSetHistory(liftId, shiftDate(todayStr(), -84)).filter(s => s.reps <= 10).reduce((b, s) => !b || est531(s.weightLb, s.reps) > est531(b.weightLb, b.reps) ? s : b, null);
}
function useBestSetGz(liftId) { const b = bestSetGz(liftId); if (b) setGzMax(liftId, todayStr(), b.weightLb, b.reps); saveState(); render(); }
function renderGzMaxEditor(liftId, base) {
  const m = gzMaxOn(liftId, todayStr()), rm = gzRepMax(liftId, base || 2, todayStr()), best = bestSetGz(liftId), unit = weightUnitLabel(), name = escapeHtml(liftName(liftId));
  return `<div class="tm-531">
    <div class="row" style="margin-bottom:6px;"><span class="subtle-label" style="margin:0;">${name.toUpperCase()} MAX</span><b class="mono">${rm ? `${fmtWeight(round531(rm))} ${unit} &times; ${base || 2}` : '&mdash;'}</b></div>
    <div class="grid-531">
      <label class="field"><span class="lbl">Best set (${unit})</span><input type="number" inputmode="decimal" step="0.5" placeholder="0" aria-label="Best set of ${name}, weight" value="${m ? fmt(lbToDisplay(m.weightLb), 1) : ''}" onchange="updateGzMax('${liftId}','weightLb',this.value)"></label>
      <label class="field"><span class="lbl">Reps</span><input type="number" inputmode="numeric" min="1" max="20" step="1" aria-label="Best set of ${name}, reps" value="${m ? m.reps : 2}" onchange="updateGzMax('${liftId}','reps',this.value)"></label>
    </div>
    ${best && !(m && best.weightLb === m.weightLb && best.reps === m.reps) ? `<button class="btn btn-ghost btn-sm" onclick="useBestSetGz('${liftId}')">USE MY BEST: ${fmtWeight(best.weightLb)} × ${best.reps}</button>` : ''}
  </div>`;
}

// ---- Where you are ----
// Earlier sessions of this run that count, oldest first: [{ cycle, log }].
function gzPast(w, cycle) {
  const out = [];
  for (let c = freshBase(w.id, cycle) + 1; c < cycle; c++) {
    const log = progressionLogFor(c, w.id);
    if (log && w.exercises.some(ex => entryOrSubHasReps(log, ex.id))) out.push({ cycle: c, log });
  }
  return out;
}
function gzWeek(w, cycle) {
  const ex = w.exercises.find(isGz), total = ex && GZ[ex.gz.p].weeks;
  return total ? gzPast(w, cycle).length % total + 1 : gzPast(w, cycle).length + 1;
}
// GZCLP. Each finished session decides the next: all the base reps = more weight, short = same weight, next stage.
// The last stage missed: T1 tests a new 5-rep max and restarts at 85% of it, T2 restarts a bit heavier than it began.
function gzStep(liftId) { const lower = liftLU(liftId) === 'lower' || /deadlift/.test(liftId || ''); return displayToLb(STATE.units === 'kg' ? (lower ? 5 : 2.5) : lower ? 10 : 5); }
function gzSmall() { return displayToLb(STATE.units === 'kg' ? 2.5 : 5); }
function gzclpNext(w, ex, cycle) {
  const st = GZ.lp.stages[ex.gz.s], s = { stage: 0, lb: null, test: false, why: '' };
  let first = null;
  gzPast(w, cycle).forEach(({ log }) => {
    const sets = gzSetsOf(log, ex), did = sets.filter(isLogged531), lb = Number(sets[0] && sets[0].weight) || 0;
    if (!did.length || !lb) return;
    const last = did[did.length - 1];
    if (!st) { s.lb = lb; s.why = ''; if (did.length >= 3 && Number(last.reps) >= 25) { s.lb = lb + gzSmall(); s.why = `${last.reps} reps on the last set, so the weight goes up.`; } return; }
    if (s.test) { s.test = false; s.stage = 0; s.lb = round531(est531(lb, Number(last.reps)) / (1 + 5 * 0.0333) * 0.85); s.why = '85% of your new 5-rep max.'; first = null; return; }
    const [n, reps] = st[s.stage], short = did.length < n && did.every(r => Number(r.reps) >= reps);
    if (s.stage === 0 && !short && repSum531(did) >= n * reps) first = lb;
    if (short) { s.lb = lb; s.why = 'Last time wasn’t finished, so it’s the same again.'; return; }
    if (repSum531(did) >= n * reps) { s.lb = lb + gzStep(ex.liftId); s.why = 'You got every rep last time, so the weight goes up.'; return; }
    s.lb = lb;
    if (s.stage < 2) { s.stage++; s.why = `Short of ${n * reps} reps last time: same weight, new sets.`; return; }
    if (ex.gz.s === 't1') { s.test = true; s.why = `Short of ${n * reps} reps on the last stage. Rest 2–3 days, then find a new 5-rep max.`; return; }
    s.stage = 0; s.lb = (first || lb) + gzSmall() * 3; s.why = 'Back to the first stage, a little heavier than it ended before.'; first = null;
  });
  if (s.lb === null) s.lb = gzStartLb(w, ex, cycle);
  return s;
}
// The Rippler's accessories: one weight, moved at the end of weeks 3, 6 and 9 by how many reps you got.
function gzRipT3(w, ex, cycle) {
  let lb = null, why = '';
  gzPast(w, cycle).forEach(({ log }, i) => {
    const sets = gzSetsOf(log, ex), x = Number(sets[0] && sets[0].weight) || 0, wk = i % 12 + 1, n = repSum531(sets.filter(isLogged531));
    if (!x || !n) return;
    lb = x; why = '';
    const at = { 3: 50, 6: 40, 9: 30 }[wk], up = at ? [20, 10, 0].findIndex(over => n > at + over) : -1;
    if (up >= 0) { lb += gzSmall() * [2, 1.5, 1][up]; why = `${n} reps in week ${wk}, so the weight goes up.`; }
  });
  return { lb: lb === null ? gzStartLb(w, ex, cycle) : lb, why };
}

// Everything a lift asks for today, or null when it isn't trained this week.
function gzToday(w, ex, cycle, log) {
  const P = GZ[ex.gz.p], week = gzWeek(w, cycle), dl = workoutDeloadState(cycle, w.id);
  let rows, lb = null, why = '', stage = 0;
  if (ex.gz.p === 'lp') {
    const s = gzclpNext(w, ex, cycle), st = P.stages[ex.gz.s];
    lb = s.lb; why = s.why; stage = s.stage;
    rows = s.test && !dl.on ? grm(5) : st ? auto(st[s.stage][0], st[s.stage][1], st[s.stage][2]) : P.s.t3[0];
  } else {
    const wk = ex.gz.wk;
    rows = wk && (week < wk[0] || week > wk[1]) ? null : P.s[ex.gz.s][week - 1];
    if (rows && rows.some(r => r.auto)) ({ lb, why } = gzRipT3(w, ex, cycle));
  }
  if (!rows) return null;
  if (dl.on) {   // no rep maxes, nothing all-out
    const plain = rows.some(r => r.pct || r.auto) ? rows.filter(r => r.k !== 'rm') : rows.map(r => Object.assign({}, r, { reps: Math.max(1, Math.round(rows[0].reps * 0.6)), last: true, ofRm: 0 }));
    rows = plain.slice(0, deloadScaleCount(plain.length, dl.style.setsPct)).map(r => Object.assign({}, r, { k: 's' }));
  }
  return { week, rows, lb, why, stage, dl, max: gzNeedsMax(ex) ? gzRepMax(gzMaxLift(ex), gzBase(ex), log.date || todayStr()) : null };
}
// The sets done on this exercise's current lift. Ones from before a swap are marked with their own (keepSetsAs).
function gzSetsOf(log, ex) { return ((log.entries[ex.id] || {}).sets || []).filter(s => !s.liftId || s.liftId === ex.liftId); }
// The weight to start from: last time's plus any change made when starting the run. Nothing carries over a swap.
function gzStartLb(w, ex, cycle) {
  for (let c = cycle - 1; c >= 1; c--) {
    const log = progressionLogFor(c, w.id), s = log && ((log.entries[ex.id] || {}).sets || []).filter(isLogged531)[0];
    if (!s) continue;
    if (!s.liftId || s.liftId === ex.liftId) return loadWithChangesLb(w.id, ex.id, ex.adjustments, cycle);
    const own = gzLast(w, ex, cycle);
    return own ? Number(own.sets[0].weight) || null : null;
  }
  return null;
}
// The weight last used for this exercise, any run: where a rep-max set starts from.
function gzLast(w, ex, cycle) {
  for (let c = cycle - 1; c >= 1; c--) {
    const log = progressionLogFor(c, w.id), s = log && gzSetsOf(log, ex).filter(isLogged531);
    if (s && s.length) return { date: log.date, sets: s };
  }
  return null;
}
// What set i's weight box shows when you haven't typed one. '' = nothing to go on.
function gzShown(w, ex, cycle, t, entry, i) {
  const r = t.rows[Math.min(i, t.rows.length - 1)], own = Number(entry.sets[0] && entry.sets[0].weight) || 0, scale = t.dl.on ? (Number(t.dl.style.weightPct) || 100) / 100 : 1;
  if (r.pct) return t.max ? round531(t.max * (r.pct + (ex.gz.off || 0)) / 100 * scale) : '';
  if (r.auto) { const base = i > 0 && own ? own : t.lb; return base ? (i > 0 && own ? own : round531(base * scale)) : ''; }
  if (r.ofRm) return own ? (r.ofRm === 100 ? own : round531(own * r.ofRm / 100)) : '';
  if (r.k === 'rm' && t.rows.some(x => x.pct || (x.ofRm && x.ofRm < 100)) || (r.k === 'rm' && ex.gz.s === 't1')) return '';   // a T1 rep max is found on the day
  const last = gzLast(w, ex, cycle), x = last && Number(last.sets[0].weight);
  return x ? round531(x * scale) : '';
}

// ---- Logging ----
function gzExercises(w, cycle) { const log = STATE.logs[logKey(cycle, w.id)] || {}; return w.exercises.filter(ex => isGz(ex) && ex.liftId && gzToday(w, ex, cycle, log)); }
function completionGz(log, w, cycle) {
  const list = gzExercises(w, cycle), done = list.filter(ex => entryOrSubHasReps(log, ex.id)).length;
  return !done ? 'empty' : done === list.length ? 'done' : 'partial';
}
function gzSetCount(w, ex, cycle) { const t = gzToday(w, ex, cycle, STATE.logs[logKey(cycle, w.id)] || {}); return t ? t.rows.length : 0; }
function updateGzSet(workoutId, exId, i, field, value) {
  const w = getWorkout(workoutId), cycle = trainCycle(), log = getRpLog(cycle, workoutId), ex = getRpExercise(w, exId), entry = log.entries[exId], row = entry.sets[i], plain = (ex.resType || 'weight') === 'weight';
  stampDeloadOnLog(log, workoutId);
  let filled = false;
  if (field === 'weight') row.weight = value === '' ? '' : plain ? displayToLb(value) : value;
  else {
    filled = !isLogged531(row);
    row.reps = sanitizeReps(value);
    if (filled) delete row.liftId;
    filled = filled && isLogged531(row);
    const r = gzToday(w, ex, cycle, log).rows[i];
    if (r && r.k !== 's') row.max = true;   // an all-out set, for "last time at this weight"
    if (filled && plain && (row.weight === '' || row.weight === undefined)) row.weight = gzShown(w, ex, cycle, gzToday(w, ex, cycle, log), entry, i);
    else if (filled && !plain && i && !row.weight) row.weight = entry.sets[0].weight;
  }
  saveState();
  if (filled && restTimerSettings().autoStart && supersetRoundComplete(w, log, exId, i)) startRestTimer();
  render();
}
function useGzTest(workoutId, exId) {
  const log = getRpLog(trainCycle(), workoutId), ex = getRpExercise(getWorkout(workoutId), exId), b = gzBestSet(log.entries[exId]);
  if (!b) return;
  setGzMax(gzMaxLift(ex), shiftDate(log.date || todayStr(), 1), b.weight, b.reps);
  saveState(); render();
  showToast(`${liftName(gzMaxLift(ex))}: new max from tomorrow`);
}
function gzBestSet(entry) { return ((entry || {}).sets || []).filter(s => isLogged531(s) && Number(s.weight) > 0 && Number(s.reps) > 0).reduce((b, s) => !b || est531(s.weight, s.reps) > est531(b.weight, b.reps) ? s : b, null); }

// "1 × 10RM, 3 × 6+ at 70%"
function gzRowsText(rows) {
  const out = [];
  rows.forEach(r => {
    const key = r.k === 'rm' ? 'rm' + r.reps : [r.reps, r.pct, r.ofRm].join(), p = out[out.length - 1];
    if (p && p.key === key) { p.n++; p.plus = p.plus || r.k === 'm'; } else out.push({ key, r, n: 1, plus: r.k === 'm' });
  });
  return out.map(({ r, n, plus }) => r.k === 'rm' ? `${r.hi > r.reps ? r.reps + '–' + r.hi : r.reps}-rep max`
    : !r.reps ? `${n} set${n === 1 ? '' : 's'} of max reps` : `${n} × ${r.reps}${plus ? '+' : ''}`).join(', then ');
}
function renderGzBlock(w, cycle, log, ex) {
  const t = gzToday(w, ex, cycle, log);
  if (!t) return '';
  const subbed = exSubIntercept(w, cycle, log, ex.id);
  if (subbed !== null) return subbed;
  const entry = log.entries[ex.id] || (log.entries[ex.id] = { sets: [], applied: false }), ids = `'${w.id}','${ex.id}'`, unit = weightUnitLabel(), res = ex.resType || 'weight';
  while (entry.sets.length < t.rows.length) entry.sets.push({ weight: '', reps: '', rir: '' });
  while (entry.sets.length > t.rows.length && !isLogged531(entry.sets[entry.sets.length - 1])) entry.sets.pop();
  const color = muscleColor(ex.muscle), n = t.rows.length, P = GZ[ex.gz.p], needMax = gzNeedsMax(ex) && !t.max && t.rows.some(r => r.pct), last = gzLast(w, ex, cycle);
  const rm = t.rows[0].k === 'rm' ? t.rows[0] : null, est = rm && ex.gz.s === 't1' && gzMaxLift(ex) ? gzRepMax(gzMaxLift(ex), rm.reps, log.date || todayStr()) : null;
  const sets = entry.sets.map((s, i) => {
    const r = t.rows[i] || { k: 'm', reps: 0 }, shown = gzShown(w, ex, cycle, t, entry, i), own = s.weight !== '' && s.weight !== undefined && s.weight !== null, done = isLogged531(s);
    const lb = own ? s.weight : shown, weight = lb === '' ? '' : res === 'weight' ? fmt(lbToDisplay(lb), 1) : escapeHtml(String(lb)), name = `${escapeHtml(ex.name || 'exercise')}, set ${i + 1}`;
    const last0 = r.k === 'm' && r.reps && res === 'weight' ? lastAmrapAt(ex.liftId, lb, log) : null, hit = done && Number(s.reps) >= r.reps, on = `updateGzSet(${ids},${i},'weight',this.value)`;
    const label = r.k === 'rm' ? `${r.reps}RM` : r.k === 'm' && (i === 0 || t.rows[i - 1].k !== 'm') ? (r.reps ? 'AMRAP' : 'MAX REPS') : '';
    return `<div>${label ? setLabelRow(label, r.k === 'rm' ? 'var(--reset-text)' : 'var(--accent)', r.k === 'rm' ? 2 : 3) : ''}
      <div class="set-row"><div class="setnum">${i + 1}</div>
        ${res === 'band' ? renderBandSelect(on, weight) : `<input type="${res === 'weight' ? 'number' : 'text'}" ${res === 'weight' ? 'inputmode="decimal" step="0.5"' : ''} placeholder="${r.k === 'rm' && est ? '~' + fmt(lbToDisplay(round531(est)), 0) : res === 'bodyweight' ? '+/- wt' : 'wt'}" aria-label="Weight, ${name}" value="${weight}" ${!own && weight !== '' ? 'style="opacity:.75;"' : ''} onchange="${on}">`}
        <input type="number" inputmode="numeric" min="0" step="1" placeholder="${r.k === 'rm' ? (r.hi > r.reps ? r.reps + '–' + r.hi : r.reps) : r.reps ? r.reps + (r.k === 'm' ? '+' : '') : 'max'}" aria-label="Reps, ${name}" value="${done ? s.reps : ''}" onchange="updateGzSet(${ids},${i},'reps',this.value)">
        ${!done && r.k === 's' && (weight !== '' || res !== 'weight') ? `<button class="hit-mark" aria-label="Log ${name} as written" onclick="updateGzSet(${ids},${i},'reps',${r.reps})">&middot;</button>`
          : `<div class="hit-mark ${done ? (hit || r.k === 'rm' ? 'hit' : 'miss') : ''}">${done ? (hit || r.k === 'rm' ? '&#10003;' : '&#10007;') : '&middot;'}</div>`}
        ${last0 ? lastRepsMark(last0.reps) : ''}</div>${last0 ? lastAmrapLine(last0, lb) : ''}</div>`;
  }).join('');
  const best = gzBestSet(entry), isTest = ex.gz.s === 't1' && P.weeks && (t.rows.length === 1 && rm && rm.reps === 1 || t.week === P.weeks) && best, cur = isTest && gzMaxOn(gzMaxLift(ex), shiftDate(log.date || todayStr(), 1));
  const notes = [ex.gz.note && !t.dl.on ? escapeHtml(ex.gz.note) : '', t.dl.on ? 'Deload: no rep maxes, nothing all-out. This one doesn’t count towards the program.' : t.why,
    rm && !t.dl.on ? (rm.reps === 1 && t.rows.length === 1 && ex.gz.s === 't1' ? 'Work up to the heaviest single you could confidently double.' : `Work up in a few easy sets to the most you can do for ${rm.hi > rm.reps ? rm.reps + '–' + rm.hi : rm.reps}, and log that.`) : '',
    !t.dl.on && t.rows.some(r => r.k === 'm' && !r.reps) ? 'Then max-rep sets at the same weight, 30–60 seconds apart, stopping just short of failure.' : ''].filter(Boolean);
  return `<div class="tier-block${exBlockClass(w.id, ex.id, entry, n)}" ${color ? `style="border-left:4px solid ${color};"` : ''}>
      <div class="tier-head done-keep" ${color ? `style="background:${hexToRgba(color, 0.14)};"` : ''}>
        ${exBlockHead(w.id, ex.id, `<div><div class="tname">${escapeHtml(ex.name || 'No exercise picked')}</div>
          <div class="tmove">${ex.gz.tier}${ex.muscle ? ` <span style="background:${color}; color:#1a1a1a; padding:1px 7px; border-radius:10px; font-size:10px; font-weight:700; margin-left:4px;">${ex.muscle}</span>` : ''}</div></div>
          ${P.stages && P.stages[ex.gz.s] ? `<div class="plate-row">${[0, 1, 2].map(k => `<div class="plate ${k === t.stage ? 'active' : ''}">${k + 1}</div>`).join('')}</div>` : ''}`, entry, n)}</div>
      ${exBlockCollapsed(w.id, ex.id) ? '' : `<div class="tier-body">
        ${renderCuesRow('ex:' + w.id + ':' + ex.id)}
        <div class="target-line">Target: ${t.lb && !t.dl.on && res === 'weight' && !t.rows.some(r => r.pct || r.k === 'rm') ? `<span class="tv">${fmtWeight(t.lb)} ${unit}</span>${weightMark(t.lb, last ? Number(last.sets[0].weight) || null : null)} &middot; ` : ''}<span class="tv">${gzRowsText(t.rows)}</span>${ex.tempo ? ' &middot; tempo ' + tempoChip(ex.tempo) : ''}${t.dl.on ? ' <span class="deload-flag">DELOAD</span>' : ''}</div>
        ${notes.map(x => `<div class="note-531">${x}</div>`).join('')}
        ${last && !t.rows.some(r => r.pct) ? `<div class="target-line">Last time (${last.date}): <b class="mono">${last.sets.map(s => s.reps).join(', ')}</b>${Number(last.sets[0].weight) ? ` at ${res === 'weight' ? fmtWeight(last.sets[0].weight) + ' ' + unit : escapeHtml(String(last.sets[0].weight))}` : ''}</div>` : ''}
        ${needMax && gzMaxLift(ex) ? renderGzMaxEditor(gzMaxLift(ex), gzBase(ex)) : ''}
        ${sets}
        ${isTest ? `<div class="suggestion-box"><div><div class="sugtext">${cur && cur.weightLb === Number(best.weight) && cur.reps === Number(best.reps) ? 'This is now your max' : `Use ${fmtWeight(best.weight)} × ${best.reps} as your ${escapeHtml(liftName(gzMaxLift(ex)))} max from now on?`}</div></div>${cur && cur.weightLb === Number(best.weight) && cur.reps === Number(best.reps) ? '' : `<button class="btn btn-good btn-sm" onclick="useGzTest(${ids})">USE IT</button>`}</div>` : ''}
        ${renderSetExtrasFooter(w.id, ex.id, entry, { tempo: ex.tempo })}
      </div>`}
    </div>`;
}
// In the order set in Builder, supersets together. A superset only holds the lifts that are trained this week.
function renderGzLines(w, cycle, log) {
  reconcileExerciseOrder(w);
  const today = gzExercises(w, cycle).map(e => e.id);
  let n = 0;
  return w.exerciseOrder.map(line => line.filter(k => today.includes(k))).filter(line => line.length)
    .map(line => line.length > 1 ? renderSupersetGroup(w, cycle, log, line, ++n) : renderSingleExerciseBlock(w, cycle, log, line[0])).join('');
}
function renderGzLogBlocks(w, cycle, log) {
  const ex = w.exercises.find(isGz), P = ex && GZ[ex.gz.p], week = gzWeek(w, cycle);
  const list = w.exercises.filter(e => isGz(e) ? e.liftId : true), out = list.filter(e => isGz(e) && !gzToday(w, e, cycle, log) && !(e.gz.wk && (week < e.gz.wk[0] || week > e.gz.wk[1])));
  const off = [...new Set(out.map(e => e.gz.tier[1] === '3' ? 'accessories' : 'second-tier lifts'))];
  return (P && P.weeks ? `<div class="sets-531">WEEK ${week} OF ${P.weeks}${off.length ? ` <span>no ${off.join(' or ')} this week</span>` : ''}</div>` : '')
    + renderGzLines(w, cycle, log);
}

// ---- Builder ----
// How many exercises each tier takes, as [fewest, most], from the author: one T2 and 1-3 T3s in general, 2-3 T2s and at
// least 3 T3s in Jacked & Tan 2.0 (he gives no most, so only the workout's own limit applies).
const GZ_COUNTS = { jt: { T2: [2, 3], T3: [3, MAX_RP_EXERCISES] }, rip: { T2: [1, 1], T3: [1, 3] }, uhf9: { T2: [1, 1], T3: [1, 3] }, uhf5: { T2: [1, 1], T3: [1, 3] }, lp: { T2: [1, 1], T3: [1, 3] } };
function gzTierOf(w, tier) { return w.exercises.filter(ex => isGz(ex) && ex.gz.tier.slice(0, 2) === tier); }
function gzCanAdd(w, tier) { const ex = w.exercises.find(isGz); return !!ex && tier !== 'T1' && gzTierOf(w, tier).length < GZ_COUNTS[ex.gz.p][tier][1] && w.exercises.length < maxRpExercises(w); }
function gzCanRemove(w, tier) { const ex = w.exercises.find(isGz); return !!ex && tier !== 'T1' && gzTierOf(w, tier).length > GZ_COUNTS[ex.gz.p][tier][0]; }
function tierNumGz(w, key) { const ex = w.exercises.find(e => e.id === key); return isGz(ex) ? Number(ex.gz.tier[1]) : 3; }
function tierLabelGz(w, ex) { return ex.gz.tier === 'T3' ? 'T3' + String.fromCharCode(65 + gzTierOf(w, 'T3').indexOf(ex)) : ex.gz.tier; }
function liveExercisesGz(w) { return w.exercises.filter(ex => isGz(ex) && ex.liftId).map(ex => ({ key: ex.id, label: `${tierLabelGz(w, ex)} — ${ex.name}` })); }
// A lift you've just added goes after the rest of its tier, not at the end.
function orderSpotGz(w, key) {
  const n = tierNumGz(w, key), lines = w.exerciseOrder;
  for (let i = lines.length - 1; i >= 0; i--) if (tierNumGz(w, lines[i][0]) <= n) return i + 1;
  return 0;
}
function addGzSlot(workoutId, tier) {
  const w = getWorkout(workoutId), list = gzTierOf(w, tier);
  if (!gzCanAdd(w, tier)) return;
  const label = tier === 'T3' ? 'T3' : ['T2B', 'T2C'].find(t => !list.some(e => e.gz.tier === t)) || 'T2C';
  w.exercises.splice(list.length ? w.exercises.indexOf(list[list.length - 1]) + 1 : w.exercises.length, 0, gzSlot(w.exercises.find(isGz).gz.p, tier === 'T3' ? 't3' : 'm2', label, null));
  saveState(); render();
}
// The last one added: the bottom T3, or the T2 with the highest letter wherever it's been moved to.
function removeGzSlot(workoutId, tier) {
  const w = getWorkout(workoutId), list = gzTierOf(w, tier).slice().sort((a, b) => a.gz.tier.localeCompare(b.gz.tier));
  if (gzCanRemove(w, tier)) removeRpEx(workoutId, list[list.length - 1].id);
}
function renderGzTierButtons(w, tier) {
  const b = (on, fn, label, style) => on ? `<button class="btn btn-ghost btn-sm" ${style || ''} aria-label="${label} (${tier})" onclick="${fn}('${w.id}','${tier}')">${label}</button>` : '';
  const html = b(gzCanAdd(w, tier), 'addGzSlot', '+ ADD EXERCISE') + b(gzCanRemove(w, tier), 'removeGzSlot', '&minus; REMOVE LAST EXERCISE', 'style="color:var(--bad)"');
  return html ? `<div class="btns-531">${html}</div>` : '';
}
// "Weights come from": its own max, or a percentage of a main lift's.
function setGzFrom(workoutId, exId, liftId) {
  const ex = getRpExercise(getWorkout(workoutId), exId);
  if (liftId) ex.gz.of = liftId; else { delete ex.gz.of; delete ex.gz.off; }
  saveState(); render();
}
function renderGzCard(w, ex) {
  const P = GZ[ex.gz.p], own = gzMaxLift(ex), pick = gzNeedsMax(ex) && ex.liftId && (ex.gz.s !== 't1' || ex.gz.of);
  const from = [['', 'Its own max']].concat(LIFTS_531.filter(([id]) => id !== ex.liftId).map(([id]) => [id, liftName(id) + (ex.gz.of === id && ex.gz.off ? `, ${ex.gz.off > 0 ? '+' : '−'}${Math.abs(ex.gz.off)}%` : '')]));
  return `<div class="gz-slot">
      <div class="subtle-label">${tierLabelGz(w, ex)}${ex.gz.wk ? ` &middot; weeks ${ex.gz.wk[0]}–${ex.gz.wk[1]}` : ''}</div>
      <div style="margin-bottom:8px;">${renderExerciseSearch(`ex:${w.id}:${ex.id}`, ex.name, ex.gz.tier[1] === '3' ? 'Pick an accessory' : 'Search, e.g. front squat')}</div>
      ${ex.liftId && ex.gz.tier !== 'T3' ? renderSimilar(w, ex, ex.gz.s === 't1' || ex.gz.s === 'dl') : ''}
      ${pick ? `<label class="field"><span class="lbl">Weights come from</span><select onchange="setGzFrom('${w.id}','${ex.id}',this.value)">${options531(from, ex.gz.of || '')}</select></label>` : ''}
      ${gzNeedsMax(ex) && own ? renderGzMaxEditor(own, gzBase(ex)) : ''}
      ${ex.gz.note ? `<div class="note-531">${escapeHtml(ex.gz.note)}</div>` : ''}
      <div class="gz-tempo"><span>TEMPO (OPTIONAL)</span><div>${renderTempoInput(`updateRpExTempo('${w.id}','${ex.id}',this.value)`, ex.tempo)}</div></div>
      ${ex.liftId ? renderCuesRow('ex:' + w.id + ':' + ex.id) : ''}
      <details class="gz-weeks"><summary>${P.weeks ? 'Every week' : 'How it moves on'}</summary>${P.weeks
        ? P.s[ex.gz.s].map((r, i) => ex.gz.wk && (i + 1 < ex.gz.wk[0] || i + 1 > ex.gz.wk[1]) ? '' : `<div><b>${i + 1}</b><span>${r ? gzRowsText(r) + gzPctText(r, ex) : 'Rest'}</span></div>`).join('')
        : P.stages[ex.gz.s] ? P.stages[ex.gz.s].map(([n, r, plus], i) => `<div><b>${i + 1}</b><span>${n} × ${r}${plus ? '+' : ''}</span></div>`).join('') + '<div><span>Add weight every time you get all the reps. Miss, and it’s the next set of numbers at the same weight.</span></div>'
        : '<div><span>3 × 15+. Add weight when the last set reaches 25.</span></div>'}</details>
    </div>`;
}
function gzPctText(rows, ex) {
  const p = [...new Set(rows.filter(r => r.pct).map(r => r.pct + (ex.gz.off || 0) + '%'))], rm = rows.find(r => r.ofRm && r.ofRm < 100);
  return p.length ? ` at ${p.join(', ')}` : rm ? ` at ${rm.ofRm}% of it` : '';
}
// Laid out like P-Zero's editor: a panel per tier, then the order and supersets.
function renderGzEditor(w) {
  const ex = w.exercises.find(isGz), P = ex && GZ[ex.gz.p];
  const panel = (tier, title) => `<div class="panel">
      <div class="subtle-label" style="font-size:13px; margin-bottom:10px;">${title}</div>
      ${tier === 'T3' ? `<div class="note-531">${t3CountText(w)}. ${GUIDE_GZ[ex.gz.p].t3}</div>` : ''}
      ${gzTierOf(w, tier).map(e => renderGzCard(w, e)).join('')}
      ${renderGzTierButtons(w, tier)}</div>`;
  return `${renderWorkoutNamePanel(w, 'updateRpWorkoutField')}
    ${P ? `<div class="phase-cal-note" style="margin-bottom:8px;">${P.label}${P.base ? `. Percentages are of your ${P.base}-rep max${P.bases ? ' (5-rep max for T2)' : ''}, worked out from your best set.` : ''}</div>` : ''}
    ${guideWorkoutGz(w)}
    ${P ? panel('T1', 'TIER 1 (STRENGTH)') + panel('T2', 'TIER 2 (SUPPORT)') + panel('T3', 'TIER 3 (ACCESSORY)') + renderSupersetsSection(w) : ''}`;
}
// A different exercise has its own max; the one it replaced borrowed from a main lift.
function gzLiftChanged(ex) { if (ex.gz) { delete ex.gz.of; delete ex.gz.off; delete ex.gz.note; } }
