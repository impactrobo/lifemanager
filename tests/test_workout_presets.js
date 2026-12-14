// test_workout_presets.js — one-tap preset workouts (app-workout-presets.js).
//
// What matters:
//
// EVERY PRESET BUILDS A VALID WORKOUT. Each one must create a workout of its declared type with one
// exercise per drill (two for a per-side drill's doubled sets), each drill either a hold (Hold set type
// + holdSec, so the hold timer runs it) or a rep range — never neither.
//
// A PRESET IS A COPY. Editing the created workout must not touch WORKOUT_PRESETS, and adding the same
// preset twice gives two independent workouts.
//
// ROUTINES MAY RUN LONG. Mobility and warm-up workouts may hold more than the 8 exercises a lifting
// session is capped at; Molding Mobility's joint circuit alone is 17 drills.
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
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith('file://')) return route.continue();
    return route.abort();
  });
  await page.goto(APP_PATH);
  await settle(page);

  // ---- 1. The catalogue itself ----
  const cat = await page.evaluate(() => {
    const keys = WORKOUT_PRESETS.map(p => p.key);
    const bad = [];
    WORKOUT_PRESETS.forEach(p => {
      if (!['warmup', 'mobility', 'weights'].includes(p.type)) bad.push(p.key + ': type ' + p.type);
      if (p.type === 'weights' && p.style !== 'Free Entry') bad.push(p.key + ': weights preset must be Free Entry');
      if (!p.drills.length) bad.push(p.key + ': no drills');
      p.drills.forEach(d => {
        const hasHold = Number(d.hold) > 0;
        const hasReps = Array.isArray(d.reps) && d.reps.length === 2 && d.reps[0] > 0 && d.reps[1] >= d.reps[0];
        if (hasHold === hasReps) bad.push(p.key + ' / ' + d.name + ': needs exactly one of hold or reps');
        if (!(Number(d.sets) >= 1)) bad.push(p.key + ' / ' + d.name + ': sets');
      });
    });
    return {
      count: WORKOUT_PRESETS.length, unique: new Set(keys).size === keys.length, bad,
      byType: ['warmup', 'mobility', 'weights'].map(t => presetsForType(t).length),
    };
  });
  check(cat.unique, 'preset keys must be unique', failures);
  check(cat.bad.length === 0, 'catalogue problems: ' + cat.bad.join('; '), failures);
  check(cat.byType[0] >= 5 && cat.byType[1] >= 9 && cat.byType[2] >= 8, 'expected warm-up / mobility / weights presets, got ' + JSON.stringify(cat.byType), failures);

  // ---- 2. Every preset creates a matching workout ----
  const built = await page.evaluate(() => {
    const out = [];
    WORKOUT_PRESETS.forEach(p => {
      const before = STATE.workouts.length;
      const w = createWorkoutFromPreset(p.key);
      const expectedSets = p.drills.map(d => (d.sets || 1) * (d.side ? 2 : 1));
      const problems = [];
      if (STATE.workouts.length !== before + 1) problems.push('workout not added');
      if (w.type !== p.type) problems.push('type ' + w.type);
      if (p.style && w.style !== p.style) problems.push('style ' + w.style);
      if (w.name !== p.name || w.presetKey !== p.key) problems.push('name/presetKey');
      if (w.exercises.length !== p.drills.length) problems.push('exercise count ' + w.exercises.length);
      w.exercises.forEach((ex, i) => {
        const d = p.drills[i];
        if (ex.sets !== expectedSets[i]) problems.push(ex.name + ' sets ' + ex.sets);
        if (d.hold && (ex.setType !== 'hold' || ex.holdSec !== d.hold)) problems.push(ex.name + ' should be a hold');
        if (d.reps && (ex.setType !== 'straight' || ex.repMin !== d.reps[0] || ex.repMax !== d.reps[1])) problems.push(ex.name + ' reps');
        if (d.side && !/\(L\/R\)$/.test(ex.name)) problems.push(ex.name + ' per-side label');
        if (!Array.isArray(ex.cues)) problems.push(ex.name + ' cues');
      });
      if (problems.length) out.push(p.key + ': ' + problems.join(', '));
    });
    return out;
  });
  check(built.length === 0, 'preset build problems: ' + built.join(' | '), failures);

  // ---- 3. Copies are independent; routines can exceed the lifting cap ----
  const copy = await page.evaluate(() => {
    const a = createWorkoutFromPreset('daily-10');
    const b = createWorkoutFromPreset('daily-10');
    a.exercises[0].name = 'Edited';
    a.exercises[0].cues.push({ text: 'mine', source: 'personal' });
    const j = createWorkoutFromPreset('molding-joints');
    return {
      distinct: a.id !== b.id && b.exercises[0].name === 'Wrist circles',
      catalogueUntouched: workoutPreset('daily-10').drills[0].name === 'Wrist circles' && workoutPreset('daily-10').drills[0].cues.length === 1,
      long: j.exercises.length, cap: maxRpExercises(j), liftCap: maxRpExercises({ type: 'weights' }),
    };
  });
  check(copy.distinct, 'two adds should make two independent workouts', failures);
  check(copy.catalogueUntouched, 'editing a created workout must not change the preset', failures);
  check(copy.long === 17 && copy.cap >= 17 && copy.liftCap === 8, 'routine cap: ' + JSON.stringify(copy), failures);

  // ---- 4. The picker, and cues on the log ----
  const ui = await page.evaluate(async () => {
    NAV.currentTab = 'train';
    VIEW.builderType = 'mobility';
    openPresetPicker();
    const picker = renderPresetPicker('mobility');
    closePresetPicker();
    const w = createWorkoutFromPreset('starting-stretching');
    NAV.fitnessSubtab = 'workouts';
    openWorkoutLog(w.id);
    render();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    return {
      pickerHasStarting: picker.includes('Starting Stretching') && picker.includes('ADD FROM A PRESET'),
      pickerGroups: picker.includes('>MOBILITY<'),
      cueBlocks: document.querySelectorAll('details.cues-dd').length,
      holdButtons: document.querySelectorAll('.hold-btn').length,
      dagger: renderCuesDropdown([{ text: 'x', source: 'standard' }]).includes('†'),
      noDaggerForSource: !renderCuesDropdown([{ text: 'x', source: 'source' }]).includes('†'),
    };
  });
  check(ui.pickerHasStarting && ui.pickerGroups, 'preset picker should list mobility presets by group', failures);
  check(ui.cueBlocks === 9, 'Starting Stretching log should show a CUES dropdown per stretch, got ' + ui.cueBlocks, failures);
  check(ui.holdButtons === 12, 'Starting Stretching = 9 holds, 3 per side → 12 hold sets, got ' + ui.holdButtons, failures);
  check(ui.dagger && ui.noDaggerForSource, 'standard cues should carry a dagger, sourced cues none', failures);

  await browser.close();
  const all = failures.concat(errors);
  if (all.length) {
    console.log('test_workout_presets.js: FAIL');
    all.forEach(f => console.log('  - ' + f));
    process.exit(1);
  }
  console.log('test_workout_presets.js: PASS');
})();
