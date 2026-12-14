// app-block-kinds.js -- Phases & Blocks stage 4: block types that DO something.
//
// NUTRITION (docs/PHASE_BLOCKS_SPEC.md "Nutrition track"):
//   Cut / Bulk   maintenance -/+ the block's rate (planned lb/wk x 3500 / 7)
//   Maintain     maintenance
//   Diet break   maintenance -- a short block between two cuts
//   Reverse      climbs in WEEKLY steps from the block before it to maintenance
//   No target    nothing claimed: the day's target falls back to your TDEE
// "Maintenance" is the rolling TDEE estimate, or the TDEE you entered until there is enough logged
// to estimate one.
//
// AUTO vs PINNED. Every block starts AUTO: the app sets its number from the type, rate and
// maintenance, and sets it again when you change the type or rate. When maintenance drifts, it OFFERS
// the new number (the existing USE THIS / KEEP MINE) rather than moving it under you. Type your own
// number and the block is PINNED: changing its type or rate leaves your number alone. AUTO unpins it.
// A Reverse block has no single number -- it's a ramp -- so it's computed per week unless pinned.
//
// TRAINING: Retest is a training block with its own plan (copied from the block before it), shown as
// RETEST WEEK on the workout screen. Its results land in SO FAR / PAST like any other session.

const REVERSE_STEP_KCAL = 125;          // a typical weekly reverse-diet step (100-150 kcal)
const REVERSE_MAX_WEEKS = 12;
const DIET_BREAK_DEFAULT_WEEKS = 2;

// ---------------- Maintenance and the automatic number ----------------
function maintenanceKcal() {
  const rolling = rollingTdeeEstimate();
  if (rolling) return { kcal: Math.round(rolling.estimate), rolling: true, weeksUsed: rolling.weeksUsed };
  if (STATE.diet && STATE.diet.tdee) return { kcal: Math.round(STATE.diet.tdee), rolling: false, weeksUsed: 0 };
  return null;
}
function nutritionKindOf(b) {
  if (b && b.kind && NUTRITION_BLOCK_KINDS.some(k => k.key === b.kind)) return b.kind;
  const g = b && b.weightGoal;
  return g ? (DIRECTION_TO_NUTRITION_KIND[g.direction] || 'maintain') : 'open';
}
// The planned lb/wk of a Cut / Bulk block: from its projection when there is one, else from today's
// trend weight (a block whose start has no weigh-in still has a rate you chose).
function blockLbPerWeek(entry) {
  if (entry.plannedLbPerWeek != null) return entry.plannedLbPerWeek;
  const t = trendWeightOn(todayStr());
  return t ? t.weightLb * phaseSignedPct(entry.phase) / 100 : null;
}
// The automatic single number for a block, or null (No target, a Reverse, or nothing to base it on).
function autoBlockCalories(entry) {
  const kind = nutritionKindOf(entry.phase);
  if (kind === 'open' || kind === 'reverse') return null;
  const m = maintenanceKcal();
  if (!m) return null;
  if (kind === 'maintain' || kind === 'dietBreak') return { target: m.kcal, tdee: m.kcal, deltaPerDay: 0, m };
  const lb = blockLbPerWeek(entry);
  if (lb == null) return null;
  const deltaPerDay = Math.round(lb * CAL_PER_LB / 7);
  return { target: Math.round((m.kcal + deltaPerDay) / 10) * 10, tdee: m.kcal, deltaPerDay, m };
}
// What a block asks for on its last day -- where a Reverse after it starts from.
function blockCaloriesAtEnd(entry) {
  if (!entry) return null;
  if (entry.phase.calorieTarget != null) return Math.round(entry.phase.calorieTarget);
  if (nutritionKindOf(entry.phase) === 'reverse') {
    const r = reverseRamp(entry);
    return r ? r.weeks[r.weeks.length - 1] : null;
  }
  const a = autoBlockCalories(entry);
  return a ? a.target : null;
}
// A Reverse's weekly steps: from the block before it to maintenance, the last week AT maintenance.
function reverseRamp(entry) {
  const m = maintenanceKcal();
  if (!m || !entry.weeks) return null;
  const tl = phaseTimelineFor(entry.program);
  const prev = tl[entry.index - 1];
  const from = prev ? blockCaloriesAtEnd(prev) : null;
  if (from == null) return null;
  const n = entry.weeks;
  const weeks = [];
  for (let i = 0; i < n; i++) weeks.push(Math.round((from + (m.kcal - from) * (i + 1) / n) / 10) * 10);
  return { from, to: m.kcal, weeks, step: Math.round((m.kcal - from) / n) };
}
// The number a nutrition block gives a date (deload weeks are handled by calorieTargetForDate first).
function blockCaloriesOn(entry, dateStr) {
  const b = entry.phase;
  if (b.pinned && b.calorieTarget != null) return Math.round(b.calorieTarget);
  if (nutritionKindOf(b) === 'reverse') {
    const r = reverseRamp(entry);
    if (r) return r.weeks[Math.min(r.weeks.length - 1, Math.max(0, Math.floor(daysBetween(entry.startDate, dateStr) / 7)))];
  }
  if (b.calorieTarget != null) return Math.round(b.calorieTarget);
  const a = autoBlockCalories(entry);
  return a ? a.target : null;
}
// A sensible Reverse length: the gap from the previous block to maintenance in ~125 kcal steps.
function reverseDefaultWeeks(fromKcal) {
  const m = maintenanceKcal();
  if (!m || fromKcal == null) return 2;
  return Math.max(1, Math.min(REVERSE_MAX_WEEKS, Math.ceil(Math.abs(m.kcal - fromKcal) / REVERSE_STEP_KCAL)));
}

// ---------------- Setting a block's type, pin, auto ----------------
// Re-seed an AUTO block after its type / rate changed. A pinned block keeps your number.
function autoReseedBlock(id) {
  const b = anyPhaseById(id);
  if (!b || b.pinned || !('kind' in b)) return;
  const e = blockEntry(id);
  const a = e ? autoBlockCalories(e) : null;
  b.calorieTarget = a ? a.target : null;
  b.calorieSetOn = a ? todayStr() : null;
}
function setNutritionBlockKind(id, kind) {
  const b = anyPhaseById(id);
  if (!b || !NUTRITION_BLOCK_KINDS.some(k => k.key === kind)) return;
  const dir = (NUTRITION_BLOCK_KINDS.find(k => k.key === kind) || {}).direction;
  b.kind = kind;
  if (!dir) b.weightGoal = null;
  else {
    const g = b.weightGoal || newWeightGoal();
    g.direction = dir;
    if (dir === 'maintain') g.ratePctPerWeek = 0;
    else if (!(Number(g.ratePctPerWeek) > 0)) g.ratePctPerWeek = dir === 'deficit' ? 0.5 : 0.25;
    g.weekRates = null;
    b.weightGoal = g;
  }
  const label = (NUTRITION_BLOCK_KINDS.find(k => k.key === kind) || {}).label;
  if (!b.label || NUTRITION_BLOCK_KINDS.some(k => k.label === b.label) || b.label === 'Nutrition') b.label = label;
  autoReseedBlock(id);
  saveState(); render();
}
// Typing a number pins it.
function pinBlockCalories(id, value) {
  const b = anyPhaseById(id);
  if (!b) return;
  const n = Math.round(Number(value));
  if (value === '' || !isFinite(n) || n <= 0) { unpinBlockCalories(id); return; }
  b.calorieTarget = n;
  b.pinned = true;
  b.calorieSetOn = todayStr();
  saveState(); render();
}
function unpinBlockCalories(id) {
  const b = anyPhaseById(id);
  if (!b) return;
  b.pinned = false;
  autoReseedBlock(id);
  saveState(); render();
}

// ---------------- The calories section of the nutrition block editor ----------------
function renderBlockCalories(entry) {
  const b = entry.phase;
  const kind = nutritionKindOf(b);
  const pinned = !!(b.pinned && b.calorieTarget != null);
  const auto = autoBlockCalories(entry);
  const drift = phaseCalorieDrift(entry);
  const ramp = kind === 'reverse' ? reverseRamp(entry) : null;
  const shown = pinned ? Math.round(b.calorieTarget) : kind === 'reverse' ? null : (b.calorieTarget != null ? Math.round(b.calorieTarget) : auto ? auto.target : null);
  const m = maintenanceKcal();
  const basis = !m ? 'Enter your TDEE (or log about two weeks of weight and calories) and this sets itself.'
    : `maintenance ${m.kcal} cal (${m.rolling ? `rolling estimate, ${m.weeksUsed} wk` : 'your entered TDEE'})`;
  return `
    <div class="phase-cal">
      <label class="field"><span class="lbl">Calories/day <span class="cal-mode cal-mode-${pinned ? 'pin' : 'auto'}">${pinned ? 'PINNED' : 'AUTO'}</span></span>
        <input type="number" step="10" min="0" inputmode="numeric"
               value="${shown != null ? shown : ''}" placeholder="${kind === 'reverse' ? 'steps weekly' : kind === 'open' ? 'your TDEE' : 'not set'}"
               onchange="pinBlockCalories('${b.id}', this.value)"></label>
      ${pinned ? `<button class="btn btn-sm" onclick="unpinBlockCalories('${b.id}')">AUTO</button>` : ''}
    </div>
    <div class="phase-cal-note">
      ${kind === 'open' ? 'No target: each day uses your TDEE.'
        : kind === 'reverse' ? (ramp
            ? `Steps from <b style="color:var(--text)">${ramp.from}</b> to maintenance <b style="color:var(--text)">${ramp.to}</b> (${ramp.step >= 0 ? '+' : '&minus;'}${Math.abs(ramp.step)}/wk):
               <div class="reverse-ramp">${ramp.weeks.map((k, i) => `<span><i>wk ${i + 1}</i>${k}</span>`).join('')}</div>`
            : 'Needs a block before it with calories, and a maintenance number, to ramp between.')
        : auto ? `${auto.tdee} ${auto.deltaPerDay ? `${auto.deltaPerDay < 0 ? '&minus;' : '+'} ${Math.abs(auto.deltaPerDay)} for this block's rate ` : ''}= <b style="color:var(--text)">${auto.target}</b> · ${basis}`
        : basis}
      ${pinned ? ' · Pinned: changing the type or rate keeps your number.' : ''}
    </div>
    ${drift ? `
      <div class="phase-drift">
        <div class="sugtext">Your TDEE has moved &mdash; ${drift.weeksUsed} weeks of data now says ${drift.diff < 0 ? 'less' : 'more'}</div>
        <div class="sugval">${drift.stored} &rarr; ${drift.suggested} cal</div>
        <div class="phase-drift-actions">
          <button class="btn btn-good btn-sm" onclick="acceptBlockCalorieDrift('${b.id}',${drift.suggested})">USE THIS</button>
          <button class="btn btn-ghost btn-sm" onclick="dismissPhaseCalorieDrift('${b.id}')">KEEP MINE</button>
        </div>
      </div>` : ''}`;
}
// Taking the offer keeps the block's mode: an auto block stays auto, a pinned one stays pinned.
function acceptBlockCalorieDrift(id, value) {
  const b = anyPhaseById(id);
  if (!b) return;
  b.calorieTarget = Math.round(Number(value));
  b.calorieSetOn = todayStr();
  saveState(); render();
}
function renderNutritionKindSelect(b, past) {
  const kind = nutritionKindOf(b);
  return `<label class="field"><span class="lbl">Type</span>
    <select ${past ? 'disabled' : ''} onchange="setNutritionBlockKind('${b.id}', this.value)">
      ${NUTRITION_BLOCK_KINDS.map(k => `<option value="${k.key}"${k.key === kind ? ' selected' : ''}>${k.label}</option>`).join('')}
    </select></label>`;
}

// ---------------- Quick adds on the nutrition track ----------------
// A Diet break (2 weeks) or a Reverse (sized from the gap) after the last nutrition block.
function addNutritionKindBlock(kind, programId) {
  const p = programId ? programById(programId) : viewedProgram();
  if (!p) return;
  const blocks = p.nutrition.blocks;
  const tl = phaseTimelineFor(p);
  const last = tl[tl.length - 1];
  if (last && last.perpetual) last.block.weeks = last.state === 'current' ? blockMinWeeks(last) : PHASE_DEFAULT_WEEKS;
  const label = (NUTRITION_BLOCK_KINDS.find(k => k.key === kind) || {}).label || 'Block';
  const weeks = kind === 'dietBreak' ? DIET_BREAK_DEFAULT_WEEKS
    : kind === 'reverse' ? reverseDefaultWeeks(last ? blockCaloriesAtEnd(last) : null) : PHASE_DEFAULT_WEEKS;
  const nb = newNutritionBlock({ kind, label, weeks, weightGoal: newWeightGoal({ direction: 'maintain', ratePctPerWeek: 0 }) });
  if (last) { nb.mealPlan = deepCopy(last.block.mealPlan); nb.mealRotation = last.block.mealRotation; nb.mealRotationDays = last.block.mealRotationDays; }
  blocks.push(nb);
  UI.blockOpen = nb.id;
  saveState(); render();
}

// ---------------- Retest ----------------
function dateIsRetestWeek(dateStr) { return pgTrainingKindForDate(dateStr || todayStr()) === 'retest'; }
function renderRetestBanner() {
  if (!dateIsRetestWeek(todayStr())) return '';
  return `<div class="panel retest-banner" role="status">
    <div class="retest-head">RETEST WEEK</div>
    <div class="out-of-phase-body">Test your maxes, ladder holds and benchmarks this week. The results show up in Phases → SO FAR, start to end.</div>
  </div>`;
}
