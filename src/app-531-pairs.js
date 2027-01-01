// ================= 5/3/1: ACCESSORIES BETWEEN MAIN SETS, AND CIRCUITS =================
//
// block.between on a plan531 block: 'turns' (A, B, A, B...) or 'list' (all of A, then all of B) puts one
// accessory set after every set of the main lift, warm-ups included; 'each' puts one set of EVERY accessory there
// (Krypteia's Expert Mode), so how many sets each gets comes from the gaps, not from its own sets. A workout with no main lift and
// w.circuit = true does the same with nothing in between: round 1 of everything, round 2 of everything.
//
// ONLY THE LAYOUT CHANGES. Every set still logs to the movement's own entry (or its sub), exactly as if it
// were done after lifting, so history, subs, volume and "last time" need to know nothing about this.
// Which row goes in which gap is worked out from how many rows each movement has, never stored.
//   ex.solo      done after lifting instead (Krypteia's face pulls)
//   log.clock531 { from, to }: first and last set logged that day, for the 45-minute goal
//   w.goalMin    that goal, when it isn't the default
const PAIR_GOAL_MIN = 45;
const CIRCUIT_GOAL_MIN = 30;

// A light or test week has no block of its own, so it goes by the cycle it belongs to.
function between531(w, cycle) {
  if (w.circuit && !mains531(w).length) return 'turns';
  for (const ex of mains531(w)) {
    const s = session531(w, ex, cycle), key = s.week.block || (s.plan.type === 'classic' ? 'classic' : s.week.slot[0] === 'A' ? 'anchor' : 'leader');
    if (s.plan.blocks[key].between) return s.plan.blocks[key].between;
  }
  return '';
}
function warmRows531(s) { return !s.main.length || s.main[0].pct <= 60 ? [] : WARMUP_531; }
// Every gap in the session, in order: { exId, k: 'w' warm-up | 'm' main | 'x' extra, n }. Jokers and added sets get none.
function gaps531(w, cycle) {
  return mains531(w).flatMap(ex => {
    const s = session531(w, ex, cycle), of = (k, n) => Array.from({ length: n }, (_, i) => ({ exId: ex.id, k, n: i }));
    return of('w', warmRows531(s).length).concat(of('m', s.main.length), of('x', s.extra ? s.extra.rows.length : 0));
  });
}
function pairMoves531(w, cycle) { return Object.keys(ASSIST_531).flatMap(c => assistAt531(w, c, cycle)); }
function inGaps531(ex) { return !ex.solo && ex.setType !== 'timed'; }
// A cycle with more extra sets than the first (Prep and Fat Loss: 5, then 7) gets that many more accessory sets.
function bonusSets531(w, cycle) {
  return mains531(w).reduce((n, ex) => { const s = session531(w, ex, cycle), x = s.block && s.block.extra; return n + (x && s.extra && x.sets2 ? s.extra.rows.length - x.sets : 0); }, 0);
}
// The rows a movement is logging into today: its sub's, or its own.
function pairSets531(log, ex) { const sub = exSubOf(log, ex.id); return (sub || log.entries[ex.id] || { sets: [] }).sets; }
function pairPlan531(w, cycle, log) {
  const mode = between531(w, cycle), moves = pairMoves531(w, cycle).filter(inGaps531);
  const bonus = bonusSets531(w, cycle), gaps = gaps531(w, cycle), each = mode === 'each';
  moves.forEach((ex, i) => {
    if (exSubOf(log, ex.id)) return;
    const entry = log.entries[ex.id] || (log.entries[ex.id] = { sets: [], applied: false });
    const want = each ? gaps.length : assistSets531(w, ex, cycle) + Math.floor(bonus / moves.length) + (i < bonus % moves.length ? 1 : 0);
    if (!hasReps531(entry)) while (entry.sets.length < want) entry.sets.push({ weight: '', reps: '', rir: '' });
  });
  const count = moves.map(ex => pairSets531(log, ex).length), seq = [];
  if (mode === 'list') moves.forEach((ex, m) => { for (let i = 0; i < count[m]; i++) seq.push({ ex, i }); });
  else for (let i = 0; i < Math.max(0, ...count); i++) moves.forEach((ex, m) => { if (i < count[m]) seq.push({ ex, i }); });
  const at = {};   // gap -> the accessory sets in it, in order
  gaps.forEach((g, i) => { const here = each ? seq.filter(x => x.i === i) : seq.slice(i, i + 1); if (here.length) at[g.exId + g.k + g.n] = here; });
  return { mode, moves, seq, at, gaps: gaps.length, left: each ? seq.filter(x => x.i >= gaps.length) : seq.slice(gaps.length) };
}

// ---- Logging a paired set ----
function pairInfo531(log, ex) { const sub = exSubOf(log, ex.id); return sub || asSub531(ex); }
// What the weight box shows before you type: the set before it today, else last time. Works for added weight on
// bodyweight moves too (weighted dips), which subLastLoad() leaves blank.
function pairLoad531(log, ex, i) {
  const has = x => x && x.weight !== '' && x.weight !== undefined && x.weight !== null;
  const info = pairInfo531(log, ex), prev = pairSets531(log, ex).slice(0, i).filter(isLogged531).pop();
  if (prev) return has(prev) ? prev.weight : '';
  if (info.resType !== 'bodyweight') return subLastLoad(info, log, i);
  const last = subLastSession(info, log), pick = last && [last.sets[i], last.sets[0]].find(Boolean);
  return has(pick) ? pick.weight : '';
}
function stampClock531(log) {
  if (log.date !== todayStr()) return;   // logged after the fact: no time to speak of
  const now = Date.now();
  log.clock531 = { from: (log.clock531 && log.clock531.from) || now, to: now };
}
function updatePair531(workoutId, exId, i, field, value) {
  const log = getRpLog(trainCycle(), workoutId), ex = getRpExercise(getWorkout(workoutId), exId), row = pairSets531(log, ex)[i];
  if (!row) return;
  if (field === 'reps' && value !== '') {
    if (row.weight === '' || row.weight === undefined) row.weight = pairLoad531(log, ex, i);
    if (!isLogged531(row)) stampClock531(log);
  }
  if (exSubOf(log, exId)) updateSubSet(workoutId, exId, i, field, value);
  else updateRpSet(workoutId, exId, i, field, value);
}
// True when the next thing to do is the accessory in this set's gap, so rest shouldn't start yet.
function pairNext531(w, cycle, log, exId, row, entry) {
  if (!between531(w, cycle)) return false;
  const n = entry.sets.filter(x => x.k === row.k).indexOf(row), here = pairPlan531(w, cycle, log).at[exId + row.k + n] || [];
  return here.some(p => !isLogged531(pairSets531(log, p.ex)[p.i]));
}
function renderPairRow531(w, log, p) {
  const { ex, i } = p, info = pairInfo531(log, ex), sets = pairSets531(log, ex), r = sets[i], res = info.resType || 'weight', hold = !!info.hold;
  const ids = `'${w.id}','${ex.id}'`, on = `updatePair531(${ids},${i},'weight',this.value)`, name = `${info.name}, set ${i + 1}`;
  const own = r.weight !== '' && r.weight !== undefined && r.weight !== null ? r.weight : '', wt = own !== '' || isLogged531(r) ? own : pairLoad531(log, ex, i);
  const ghost = own === '' && wt !== '' ? 'style="opacity:.65;"' : '';
  const wInput = res === 'band' ? renderBandSelect(on, wt)
    : res === 'bodyweight' ? `<input type="text" placeholder="+/- wt" aria-label="Added weight, ${escapeHtml(name)}" ${ghost} value="${escapeHtml(String(wt))}" onchange="${on}">`
    : `<input type="number" inputmode="decimal" step="0.5" placeholder="${res === 'ring' ? 'notch' : 'wt'}" aria-label="${res === 'ring' ? 'Ring height' : 'Weight'}, ${escapeHtml(name)}" ${ghost} value="${wt === '' ? '' : res === 'ring' ? wt : fmt(lbToDisplay(wt), 1)}" onchange="${on}">`;
  const want = ex.planned && !hold ? ex.repMin : null, done = isLogged531(r);
  const running = HOLD_TIMER && HOLD_TIMER.workoutId === w.id && HOLD_TIMER.entryKey === ex.id && HOLD_TIMER.idx === i;
  const mark = hold ? `<button class="btn btn-ghost btn-sm hold-btn${running ? ' running' : ''}" aria-label="${running ? 'Stop' : 'Start'} hold timer, ${escapeHtml(name)}" onclick="${running ? 'stopHoldTimerEarly()' : `startHoldTimer(${ids},${i})`}">${running ? '&#9632;' : '&#9654;'}</button>`
    : done || !want ? `<div class="hit-mark ${done ? 'hit' : ''}">${done ? '&#10003;' : '&middot;'}</div>`
    : `<button class="hit-mark" aria-label="Log ${escapeHtml(name)} as written" onclick="updatePair531(${ids},${i},'reps',${want})">&middot;</button>`;
  return `<div class="pair-531${done ? ' done' : ''}"><div class="pair-name-531">${escapeHtml(info.name || 'No movement picked')} <span>${i + 1} of ${sets.length}</span></div>
    <div class="set-row"><div class="setnum">+</div>${wInput}
      <input type="number" inputmode="numeric" min="0" step="1" placeholder="${hold ? 'sec' : want ? (ex.repMin === ex.repMax ? want : ex.repMin + '–' + ex.repMax) : 'reps'}" aria-label="${hold ? 'Seconds' : 'Reps'}, ${escapeHtml(name)}" value="${done ? r.reps : ''}" onchange="updatePair531(${ids},${i},'reps',this.value)">
      ${mark}</div></div>`;
}
// The rows of one main lift with their accessories slotted in. html(k) gives each set of a kind, already rendered.
function renderGaps531(w, log, plan, exId, k, rows) {
  return rows.map((h, n) => h + (plan.at[exId + k + n] || []).map(p => renderPairRow531(w, log, p)).join('')).join('');
}
function renderWarmRows531(w, log, plan, exId, s) {
  const list = warmRows531(s);
  return (list.length ? '<div class="sets-531">WARM-UP <span>40 / 50 / 60%</span></div>' : '') + renderGaps531(w, log, plan, exId, 'w', list.map(([pct, reps]) =>
    `<div class="warm-531-rows pair-warm-531"><div><span>${pct}%</span><b>${s.tm ? fmt(Number(lbToDisplay(round531(s.tm * pct / 100))), 1) + ' ' + weightUnitLabel() : '&ndash;'}</b><span>&times; ${reps}</span></div></div>`));
}
function clockLine531(w, log, done) {
  const goal = w.goalMin || (w.circuit ? CIRCUIT_GOAL_MIN : PAIR_GOAL_MIN), c = log.clock531, min = c ? Math.round((c.to - c.from) / 60000) : 0;
  if (!c || min < 1) return `<div class="note-531">Aim to finish in ${goal} minutes, without rushing a rep. Timed from your first logged set.</div>`;
  return `<div class="note-531"><b>${min} min</b> ${done ? (min <= goal ? `from first set to last. Inside the ${goal}-minute goal.` : `from first set to last. The goal is ${goal}.`) : `so far. Aim for ${goal}.`}</div>`;
}
// The block under the main lifts: each movement's target, SUB and +/- SET, then whatever didn't fit in a gap.
function renderPairsBlock531(w, cycle, log) {
  const plan = pairPlan531(w, cycle, log), solo = pairMoves531(w, cycle).filter(ex => !inGaps531(ex));
  if (!plan.moves.length && !solo.length) return '';
  const all = plan.moves.flatMap(ex => pairSets531(log, ex)), done = all.filter(isLogged531), tally = { sets: done }, goal = all.length || 1;
  const moves = plan.moves.map(ex => {
    if (VIEW.subPick === subPickId(w.id, ex.id)) return renderSubPicker(w, ex.id, cycle);
    const sub = exSubOf(log, ex.id), info = pairInfo531(log, ex), sets = pairSets531(log, ex), logged = sets.filter(isLogged531).length, ids = `'${w.id}','${ex.id}'`;
    return `<div class="assist-move-531">
      <div class="row" style="margin-bottom:4px;"><b>${escapeHtml(info.name || 'No movement picked')}</b>${sub ? (logged ? '' : `<button class="btn btn-ghost btn-sm" onclick="undoExerciseSub(${ids})">UNDO SUB</button>`) : exSubButton(w.id, ex.id, log.entries[ex.id])}</div>
      <div class="target-line"><span class="tv">${logged} of ${sets.length}</span> sets${ex.planned && ex.setType !== 'hold' ? ` &middot; ${ex.repMin === ex.repMax ? ex.repMin : ex.repMin + '–' + ex.repMax} reps` : ''}${sub ? ` &middot; in for ${escapeHtml(sub.forName)}` : ''}</div>
      ${info.liftId ? `<div class="target-line">${subLastLine(info, log)}</div>` : ''}
      <div class="btns-531"><button class="btn btn-ghost btn-sm" onclick="addPairSet531(${ids},1)">+ SET</button>
        ${sets.length > 1 && !isLogged531(sets[sets.length - 1]) ? `<button class="btn btn-ghost btn-sm" onclick="addPairSet531(${ids},-1)">&minus; SET</button>` : ''}</div>
    </div>`;
  }).join('');
  const circuit = !mains531(w).length, rest = circuit ? plan.seq : plan.left;
  const rows = rest.map((p, n) => (circuit && (n === 0 || p.i !== rest[n - 1].i) ? `<div class="sets-531">ROUND ${p.i + 1}</div>` : '') + renderPairRow531(w, log, p)).join('');
  const title = circuit ? 'CIRCUIT' : plan.moves.length ? 'BETWEEN SETS' : 'AFTER LIFTING';
  return `<div class="tier-block block-531${exBlockClass(w.id, 'pairs', tally, goal)}">
      <div class="tier-head done-keep">${exBlockHead(w.id, 'pairs', `<div><div class="tname">${title}</div>
        <div class="tmove">${circuit ? 'One set of each, then round again' : plan.mode === 'each' ? 'One set of each after every main set' : 'One accessory set after every main set'}</div></div>`, tally, goal, { sub: true })}</div>
      ${exBlockCollapsed(w.id, 'pairs') ? '' : `<div class="tier-body">
        ${w.hint ? `<div class="note-531">${escapeHtml(w.hint)}</div>` : ''}
        ${plan.moves.length ? clockLine531(w, log, done.length === all.length) : ''}
        ${circuit ? rows + moves : moves + (rows ? `<div class="sets-531">STILL TO DO <span>after the last main set</span></div>${rows}` : '')}
        ${solo.length ? `${plan.moves.length ? '<div class="sets-531">AFTER LIFTING</div>' : ''}${solo.map(ex => renderAssistMove531(w, cycle, log, ex)).join('')}` : ''}
      </div>`}
    </div>`;
}
function addPairSet531(workoutId, exId, by) {
  const log = getRpLog(trainCycle(), workoutId), sets = pairSets531(log, getRpExercise(getWorkout(workoutId), exId));
  if (by > 0) sets.push({ weight: '', reps: '', rir: '' });
  else if (sets.length > 1 && !isLogged531(sets[sets.length - 1])) sets.pop();
  saveState(); render();
}

// ---- Builder ----
const BETWEEN_531 = [['', 'After lifting'], ['turns', 'Between sets, taking turns'], ['list', 'Between sets, one at a time'], ['each', 'Between sets, all of them every time']];
function betweenIn531(w, slot) {
  if (w.circuit && !mains531(w).length) return true;
  return mains531(w).some(ex => { const p = plan531(ex.plan531), b = p.type === 'classic' ? 'classic' : slot[0] === 'A' ? 'anchor' : 'leader'; return !!p.blocks[b].between; });
}
function eachIn531(w, slot) { return mains531(w).some(ex => { const p = plan531(ex.plan531); return p.blocks[p.type === 'classic' ? 'classic' : slot[0] === 'A' ? 'anchor' : 'leader'].between === 'each'; }); }
// How many gaps a cycle's first week has, for planning sets against.
function gapCount531(w, slot) {
  return mains531(w).reduce((n, ex) => {
    const p = plan531(ex.plan531), wk = weeks531(p).find(x => x.slot === slot && x.block);
    if (!wk) return n;
    const b = p.blocks[wk.block], first = mainSets531(b.main, wk.wk, wk.pr);
    return n + first.length + (first[0].pct > 60 ? WARMUP_531.length : 0) + (b.extra.sets2 && slot[1] > '1' ? b.extra.sets2 : extraCount531(b.extra, wk.wk));
  }, 0);
}
function renderGapNote531(w, slot) {
  if (!betweenIn531(w, slot) || !mains531(w).length) return '';
  if (eachIn531(w, slot)) return `<div class="note-531" style="margin:0 0 8px;">One set of each goes after every main set, warm-ups included: <b>${gapCount531(w, slot)} sets each</b> in the first week, whatever number is set below.</div>`;
  const planned = Object.keys(ASSIST_531).flatMap(c => assistOf531(w, c, slot)).filter(inGaps531).reduce((n, ex) => n + (ex.planned ? ex.sets : 1), 0), gaps = gapCount531(w, slot);
  return `<div class="note-531" style="margin:0 0 8px;">One accessory set goes after every main set, warm-ups included: <b>${gaps} gaps</b>, ${planned} set${planned === 1 ? '' : 's'} planned.${planned > gaps ? ' The rest are done after lifting.' : ''}</div>`;
}
function toggleSolo531(workoutId, exId, on) {
  const ex = getRpExercise(getWorkout(workoutId), exId);
  if (on) ex.solo = true; else delete ex.solo;
  saveState(); render();
}
