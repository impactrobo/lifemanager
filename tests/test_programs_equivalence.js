// test_programs_equivalence.js — Phases & Blocks: the compatibility layer.
//
// Stage 2 (PR #9) ran this file against the OLD phase-timeline resolvers and required every day of
// three awkward timelines to match the new program resolvers exactly; it did. Since stage 3a the old
// names (plannedWorkoutsOn, calorieTargetForDate, dateIsDeloadWeek, ...) are thin wrappers over the
// program model, so the same day-by-day comparison now guards THAT layer: the wrappers' rotation
// anchoring (slotEntry.startDate), meal anchoring, active-rest / deload reporting and calorie rungs
// must agree with the pg* resolvers on every day, for timelines built to break them -- 8- and 5-day
// rotations after active rest, active rest + deload filling a whole block, a one-week phase, per-week
// rates (split into blocks), meals on a rotation, a perpetual tail, a finite tail that carries on.
const { chromium } = require('playwright');
const { settle } = require('./helpers');
const path = require('path');

const APP_PATH = 'file://' + path.resolve(__dirname, '..', 'index.html');
function check(cond, msg, failures) { if (!cond) failures.push(msg); }

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  const failures = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  await page.route('**/*', route => route.request().url().startsWith('file://') ? route.continue() : route.abort());
  await page.goto(APP_PATH);
  await settle(page);

  const result = await page.evaluate(() => {
    function plan(tag, n) {
      const p = {};
      for (let i = 0; i < n; i++) p[i] = (i % 3 === 2) ? [] : [{ id: tag + 'e' + i, kind: 'workout', refId: tag + '-w' + i }, ...(i === 0 ? [{ id: tag + 'x', kind: 'workout', refId: tag + '-cardio' }] : [])];
      return p;
    }
    function meals(tag, n) {
      const p = {};
      for (let i = 0; i < n; i++) p[i] = [{ id: tag + 'm' + i, mealId: tag + '-meal' + i }];
      return p;
    }
    function ph(tag, o) {
      const rot = o.rot || 7;
      return newPhase(Object.assign({
        label: tag, weeks: o.weeks, workoutRotationDays: rot,
        exercisePlan: plan(tag, rot),
        mealRotation: o.mealRot || 'week',
        mealPlan: meals(tag, o.mealRot === 'workout' ? rot : 7),
        deloadStyle: { setsPct: 40 + (tag.length * 7) % 30, repsPct: 60, weightPct: 90, accExercises: !!o.acc },
      }, o.extra || {}));
    }
    const scenarios = {
      mixed: [
        ph('A', { weeks: 8, extra: { weightGoal: { direction: 'deficit', ratePctPerWeek: 0.75, weekRates: null }, calorieTarget: 1900, calorieSetOn: '2026-01-05' } }),
        ph('BB', { weeks: 6, rot: 8, mealRot: 'workout', extra: { activeRestWeeks: 2, deloadTrailing: true, weightGoal: { direction: 'maintain', ratePctPerWeek: 0 } } }),
        ph('CCC', { weeks: 4, rot: 5, extra: { deloadTrailing: false, activeRestWeeks: 1, weightGoal: { direction: 'surplus', ratePctPerWeek: 0.25, weekRates: [0.1, 0.2, 0.3, 0.4] }, calorieTarget: 2700 } }),
        ph('DDDD', { weeks: null, rot: 7 }),
      ],
      carried: [
        ph('E', { weeks: 3, rot: 8, mealRot: 'workout', extra: { activeRestWeeks: 2 } }),   // rest 2 + trailing deload = whole block
        ph('FF', { weeks: 2, rot: 7, extra: { calorieTarget: 2100 } }),
      ],
      tiny: [
        ph('G', { weeks: 1, rot: 6 }),                                                      // one week: no deload, no rest
        ph('HH', { weeks: 2, rot: 9, extra: { activeRestWeeks: 5 } }),                      // rest capped at weeks-1
        ph('III', { weeks: 5, rot: 7, mealRot: 'workout', extra: { activeRestWeeks: 1 } }),
      ],
    };
    const ORIGIN = '2026-01-05';
    STATE.diet.tdee = 2450;
    const report = {};
    Object.keys(scenarios).forEach(name => {
      const conv = programsFromLegacy(scenarios[name], ORIGIN, []);
      const programs = conv.programs;
      STATE.programs = programs;
      const totalWeeks = scenarios[name].reduce((s, p) => s + (p.weeks || 20), 0);
      const mism = [];
      let checked = 0;
      for (let d = -5; d < totalWeeks * 7 + 30; d++) {
        const date = shiftDate(ORIGIN, d);
        const legacyEntry = phaseForDate(date);
        const legacy = {
          w: plannedWorkoutsOn(date).map(e => e.refId).join(','),
          m: plannedMealsOn(date).map(e => e.mealId).join(','),
          dl: dateIsDeloadWeek(date),
          mt: dateIsMaintenanceWeek(date),
          ar: activeRestKindForDate(date),
          st: JSON.stringify(deloadStyleForDate(date)),
          kc: (calorieTargetForDate(date) || {}).calories || null,
          rt: legacyEntry ? phaseRateForWeek(legacyEntry.phase, Math.floor(daysBetween(legacyEntry.startDate, date) / 7)) : 0,
        };
        const neu = {
          w: pgPlannedWorkoutsOn(date, programs).map(e => e.refId).join(','),
          m: pgPlannedMealsOn(date, programs).map(e => e.mealId).join(','),
          dl: pgDateIsDeloadWeek(date, programs),
          mt: pgDateIsMaintenanceWeek(date, programs),
          ar: pgActiveRestKindForDate(date, programs),
          st: JSON.stringify(pgDeloadStyleForDate(date, programs)),
          kc: (pgCalorieTargetForDate(date, programs) || {}).calories || null,
          rt: pgRateForDate(date, programs),
        };
        Object.keys(legacy).forEach(k => {
          // Outside every phase, legacy deload style falls back to the default; so does the new one.
          if (String(legacy[k]) !== String(neu[k])) mism.push(date + ' ' + k + ': legacy=' + legacy[k] + ' new=' + neu[k]);
        });
        checked++;
      }
      const p = programs.find(x => x.startDate);
      report[name] = {
        checked, mism: mism.slice(0, 8), mismCount: mism.length,
        nutrition: p.nutrition.blocks.map(b => b.kind + ':' + b.weeks + (b.pinned ? 'P' : '')).join(' '),
        training: p.training.blocks.map(b => b.kind + ':' + b.weeks).join(' '),
      };
    });
    // Converter is pure: legacy data untouched, plans copied not aliased.
    const legacy = scenarios.mixed;
    const before = JSON.stringify(legacy);
    const conv = programsFromLegacy(legacy, ORIGIN, [newPhase({ label: 'Shelved' })]);
    conv.programs[0].training.blocks[0].exercisePlan[0].push({ id: 'z', kind: 'workout', refId: 'z' });
    report.pure = JSON.stringify(legacy) === before;
    // The shelf is retired: a shelved phase becomes a PLANNED Phase with no start date yet.
    // Status is derived from dates now: a shelf item has no start date yet, so it's a draft.
    const planned = conv.programs.filter(p => !p.startDate);
    report.saved = planned.length === 1 && planned[0].name === 'Shelved' && conv.programs[0].startDate === ORIGIN;
    report.empty = programsFromLegacy([], ORIGIN, []).programs.length === 0;
    return report;
  });

  ['mixed', 'carried', 'tiny'].forEach(name => {
    const r = result[name];
    check(r.mismCount === 0, `${name}: ${r.mismCount} mismatches over ${r.checked} days, e.g. ${r.mism.join(' | ')}`, failures);
    console.log(`  ${name}: ${r.checked} days identical? ${r.mismCount === 0} | nutrition [${r.nutrition}] | training [${r.training}]`);
  });
  check(result.mixed.training === 'training:7 deload:1 deload:1 activeRest:1 training:3 deload:1 deload:1 training:3 training:null',
    'mixed training track shape: ' + result.mixed.training, failures);
  check(result.mixed.nutrition === 'cut:8P maintain:6 bulk:1P bulk:1P bulk:1P bulk:1P open:null', 'mixed nutrition track shape (per-week rates split): ' + result.mixed.nutrition, failures);
  check(result.carried.training === 'deload:1 activeRest:1 deload:1 training:1 deload:1', 'carried training shape (own-plan deload): ' + result.carried.training, failures);
  check(result.tiny.training === 'training:1 deload:1 deload:1 deload:1 training:3 deload:1', 'tiny training shape: ' + result.tiny.training, failures);
  check(result.pure, 'converter must not modify or alias the legacy phases', failures);
  check(result.saved, 'shelved phases become planned Phases', failures);
  check(result.empty, 'no phases -> no program', failures);

  await browser.close();
  const all = failures.concat(errors);
  if (all.length) {
    console.log('test_programs_equivalence.js: FAIL');
    all.forEach(f => console.log('  - ' + f));
    process.exit(1);
  }
  console.log('test_programs_equivalence.js: PASS');
})();
