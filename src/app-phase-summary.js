// app-phase-summary.js -- Phases & Blocks stage 3c: start -> end summaries.
//
// For any date range (a block, or a whole Phase) this reads what actually happened:
//   BODYWEIGHT  the 7-day trend on the first and last day, the change, and the actual %bw/wk against
//               what the nutrition block planned.
//   EXERCISES   every exercise logged in the range, grouped by what it IS (a library lift, a ladder,
//               or a name), each with its FIRST and LAST session and its BEST:
//                 weights  top set by load (best = highest estimated 1RM, Epley)
//                 reps     most reps in a set (bodyweight / band)
//                 holds    longest hold, seconds
//                 ladders  the step at first and last, plus the best set on the step you ended on
//                 cardio   minutes / distance / pace per session (best = fastest pace, else longest)
// PAST shows it for Phases that another one has replaced; CURRENT shows the running Phase "so far".
// Nothing here writes to STATE.

// ---------------- Collecting sessions ----------------
function logKeyWorkoutId(key) {
  const i = String(key).indexOf('_');
  return i < 0 ? null : String(key).slice(i + 1);
}
function summaryCardioDef(w) {
  return { group: 'cardio:' + w.id, name: w.name || 'Cardio', kind: 'cardio', unit: w.targetDistanceUnit || 'mi' };
}
// What one log entry is, for grouping and for reading its sets.
function summaryEntryDef(w, entryKey, entry) {
  if (!w) return null;
  // GZCL tiers.
  if (/^t[12][a-c]?$/.test(entryKey) || entryKey === 't1') {
    const slot = w[entryKey];
    if (!slot || !slot.liftId) return null;
    return { group: 'lift:' + slot.liftId, name: liftName(slot.liftId), kind: 'weights' };
  }
  if (entryKey.indexOf('t3_') === 0) {
    const slot = (w.t3 || [])[Number(entryKey.slice(3))];
    if (!slot) return null;
    const name = slot.liftId ? liftName(slot.liftId) : (slot.name || 'Accessory');
    return { group: slot.liftId ? 'lift:' + slot.liftId : 'name:' + name.toLowerCase(), name, kind: slot.resType === 'ring' ? 'reps' : 'weights' };
  }
  // Exercise-list workouts.
  const ex = (w.exercises || []).find(x => x.id === entryKey);
  if (!ex) return null;
  if (entry && entry.ladderId) {
    const ladder = typeof ladderById === 'function' ? ladderById(entry.ladderId) : null;
    return { group: 'ladder:' + entry.ladderId, name: ladder ? ladder.name : (ex.name || 'Ladder'), kind: 'ladder', ladder };
  }
  const name = ex.liftId ? liftName(ex.liftId) : (ex.name || 'Exercise');
  const kind = ex.setType === 'hold' ? 'hold' : (ex.resType === 'bodyweight' || ex.resType === 'band' || ex.resType === 'ring') ? 'reps' : 'weights';
  return { group: ex.liftId ? 'lift:' + ex.liftId : 'name:' + String(name).toLowerCase(), name, kind };
}
const EPLEY = (w, r) => w * (1 + r / 30);
// One session's numbers for one exercise, or null if nothing was logged.
function summarySessionValue(def, entry) {
  const sets = ((entry && entry.sets) || []).filter(s => !(s && s.liftId)).map(s => ({ w: Number(s && s.weight) || 0, r: Number(s && s.reps) || 0 })).filter(s => s.r > 0);
  if (!sets.length) return null;
  if (def.kind === 'weights' && sets.some(s => s.w > 0)) {
    const top = sets.reduce((a, b) => (b.w > a.w || (b.w === a.w && b.r > a.r) ? b : a));
    const best = sets.reduce((a, b) => (EPLEY(b.w, b.r) > EPLEY(a.w, a.r) ? b : a));
    return { kind: 'weights', top, score: EPLEY(best.w, best.r), best };
  }
  if (def.kind === 'hold' || def.kind === 'ladder') {
    const v = Math.max(...sets.map(s => s.r));
    return { kind: def.kind, value: v, score: v, step: entry.ladderStep || null, hold: def.kind === 'hold' };
  }
  const v = Math.max(...sets.map(s => s.r));
  return { kind: 'reps', value: v, score: v };
}
function summaryCardioValue(log) {
  const min = Number(log.actualMinutes) || 0;
  const dist = Number(log.actualDistance) || 0;
  if (!(min > 0 || dist > 0)) return null;
  const pace = min > 0 && dist > 0 ? min / dist : null;
  return { kind: 'cardio', min, dist, pace, kcal: Number(log.actualCalories) || 0,
           score: pace != null ? -pace : (dist || min) };
}
// Every exercise logged from `from` to `to` (inclusive), grouped, oldest session first.
function summaryExercises(from, to) {
  const groups = {};
  Object.keys(STATE.logs || {}).forEach(key => {
    const log = STATE.logs[key];
    if (!log || !log.date || log.date < from || log.date > to) return;
    const w = getWorkout(logKeyWorkoutId(key));
    if (!w) return;
    const push = (def, value) => {
      if (!def || !value) return;
      const g = groups[def.group] || (groups[def.group] = { def, sessions: [] });
      g.sessions.push({ date: log.date, key, value });
    };
    if (w.type === 'cardio') { push(summaryCardioDef(w), summaryCardioValue(log)); return; }
    Object.keys(log.entries || {}).forEach(ek => {
      const def = summaryEntryDef(w, ek, log.entries[ek]);
      if (def) push(def, summarySessionValue(def, log.entries[ek]));
    });
  });
  return Object.values(groups).map(g => {
    g.sessions.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.key < b.key ? -1 : 1)));
    const first = g.sessions[0], last = g.sessions[g.sessions.length - 1];
    // A ladder's best is on the step you ENDED on -- a big number on an easier step isn't progress.
    const pool = g.def.kind === 'ladder' ? g.sessions.filter(s => s.value.step === last.value.step) : g.sessions;
    const best = pool.reduce((a, b) => (b.value.score > a.value.score ? b : a));
    return { name: g.def.name, kind: g.def.kind, def: g.def, count: g.sessions.length, first, last, best };
  }).sort((a, b) => Number(a.kind === 'cardio') - Number(b.kind === 'cardio') || a.name.localeCompare(b.name));
}

// ---------------- Bodyweight ----------------
function summaryBodyweight(from, to, nutritionBlock) {
  const a = trendWeightOn(from), b = trendWeightOn(to);
  const weeks = Math.max(1, (daysBetween(from, to) + 1) / 7);
  const out = { startLb: a ? a.weightLb : null, endLb: b ? b.weightLb : null, weeks, plannedPct: null, actualPct: null };
  if (out.startLb != null && out.endLb != null) {
    out.changeLb = out.endLb - out.startLb;
    out.actualPct = (out.changeLb / out.startLb) / weeks * 100;
  }
  if (nutritionBlock && phaseHasWeightGoal(nutritionBlock)) out.plannedPct = phaseSignedPct(nutritionBlock);
  return out;
}

// ---------------- Ranges ----------------
// The dates a Phase actually ran: its start to its end -- or to the day before the Phase that
// replaced it began, or to today if it's still running.
function programRanUntil(p) {
  const list = datedPrograms();
  const i = list.indexOf(p);
  const next = i >= 0 ? list[i + 1] : null;
  const ends = [programEndDate(p), next ? shiftDate(next.startDate, -1) : null, todayStr()].filter(Boolean).sort();
  return ends[0];
}
function clipRange(from, to, maxTo) {
  const t = to && to < maxTo ? to : maxTo;
  return from <= t ? { from, to: t } : null;
}

// ---------------- Rendering ----------------
function fmtSigned(n, d) { return (n > 0 ? '+' : n < 0 ? '−' : '±') + fmt(Math.abs(n), d); }
function renderBodyweightLine(bw) {
  if (bw.startLb == null || bw.endLb == null) return `<div class="sum-line sum-dim">Bodyweight: not enough weigh-ins in this range.</div>`;
  const u = weightUnitLabel();
  const rate = `${fmtSigned(bw.actualPct, 2)} %bw/wk${bw.plannedPct != null ? ` (planned ${fmtSigned(bw.plannedPct, 2)})` : ''}`;
  return `<div class="sum-line"><b>Bodyweight</b> ${fmtWeight(bw.startLb)} → ${fmtWeight(bw.endLb)} ${u}
    <span class="sum-delta ${bw.changeLb < 0 ? 'down' : bw.changeLb > 0 ? 'up' : ''}">${fmtSigned(lbToDisplay(bw.changeLb), 1)} ${u}</span>
    <div class="sum-sub">${rate}</div></div>`;
}
function summaryValueText(v, def) {
  if (!v) return '—';
  if (v.kind === 'weights') return `${fmtWeight(v.top.w)}×${v.top.r}`;
  if (v.kind === 'cardio') {
    const parts = [];
    if (v.min) parts.push(fmt(v.min, 0) + ' min');
    if (v.dist) parts.push(fmtLbShort(v.dist) + ' ' + (def.unit || 'mi'));
    if (v.pace != null) parts.push(fmtPace(v.pace) + '/' + (def.unit || 'mi'));
    return parts.join(' · ');
  }
  if (v.kind === 'ladder') {
    const step = def.ladder && v.step ? ladderStepById(def.ladder, v.step) : null;
    return (step ? escapeHtml(step.name) + ' ' : '') + (step && step.kind === 'hold' ? v.value + ' s' : v.value + (step ? ' reps' : ''));
  }
  return v.kind === 'hold' || v.hold ? v.value + ' s' : v.value + ' reps';
}
function fmtPace(minPerUnit) {
  const m = Math.floor(minPerUnit), s = Math.round((minPerUnit - m) * 60);
  return m + ':' + String(s === 60 ? 0 : s).padStart(2, '0');
}
function renderExerciseRows(list) {
  if (!list.length) return `<div class="sum-line sum-dim">No sessions logged in this range.</div>`;
  return `<div class="sum-ex">${list.map(x => {
    const best = x.kind === 'weights' ? `best ${fmtWeight(x.best.value.best.w)}×${x.best.value.best.r} (e1RM ${fmtWeight(x.best.value.score)})` : `best ${summaryValueText(x.best.value, x.def)}`;
    return `<div class="sum-ex-row">
      <div class="sum-ex-name">${escapeHtml(x.name)}${x.kind === 'ladder' ? ' <span class="sum-tag">LADDER</span>' : x.kind === 'cardio' ? ' <span class="sum-tag">CARDIO</span>' : ''}
        <span class="sum-ex-count">${x.count} session${x.count === 1 ? '' : 's'}</span></div>
      <div class="sum-ex-vals">${x.count > 1
        ? `${summaryValueText(x.first.value, x.def)} → ${summaryValueText(x.last.value, x.def)}`
        : summaryValueText(x.first.value, x.def)}</div>
      ${x.count > 1 || x.kind === 'weights' ? `<div class="sum-sub">${best}</div>` : ''}
    </div>`;
  }).join('')}</div>`;
}
// A collapsible summary for one range.
function renderRangeSummary(title, from, to, opts) {
  const o = opts || {};
  const parts = [];
  if (o.bodyweight !== false) parts.push(renderBodyweightLine(summaryBodyweight(from, to, o.nutritionBlock)));
  if (o.exercises !== false) parts.push(renderExerciseRows(summaryExercises(from, to)));
  if (o.exercises !== false) parts.push(renderRetestSummary(from, to));
  return `<details class="sum-block"${o.open ? ' open' : ''}>
    <summary><span class="sum-title">${escapeHtml(title)}</span><span class="sum-dates">${fmtGoalDate(from)} – ${fmtGoalDate(to)}</span></summary>
    ${parts.join('')}
  </details>`;
}
// Overall + each block, for a Phase, over the dates it actually ran.
function renderProgramSummary(p, opts) {
  const o = opts || {};
  if (!p || !p.startDate || p.startDate > todayStr()) return '';
  const until = programRanUntil(p);
  const blocks = (track) => (track === 'nutrition' ? phaseTimelineFor(p) : trainingTimeline(p))
    .map(e => ({ e, r: clipRange(e.startDate, e.endDate, until) }))
    .filter(x => x.r);
  const nb = blocks('nutrition'), tb = blocks('training');
  return `
    <div class="sum-wrap">
      ${renderRangeSummary(o.overallTitle || 'Overall', p.startDate, until, { open: !!o.openOverall })}
      ${nb.length ? `<div class="sum-group">NUTRITION BLOCKS</div>${nb.map(x =>
        renderRangeSummary(x.e.block.label || nutritionKindLabel(x.e.block), x.r.from, x.r.to, { exercises: false, nutritionBlock: x.e.block })).join('')}` : ''}
      ${tb.length ? `<div class="sum-group">TRAINING BLOCKS</div>${tb.map(x =>
        renderRangeSummary(x.e.block.label || trainingKindLabel(x.e.block), x.r.from, x.r.to, { bodyweight: false })).join('')}` : ''}
    </div>`;
}
