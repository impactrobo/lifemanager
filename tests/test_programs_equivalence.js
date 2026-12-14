// test_programs_equivalence.js — Phases & Blocks stage 2 (src/app-programs.js).
//
// The whole point of stage 2: converting today's phase timeline into a program (a nutrition track and
// a training track of blocks) must change NOTHING about what any day means. So for several deliberately
// awkward timelines this converts, then asks both resolvers the same questions for every date from a
// few days before the start to well past the end, and requires identical answers:
//   planned workouts (ids, in order) · planned meals · deload week · maintenance week ·
//   active-rest kind · deload style · calorie target · planned %bw/wk rate
//
// Awkward on purpose: 8- and 5-day rotations (an active-rest split must not shift their slots),
// active rest + trailing deload eating the whole block, a one-week phase, per-week rates, meals on
// the workout rotation, a perpetual tail, and a finite tail that carries on past its end.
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
      STATE.phases = scenarios[name];
      STATE.phaseOrigin = ORIGIN;
      const conv = programsFromLegacy(STATE.phases, STATE.phaseOrigin, []);
      const programs = conv.programs;
      const totalWeeks = STATE.phases.reduce((s, p) => s + (p.weeks || 20), 0);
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
      const p = programs[0];
      report[name] = {
        checked, mism: mism.slice(0, 8), mismCount: mism.length,
        nutrition: p.nutrition.blocks.map(b => b.kind + ':' + b.weeks + (b.pinned ? 'P' : '')).join(' '),
        training: p.training.blocks.map(b => b.kind + ':' + b.weeks).join(' '),
      };
    });
    // Converter is pure: legacy data untouched, plans copied not aliased.
    STATE.phases = scenarios.mixed;
    const before = JSON.stringify(STATE.phases);
    const conv = programsFromLegacy(STATE.phases, ORIGIN, [newPhase({ label: 'Shelved' })]);
    conv.programs[0].training.blocks[0].exercisePlan[0].push({ id: 'z', kind: 'workout', refId: 'z' });
    report.pure = JSON.stringify(STATE.phases) === before;
    report.saved = conv.savedBlocks.length === 1 && conv.savedBlocks[0].label === 'Shelved' && !!conv.savedBlocks[0].nutrition && Array.isArray(conv.savedBlocks[0].training);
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
  check(result.mixed.nutrition === 'cut:8P maintain:6 bulk:4P open:null', 'mixed nutrition track shape: ' + result.mixed.nutrition, failures);
  check(result.carried.training === 'deload:1 activeRest:1 deload:1 training:1 deload:1', 'carried training shape (own-plan deload): ' + result.carried.training, failures);
  check(result.tiny.training === 'training:1 deload:1 deload:1 deload:1 training:3 deload:1', 'tiny training shape: ' + result.tiny.training, failures);
  check(result.pure, 'converter must not modify or alias the legacy phases', failures);
  check(result.saved, 'shelved phases become saved block pairs', failures);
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
