// test_repeats_duplicate.js — repeatable cardio/mobility/warm-up slots, and Duplicate workout.
//
// What matters:
//
// REPEATS. A cardio, mobility or warm-up workout may sit in several slots of one rotation (and each
// slot resolves to it on its own date); a weights workout is still refused a second slot.
//
// DUPLICATE IS A COPY. The copy has a new id and new exercise ids (log entries key on exercise id), a
// "v2" name that doesn't collide, the same exercises/ladder slots, and editing it leaves the original
// untouched. The original's logs don't show up as the copy's history.
const { chromium } = require('playwright');
const { settle, installPhaseShim } = require('./helpers');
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
  await installPhaseShim(page);
  await page.goto(APP_PATH);
  await settle(page);

  const rep = await page.evaluate(() => {
    const cardio = createWorkout('cardio', Object.keys(typeof CARDIO_STYLES !== 'undefined' ? CARDIO_STYLES : {})[0] || null);
    cardio.name = 'Uphill treadmill 45';
    const mob = createWorkout('mobility');
    const lift = createWorkout('weights', 'Free Entry');
    const plan = plannerPlan();
    const put = (day, w) => {
      if (!Array.isArray(plan[day])) plan[day] = [];
      const e = planEntry('workout', null);
      plan[day].push(e);
      setPlanEntryRef(day, e.id, 'workout:' + w.id);
      return plan[day].find(x => x.id === e.id).refId;
    };
    const r = {};
    r.cardio = [0, 1, 2, 3, 4].map(d => put(d, cardio) === cardio.id);
    r.mob = [0, 1].map(d => put(d, mob) === mob.id);
    r.lift1 = put(5, lift) === lift.id;
    r.lift2 = put(6, lift) === lift.id;
    r.repeatable = [workoutRepeatable(cardio), workoutRepeatable(mob), workoutRepeatable({ type: 'warmup' }), workoutRepeatable(lift)];
    return r;
  });
  check(rep.cardio.every(Boolean), 'cardio should fill 5 slots: ' + JSON.stringify(rep.cardio), failures);
  check(rep.mob.every(Boolean), 'mobility should repeat', failures);
  check(rep.lift1 && !rep.lift2, 'weights should still be refused a second slot', failures);
  check(JSON.stringify(rep.repeatable) === '[true,true,true,false]', 'repeatable types', failures);

  const dup = await page.evaluate(() => {
    const src = createWorkout('weights', 'Free Entry');
    src.name = 'Upper A';
    addRpEx(src.id);
    src.exercises[0].name = 'Ring rows';
    addLadderToWorkout(src.id, 'pullup');
    const log = getLog(1, src.id);
    log.date = '2026-12-01';
    log.entries[src.exercises[0].id] = { sets: [{ reps: 10 }] };
    const a = duplicateWorkout(src.id);
    const b = duplicateWorkout(src.id);
    const c = duplicateWorkout(a.id);
    a.exercises[0].name = 'Changed';
    return {
      names: [a.name, b.name, c.name],
      newIds: a.id !== src.id && a.exercises.every((ex, i) => ex.id !== src.exercises[i].id),
      sameShape: a.exercises.length === 2 && a.exercises[1].ladderId === 'pullup' && a.type === 'weights' && a.style === 'Free Entry',
      srcUntouched: src.exercises[0].name === 'Ring rows' && src.name === 'Upper A',
      noHistory: !Object.keys(STATE.logs).some(k => k.endsWith('_' + a.id)),
      placedAfter: STATE.workouts.indexOf(a) === STATE.workouts.indexOf(src) + 1 || STATE.workouts.indexOf(b) === STATE.workouts.indexOf(src) + 1,
      selected: VIEW.builderSelected.weights === c.id,
    };
  });
  check(JSON.stringify(dup.names) === '["Upper A v2","Upper A v3","Upper A v4"]', 'duplicate names: ' + JSON.stringify(dup.names), failures);
  check(dup.newIds && dup.sameShape, 'copy needs new ids and the same exercises/ladder slots', failures);
  check(dup.srcUntouched && dup.noHistory, 'original untouched; copy has no history', failures);
  check(dup.placedAfter && dup.selected, 'copy placed after the original and opened in the builder', failures);

  await page.reload();
  await settle(page);
  const kept = await page.evaluate(() => STATE.workouts.filter(w => /^Upper A v\d$/.test(w.name)).length);
  check(kept === 3, 'copies persist', failures);

  await browser.close();
  const all = failures.concat(errors);
  if (all.length) {
    console.log('test_repeats_duplicate.js: FAIL');
    all.forEach(f => console.log('  - ' + f));
    process.exit(1);
  }
  console.log('test_repeats_duplicate.js: PASS');
})();
