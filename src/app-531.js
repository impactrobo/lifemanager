// ================= 5/3/1: training-max cycles, as a template and a Free Entry style =================
//
// ---- Shape ----
// A 5/3/1 workout (style '5/3/1') is a flat exercises[] workout, like RP. Its items are either
//   a MAIN LIFT  { ...rp shape, scheme: '531', plan531: {...} }   (up to MAX_531_MAINS per workout)
//   an ACCESSORY { ...rp shape, assist: 'push' | 'pull' | 'core' }   (template only)
// so both log under their exercise id, and history, volume, subs and charts work as they do for RP.
// In Free Entry a main lift is just another exercise; render/complete/edit branch on `scheme`.
//
// ---- Training max ----
// STATE.tm531[liftId] = { weightLb, reps, pct, adjustments: [{id, fromDate, deltaLb}] }. SEPARATE from the
// GZCL maxes: 5/3/1 wants 85% of what you can really do. TM = estimated 1RM x pct + adjustments dated
// strictly before the session (the rule liftTmLb uses). It belongs to the lift, so two workouts share it.
// Every weight comes off it, so set weights are fixed and it can't change mid-cycle: only after a cycle's
// third week or a test week, by any amount, or in Builder between cycles (tmLock531). Missing required
// reps puts a red ! on the lift, one per session, until the training max is changed (misses531).
//
// ---- Position ----
// A plan is a list of weeks (weeks531). Where a session sits is the last session that COUNTED, plus
// one; each session stamps the week it did (entry.pos531) with its first logged rep. A phase deload
// does the light week instead and doesn't count, so the plan resumes where it left off -- unless a
// light week was due anyway, in which case the deload was it.
//
// ---- Sets ----
// entry.sets is one flat list, each row tagged k: 'm' main, 'j' joker, 'x' extra. An extra done with
// another lift (bench after overhead press) carries that lift's id on the row, so it counts for it.
const MAX_531_MAINS = 2;
const MAX_531_JOKERS = 2;
const STYLE_531 = '5/3/1';
function is531Workout(w) { return !!w && w.type === 'weights' && w.style === STYLE_531 && Array.isArray(w.exercises); }
function is531Main(ex) { return !!ex && ex.scheme === '531'; }
function mains531(w) { return ((w && w.exercises) || []).filter(is531Main); }

const WEEKS_531 = {
  A: { label: '5s week', pcts: [65, 75, 85], reps: [5, 5, 5] },
  B: { label: '3s week', pcts: [70, 80, 90], reps: [3, 3, 3] },
  C: { label: '5/3/1 week', pcts: [75, 85, 95], reps: [5, 3, 1] },
};
const ORDERS_531 = { '531': { label: '5 / 3 / 1', weeks: ['A', 'B', 'C'] }, '351': { label: '3 / 5 / 1', weeks: ['B', 'A', 'C'] } };
const LIGHT_531 = {
  heavy: { label: 'Up to the training max (70 / 80 / 90 / 100%)', sets: [{ pct: 70, reps: 5 }, { pct: 80, reps: 3, show: '3–5' }, { pct: 90, reps: 1 }, { pct: 100, reps: 1 }] },
  easy: { label: 'Easy (40 / 50 / 60%)', sets: [{ pct: 40, reps: 5 }, { pct: 50, reps: 5 }, { pct: 60, reps: 5 }] },
};
const MAIN_TYPES_531 = {
  '5spro': { label: '5s Pro', note: 'Every set × 5, no all-out set' },
  pr: { label: 'PR set', note: 'Last set for as many good reps as you have, leaving 1–2' },
  // These set their own weeks: sets = per week, [pct, reps, shown, how many sets, all-out].
  // half: the training max goes up by half the usual amount.
  '5x5': { label: '5x5/3/1', note: 'Last weight for 5 x 5, every rep fast. Use 80% for the training max, and raise it by half as much. The book runs it 2 + 1 only', half: true, hard: true, sets: {
    A: [[65, 5], [75, 5], [85, 5, '5', 5]], B: [[70, 5], [80, 5], [90, 5, '5', 5]], C: [[75, 5], [85, 5], [95, 5, '5', 5]] } },
  '5x5a': { label: '5x5/3/1 anchor: 5 x 3, 5 x 5, 5 x 2', note: 'Use 80% for the training max. If the bar is slowing down, pick an easier anchor', half: true, hard: true, order: '351', sets: {
    B: [[70, 5], [80, 5], [90, 3, '3', 5]], A: [[65, 5], [75, 5], [85, 5, '5', 5]], C: [[75, 5], [85, 5], [95, 2, '2', 5]] } },
  '5x5b': { label: '5x5/3/1 anchor: up to 100%', note: 'Use 80% for the training max. Week 1 tops out at 3–5 reps with it, week 3 is a PR set with it', half: true, hard: true, order: '351', sets: {
    B: [[70, 5], [80, 5], [90, 5], [100, 3, '3–5']], A: [[65, 5], [75, 5], [85, 5, '5', 5]], C: [[70, 5], [80, 5], [90, 5], [100, 1, '1+', 1, true]] } },
  beyond: { label: 'Beyond: up to the training max', note: 'Sets of 1–5 up to 100%, then Jokers if it moves well. For experienced lifters', sets: {
    A: [[70, 5], [80, 3, '3–5'], [90, 1, '1–5'], [100, 1, '1–5']], B: [[70, 5], [80, 3, '3–5'], [90, 1, '1–5'], [100, 1, '1–5']], C: [[70, 5], [80, 3, '3–5'], [90, 1, '1–5'], [100, 1, '1–5']] } },
};
// Work up to a single at the training max: every Leviathan week starts this way.
/** @type {any[][]} */
const TO_MAX_531 = [[70, 1, '1–3'], [80, 1, '1–3'], [90, 1, '1–3'], [100, 1]];
// Spinal Tap: three waves, the same nine sets every week.
const tap531 = (reps, pr) => [70, 80, 90, 75, 85, 95, 65, 75, 85].map(p => pr && p === 95 ? [p, reps, reps + '+', 1, true] : [p, reps]);
Object.assign(MAIN_TYPES_531, {
  // light: accessories stay at 25-50 whatever the extra sets are. jokers: the only weeks they're offered.
  lev: { label: 'Leviathan: a single at 100%', note: 'Work up to one rep at the training max, then the extra sets', hard: true, light: true, sets: { A: TO_MAX_531, B: TO_MAX_531, C: TO_MAX_531 } },
  leva: { label: 'Leviathan anchor: single, then a PR set', note: 'One rep at the training max, then a PR set at 85, 90 or 95%', hard: true, sets: {
    A: TO_MAX_531.concat([[85, 5, '5+', 1, true]]), B: TO_MAX_531.concat([[90, 3, '3+', 1, true]]), C: TO_MAX_531.concat([[95, 1, '1+', 1, true]]) } },
  svr: { label: 'SVR II: 5s Pro, PR set in week 1', note: 'Every set × 5, with an all-out last set in week 1 only', order: '351', jokers: ['C'], sets: {
    B: [[70, 5], [80, 5], [90, 5, '5+', 1, true]], A: [[65, 5], [75, 5], [85, 5]], C: [[75, 5], [85, 5], [95, 5]] } },
  svra: { label: 'SVR II anchor: 5 x 5 in week 2', note: 'PR set in week 1, 5 x 5 in week 2, Jokers in week 3. If week 2 is a grind, use the Second Set Last version', order: '351', jokers: ['C'], sets: {
    B: [[70, 5], [80, 5], [90, 5, '5+', 1, true]], A: [[65, 5], [75, 5], [85, 5, '5', 5]], C: [[75, 5], [85, 5], [95, 5]] } },
  tap: { label: 'Spinal Tap: 9 sets of 5', note: 'Three waves, no extra reps. Pair each set with an accessory to save time', hard: true, sets: { A: tap531(5), B: tap531(5), C: tap531(5) } },
  tapa: { label: 'Spinal Tap anchor: 9 sets of 3', note: 'A PR set at 95% if you have it, and 1–2 Jokers', jokers: ['A', 'B', 'C'], sets: { A: tap531(3, true), B: tap531(3, true), C: tap531(3, true) } },
});
// One week's main sets as [{pct, reps, show, plus}]. prWeek: false on the 5s week of 3/5/1.
function setList531(list) { return list.flatMap(([pct, reps, show, n, plus]) => Array.from({ length: n || 1 }, () => ({ pct, reps, show: show || String(reps), plus: !!plus }))); }
function extraCount531(x, wk) { const E = EXTRAS_531[x.key]; return x.key === 'none' ? 0 : E.weeks ? setList531(E.weeks[wk]).length : x.key === 'pyramid' ? 2 : Math.max(1, Number(x.sets) || 1); }
function mainSets531(main, wk, prWeek) {
  const own = MAIN_TYPES_531[main].sets, W = WEEKS_531[wk];
  if (own) return setList531(own[wk]);
  return W.pcts.map((pct, i) => {
    const reps = main === '5spro' ? 5 : W.reps[i], plus = main === 'pr' && prWeek && i === 2;
    return { pct, reps, show: reps + (plus ? '+' : ''), plus };
  });
}
// load: 'first' / 'second' = that main set's weight; 'pct' = a % of the training max.
// heavy: a hard block, so accessories drop to 25-50 and there are no Jokers on top.
const EXTRAS_531 = {
  none: { label: 'None' },
  bbb: { label: 'Boring But Big', sets: 5, reps: 10, load: 'pct', pct: 50, heavy: true, leader: true, optional: ['core'], coreNote: 'Abs are enough with this much volume. Skip lower-back work and go easy on single-leg.' },
  bbs: { label: 'Boring But Strong', sets: 10, reps: 5, load: 'first', heavy: true, leader: true, optional: ['push', 'pull', 'core'] },
  fsl: { label: 'First Set Last', sets: 5, reps: 5, load: 'first' },
  ssl: { label: 'Second Set Last', sets: 5, reps: 5, load: 'second', heavy: true },
  widow: { label: 'Widowmaker', sets: 1, reps: 20, load: 'first' },
  pyramid: { label: 'Pyramid', fixed: true, note: 'Back down: second-set weight, then first-set weight' },
  s5x5: { label: '5 x 5 @ 80%', sets: 5, reps: 5, load: 'pct', pct: 80, heavy: true },
  s5x3: { label: '5 x 3 @ 90%', sets: 5, reps: 3, load: 'pct', pct: 90, heavy: true },
  s5x1: { label: '5 x 1 @ 100%', sets: 5, reps: 1, load: 'pct', pct: 100, heavy: true },
  // weeks: each week's own sets, in the same form as a main type's. names: what that week's extra is called.
  // anchorFull: back to 50-100 accessories when it's in an anchor.
  sst: { label: 'Simplest Strength', fixed: true, heavy: true, anchorFull: true, note: 'Three extra sets, from 10s in week 1 down to 5s in week 3', weeks: {
    A: [[50, 10], [60, 10], [70, 10]], B: [[60, 10], [70, 8], [80, 6]], C: [[65, 5], [75, 5], [85, 5]] } },
  sst3: { label: 'Simplest Strength, heavier', fixed: true, heavy: true, anchorFull: true, note: 'Three sets at the top weight: 10s, then 6s, then 5s', weeks: {
    A: [[70, 10, '10', 3]], B: [[80, 6, '6', 3]], C: [[85, 5, '5', 3]] } },
  svr: { label: 'SVR II, with Boring But Big', fixed: true, heavy: true, leader: true, note: 'Widowmaker, then 5 x 10, then 5 x 5 heavier', names: { B: 'Widowmaker', A: 'Boring But Big', C: 'Second Set Last' }, weeks: {
    B: [[70, 15, '15–20']], A: [[65, 10, '10', 5]], C: [[85, 5, '5', 5]] } },
  svrs: { label: 'SVR II, with Boring But Strong', fixed: true, heavy: true, leader: true, note: 'Widowmaker, then 10 x 5, then 5 x 5 heavier', names: { B: 'Widowmaker', A: 'Boring But Strong', C: 'Second Set Last' }, weeks: {
    B: [[70, 15, '15–20']], A: [[65, 5, '5', 10]], C: [[85, 5, '5', 5]] } },
  svrw: { label: 'SVR II anchor: Widowmaker in week 1', fixed: true, names: { B: 'Widowmaker' }, weeks: { B: [[70, 15, '15–20']], A: [], C: [] } },
  svrw2: { label: 'SVR II anchor: Widowmaker, then Second Set Last', fixed: true, names: { B: 'Widowmaker', A: 'Second Set Last' }, weeks: { B: [[70, 15, '15–20']], A: [[75, 5, '5', 5]], C: [] } },
  rule50: { label: 'Rule of 50', sets: 5, reps: 10, load: 'first', total: 50, note: '50 reps in as many sets as it takes' },
};
const PLANS_531 = {
  'la-1-1': { label: 'Leader / Anchor: 1 + 1', leaders: 1, anchors: 1 },
  'la-1-2': { label: 'Leader / Anchor: 1 + 2', leaders: 1, anchors: 2 },
  'la-2-1': { label: 'Leader / Anchor: 2 + 1', leaders: 2, anchors: 1 },
  'la-2-2': { label: 'Leader / Anchor: 2 + 2', leaders: 2, anchors: 2 },
  // Three leaders always take two anchors.
  'la-3-2': { label: 'Leader / Anchor: 3 + 2', leaders: 3, anchors: 2 },
  // No anchor: a prep phase, ending in the light week.
  'la-1-0': { label: 'Leader only: 1', leaders: 1, anchors: 0 },
  'la-2-0': { label: 'Leader only: 2', leaders: 2, anchors: 0 },
  'la-3-0': { label: 'Leader only: 3', leaders: 3, anchors: 0 },
  classic: { label: 'Classic: 6 weeks, then a light week' },
};
const ASSIST_531 = {
  push: { label: 'PUSH', hint: 'chest, triceps, front and side delts', muscles: ['Chest', 'Triceps', 'F Delts', 'S Delts'] },
  pull: { label: 'PULL', hint: 'back, biceps, rear and side delts, traps, forearms', muscles: ['Back', 'Biceps', 'R Delts', 'S Delts', 'Traps', 'Forearms'] },
  core: { label: 'SINGLE-LEG / CORE', hint: 'quads, hams, glutes, calves, abs', muscles: ['Quads', 'Hams', 'Glutes', 'Calves', 'Abs'] },
};
// A timed set (plank) has no reps to add, so each one counts as this many toward the total.
const HOLD_REPS_531 = 10;

function extra531(key) {
  const p = EXTRAS_531[key] || EXTRAS_531.none;
  return { key: EXTRAS_531[key] ? key : 'none', sets: p.sets || 0, reps: p.reps || 0, load: p.load || 'pct', pct: p.pct || 50, liftId: null };
}
function defaultPlan531() {
  return {
    type: 'la-2-1', order: '531', light: 'heavy', jump: null,
    blocks: {
      leader: { main: '5spro', cap: null, extra: extra531('bbb') },
      anchor: { main: 'pr', cap: null, extra: extra531('fsl') },
      classic: { main: 'pr', cap: null, extra: extra531('bbb') },
    },
  };
}
// Tolerant read: anything missing or unknown falls back to the default.
function plan531(raw) {
  const d = defaultPlan531(), p = raw || {};
  const block = (k) => {
    const b = (p.blocks && p.blocks[k]) || {}, e = b.extra;
    return {
      main: MAIN_TYPES_531[b.main] ? b.main : d.blocks[k].main,
      cap: Number(b.cap) > 0 ? Number(b.cap) : null,
      order: ORDERS_531[b.order] ? b.order : null,   // null = the plan's
      jokers: b.jokers !== false,
      between: ['turns', 'list', 'each'].includes(b.between) ? b.between : '',   // accessories between main sets (app-531-pairs.js)
      hold: !!b.hold,                                                          // the training max stays put for this block
      extra: e && EXTRAS_531[e.key] ? Object.assign(extra531(e.key), e) : d.blocks[k].extra,
    };
  };
  return {
    type: PLANS_531[p.type] ? p.type : d.type, order: ORDERS_531[p.order] ? p.order : d.order,
    light: LIGHT_531[p.light] ? p.light : d.light, jump: p.jump || null,
    blocks: { leader: block('leader'), anchor: block('anchor'), classic: block('classic') },
  };
}
// Every week of a plan, in order. tmUp: the training max can change once this week is done. step: week 0-2 of its cycle.
// slot: whose accessories it uses, L1-L3 or A1-A2. A light or test week keeps the cycle before it.
/** @returns {{kind: string, label: string, slot?: string, block?: string, wk?: string, tmUp?: boolean, step?: number, pr?: boolean, held?: string}[]} */
function weeks531(plan) {
  /** @type {{kind: string, label: string, slot?: string, block?: string, wk?: string, tmUp?: boolean, step?: number, pr?: boolean, held?: string}[]} */
  const out = [];
  const P = PLANS_531[plan.type];
  const cycle = (block, n, of) => {
   const b = plan.blocks[block], M = MAIN_TYPES_531[b.main], order = M.order || b.order || plan.order;
   ORDERS_531[order].weeks.forEach((wk, i) => out.push({
    kind: 'work', slot: block === 'classic' ? 'L1' : (block === 'leader' ? 'L' : 'A') + n, block, wk, tmUp: i === 2, step: i,
    pr: order !== '351' || i !== 1,   // with 3/5/1, the 5s week is required reps only
    label: `${block === 'classic' ? 'Cycle' : block === 'leader' ? 'Leader' : 'Anchor'} ${of > 1 || block === 'classic' ? n + ' ' : ''}· ${M.sets ? 'week ' + (i + 1) : WEEKS_531[wk].label}`,
   }));
  };
  if (plan.type === 'classic') {
    cycle('classic', 1, 2);
    cycle('classic', 2, 2);
    out.push({ kind: 'light', label: 'Light week', slot: 'L1' });
    return out;
  }
  for (let i = 1; i <= P.leaders; i++) cycle('leader', i, P.leaders);
  out.push({ kind: 'light', label: 'Light week', slot: 'L' + P.leaders });
  if (!P.anchors) return out;
  for (let i = 1; i <= P.anchors; i++) cycle('anchor', i, P.anchors);
  out.push({ kind: 'test', label: 'Training max test', slot: 'A' + P.anchors });
  return out;
}

// Where this week falls in its cycle, drawn like GZCL's stages: 5 3 1, then D for the deload that follows the leaders or
// T for the training max test that follows the anchors. Templates with their own weeks are numbered instead.
function renderWeeks531(s) {
  const wks = weeks531(s.plan), end = s.week.kind !== 'work';
  let at = s.pos;
  while (at > 0 && wks[at].kind !== 'work') at--;
  const first = at - (wks[at].step || 0), own = MAIN_TYPES_531[s.plan.blocks[wks[at].block].main].sets;
  const test = (wks.slice(at).find(x => x.kind !== 'work') || {}).kind === 'test', day = { A: '5', B: '3', C: '1' };
  const marks = [0, 1, 2].map(i => [own ? String(i + 1) : day[wks[first + i].wk], !end && at === first + i]).concat([[test && s.week.kind !== 'light' ? 'T' : 'D', end]]);
  const say = end ? s.week.label : s.week.label.split('\u00b7').pop().trim();
  return `<div class="plate-row plate-row-531" role="img" aria-label="This week: ${say}">${marks.map(([t, on]) => `<div class="plate ${on ? 'active' : ''}">${t}</div>`).join('')}</div>`;
}

// ---- Training maxes ----
function est531(weightLb, reps) {
  const w = Number(weightLb) || 0, r = Number(reps) || 0;
  return !w || !r ? 0 : r <= 1 ? w : w * r * 0.0333 + w;
}
function tm531All() {
  if (!STATE.tm531 || typeof STATE.tm531 !== 'object' || Array.isArray(STATE.tm531)) STATE.tm531 = {};
  return STATE.tm531;
}
function tm531Of(liftId) { const m = liftId && tm531All()[liftId]; return m && m.weightLb > 0 ? m : null; }
function ensureTm531(liftId) {
  const all = tm531All();
  const m = all[liftId] || (all[liftId] = { weightLb: 0, reps: 1, pct: 85, adjustments: [] });
  if (!Array.isArray(m.adjustments)) m.adjustments = [];
  return m;
}
// null until there's a best set to work from.
function tm531Lb(liftId, asOfDate) {
  const m = tm531Of(liftId);
  if (!m) return null;
  const on = asOfDate || todayStr();
  return (m.adjustments || []).reduce((t, a) => a.fromDate < on ? t + a.deltaLb : t, est531(m.weightLb, m.reps) * (Number(m.pct) || 85) / 100);
}
function round531(lb) { return roundToIncrement(lb, STATE.rounding || 2.5); }
// A new best set or % is a fresh start: the increases earned on the old one no longer apply.
function updateTm531(liftId, field, val) {
  if (tmLock531(liftId)) { render(); return; }
  const m = ensureTm531(liftId);
  if (field === 'weightLb') m.weightLb = val === '' ? 0 : Math.max(0, displayToLb(val));
  else if (field === 'reps') m.reps = Math.max(1, Math.round(Number(val) || 1));
  else m.pct = Math.min(95, Math.max(70, Math.round(Number(val) || 85)));
  m.adjustments = [];
  m.changedAt = Date.now();
  saveState(); render();
}
// The best recent set worth estimating from: 10 reps or fewer, where the formula holds up.
function bestSet531(liftId, beforeDate) {
  return liftSetHistory(liftId, null).filter(s => s.reps <= 10 && (!beforeDate || s.date < beforeDate))
    .reduce((b, s) => !b || est531(s.weightLb, s.reps) > est531(b.weightLb, b.reps) ? s : b, null);
}
function useBestSet531(liftId) {
  const b = bestSet531(liftId);
  if (!b || tmLock531(liftId)) return;
  Object.assign(ensureTm531(liftId), { weightLb: b.weightLb, reps: b.reps, adjustments: [], changedAt: Date.now() });
  saveState(); render();
}
// +5 lb upper / +10 lb lower (2.5 / 5 kg). A deadlift is filed under Back but is a lower-body lift here.
function step531Lb(liftId) {
  const l = liftById(liftId);
  const lower = liftLU(liftId) === 'lower' || (!!l && /deadlift/i.test(l.name));
  return displayToLb(STATE.units === 'kg' ? (lower ? 5 : 2.5) : (lower ? 10 : 5));
}
// Good reps at 100% that say the training max is right: 5 at 85%, 3 at 90%.
function testReps531(liftId) { const m = tm531Of(liftId); return m && m.pct > 87 ? 3 : 5; }

// ---- Where a session sits ----
function hasReps531(entry) { return countLoggedSets(entry) > 0; }
function counts531(log, entry, plan) {
  if (!logIsDeload(log)) return true;
  const wks = weeks531(plan);
  return wks[(entry.pos531 || 0) % wks.length].kind === 'light';
}
// The last session before `cycle` with this lift logged; countedOnly skips phase deloads.
function last531(workoutId, ex, cycle, countedOnly) {
  for (let c = cycle - 1; c >= 1; c--) {
    const log = STATE.logs[logKey(c, workoutId)];
    const entry = log && log.entries && log.entries[ex.id];
    if (!entry || !hasReps531(entry)) continue;
    if (countedOnly && !counts531(log, entry, plan531(entry.plan531 || ex.plan531))) continue;
    return { cycle: c, log, entry };
  }
  return null;
}
function pos531(workoutId, ex, cycle) {
  const plan = plan531(ex.plan531), len = weeks531(plan).length;
  const found = last531(workoutId, ex, cycle, true), base = freshBase(workoutId, cycle);
  // Run again as a program: sessions before this run don't count towards where you are.
  const last = found && found.cycle > base ? found : null;
  if (plan.jump && plan.jump.cycle > base && plan.jump.cycle <= cycle && (!last || plan.jump.cycle > last.cycle)) return plan.jump.pos % len;
  return last && last.entry.pos531 !== undefined ? (last.entry.pos531 + 1) % len : 0;
}
function nextCycle531(workoutId, ex) {
  const last = last531(workoutId, ex, logsForWorkout(workoutId).reduce((m, s) => Math.max(m, s.cycle), 0) + 1, false);
  return last ? last.cycle + 1 : 1;
}

// Every 5/3/1 use of a lift, in any workout.
function usesOf531(liftId) {
  return (STATE.workouts || []).flatMap(w => mains531(w).filter(ex => ex.liftId === liftId).map(ex => ({ w, ex })));
}
// The workout whose cycle is under way with this lift, or null if its training max is free to change.
// A cycle left alone for four weeks has been dropped, and no longer holds the lift.
function tmLock531(liftId) {
  const use = usesOf531(liftId).find(({ w, ex }) => {
    const c = nextCycle531(w.id, ex), last = last531(w.id, ex, c, false);
    // Swapped in partway: the sessions so far were another lift's, so this one's max is still yours to enter.
    if (last && ofKind531(last.entry, 'm').some(s => s.liftId && s.liftId !== liftId)) return false;
    return last && daysBetween(last.log.date, todayStr()) < 28 && weeks531(plan531(ex.plan531))[pos531(w.id, ex, c)].step > 0;
  });
  return use ? use.w : null;
}
// Sessions since the training max last changed in which a main set fell short of its required reps,
// newest first. Extra sets and Jokers aren't required, and a phase deload doesn't count.
function misses531(liftId) {
  const m = tm531Of(liftId);
  if (!m) return [];
  const since = (m.adjustments || []).reduce((t, a) => Math.max(t, a.at || 0), m.changedAt || 0), out = [];
  usesOf531(liftId).forEach(({ w, ex }) => logsForWorkout(w.id).forEach(({ cycle }) => {
    const log = STATE.logs[logKey(cycle, w.id)], entry = log.entries && log.entries[ex.id];
    if (!entry || !hasReps531(entry) || logIsDeload(log)) return;
    if ((entry.at531 || Date.parse(log.date)) < since) return;
    const s = session531(w, ex, cycle);
    const short = ofKind531(entry, 'm').filter((x, i) => isLogged531(x) && (x.liftId || liftId) === liftId && s.main[i] && Number(x.reps) < s.main[i].reps).pop();
    if (short) out.push({ key: logKey(cycle, w.id), date: log.date, set: short });
  }));
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
// Oldest first. The session you're looking at is solid red; ones carried from other sessions are faded.
function missMark531(misses, key) {
  const n = misses.length;
  return n ? `<span class="miss-531" role="img" aria-label="Missed required reps in ${n} session${n === 1 ? '' : 's'}">${
    misses.slice(0, 6).reverse().map(x => `<span${x.key === key ? '' : ' class="old"'}>!</span>`).join('')}</span>` : '';
}

// Everything one session asks of one lift. A past session keeps the plan it was done under.
function session531(workout, ex, cycle) {
  const log = STATE.logs[logKey(cycle, workout.id)];
  const entry = log && log.entries && log.entries[ex.id];
  const done = entry && hasReps531(entry);
  const date = (log && log.date) || todayStr();
  const plan = plan531(done && entry.plan531 && date < todayStr() ? entry.plan531 : ex.plan531);
  const wks = weeks531(plan);
  const pos = (done && entry.pos531 !== undefined ? entry.pos531 : pos531(workout.id, ex, cycle)) % wks.length;
  const planned = wks[pos];
  const deload = workoutDeloadState(cycle, workout.id).on;
  /** @type {{kind: string, label: string, slot?: string, block?: string, wk?: string, tmUp?: boolean, step?: number, pr?: boolean, held?: string}} */
  const week = deload && planned.kind !== 'light' ? { kind: 'light', label: 'Light week', slot: planned.slot, held: planned.label } : planned;
  const tm = tm531Lb(ex.liftId, date);
  const at = (pct, lb) => lb === null ? null : round531(lb * pct / 100);
  const s = { plan, pos, count: wks.length, week, date, tm, liftId: ex.liftId, main: [], extra: null, jokers: false, block: null };
  if (week.kind === 'light') {
    s.main = LIGHT_531[plan.light].sets.map(x => ({ pct: x.pct, reps: x.reps, show: x.show || String(x.reps), lb: at(x.pct, tm) }));
    return s;
  }
  if (week.kind === 'test') {
    const need = testReps531(ex.liftId);
    s.main = [70, 80, 90, 100].map(pct => ({ pct, reps: pct === 100 ? need : 5, show: pct === 100 ? '3–5' : '5', lb: at(pct, tm) }));
    return s;
  }
  const block = plan.blocks[week.block], M = MAIN_TYPES_531[block.main], sets = mainSets531(block.main, week.wk, week.pr);
  s.block = block;
  s.main = sets.map(x => Object.assign({ lb: at(x.pct, tm) }, x));
  const E = EXTRAS_531[block.extra.key], x = block.extra;
  s.jokers = block.jokers && (M.jokers ? M.jokers.includes(week.wk) : week.pr) && !E.heavy && !M.hard;
  if (x.key === 'none' || (E.weeks && !E.weeks[week.wk].length)) return s;
  const liftId = x.liftId && x.liftId !== ex.liftId && tm531Of(x.liftId) ? x.liftId : null;
  const xTm = liftId ? tm531Lb(liftId, date) : tm;
  let rows;
  if (E.weeks) rows = setList531(E.weeks[week.wk]).map(r => Object.assign({ lb: at(r.pct, xTm) }, r));
  else if (x.key === 'pyramid') {
    rows = [1, 0].map((i, n) => ({ pct: sets[i].pct, reps: sets[i].reps, show: sets[i].reps + (week.pr && n === 1 ? '+' : ''), plus: week.pr && n === 1, lb: at(sets[i].pct, xTm) }));
  } else {
    const pct = x.load === 'first' ? sets[0].pct : x.load === 'second' ? sets[1].pct : Number(x.pct) || 50;
    const show = x.key === 'widow' ? `${Math.max(1, x.reps - 5)}–${x.reps}` : String(x.reps);
    rows = Array.from({ length: Math.max(1, x.sets2 && week.slot[1] > '1' ? x.sets2 : x.sets) }, () => ({ pct, reps: x.key === 'widow' ? Math.max(1, x.reps - 5) : x.reps, show, lb: at(pct, xTm) }));
  }
  s.extra = { key: x.key, label: (E.names && E.names[week.wk]) || E.label, liftId, total: E.total || null, rows, same: rows.every(r => r.pct === rows[0].pct && r.reps === rows[0].reps) };
  return s;
}
const ofKind531 = (entry, k) => ((entry && entry.sets) || []).filter(x => x.k === k);
function repSum531(sets) { return sets.reduce((n, x) => n + (Number(x.reps) || 0), 0); }
function isLogged531(x) { return x.reps !== '' && x.reps !== undefined; }
// Logged sets against what the day asks for. Jokers and added sets are a bonus, never owed.
function progress531(entry, s) {
  const m = ofKind531(entry, 'm').filter(isLogged531).length, x = ofKind531(entry, 'x').filter(isLogged531);
  let owed = s.extra ? s.extra.rows.length : 0;
  if (s.extra && s.extra.total) owed = repSum531(x) >= s.extra.total ? x.length : Math.max(owed, x.length + 1);
  const total = s.main.length + owed, done = Math.min(m, s.main.length) + Math.min(x.length, owed);
  return { done, total, complete: done >= total };
}
// Rebuilds the rows to match the day, keeping everything logged.
function syncRows531(entry, s) {
  const fit = (k, n) => {
    const rows = ofKind531(entry, k);
    while (rows.length > n && !isLogged531(rows[rows.length - 1])) rows.pop();
    while (rows.length < n) rows.push({ k, weight: '', reps: '' });
    return rows;
  };
  const x = fit('x', s.extra ? s.extra.rows.length + (entry.xMore || 0) : 0);
  x.forEach(r => { if (isLogged531(r)) return; if (s.extra && s.extra.liftId) r.liftId = s.extra.liftId; else delete r.liftId; });
  entry.sets = fit('m', s.main.length).concat(ofKind531(entry, 'j'), x);
}
// A set taken for as many reps as you have: the PR set, a Pyramid's last set, or the test at 100%.
function isMax531(s, t) { return !!t && (!!t.plus || (s.week.kind === 'test' && t.pct === 100)); }
// What a row shows before you type: {lb, show, reps}.
function rowTarget531(entry, s, idx) {
  const row = entry.sets[idx], n = entry.sets.slice(0, idx).filter(x => x.k === row.k).length;
  if (row.k === 'm') return s.main[n] || null;
  if (row.k === 'j') {
    // A Joker is 5-10% over the heaviest set before it, and always at least one plate jump.
    // Over the heaviest so far, not just the last: Spinal Tap ends on a lighter wave.
    const from = Math.max(0, ...entry.sets.slice(0, idx).filter(x => x.k !== 'x' && x.weight !== '').map(x => Number(x.weight) || 0)) || Math.max(0, ...s.main.map(m => m.lb || 0));
    if (!from) return { lb: null, show: '1–3', reps: 1 };
    return { lb: Math.max(round531(from * 1.05), from + (STATE.rounding || 2.5)), show: '1–3', reps: 1 };
  }
  if (!s.extra) return null;
  return s.extra.rows[Math.min(n, s.extra.rows.length - 1)];
}

// ---- Training max: what a finished session offers ----
// After a cycle's last week or a test week. Never applied for you, and the amount is yours to change.
// backLb: three cycles' worth of raises, offered when required reps were missed. Forever's answer to a
// stalled lift is to back up three cycles, but it never defines a stall, so any flag offers it.
// null = nothing to say; otherwise {deltaLb, note, backLb?}, where no deltaLb means there's nothing to change.
function lowerTm531(liftId, set, tm) {
  const pct = (Number(tm531Of(liftId).pct) || 85) / 100, r = Number(set.reps);
  return Math.min(round531(r ? est531(Number(set.weight) || tm, r) * pct : tm * 0.9), round531(tm) - (STATE.rounding || 2.5));
}
function suggest531(workout, ex, cycle) {
  const log = STATE.logs[logKey(cycle, workout.id)], entry = log && log.entries[ex.id];
  if (!entry || entry.pos531 === undefined || !ex.liftId) return null;
  const plan = plan531(entry.plan531 || ex.plan531);
  if (!counts531(log, entry, plan)) return null;
  const s = session531(workout, ex, cycle), tm = s.tm;
  const m = ofKind531(entry, 'm');
  if (tm === null || m.length < s.main.length || !m.every(isLogged531)) return null;
  if (s.week.kind === 'test') {
    const top = m[m.length - 1], r = Number(top.reps), need = testReps531(ex.liftId);
    if (r >= need) return { note: `${r} good reps at 100%. Your training max is right, so carry on.` };
    return { deltaLb: lowerTm531(ex.liftId, top, tm) - tm, note: `${r} of ${need} reps at 100%. That training max is too heavy.` };
  }
  if (!s.week.tmUp) return null;
  // The lift's training max is shared: a second workout finishing the same cycle doesn't change it twice.
  const near = (tm531Of(ex.liftId).adjustments || []).find(a => a.id !== entry.tmAdjId && Math.abs(daysBetween(a.fromDate, log.date)) < 10);
  if (near) return { note: 'Already changed for this cycle from another workout.' };
  const miss = misses531(ex.liftId);
  if (miss.length) return { backLb: -3 * step531Lb(ex.liftId), deltaLb: lowerTm531(ex.liftId, miss[0].set, tm) - tm, note: `Cycle done, with required reps missed in ${miss.length} session${miss.length === 1 ? '' : 's'}. Lower the training max?` };
  if (s.block && s.block.hold) return { note: 'Cycle done. This part of the program keeps the same training max.' };
  return { deltaLb: step531Lb(ex.liftId) * (s.block && MAIN_TYPES_531[s.block.main].half ? 0.5 : 1), note: 'Cycle done. Change the training max for next time?' };
}
function applyTm531(workoutId, exId, cycle, typed) {
  const w = getWorkout(workoutId), ex = getRpExercise(w, exId), sg = suggest531(w, ex, cycle);
  const log = STATE.logs[logKey(cycle, workoutId)], entry = log && log.entries[exId];
  if (!sg || !sg.deltaLb || !entry || entry.tmAdjId) return;
  const deltaLb = typed === undefined ? sg.deltaLb : displayToLb(typed);
  if (!deltaLb) { showToast('Enter how much to change it by, or tap HOLD'); return; }
  if (tm531Lb(ex.liftId, log.date) + deltaLb <= 0) { showToast('That would take the training max below zero'); return; }
  const adj = { id: uid(), fromDate: log.date, deltaLb, at: Date.now() };
  ensureTm531(ex.liftId).adjustments.push(adj);
  entry.tmAdjId = adj.id; entry.tmDeltaLb = adj.deltaLb; delete entry.tmSkip;
  saveState(); render();
}
function undoTm531(workoutId, exId, cycle) {
  const ex = getRpExercise(getWorkout(workoutId), exId), entry = STATE.logs[logKey(cycle, workoutId)].entries[exId];
  const m = ensureTm531(ex.liftId);
  m.adjustments = m.adjustments.filter(a => a.id !== entry.tmAdjId);
  delete entry.tmAdjId; delete entry.tmDeltaLb;
  saveState(); render();
}
function skipTm531(workoutId, exId, cycle, on) {
  const entry = STATE.logs[logKey(cycle, workoutId)].entries[exId];
  if (on) entry.tmSkip = true; else delete entry.tmSkip;
  saveState(); render();
}
function renderTmBox531(workout, ex, cycle, earlier) {
  const log = STATE.logs[logKey(cycle, workout.id)], entry = log && log.entries[ex.id];
  const sg = suggest531(workout, ex, cycle);
  if (!entry || !sg) return '';
  const args = `'${workout.id}','${ex.id}',${cycle}`;
  const signed = lb => `${lb >= 0 ? '+' : '−'}${fmt(Math.abs(Number(lbToDisplay(lb))), 1)} ${weightUnitLabel()}`;
  if (entry.tmAdjId) {
    return earlier ? '' : `<div class="suggestion-box applied">
      <div><div class="sugtext">Training max, from next workout</div><div class="sugval">${signed(entry.tmDeltaLb)}</div></div>
      <button class="btn btn-sm" onclick="undoTm531(${args})">UNDO</button></div>`;
  }
  if (!sg.deltaLb) return earlier ? '' : `<div class="note-531">${sg.note}</div>`;
  if (entry.tmSkip) return earlier ? '' : `<div class="note-531">Training max held. <button class="btn btn-ghost btn-sm" onclick="skipTm531(${args},false)">CHANGE</button></div>`;
  const id = `tm531_${workout.id}_${ex.id}`;
  return `<div class="suggestion-box tm-box-531">
      <div class="sugtext">${earlier ? 'From last time: ' : ''}${sg.note}</div>
      <div class="tm-box-531-row">
        <input type="number" step="0.5" id="${id}" aria-label="Training max change, ${weightUnitLabel()}" value="${fmt(Number(lbToDisplay(sg.deltaLb)), 1)}"> <span>${weightUnitLabel()}</span>
        <button class="btn btn-good btn-sm" onclick="applyTm531(${args}, inputVal('${id}'))">APPLY</button>
        <button class="btn btn-ghost btn-sm" onclick="skipTm531(${args},true)">HOLD</button>
      </div>${sg.backLb ? `
      <button class="btn btn-sm tm-back-531" onclick="applyTm531(${args}, ${Number(lbToDisplay(sg.backLb))})">BACK UP 3 CYCLES (${signed(sg.backLb)})</button>` : ''}</div>`;
}

// ---- Logging a main lift ----
function write531(workoutId, exId, idx, field, value) {
  const cycle = trainCycle(), w = getWorkout(workoutId), ex = getRpExercise(w, exId), log = getRpLog(cycle, workoutId);
  const entry = log.entries[exId], row = entry && entry.sets[idx];
  if (!row) return false;
  const s = session531(w, ex, cycle), t = rowTarget531(entry, s, idx);
  stampDeloadOnLog(log, workoutId);
  if (field === 'weight') { row.weight = value === '' ? '' : displayToLb(value); return false; }
  const wasBlank = !isLogged531(row);
  row.reps = sanitizeReps(value);
  if (wasBlank && isLogged531(row)) stampClock531(log);
  if (!isLogged531(row)) return false;
  // Logging reps saves the weight the box was showing.
  if (row.weight === '' && t && t.lb !== null) row.weight = t.lb;
  entry.pos531 = s.pos;
  if (!entry.at531) entry.at531 = Date.now();
  entry.plan531 = JSON.parse(JSON.stringify(s.plan));
  return wasBlank;
}
function afterSet531(workoutId, exId, idx, filled) {
  saveState();
  const w = getWorkout(workoutId), log = getRpLog(trainCycle(), workoutId), entry = log.entries[exId];
  if (filled && restTimerSettings().autoStart && !pairNext531(w, trainCycle(), log, exId, entry.sets[idx], entry) && supersetRoundComplete(w, getRpLog(trainCycle(), workoutId), exId, idx)) startRestTimer();
  render();
}
function update531Set(workoutId, exId, idx, field, value) { afterSet531(workoutId, exId, idx, write531(workoutId, exId, idx, field, value)); }
// Tap the circle to log a set exactly as written.
function hit531Set(workoutId, exId, idx, reps) { update531Set(workoutId, exId, idx, 'reps', reps); }
function add531Joker(workoutId, exId) {
  const entry = getRpLog(trainCycle(), workoutId).entries[exId];
  if (!entry || ofKind531(entry, 'j').length >= MAX_531_JOKERS) return;
  const at = entry.sets.filter(x => x.k !== 'x').length;
  entry.sets.splice(at, 0, { k: 'j', weight: '', reps: '' });
  saveState(); render();
}
function remove531Joker(workoutId, exId) {
  const entry = getRpLog(trainCycle(), workoutId).entries[exId];
  const i = entry ? entry.sets.map(x => x.k).lastIndexOf('j') : -1;
  if (i < 0) return;
  entry.sets.splice(i, 1);
  saveState(); render();
}
function add531Extra(workoutId, exId, by) {
  const entry = getRpLog(trainCycle(), workoutId).entries[exId];
  if (!entry) return;
  entry.xMore = Math.max(0, (entry.xMore || 0) + by);
  saveState(); render();
}
// What beats your best: the reps at today's weight that top your best estimated max.
// The estimate skips sets over 10 reps, so once there's a real count at this weight, that speaks instead.
function prLine531(s, log) {
  const t = s.main.find(x => x.plus);
  if (!t || t.lb === null || !t.lb) return '';
  const best = bestSet531(s.liftId, s.date), cap = s.block.cap;
  const capTxt = cap ? ` Stop at ${cap}.` : ' Leave 1–2 reps in the tank.';
  if (!best || lastAmrapAt(s.liftId, t.lb, log)) return `<div class="note-531">PR set: as many good reps as you have.${capTxt}</div>`;
  let r = t.reps;
  while (r < 30 && est531(t.lb, r) <= est531(best.weightLb, best.reps)) r++;
  const beat = cap && r > cap ? `your best is ${fmtWeight(best.weightLb)} × ${best.reps}` : `${r} reps beats your best (${fmtWeight(best.weightLb)} × ${best.reps})`;
  return `<div class="note-531">PR set: ${beat}.${capTxt}</div>`;
}
function renderSetRow531(workout, ex, entry, s, idx) {
  const row = entry.sets[idx], t = rowTarget531(entry, s, idx) || { lb: null, show: '', reps: 1 };
  const n = entry.sets.slice(0, idx + 1).filter(x => x.k === row.k).length;
  const logged = isLogged531(row);
  const wt = row.weight !== '' && row.weight !== undefined ? row.weight : t.lb;
  const call = `'${workout.id}','${ex.id}',${idx}`;
  const ok = logged && Number(row.reps) >= t.reps;
  const name = row.k === 'j' ? 'Joker ' + n : (row.k === 'x' ? 'extra set ' : 'set ') + n;
  const mark = logged ? `<div class="hit-mark ${ok ? 'hit' : 'miss'}">${ok ? '&#10003;' : '&#10007;'}</div>`
    : t.plus || row.k === 'j' ? '<div class="hit-mark">&middot;</div>'
    : `<button class="hit-mark" aria-label="Log ${name} as written" onclick="hit531Set(${call},${t.reps})">&middot;</button>`;
  const last = row.k !== 'j' && isMax531(s, t) ? lastAmrapAt(row.liftId || ex.liftId, wt, STATE.logs[logKey(trainCycle(), workout.id)] || {}) : null;
  return `<div class="set-row">
    <div class="setnum">${row.k === 'j' ? 'J' + n : n}</div>
    <input type="number" inputmode="decimal" step="0.5" placeholder="wt" aria-label="Weight, ${name}" ${/* Off the training max, so fixed. Jokers go by feel. */ row.k !== 'j' && t.lb !== null ? 'readonly' : ''} value="${wt === null || wt === undefined || wt === '' ? '' : fmt(lbToDisplay(wt), 1)}" onchange="update531Set(${call},'weight',this.value)">
    <input type="number" inputmode="numeric" min="0" step="1" placeholder="${t.show}" aria-label="Reps, ${name}" value="${logged ? row.reps : ''}"
      ${t.plus ? 'style="border-color:var(--accent);"' : ''} onchange="update531Set(${call},'reps',this.value)">
    ${mark}${last ? lastRepsMark(last.reps) : ''}</div>${lastAmrapLine(last, wt)}`;
}
// Warm-up weights, to read and not to log: nothing here counts as a set. Closed until you tap it.
const WARMUP_531 = [[40, 5], [50, 5], [60, 3]];
function toggleWarm531(key) { if (!VIEW.warm531.delete(key)) VIEW.warm531.add(key); render(); }
function renderWarm531(workout, ex, cycle, s) {
  if (!s.tm || !s.main.length || s.main[0].pct <= 60) return '';   // the easy light week IS these weights
  const key = logKey(cycle, workout.id) + ':' + ex.id, open = VIEW.warm531.has(key);
  return `<div class="warm-531">
      <button class="warm-531-head" aria-expanded="${open}" onclick="toggleWarm531('${key}')">WARM-UP <span>40 / 50 / 60%</span><b>${open ? '&#9650;' : '&#9660;'}</b></button>
      ${open ? `<div class="warm-531-rows">${WARMUP_531.map(([pct, reps]) => `<div><span>${pct}%</span><b>${fmt(Number(lbToDisplay(round531(s.tm * pct / 100))), 1)} ${weightUnitLabel()}</b><span>&times; ${reps}</span></div>`).join('')}</div>` : ''}
    </div>`;
}
function muscleTag531(ex) {
  return ex.muscle ? ` <span style="background:${muscleColor(ex.muscle)}; color:#1a1a1a; padding:1px 7px; border-radius:10px; font-size:10px; font-weight:700; margin-left:4px;">${escapeHtml(ex.muscle)}</span>` : '';
}
function render531Block(workout, cycle, log, ex) {
  const subbed = exSubIntercept(workout, cycle, log, ex.id);
  if (subbed !== null) return subbed;
  const entry = log.entries[ex.id] || (log.entries[ex.id] = { sets: [] });
  const s = session531(workout, ex, cycle);
  syncRows531(entry, s);
  const p = progress531(entry, s);
  // exBlockHead counts logged sets, so it's handed this block's own tally (Jokers aren't owed).
  const tally = { sets: Array.from({ length: p.done }, () => ({ reps: 1 })) };
  const mColor = muscleColor(ex.muscle), deload = workoutDeloadState(cycle, workout.id).on;
  const unit = weightUnitLabel(), rows = entry.sets.map((_, i) => i);
  const pairs = is531Workout(workout) && between531(workout, cycle) ? pairPlan531(workout, cycle, log) : null;
  const html = k => { const list = rows.filter(i => entry.sets[i].k === k).map(i => renderSetRow531(workout, ex, entry, s, i)); return pairs && k !== 'j' ? renderGaps531(workout, log, pairs, ex.id, k, list) : list.join(''); };
  const mainDone = ofKind531(entry, 'm').every(isLogged531), jokers = ofKind531(entry, 'j');
  const prev = last531(workout.id, ex, cycle, true);
  const ids = `'${workout.id}','${ex.id}'`;
  const misses = ex.liftId ? misses531(ex.liftId) : [], missed = misses.length;
  const x = s.extra;
  const xReps = repSum531(ofKind531(entry, 'x'));
  const xHead = !x ? '' : x.total ? `${xReps} of ${x.total} reps` : x.same ? `${x.rows.length} × ${x.rows[0].show}` : x.key === 'pyramid' ? 'back down' : x.rows.map(r => r.pct).join(' / ') + '%';
  return `
    <div class="tier-block block-531${exBlockClass(workout.id, ex.id, tally, p.total)}" ${mColor ? `style="border-left: 4px solid ${mColor};"` : ''}>
      <div class="tier-head done-keep" ${mColor ? `style="background:${hexToRgba(mColor, 0.14)};"` : ''}>
        ${exBlockHead(workout.id, ex.id, `<div>
          <div class="tname">${escapeHtml(ex.name || 'No lift picked')} ${missMark531(misses, logKey(cycle, workout.id))}</div>
          <div class="tmove">5/3/1${muscleTag531(ex)}</div></div>
          ${renderWeeks531(s)}`, tally, p.total)}
      </div>
      ${exBlockCollapsed(workout.id, ex.id) ? '' : `
      <div class="tier-body">
        ${ex.liftId ? renderCuesRow('lift:' + ex.liftId) : ''}
        <div class="target-line"><span class="tv">${s.week.label}</span>${deload ? ' <span class="deload-flag">DELOAD</span>' : ` &middot; week ${s.pos + 1} of ${s.count}`}${
          s.tm !== null ? ` &middot; training max <span class="tv">${fmtWeight(s.tm)} ${unit}</span>${prev ? weightMark(s.tm, tm531Lb(ex.liftId, prev.log.date)) : ''}` : ''}</div>
        ${s.week.held ? `<div class="note-531">${s.week.held} waits until after the deload.</div>` : ''}
        ${s.week.kind === 'test' ? `<div class="note-531">Aim for ${testReps531(ex.liftId)} good reps at 100%. Fewer means the training max is too heavy.</div>` : ''}
        ${missed && !(suggest531(workout, ex, cycle) || {}).deltaLb ? `<div class="note-531 miss-note-531">Required reps missed in ${missed} session${missed === 1 ? '' : 's'}. You can lower the training max once this cycle is done.</div>` : ''}
        ${prev && !hasReps531(entry) ? renderTmBox531(workout, ex, prev.cycle, true) : ''}
        ${s.tm === null ? (ex.liftId ? renderTmEditor531(ex.liftId) : `<div class="note-531">Pick a lift for this in Builder.</div>`) : ''}
        ${prLine531(s, log)}
        ${pairs ? renderWarmRows531(workout, log, pairs, ex.id, s) : renderWarm531(workout, ex, cycle, s)}
        <div class="sets-531">MAIN SETS <span>${[...new Set(s.main.map(t => t.pct))].join(' / ')}%</span></div>
        ${html('m')}
        ${html('j')}
        ${s.jokers && mainDone ? `<div class="btns-531">
          ${jokers.length < MAX_531_JOKERS ? `<button class="btn btn-ghost btn-sm" onclick="add531Joker(${ids})">+ JOKER</button>` : ''}
          ${jokers.length ? `<button class="btn btn-ghost btn-sm" onclick="remove531Joker(${ids})">&minus; JOKER</button>` : ''}
          ${jokers.length ? '' : '<span>Bar moving fast? 5–10% more, 1–3 reps.</span>'}</div>` : ''}
        ${x ? `<div class="sets-531">${x.label.toUpperCase()} <span>${xHead}${x.liftId ? ' &middot; ' + escapeHtml(liftName(x.liftId)) : ''}</span></div>
          ${html('x')}
          <div class="btns-531">
            <button class="btn btn-ghost btn-sm" onclick="add531Extra(${ids},1)">+ SET</button>
            ${entry.xMore ? `<button class="btn btn-ghost btn-sm" onclick="add531Extra(${ids},-1)">&minus; SET</button>` : ''}</div>` : ''}
        ${renderSetExtrasFooter(workout.id, ex.id, entry, {})}
        ${hasReps531(entry) ? renderTmBox531(workout, ex, cycle, false) : ''}
      </div>`}
    </div>`;
}

// ---- Lead-ins: jumps and throws before lifting, if you want them ----
// Not a warm-up and not an accessory: a few explosive reps between the two. workout.leadIns is
// [{key, sets, reps}], empty to start. Each logs under 'lead_<key>', so none of it reaches volume, PRs
// or the exercise limit. Amounts are Forever's, where it gives one.
const LEADINS_531 = {
  box: { label: 'Box jump', group: 'Jumps', sets: 3, reps: 5, hint: 'Box about 80–90% of your best. Land soft, step down.' },
  long: { label: 'Standing long jump', group: 'Jumps', sets: 5, reps: 3, hint: 'Stick each landing.' },
  overhead: { label: 'Overhead throw', group: 'Medicine ball throws', sets: 3, reps: 5, hint: 'Ball overhead, throw forward with your whole body.' },
  backward: { label: 'Backward throw', group: 'Medicine ball throws', sets: 3, reps: 5, hint: 'Ball between your legs, throw it back over your head.' },
  chest: { label: 'Chest pass', group: 'Medicine ball throws', sets: 3, reps: 5, hint: 'Jump into it; your feet leave the ground.' },
  hurdle: { label: 'Standing hurdle jump', group: 'Advanced jumps', sets: 3, reps: 3, hint: 'Harder landing than a box jump.' },
  triple: { label: 'Standing triple jump', group: 'Advanced jumps', sets: 3, reps: 3, hint: 'Quick off the ground; stick the last one.' },
  boundbox: { label: 'Bounding box jump', group: 'Advanced jumps', sets: 3, reps: 3, hint: 'Hard on ankles and knees. 15 landings at most.' },
  boundhurdle: { label: 'Bounding hurdle jump', group: 'Advanced jumps', sets: 3, reps: 3, hint: 'The hardest one. Most people never need it.' },
};
function leadIns531(w) { return ((w && w.leadIns) || []).filter(x => x && LEADINS_531[x.key]); }
function leadKey531(x) { return 'lead_' + x.key; }
function add531LeadIn(workoutId, key) {
  const w = getWorkout(workoutId), d = LEADINS_531[key];
  if (!w || !d || leadIns531(w).some(x => x.key === key)) return;
  w.leadIns = leadIns531(w).concat({ key, sets: d.sets, reps: d.reps });
  saveState(); render();
}
function remove531LeadIn(workoutId, key) {
  const w = getWorkout(workoutId);
  w.leadIns = leadIns531(w).filter(x => x.key !== key);
  saveState(); render();
}
function update531LeadIn(workoutId, key, field, val) {
  const x = leadIns531(getWorkout(workoutId)).find(l => l.key === key);
  if (x) x[field] = Math.min(field === 'sets' ? 8 : 10, Math.max(1, Math.round(Number(val) || 1)));
  saveState(); render();
}
function renderLeadInEditor531(w) {
  const on = leadIns531(w), total = on.reduce((n, x) => n + x.sets * x.reps, 0);
  const groups = [...new Set(Object.values(LEADINS_531).map(d => d.group))];
  return `<div class="panel">
      <div class="sets-531" style="margin-top:0;">JUMPS / THROWS <span>optional, before you lift</span></div>
      ${on.map(x => { const d = LEADINS_531[x.key], num = (f, name) => `<input type="number" inputmode="numeric" min="1" step="1" aria-label="${name}, ${d.label}" value="${x[f]}" onchange="update531LeadIn('${w.id}','${x.key}','${f}',this.value)">`;
        return `<div class="lead-edit-531"><b>${d.label}</b>${num('sets', 'Sets')}<span>&times;</span>${num('reps', 'Reps')}
          <button class="btn btn-ghost btn-sm" aria-label="Remove ${d.label}" onclick="remove531LeadIn('${w.id}','${x.key}')">&#10005;</button></div>`; }).join('')}
      <select aria-label="Add a jump or throw" onchange="add531LeadIn('${w.id}',this.value)">
        <option value="">${on.length ? '+ Add another' : 'None'}</option>
        ${groups.map(g => { const left = Object.keys(LEADINS_531).filter(k => LEADINS_531[k].group === g && !on.some(x => x.key === k));
          return left.length ? `<optgroup label="${g}">${left.map(k => `<option value="${k}">${LEADINS_531[k].label}</option>`).join('')}</optgroup>` : ''; }).join('')}
      </select>
      ${on.length ? `<div class="note-531" style="margin:8px 0 0;">${total} reps a workout. Aim for 10–20 in all.</div>` : ''}
    </div>`;
}
// One circle per set: tap to log it, tap again to take it back.
function toggleLeadSet531(workoutId, key, idx) {
  const log = getRpLog(trainCycle(), workoutId), x = leadIns531(getWorkout(workoutId)).find(l => l.key === key);
  if (!x) return;
  stampDeloadOnLog(log, workoutId);
  const entry = log.entries[leadKey531(x)] || (log.entries[leadKey531(x)] = { sets: [] });
  while (entry.sets.length <= idx) entry.sets.push({ weight: '', reps: '' });
  entry.sets[idx].reps = isLogged531(entry.sets[idx]) ? '' : x.reps;
  saveState(); render();
}
function renderLeadInBlock531(workout, log) {
  const on = leadIns531(workout);
  if (!on.length) return '';
  const setsOf = x => ((log.entries[leadKey531(x)] || {}).sets || []);
  const tally = { sets: on.flatMap(x => setsOf(x).filter(isLogged531)) }, owed = on.reduce((n, x) => n + x.sets, 0);
  return `<div class="tier-block block-531${exBlockClass(workout.id, 'lead', tally, owed)}">
      <div class="tier-head done-keep">
        ${exBlockHead(workout.id, 'lead', `<div><div class="tname">JUMPS / THROWS</div>
          <div class="tmove">After your general warm-up, before you lift</div></div>`, tally, owed, { sub: true })}
      </div>
      ${exBlockCollapsed(workout.id, 'lead') ? '' : `<div class="tier-body">
        ${on.map(x => { const d = LEADINS_531[x.key], sets = setsOf(x);
          return `<div class="lead-531"><div><b>${d.label}</b> &middot; ${x.sets} &times; ${x.reps}<div class="note-531">${d.hint}</div></div>
            <div class="set-row lead-531-sets">${Array.from({ length: Math.max(x.sets, sets.length) }, (_, i) => { const done = !!sets[i] && isLogged531(sets[i]);
              return `<button class="hit-mark ${done ? 'hit' : ''}" aria-pressed="${done}" aria-label="${d.label}, set ${i + 1}" onclick="toggleLeadSet531('${workout.id}','${x.key}',${i})">${done ? '&#10003;' : i + 1}</button>`; }).join('')}</div></div>`; }).join('')}
        <div class="note-531">Fast and explosive, with full rest between sets.</div>
      </div>`}
    </div>`;
}

// ---- Accessories: a rep total per category, split however you like ----
function assistKey531(cat) { return 'assist_' + cat; }
// Leader 1's accessories have no slot and Leaders 2-3 use them; Anchor 1's are its own, and Anchor 2 uses those.
// A block can put them between the main sets instead: see app-531-pairs.js.
// w.assistOwn names the cycles with their own list, whose movements carry slot. New workouts start with A1 in it.
// One made before anchors were separate has no A1 there, so its anchor keeps using Leader 1's until changed.
// slot 'off' is a list that was dropped after being logged, kept so its history still has names.
function assistSrc531(w, slot) {
  const own = (w && w.assistOwn) || [];
  return own.includes(slot) ? slot : slot === 'A2' && own.includes('A1') ? 'A1' : 'L1';
}
function assistOf531(w, cat, slot) {
  const src = assistSrc531(w, slot || 'L1');
  return ((w && w.exercises) || []).filter(e => e.assist === cat && (e.slot || 'L1') === src);
}
function assistSlot531(w, cycle) { const ex = mains531(w)[0]; return (ex && session531(w, ex, cycle).week.slot) || 'L1'; }
// The movements to show for one session. What was logged stays, even if that cycle's list changed since.
function assistAt531(w, cat, cycle) {
  const list = assistOf531(w, cat, assistSlot531(w, cycle)), log = STATE.logs[logKey(cycle, w.id)];
  const other = log ? w.exercises.filter(e => e.assist === cat && !list.includes(e) && entryOrSubHasReps(log, e.id)) : [];
  if (!other.length) return list;
  return other.concat(list.filter(e => entryOrSubHasReps(log, e.id) || (log.date >= todayStr() && !other.some(o => o.name === e.name))));
}
// The hardest main lift of the day sets the total: 25-50 on a heavy block or light week, else 50-100.
// BBB drops single-leg/core to 0-50, and Boring But Strong drops all three (EXTRAS_531[key].optional).
function assistTarget531(w, cat, cycle) {
  const ss = mains531(w).map(ex => session531(w, ex, cycle));
  return assistRange531(w, cat, assistSlot531(w, cycle), ss.map(s => s.week.kind === 'work' ? assistDay531(s.block, s.week.block) : null), workoutDeloadState(cycle, w.id).on);
}
function assistTotalKey531(slot, cat) { return slot === 'L1' ? cat : slot + ':' + cat; }
// What a lift's block leaves room for: { easy: 25-50, optional: [buckets that drop to 0-50], note }.
function assistDay531(b, blockName) {
  const E = EXTRAS_531[b.extra.key];
  return { easy: !!MAIN_TYPES_531[b.main].light || (!!E.heavy && !(E.anchorFull && blockName === 'anchor')), optional: E.optional || [], note: E.coreNote };
}
// days: assistDay531 for each main lift that day, null on a light or test week.
function assistRange531(w, cat, slot, days, deload) {
  const set = (w.assistTargets || {})[assistTotalKey531(assistSrc531(w, slot), cat)], own = Number(set);
  // A full program can set a range. A light week still drops to its usual one.
  if (Array.isArray(set) && !deload && !days.includes(null)) return { lo: set[0], hi: set[1], auto: true };
  if (own > 0) return { lo: own, hi: own, auto: false };
  const easy = deload || days.some(d => d === null || d.easy);
  const optional = days.some(d => d !== null && d.optional.includes(cat));
  return optional ? { lo: 0, hi: 50, auto: true } : easy ? { lo: 25, hi: 50, auto: true } : { lo: 50, hi: 100, auto: true };
}
function assistReps531(w, log, cat) {
  return ((w && w.exercises) || []).filter(e => e.assist === cat).reduce((n, ex) => {
    const entry = log && log.entries && log.entries[ex.id], sub = exSubOf(log, ex.id);
    const add = (sets, hold) => hold ? sets.filter(isLogged531).length * HOLD_REPS_531 : repSum531(sets);
    return n + add((entry && entry.sets) || [], ex.setType === 'hold') + (sub ? add(sub.sets || [], sub.hold) : 0);
  }, 0);
}
function addAssistSet531(workoutId, exId, same) {
  const entry = getRpLog(trainCycle(), workoutId).entries[exId];
  if (!entry) return;
  const last = entry.sets.filter(isLogged531).pop() || entry.sets[entry.sets.length - 1] || {};
  const blank = entry.sets.find(x => !isLogged531(x));
  const row = blank || { weight: '', reps: '', rir: '' };
  if (!blank) entry.sets.push(row);
  row.weight = last.weight === undefined ? '' : last.weight;
  saveState();
  if (same) updateAssist531(workoutId, exId, entry.sets.indexOf(row), 'reps', last.reps);
  else render();
}
function removeAssistSet531(workoutId, exId) {
  const entry = getRpLog(trainCycle(), workoutId).entries[exId];
  if (!entry || entry.sets.length < 2) return;
  entry.sets.pop();
  saveState(); render();
}
function asSub531(ex) { return { liftId: ex.liftId, name: ex.name || 'this', resType: ex.resType || 'weight', hold: ex.setType === 'hold' }; }
function updateAssist531(workoutId, exId, idx, field, value) {
  const log = getRpLog(trainCycle(), workoutId), entry = log.entries[exId], ex = getRpExercise(getWorkout(workoutId), exId);
  const row = entry && entry.sets[idx];
  // The box shows last time's load; logging reps saves it.
  if (row && field === 'reps' && value !== '' && (row.weight === '' || row.weight === undefined)) row.weight = subLastLoad(asSub531(ex), log, idx);
  updateRpSet(workoutId, exId, idx, field, value);
}
function renderAssistMove531(workout, cycle, log, ex) {
  const subbed = exSubIntercept(workout, cycle, log, ex.id);
  if (subbed !== null) return subbed;
  if (ex.setType === 'timed') return renderTimedMove(workout, cycle, log, ex);
  const entry = log.entries[ex.id] || (log.entries[ex.id] = { sets: [{ weight: '', reps: '', rir: '' }], applied: false }), want = assistSets531(workout, ex, cycle);
  if (!hasReps531(entry)) while (entry.sets.length < want) entry.sets.push({ weight: '', reps: '', rir: '' });
  const sub = asSub531(ex), res = sub.resType, hold = sub.hold, ids = `'${workout.id}','${ex.id}'`;
  const running = HOLD_TIMER && !HOLD_TIMER.sub && HOLD_TIMER.workoutId === workout.id && HOLD_TIMER.entryKey === ex.id ? HOLD_TIMER.idx : -1;
  const last = ex.liftId ? lastSameLoad(workout.id, ex.id, log, entry.sets.map((r, i) => r.weight !== '' && r.weight !== undefined ? r.weight : subLastLoad(sub, log, i)), res) : null;
  const rows = entry.sets.map((r, i) => {
    const own = r.weight !== '' && r.weight !== undefined ? r.weight : '', wt = own !== '' ? own : subLastLoad(sub, log, i);
    const on = `updateAssist531(${ids},${i},'weight',this.value)`;
    const ghost = own === '' && wt !== '' ? 'style="opacity:.65;"' : '';
    const wInput = res === 'band' ? renderBandSelect(on, own)
      : res === 'bodyweight' ? `<input type="text" placeholder="+/- wt" aria-label="Added weight, set ${i + 1}" value="${escapeHtml(String(own))}" onchange="${on}">`
      : `<input type="number" inputmode="decimal" step="0.5" placeholder="${res === 'ring' ? 'notch' : 'wt'}" aria-label="${res === 'ring' ? 'Ring height' : 'Weight'}, set ${i + 1}" ${ghost} value="${wt === '' ? '' : res === 'ring' ? wt : fmt(lbToDisplay(wt), 1)}" onchange="${on}">`;
    return `<div class="set-row"><div class="setnum">${i + 1}</div>${wInput}
      <input type="number" inputmode="numeric" min="0" step="1" placeholder="${hold ? 'sec' : 'reps'}" aria-label="${hold ? 'Seconds' : 'Reps'}, set ${i + 1}" value="${isLogged531(r) ? r.reps : ''}" onchange="updateAssist531(${ids},${i},'reps',this.value)">
      ${hold ? `<button class="btn btn-ghost btn-sm hold-btn${running === i ? ' running' : ''}" aria-label="${running === i ? 'Stop' : 'Start'} hold timer, set ${i + 1}" onclick="${running === i ? 'stopHoldTimerEarly()' : `startHoldTimer(${ids},${i})`}">${running === i ? '&#9632;' : '&#9654;'}</button>`
      : `<div class="hit-mark ${isLogged531(r) ? 'hit' : ''}">${isLogged531(r) ? '&#10003;' : '&middot;'}</div>`}${last ? lastRepsMark(last.reps[i]) : ''}</div>`;
  }).join('');
  return `<div class="assist-move-531">
    <div class="row" style="margin-bottom:4px;"><b>${escapeHtml(ex.name || 'No movement picked')}</b>${exSubButton(workout.id, ex.id, entry)}</div>
    ${assistTargetLine531(ex, entry, want)}
    ${ex.liftId && !last ? `<div class="target-line">${subLastLine(sub, log)}</div>` : ''}
    ${rows}
    ${lastTotalLine(last, hold ? 'sec' : '')}
    <div class="btns-531">
      <button class="btn btn-ghost btn-sm" onclick="addAssistSet531(${ids},false)">+ SET</button>
      ${hasReps531(entry) && !hold ? `<button class="btn btn-ghost btn-sm" onclick="addAssistSet531(${ids},true)">${icon('repeat')} SAME AGAIN</button>` : ''}
      ${entry.sets.length > 1 ? `<button class="btn btn-ghost btn-sm" onclick="removeAssistSet531(${ids})">&minus; SET</button>` : ''}</div>
  </div>`;
}
function renderAssistBlock531(workout, cycle, log, cat) {
  const moves = assistAt531(workout, cat, cycle), paired = assistLines531(workout, cycle).flat(), alone = moves.filter(ex => !paired.includes(ex.id));
  if (!alone.length) return '';   // the rest are in supersets, which show the same total
  const key = assistKey531(cat), t = assistTarget531(workout, cat, cycle), reps = assistReps531(workout, log, cat);
  const tally = { sets: Array.from({ length: reps }, () => ({ reps: 1 })) };
  // Nothing is owed on a 0-50 bucket, so what you planned is what fills it.
  const timed = moves.every(ex => ex.setType === 'timed');   // no total to reach: any score finishes it
  const goal = timed ? Math.max(1, reps) + (moves.some(ex => runningRepTest(log.entries[ex.id], timedSec(ex)) || (moves.length > 1 && !entryOrSubHasReps(log, ex.id))) ? 1 : 0) : t.lo || Math.min(t.hi, assistPlanned531(moves).lo) || 1;
  return `<div class="tier-block block-531${exBlockClass(workout.id, key, tally, goal)}">
      <div class="tier-head done-keep">
        ${exBlockHead(workout.id, key, `<div><div class="tname">${ASSIST_531[cat].label}</div>
          <div class="tmove">${timed ? 'Timed test' : t.lo === t.hi ? t.lo : t.lo ? t.lo + '–' + t.hi : 'up to ' + t.hi}${timed ? '' : ' total reps'}</div></div>`, tally, goal, { sub: true })}
      </div>
      ${exBlockCollapsed(workout.id, key) ? '' : `<div class="tier-body">
        ${alone.map(ex => renderAssistMove531(workout, cycle, log, ex)).join('')}
        ${moves.some(ex => ex.setType === 'hold') ? `<div class="note-531">Each timed hold counts as ${HOLD_REPS_531} reps.</div>` : ''}
      </div>`}
    </div>`;
}
function render531LogBlocks(workout, cycle, log) {
  return renderLeadInBlock531(workout, log) + renderListLines(workout, cycle, log, mainLines531(workout))
    + assistLines531(workout, cycle).map((line, i) => renderAssistLine531(workout, cycle, log, line, mainLines531(workout).filter(l => l.length > 1).length + i + 1)).join('')
    + (between531(workout, cycle) ? renderPairsBlock531(workout, cycle, log) : Object.keys(ASSIST_531).map(cat => renderAssistBlock531(workout, cycle, log, cat)).join(''));
}
function pairedKeys531(w) { return assistLines531(w, trainCycle()).flat(); }
// The blocks on the log screen: any lead-ins, one per main lift, one per accessory category in use.
function blockKeys531(w) {
  return (leadIns531(w).length ? ['lead'] : []).concat(mains531(w).map(e => e.id), between531(w, trainCycle()) ? (pairMoves531(w, trainCycle()).length ? ['pairs'] : []) : pairedKeys531(w).concat(Object.keys(ASSIST_531).filter(c => assistAt531(w, c, trainCycle()).some(e => !pairedKeys531(w).includes(e.id))).map(assistKey531)));
}
// Any one movement covers its category, so skipping the others doesn't leave the workout unfinished.
// Lead-ins are optional, so they don't count either way.
function completion531(log, w, cycle) {
  const units = mains531(w).map(ex => [ex]).concat(Object.keys(ASSIST_531).map(c => assistAt531(w, c, cycle)).filter(l => l.length));
  const n = units.filter(u => u.some(ex => entryOrSubHasReps(log, ex.id))).length;
  return !log || n === 0 ? 'empty' : n === units.length ? 'done' : 'partial';
}

// ---- Builder ----
// A new lift starts with the plan you set up most recently, so four workouts aren't four set-ups.
function blank531Main(w) {
  const from = mains531(w).pop() || (STATE.workouts || []).reduce((a, x) => mains531(x).pop() || a, null);
  const plan = plan531(from && from.plan531);
  plan.jump = null;
  Object.keys(plan.blocks).forEach(k => { plan.blocks[k] = JSON.parse(JSON.stringify(plan.blocks[k])); plan.blocks[k].extra.liftId = null; });
  return Object.assign(blankRpExercise(), { scheme: '531', plan531: plan });
}
function add531Main(workoutId) {
  const w = getWorkout(workoutId);
  if (!w || mains531(w).length >= MAX_531_MAINS || w.exercises.length >= maxRpExercises(w)) return;
  const at = is531Workout(w) ? mains531(w).length : w.exercises.length;
  w.exercises.splice(at, 0, blank531Main(w));
  saveState(); render();
}
function slotFull531(w, slot) { return mains531(w).length + Object.keys(ASSIST_531).reduce((n, c) => n + assistOf531(w, c, slot).length, 0) >= maxRpExercises(w); }
function add531Assist(workoutId, cat, slot, timed) {
  const w = getWorkout(workoutId), src = assistSrc531(w, slot || 'L1');
  if (!w || !ASSIST_531[cat] || slotFull531(w, src)) return;
  w.exercises.push(Object.assign(blankRpExercise(), src === 'L1' ? {} : { slot: src }, timed ? { assist: cat, setType: 'timed', timeSec: REP_TEST_SEC, resType: 'bodyweight' } : { assist: cat, planned: true, sets: 3, repMin: 10, repMax: 15 }));
  saveState(); render();
}
function setAssistTarget531(workoutId, cat, val, slot) {
  const w = getWorkout(workoutId), n = Math.round(Number(val)), key = assistTotalKey531(slot || 'L1', cat);
  w.assistTargets = w.assistTargets || {};
  if (n > 0) w.assistTargets[key] = Math.min(300, n); else delete w.assistTargets[key];
  saveState(); render();
}
function update531Plan(workoutId, exId, field, val) {
  const w = getWorkout(workoutId), ex = getRpExercise(w, exId), plan = ex.plan531 = plan531(ex.plan531);
  if (field === 'jump') plan.jump = { cycle: nextCycle531(workoutId, ex), pos: Number(val) || 0 };
  else {
    // Changing the plan keeps your place by week number, so it can't land past the end.
    plan[field] = val;
    if (field === 'type' && plan.jump && plan.jump.pos >= weeks531(plan).length) plan.jump = null;
  }
  saveState(); render();
}
function update531BlockField(workoutId, exId, block, field, val) {
  const ex = getRpExercise(getWorkout(workoutId), exId), plan = ex.plan531 = plan531(ex.plan531), b = plan.blocks[block], x = b.extra;
  if (field === 'main') b.main = val;
  else if (field === 'cap') b.cap = Number(val) || null;
  else if (field === 'order') b.order = val || null;
  else if (field === 'jokers') b.jokers = val === 'on';
  else if (field === 'between') b.between = val;
  else if (field === 'extra') b.extra = Object.assign(extra531(val), { liftId: x.liftId });
  else if (field === 'load') { x.load = val === 'first' || val === 'second' ? val : 'pct'; }
  else if (field === 'xlift') x.liftId = val || null;
  else x[field] = Math.min(field === 'pct' ? 110 : 30, Math.max(1, Math.round(Number(val) || 1)));
  saveState(); render();
}
function renderTmEditor531(liftId) {
  const m = tm531All()[liftId] || { weightLb: 0, reps: 1, pct: 85 }, tm = tm531Lb(liftId, shiftDate(todayStr(), 1)), unit = weightUnitLabel();
  const lock = tmLock531(liftId), misses = misses531(liftId);
  const best = bestSet531(liftId), offer = !lock && best && !(best.weightLb === m.weightLb && best.reps === m.reps);
  const field = (lbl, attrs, name) => `<label class="field"><span class="lbl">${lbl}</span><input type="number" ${attrs} ${lock ? 'disabled' : ''} onchange="updateTm531('${liftId}','${name}',this.value)"></label>`;
  return `<div class="tm-531">
    <div class="row" style="margin-bottom:6px;"><span class="subtle-label" style="margin:0;">TRAINING MAX ${missMark531(misses)}</span>
      <b class="mono">${tm === null ? '&mdash;' : fmtWeight(tm) + ' ' + unit}</b></div>
    <div class="grid-531 g3">
      ${field(`Best set (${unit})`, `inputmode="decimal" step="0.5" placeholder="0" value="${m.weightLb ? fmt(lbToDisplay(m.weightLb), 1) : ''}"`, 'weightLb')}
      ${field('Reps', `inputmode="numeric" min="1" max="20" step="1" value="${m.reps}"`, 'reps')}
      ${field('Use %', `inputmode="numeric" min="70" max="95" step="1" value="${m.pct}"`, 'pct')}
    </div>
    <div class="note-531">${tm === null ? 'Enter a recent hard set. Training weights come from a percentage of it.' : `Estimated max ${fmtWeight(est531(m.weightLb, m.reps))} ${unit}.`}</div>
    ${lock ? `<div class="note-531">Fixed until this cycle ends in ${escapeHtml(lock.name)}. To start over, set its Next up to the first week of a cycle.</div>` : ''}
    ${offer ? `<button class="btn btn-ghost btn-sm" onclick="useBestSet531('${liftId}')">USE MY BEST: ${fmtWeight(best.weightLb)} × ${best.reps}</button>` : ''}
  </div>`;
}
function options531(list, cur) { return list.map(([v, l]) => `<option value="${v}" ${String(v) === String(cur === null ? '' : cur) ? 'selected' : ''}>${escapeHtml(l)}</option>`).join(''); }
function render531BlockFields(w, ex, plan, key, title) {
  const b = plan.blocks[key], x = b.extra, E = EXTRAS_531[x.key], M = MAIN_TYPES_531[b.main];
  const on = f => `onchange="update531BlockField('${w.id}','${ex.id}','${key}','${f}',this.value)"`;
  const sel = (lbl, f, list, cur) => `<label class="field"><span class="lbl">${lbl}</span><select ${on(f)}>${options531(list, cur)}</select></label>`;
  const num = (lbl, f, v) => `<label class="field"><span class="lbl">${lbl}</span><input type="number" inputmode="numeric" min="1" value="${v}" ${on(f)}></label>`;
  const others = Object.keys(tm531All()).filter(id => id !== ex.liftId && tm531Of(id) && liftById(id));
  return `<div class="plan-block-531">
    <div class="sets-531">${title}</div>
    ${BLOCK_ABOUT_531[key] ? `<div class="note-531">${BLOCK_ABOUT_531[key]}</div>` : ''}
    <div class="grid-531">
      ${sel('Main sets', 'main', Object.keys(MAIN_TYPES_531).map(k => [k, MAIN_TYPES_531[k].label]), b.main)}
      ${b.main === 'pr' ? sel('Rep cap', 'cap', [['', 'None']].concat([5, 6, 7, 8, 9, 10].map(n => [String(n), n + ' reps'])), b.cap) : ''}
      ${sel('Extra sets', 'extra', Object.keys(EXTRAS_531).map(k => [k, EXTRAS_531[k].label]), x.key)}
      ${M.order || key === 'classic' ? '' : sel('Week order', 'order', [['', 'Same as plan']].concat(Object.keys(ORDERS_531).map(k => [k, ORDERS_531[k].label])), b.order)}
      ${M.hard || E.heavy ? '' : sel('Jokers', 'jokers', [['on', 'Offer them'], ['off', 'Off']], b.jokers ? 'on' : 'off')}
    </div>
    ${is531Workout(w) && !lockedLayout531(w) ? sel('Accessories', 'between', BETWEEN_531, b.between) : ''}
    ${x.key === 'none' || E.fixed ? '' : `<div class="grid-531${x.load === 'pct' ? '' : ' g3'}">
      ${E.total ? '' : num('Sets', 'sets', x.sets) + num('Reps', 'reps', x.reps)}
      ${sel('Weight', 'load', [['first', 'First-set'], ['second', 'Second-set'], ['pct', '% of max']], x.load)}
      ${x.load === 'pct' ? num('Percent', 'pct', x.pct) : ''}
    </div>`}
    ${x.key === 'none' || !others.length ? '' : sel('Done with', 'xlift', [['', 'This lift']].concat(others.map(id => [id, liftName(id)])), x.liftId)}
    <div class="note-531">${MAIN_TYPES_531[b.main].note}${E.note ? '. ' + E.note : ''}.${
      key === 'anchor' && E.leader ? ' This much volume usually belongs in a leader.' : E.leader && b.main === 'pr' && key === 'leader' ? ' This usually goes with 5s Pro.' : ''}</div>
  </div>`;
}
function render531Card(w, ex) {
  const plan = plan531(ex.plan531), wks = weeks531(plan);
  const pos = pos531(w.id, ex, nextCycle531(w.id, ex));
  const sel = (lbl, f, list, cur) => `<label class="field"><span class="lbl">${lbl}</span><select onchange="update531Plan('${w.id}','${ex.id}','${f}',this.value)">${options531(list, cur)}</select></label>`;
  const names = o => Object.keys(o).map(k => [k, o[k].label]);
  return `<div class="panel card-531">
      <div class="subtle-label">5/3/1 MAIN LIFT</div>
      <div class="row" style="margin-bottom:10px;">
        <div style="flex:1; min-width:0;">${renderExerciseSearch(`ex:${w.id}:${ex.id}`, ex.name, 'Search, e.g. squat')}</div>
        ${exCardButtons(w, ex.id)}
      </div>
      ${renderSimilar(w, ex, true)}
      ${ex.liftId ? renderTmEditor531(ex.liftId) : ''}
      ${sel('Plan', 'type', names(PLANS_531), plan.type)}
      <div class="grid-531">${sel('Week order', 'order', names(ORDERS_531), plan.order)}${sel('Next up', 'jump', wks.map((x, i) => [i, `${i + 1}. ${x.label}`]), pos)}</div>
      ${sel('Light week', 'light', names(LIGHT_531), plan.light)}
      ${plan.type === 'classic' ? render531BlockFields(w, ex, plan, 'classic', 'EVERY CYCLE')
        : render531BlockFields(w, ex, plan, 'leader', `LEADER <span>${PLANS_531[plan.type].leaders} cycles</span>`)
          + (!PLANS_531[plan.type].anchors ? '' : render531BlockFields(w, ex, plan, 'anchor', `ANCHOR <span>${PLANS_531[plan.type].anchors} cycle${PLANS_531[plan.type].anchors === 1 ? '' : 's'}</span>`))}
      ${renderCuesRow('ex:' + w.id + ':' + ex.id)}
    </div>`;
}
// ---- Accessories per cycle: LEADER 1 | LEADER 2 | ANCHOR ----
function slots531(w) { const ex = mains531(w)[0]; return ex ? [...new Set(weeks531(plan531(ex.plan531)).map(x => x.slot))] : ['L1']; }
function slotName531(slot, slots) { return (slot[0] === 'L' ? 'Leader' : 'Anchor') + (slots.filter(x => x[0] === slot[0]).length > 1 || slot[1] !== '1' ? ' ' + slot[1] : ''); }
function setAssistTab531(workoutId, slot) { VIEW.assistTab531[workoutId] = slot; render(); }
function ownAssist531(workoutId, slot) {
  const w = getWorkout(workoutId), src = assistSrc531(w, slot);
  if (src === slot) return;
  Object.keys(ASSIST_531).forEach(c => { const n = (w.assistTargets || {})[assistTotalKey531(src, c)]; if (n) w.assistTargets[assistTotalKey531(slot, c)] = n; });
  w.assistOwn = (w.assistOwn || []).concat(slot);
  copyAssist531(workoutId, slot, src);
}
function copyAssist531(workoutId, slot, src) {
  const w = getWorkout(workoutId);
  const ids = {};
  w.exercises.push(...w.exercises.filter(e => e.assist && (e.slot || 'L1') === src).map(e => Object.assign(JSON.parse(JSON.stringify(e)), { id: ids[e.id] = uid(), slot })));
  (w.exerciseOrder || []).filter(line => line.length > 1 && line.every(k => ids[k])).forEach(line => w.exerciseOrder.push(line.map(k => ids[k])));   // supersets too
  saveState(); render();
}
function shareAssist531(workoutId, slot) {
  const w = getWorkout(workoutId), used = id => logsForWorkout(w.id).some(s => entryOrSubHasReps(s.log, id));
  w.exercises = w.exercises.filter(e => e.slot !== slot || used(e.id));
  w.exercises.forEach(e => { if (e.slot === slot) e.slot = 'off'; });
  w.assistOwn = (w.assistOwn || []).filter(x => x !== slot);
  Object.keys(ASSIST_531).forEach(c => { if (w.assistTargets) delete w.assistTargets[assistTotalKey531(slot, c)]; });
  saveState(); render();
}
function assistLine531(ex) { return escapeHtml(ex.name || 'No movement picked') + (ex.setType === 'timed' ? ` ${timedSec(ex) / 60}-minute test` : ex.planned ? ` ${ex.sets}&times;${ex.setType === 'hold' ? holdTargetSec(ex) + 's' : ex.repMin === ex.repMax ? ex.repMin : ex.repMin + '–' + ex.repMax}` : ''); }
function renderAssistEditor531(w) {
  const slots = slots531(w), at = slots.includes(VIEW.assistTab531[w.id]) ? VIEW.assistTab531[w.id] : slots[0], src = assistSrc531(w, at), name = s => slotName531(s, slots);
  // An anchor's list is its own for good: only Leaders 2-3 and Anchor 2 can go back to sharing.
  const shares = s => s !== 'L1' && s !== 'A1';
  const own = s => s === 'L1' || (w.assistOwn || []).includes(s), cats = Object.keys(ASSIST_531);
  const tabs = slots.length < 2 ? '' : subNav(slots.map(s =>
    `<button role="tab" aria-selected="${s === at}" class="${s === at ? 'active' : ''}" onclick="setAssistTab531('${w.id}','${s}')">${name(s)}${shares(s) && own(s) ? ' *' : ''}</button>`).join(''));
  // Every cycle's rep range comes from its own extra work, whether or not it has its own movements.
  const days = mains531(w).map(ex => { const p = plan531(ex.plan531), x = weeks531(p).find(k => k.slot === at && k.block); return x ? assistDay531(p.blocks[x.block], x.block) : { easy: false, optional: [], note: undefined }; });
  const range = c => assistRange531(w, c, at, days, false);
  if (!own(at)) return `${tabs}<div class="panel">
      <div class="note-531" style="margin-top:0;">Same as ${name(src)}.</div>
      ${cats.map(c => { const t = range(c), moves = assistOf531(w, c, at); return `<div class="assist-same"><b>${ASSIST_531[c].label}</b> <span>${t.lo === t.hi ? t.lo : t.lo + '–' + t.hi} reps</span><div>${moves.map(assistLine531).join(', ') || 'None yet'}</div></div>`; }).join('')}
      <button class="btn btn-sm" onclick="ownAssist531('${w.id}','${at}')">CHANGE FOR ${name(at).toUpperCase()}</button></div>`;
  const back = at === 'A2' && own('A1') ? 'A1' : 'L1';
  const more = slots.filter(s => s[0] === at[0] && s !== at).map(name), empty = !cats.some(c => assistOf531(w, c, at).length);
  return `${tabs}${!shares(at) ? (more.length ? `<div class="note-531" style="margin:0 0 8px;">${more.join(' and ')} use${more.length === 1 ? 's' : ''} these too, unless you change ${more.length === 1 ? 'it' : 'them'}.</div>` : '')
        + (at === 'A1' && empty && cats.some(c => assistOf531(w, c, 'L1').length) ? `<button class="btn btn-sm" style="margin-bottom:10px;" onclick="copyAssist531('${w.id}','A1','L1')">COPY FROM LEADER 1</button>` : '')
      : `<div class="row" style="margin-bottom:8px;"><span class="note-531" style="margin:0;">Only for ${name(at)}.</span><button class="btn btn-ghost btn-sm" onclick="shareAssist531('${w.id}','${at}')">USE ${name(back).toUpperCase()}\u2019S</button></div>`}
    ${renderGapNote531(w, at)}
    ${cats.map(c => renderAssistCard531(w, c, at, range(c), days)).join('')}`;
}
function renderAssistCard531(w, cat, slot, t, days) {
  const A = ASSIST_531[cat], own = (w.assistTargets || {})[assistTotalKey531(slot, cat)], moves = assistOf531(w, cat, slot), full = slotFull531(w, slot);
  const plan = assistPlanned531(moves), lead = days.map(d => d.note).find(Boolean);
  return `<div class="panel">
      <div class="row" style="margin-bottom:8px;"><div><div class="subtle-label" style="margin:0;">${A.label}</div><div class="note-531" style="margin:2px 0 0;">${A.hint}</div></div>
        <label class="assist-target-531">Total reps <input type="number" inputmode="numeric" min="0" step="5" placeholder="${t.auto ? t.lo + '–' + t.hi : 'auto'}" value="${Array.isArray(own) ? '' : own || ''}" onchange="setAssistTarget531('${w.id}','${cat}',this.value,'${slot}')"></label></div>
      ${moves.map(ex => `<div class="row" style="margin-bottom:8px; gap:6px; align-items:flex-start;">
        <div style="flex:1; min-width:0;">${renderExerciseSearch(`ex:${w.id}:${ex.id}`, ex.name, 'Search movements')}</div>
        <select style="width:auto; flex:none;" aria-label="Resistance" onchange="updateRpExField('${w.id}','${ex.id}','resType',this.value)">${options531(Object.keys(RP_RES_TYPES).map(k => [k, RP_RES_TYPES[k]]), ex.resType)}</select>
        <button class="icon-btn" aria-label="Remove" style="color:var(--bad)" onclick="removeRpEx('${w.id}','${ex.id}')">${icon('close')}</button></div>${renderAssistScheme531(w, ex)}${betweenIn531(w, slot) && mains531(w).length && !lockedLayout531(w) ? `<label class="run-check"><input type="checkbox" ${ex.solo ? 'checked' : ''} onchange="toggleSolo531('${w.id}','${ex.id}',this.checked)"> After lifting, not between sets</label>` : ''}`).join('')}
      ${plan.hi ? `<div class="note-531">Planned: ${plan.lo === plan.hi ? plan.lo : plan.lo + '–' + plan.hi} reps.${plan.lo > t.hi ? ` More than the usual ${t.hi}, if you want it.` : ''}</div>` : ''}
      ${cat === 'core' && lead ? `<div class="note-531">${lead}</div>` : ''}
      ${full ? '<div class="note-531">This workout is full.</div>' : `<button class="btn btn-ghost btn-sm" onclick="add531Assist('${w.id}','${cat}','${slot}')">+ ADD MOVEMENT</button>
        <button class="btn btn-ghost btn-sm" onclick="add531Assist('${w.id}','${cat}','${slot}',true)">+ ADD TIMED TEST</button>`}
    </div>`;
}
function render531Editor(w) {
  const mains = mains531(w);
  return `
    ${renderWorkoutNamePanel(w, 'updateRpWorkoutField')}
    ${guideWorkout531(w)}
    ${renderLeadInEditor531(w)}
    ${mains.map(ex => render531Card(w, ex)).join('')}
    ${mains.length < MAX_531_MAINS && !lockedLayout531(w) ? `<button class="btn btn-ghost btn-sm" style="margin-bottom:14px;" onclick="add531Main('${w.id}')">+ ADD MAIN LIFT</button>` : ''}
    <div class="sets-531">ACCESSORIES <span>mix any movements to reach each total</span></div>
    ${renderAssistEditor531(w)}
    ${renderOrder531(w)}`;
}
// Builder -> Exercises: every 5/3/1 training max in one place, under the GZCL ones.
function renderTm531List() {
  const ids = Object.keys(tm531All()).filter(id => tm531Of(id) && liftById(id)).sort((a, b) => liftName(a).localeCompare(liftName(b)));
  if (!ids.length) return '';
  return `<div class="subtle-label" style="margin:22px 0 8px;">5/3/1 TRAINING MAXES</div>
    ${ids.map(id => `<div class="panel"><div style="font-weight:700; margin-bottom:8px;">${escapeHtml(liftName(id))}</div>${renderTmEditor531(id)}</div>`).join('')}`;
}
