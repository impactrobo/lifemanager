// app-retest.js -- the retest checklist (TRAINING_PROGRAM_SPEC section 9, minus milestones).
//
// During a Retest training block, the Daily screen shows a RETEST card: every test, ticked off by
// entering a result on any day of the block. Results are history -- each test shows its last
// result and the change since -- and Phases -> SO FAR / PAST list what each retest recorded.
//
// THE LIST. STATE.retestTests is null until you edit it; until then the defaults below are the
// list (so new defaults can ship). Edit once and your list is stored and used for every retest.
// SKILLS aren't in the list: one row per ladder you're on, read live from your ladders.
//
// UNITS. kind 'reps' | 'sec' | 'len' | 'deg'. Lengths are STORED in cm and shown in your length
// unit (cm / in). `lower: true` for a test where less is better (bridge: hands-to-feet distance).
//
// RESULTS. STATE.retestResults: [{ id, testId, date, value, note, step? }]. One result per test per
// retest block: re-entering a value inside the same block updates it. Skill rows use
// testId 'ladder:<id>' and record the step you were on.

const RETEST_KINDS = {
  reps: { label: 'reps' },
  sec:  { label: 's' },
  len:  { label: null },     // lengthUnitLabel()
  deg:  { label: '°' },
};
const RETEST_GROUPS = ['Max reps', 'Power & grip', 'Mobility', 'Custom'];
const DEFAULT_RETEST_TESTS = [
  { id: 'rt-pullups',  group: 'Max reps',     name: 'Strict pull-ups',          kind: 'reps' },
  { id: 'rt-dips',     group: 'Max reps',     name: 'Dips',                     kind: 'reps' },
  { id: 'rt-pushups',  group: 'Max reps',     name: 'Push-ups',                 kind: 'reps' },
  { id: 'rt-t1amrap',  group: 'Max reps',     name: 'T1 AMRAP',                 kind: 'reps', hint: 'which lift and weight' },
  { id: 'rt-vjump',    group: 'Power & grip', name: 'Vertical jump (wall reach)', kind: 'len' },
  { id: 'rt-broad',    group: 'Power & grip', name: 'Broad jump (best of 3)',   kind: 'len' },
  { id: 'rt-hang',     group: 'Power & grip', name: 'Max dead hang',            kind: 'sec' },
  { id: 'rt-pinch',    group: 'Power & grip', name: 'Plate pinch',              kind: 'sec', hint: 'plates' },
  { id: 'rt-squat',    group: 'Mobility',     name: 'Deep squat hold',          kind: 'sec' },
  { id: 'rt-k2w',      group: 'Mobility',     name: 'Knee-to-wall',             kind: 'len', hint: 'worse side' },
  { id: 'rt-pike',     group: 'Mobility',     name: 'Pike reach (past toes)',   kind: 'len' },
  { id: 'rt-pancake',  group: 'Mobility',     name: 'Pancake reach',            kind: 'len' },
  { id: 'rt-shflex',   group: 'Mobility',     name: 'Shoulder flexion',         kind: 'deg' },
  { id: 'rt-bridge',   group: 'Mobility',     name: 'Bridge (hands to feet)',   kind: 'len', lower: true },
  { id: 'rt-wrist',    group: 'Mobility',     name: 'Wrist extension',          kind: 'deg' },
];

// ---------------- The list ----------------
function retestTests() {
  return Array.isArray(STATE.retestTests) ? STATE.retestTests : DEFAULT_RETEST_TESTS;
}
// First edit copies the defaults in, so the edit has somewhere to land.
function ownRetestTests() {
  if (!Array.isArray(STATE.retestTests)) STATE.retestTests = DEFAULT_RETEST_TESTS.map(t => Object.assign({}, t));
  return STATE.retestTests;
}
// Ladders you're on: a position set, or used in a workout.
function retestLadders() {
  const st = STATE.ladders && typeof STATE.ladders === 'object' ? STATE.ladders : {};
  return LADDERS.filter(l => (st[l.id] && st[l.id].step) || ladderUsedIn(l.id).length);
}
function retestUnit(kind) { return kind === 'len' ? lengthUnitLabel() : (RETEST_KINDS[kind] || RETEST_KINDS.reps).label; }
function retestToDisplay(kind, v) {
  if (v == null || v === '') return '';
  const n = kind === 'len' ? cmToDisplay(v) : Number(v);
  return fmt(n, kind === 'len' ? 1 : 0).replace(/\.0$/, '');
}
function retestFromDisplay(kind, s) {
  const n = Number(s);
  if (s === '' || !isFinite(n) || n < 0) return null;
  return kind === 'len' ? Math.round(displayToCm(n) * 10) / 10 : n;
}

function addRetestTest(group) {
  const list = ownRetestTests();
  const t = { id: 'rt-' + uid(), group: group || 'Custom', name: 'New test', kind: 'reps' };
  list.push(t);
  UI.retestEditing = true;
  saveState(); render();
}
function updateRetestTest(id, field, value) {
  const t = ownRetestTests().find(x => x.id === id);
  if (!t) return;
  if (field === 'name') { const v = String(value || '').trim(); if (v) t.name = v; }
  else if (field === 'kind' && RETEST_KINDS[value]) t.kind = value;
  else if (field === 'lower') t.lower = !!value;
  saveState(); render();
}
function removeRetestTest(id) {
  STATE.retestTests = ownRetestTests().filter(x => x.id !== id);
  saveState(); render();
}
function resetRetestTests() {
  showConfirm('Reset the test list to the defaults? Past results stay.', () => { STATE.retestTests = null; saveState(); render(); });
}
function toggleRetestEditing() { UI.retestEditing = !UI.retestEditing; render(); }

// ---------------- Results ----------------
// The retest block covering a date (a training block of kind 'retest'), or null.
function retestBlockFor(dateStr) {
  const e = programBlockForDate('training', dateStr || todayStr());
  return e && e.block.kind === 'retest' ? e : null;
}
function retestResults(testId) {
  return (STATE.retestResults || []).filter(r => r.testId === testId).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
}
// This block's result for a test, if entered.
function retestResultIn(testId, from, to) {
  return retestResults(testId).filter(r => r.date >= from && r.date <= to).pop() || null;
}
// The latest result before a date (what "since last time" compares against).
function retestPrevious(testId, before) {
  return retestResults(testId).filter(r => r.date < before).pop() || null;
}
function recordRetestResult(testId, displayValue, kind, dateStr) {
  const d = dateStr || todayStr();
  const blk = retestBlockFor(d);
  const from = blk ? blk.startDate : d, to = blk ? (blk.endDate || d) : d;
  const value = retestFromDisplay(kind, displayValue);
  if (!Array.isArray(STATE.retestResults)) STATE.retestResults = [];
  const existing = retestResultIn(testId, from, to);
  if (value == null) {
    if (existing) STATE.retestResults = STATE.retestResults.filter(r => r !== existing);
  } else if (existing) {
    existing.value = value; existing.date = d;
  } else {
    const r = { id: uid(), testId, date: d, value, note: '' };
    if (testId.startsWith('ladder:')) { const s = currentLadderStep(testId.slice(7)); if (s) r.step = s.id; }
    STATE.retestResults.push(r);
  }
  saveState(); render();
}
function updateRetestNote(testId, note, dateStr) {
  const d = dateStr || todayStr();
  const blk = retestBlockFor(d);
  const r = blk ? retestResultIn(testId, blk.startDate, blk.endDate || d) : null;
  if (!r) return;
  r.note = String(note || '').trim();
  saveState();
}

// Every row the checklist shows: list tests + one per ladder.
function retestRows() {
  const rows = retestTests().map(t => ({ id: t.id, group: t.group || 'Custom', name: t.name, kind: t.kind || 'reps', lower: !!t.lower, hint: t.hint || '', editable: true }));
  retestLadders().forEach(l => {
    const step = currentLadderStep(l.id);
    rows.push({ id: 'ladder:' + l.id, group: 'Skills', name: l.name, kind: step && step.kind === 'hold' ? 'sec' : 'reps',
      lower: false, hint: step ? step.name : '', editable: false });
  });
  return rows;
}
function retestDelta(row, cur, prev) {
  if (!cur || !prev) return '';
  const diff = Number(cur.value) - Number(prev.value);
  if (!diff) return '<span class="rt-delta">=</span>';
  const better = row.lower ? diff < 0 : diff > 0;
  const shown = retestToDisplay(row.kind, Math.abs(diff));
  return `<span class="rt-delta ${better ? 'rt-up' : 'rt-down'}">${diff > 0 ? '+' : '&minus;'}${shown}</span>`;
}

// ---------------- The card ----------------
// mode 'daily' (during a retest block) or 'editor' (inside the Retest block's editor: list editing).
function renderRetestCard(mode) {
  const today = todayStr();
  const blk = retestBlockFor(today);
  const from = blk ? blk.startDate : today, to = blk ? (blk.endDate || today) : today;
  const live = !!blk;
  const rows = retestRows();
  const done = live ? rows.filter(r => retestResultIn(r.id, from, to)).length : 0;
  const editing = !!UI.retestEditing;
  const groups = ['Max reps', 'Skills', 'Power & grip', 'Mobility', 'Custom'].concat(
    [...new Set(rows.map(r => r.group))].filter(g => !['Max reps', 'Skills', 'Power & grip', 'Mobility', 'Custom'].includes(g)));
  const rowHtml = (r) => {
    const cur = live ? retestResultIn(r.id, from, to) : null;
    const prev = retestPrevious(r.id, from);
    const unit = retestUnit(r.kind);
    if (editing && r.editable) {
      return `<div class="rt-row rt-edit">
        <input type="text" class="rt-name-input" value="${escapeHtml(r.name)}" onchange="updateRetestTest('${r.id}','name',this.value)" aria-label="Test name">
        <select onchange="updateRetestTest('${r.id}','kind',this.value)" aria-label="Unit">
          ${Object.keys(RETEST_KINDS).map(k => `<option value="${k}"${k === r.kind ? ' selected' : ''}>${retestUnit(k)}</option>`).join('')}
        </select>
        <button class="btn btn-sm btn-danger" onclick="removeRetestTest('${r.id}')" aria-label="Remove">&times;</button>
      </div>`;
    }
    return `<div class="rt-row${cur ? ' rt-done' : ''}">
      <span class="rt-check">${cur ? '✓' : ''}</span>
      <div class="rt-main">
        <div class="rt-name">${escapeHtml(r.name)}${r.hint ? ` <span class="rt-hint">${escapeHtml(r.hint)}</span>` : ''}</div>
        <div class="rt-prev">${prev ? `last ${retestToDisplay(r.kind, prev.value)} ${unit}${prev.note ? ' (' + escapeHtml(prev.note) + ')' : ''} · ${fmtGoalDate(prev.date)}` : 'first time'}${retestDelta(r, cur, prev)}</div>
        ${cur && r.hint && r.editable ? `<input type="text" class="rt-note" value="${escapeHtml(cur.note || '')}" placeholder="${escapeHtml(r.hint)}"
            aria-label="${escapeHtml(r.name)} note" onchange="updateRetestNote('${r.id}', this.value)">` : ''}
      </div>
      ${live ? `<input type="number" class="rt-value" step="${r.kind === 'len' ? '0.5' : '1'}" min="0" inputmode="decimal"
          value="${cur ? retestToDisplay(r.kind, cur.value) : ''}" placeholder="${unit}" aria-label="${escapeHtml(r.name)} result"
          onchange="recordRetestResult('${r.id}', this.value, '${r.kind}')">` : ''}
    </div>`;
  };
  return `<div class="panel retest-card">
    <div class="row" style="align-items:center;">
      <div class="retest-head">${live ? 'RETEST WEEK' : 'RETEST TESTS'}</div>
      ${live ? `<span class="rt-count">${done}/${rows.length}</span>` : ''}
    </div>
    ${live ? `<div class="out-of-phase-body">Enter each result on any day of the block (${fmtGoalDate(from)} – ${fmtGoalDate(to)}). Skills test the step you're on.</div>` : ''}
    ${groups.map(g => {
      const rs = rows.filter(r => r.group === g);
      if (!rs.length && !(editing && g === 'Custom')) return '';
      return `<div class="rt-group">${escapeHtml(g.toUpperCase())}</div>${rs.map(rowHtml).join('')}
        ${editing && g !== 'Skills' ? `<button class="btn btn-sm btn-ghost" onclick="addRetestTest('${g}')">+ TEST</button>` : ''}`;
    }).join('')}
    <div style="display:flex; gap:6px; margin-top:10px;">
      <button class="btn btn-sm" onclick="toggleRetestEditing()">${editing ? 'DONE' : 'EDIT TESTS'}</button>
      ${editing && Array.isArray(STATE.retestTests) ? `<button class="btn btn-sm btn-ghost" onclick="resetRetestTests()">RESET TO DEFAULTS</button>` : ''}
    </div>
  </div>`;
}
// The Daily screen: the card during a retest block, nothing otherwise.
function renderRetestBanner() {
  return retestBlockFor(todayStr()) ? renderRetestCard('daily') : '';
}

// ---------------- History in SO FAR / PAST ----------------
function renderRetestSummary(from, to) {
  const rows = retestRows();
  const hits = rows.map(r => ({ r, cur: retestResultIn(r.id, from, to) })).filter(x => x.cur);
  // Ladders you've left still have results: include any result in range not covered by a row.
  const known = new Set(rows.map(r => r.id));
  (STATE.retestResults || []).filter(x => x.date >= from && x.date <= to && !known.has(x.testId)).forEach(x => {
    const lad = x.testId.startsWith('ladder:') ? ladderById(x.testId.slice(7)) : null;
    const def = DEFAULT_RETEST_TESTS.find(t => t.id === x.testId);
    hits.push({ r: { id: x.testId, name: lad ? lad.name : def ? def.name : 'Removed test', kind: def ? def.kind : 'reps', lower: !!(def && def.lower) }, cur: x });
  });
  if (!hits.length) return '';
  return `<div class="sum-ex rt-sum"><div class="sum-group">RETEST</div>${hits.map(({ r, cur }) => {
    const prev = retestPrevious(r.id, cur.date);
    return `<div class="sum-ex-row">
      <div class="sum-ex-name">${escapeHtml(r.name)} <span class="sum-tag">RETEST</span></div>
      <div class="sum-ex-vals">${prev ? `${retestToDisplay(r.kind, prev.value)} → ` : ''}${retestToDisplay(r.kind, cur.value)} ${retestUnit(r.kind)} ${retestDelta(r, cur, prev)}</div>
    </div>`;
  }).join('')}</div>`;
}
