# LIFEMaster.EXE — Data Model

The entire app's data is one object, `STATE`, built by `defaultState()` and persisted verbatim
(via `JSON.stringify`) to `localStorage['ironlog_state_v1']` by `saveState()`. `loadState()`
merges a saved copy over a fresh `defaultState()` field-by-field, so every top-level (and most
nested) field needs a fallback there too — see `ARCHITECTURE.md`.

All weights are stored canonically in **pounds** (`...Lb` fields) and all lengths canonically in
**centimeters**, converted to the user's display unit (`STATE.units`, `'lb' | 'kg'`) only at
render time.

```
STATE = {
  units: 'lb' | 'kg',
  rounding: 2.5,                    // weight rounding increment for suggested loads

  settings: {
    aesthetic: 'cyberpunk',         // one of the 10 keys in AESTHETICS — see ARCHITECTURE.md
    accentByAesthetic: {},          // { [aestheticKey]: chosenAccentSwatchKey }
    noteTagNames: {},               // { [noteTagKey]: userRenamedLabel } — overrides NOTE_TAGS default labels
    mealUnitSystem: 'metric' | 'imperial',
    restTimer: {
      sound: true, vibrate: true, autoStart: false,
      defaultSeconds: 90, lastUsedSeconds: null,
    },
    // Interval timer voice cues (app-interval-timer.js, 2026-12-13). Read through
    // intervalVoiceSettings(), which merges over defaultIntervalVoiceSettings(), so older saves
    // need no migration. Beeps / vibration reuse restTimer.sound / restTimer.vibrate.
    // Hold timer (app-set-extras.js): tick on every second of a hold.
    setTimer: { tick: false },
    // Your bands, lightest first. [] = numbers 1-6 with no labels. A banded set's `weight` holds the
    // band's number as a string (or old free text, kept as-is).
    bands: [ { num: 1, color: 'Yellow', lb: 10 }, ... ],
    intervalVoice: {
      enabled: true, voiceURI: null,   // SpeechSynthesisVoice.voiceURI, null = device default
      rate: 1, countdownFrom: 3,       // 0 turns the 3-2-1 off
      halfwayCall: true,
    },
  },

  // ---------------- EXERCISE ----------------
  meso: {
    // `cycles` RETIRED (2026-09-16): rotations took both its consumers -- the WORKOUTS week counter is
    // derived from the phase covering the date, Set Volume is a calendar week. Nothing reads it.
    weightsProgramStyle: null | 'P-Zero (GZCL)' | 'MESO1' | 'Free Entry',
    cardioProgramStyle: null | 'C25K' | 'C2Triathlon',
    weightsWorkoutsPerCycle: 4,
    cardioWorkoutsPerCycle: 0,
  },
  // `categories` is GONE (2026-09-16). It held six fixed buckets (Squat/Bench/Deadlift/OHP/Back/
  // Bonus), each owning four tier records with their own test weight/conv/cached tmLb, a shared
  // muscle, a hand-set upper/lower flag, and a free-text `exerciseName` per T2. A LIFT owns all of
  // that now. migrateCategoriesToLiftMaxes() (app-lifts.js) dissolves an old save's categories into
  // liftMaxes below and deletes the key; it runs in migrateState() and, like every migration there,
  // is in-memory and idempotent -- the result persists with the next natural saveState().
  ladders: {                                // SPARSE, keyed by ladder id (LADDERS in src/app-ladder-data.js)
    // [ladderId]: { step: stepId|null (null = first step), setup: {[stepId]: text},
    //   targets: {[stepId]: {sets?, lo?, hi?, unlock?}}, moves: [{date, from, to, why}],
    //   snooze: {[stepId]: '<logKey>|<entryKey>'} }
  },
  // A ladder SLOT is an exercise-list exercise with ex.ladderId + ex.ladderStep; its name/sets/targets
  // are written from the current step. Logged entries on it carry { ladderId, ladderStep, setup }.
  liftCues: {                               // SPARSE, keyed by liftId -- no key = no cues (src/app-cues.js)
    // [liftId]: [ { text, source: 'personal' | 'source' | 'standard' } ]   order = display order
  },                                        // replaced liftNotes: loadState() turns each note into cues
                                            // (one per line) and deletes STATE.liftNotes
  liftMaxes: {                              // SPARSE, keyed by liftId -- a lift never tested has no entry
    [liftId]: {
      t1: { testType: '1RM'|'5RM'|..., testWeightLb, conv, adjustments: [ { id, fromDate, deltaLb } ] },
      t2: { ...same shape... },             // ONE record per SCHEME: T2a/T2b/T2c all read `t2` and
    },                                      // differ by their own TIER_SCHEMES intensity + rep ladder.
  },                                        // Base TM = testWeightLb * conv, DERIVED -- no cached tmLb.
                                            // Upper/lower/core is derived from the lift's muscle (MUSCLE_LU).
  tm531: {                                  // 5/3/1 training maxes, SPARSE by liftId, separate from liftMaxes
    [liftId]: { weightLb, reps, pct, changedAt?, adjustments: [ { id, fromDate, deltaLb, at } ] },   // (app-531.js)
  },                                        // TM = estimated 1RM of the best set x pct + adjustments, derived.
  gzMax: { [liftId]: [ { from, weightLb, reps } ] },   // GZCL program maxes, best set in force from a date (app-gzcl.js)
                                            // exercises in a style 'GZCL' workout carry gz: { p, s, tier, wk?, of?, off?, note? }
  workouts: [ /* 12 slots, GZCL/P-Zero-style */
    {
      id: 'w1'..'w12', name: 'Workout 1'...,
      t1:  { enabled, liftId, variant: 'regular'|... },   // liftId, not categoryId -- a slot names a lift
      t2a: { enabled, liftId }, t2b: {...}, t2c: {...},
      t1Revealed, t2Revealed,
      t3: [ { enabled, name, targetReps, muscle, adjustments: [] } ],  // 6 slots, accessory work
      t3Revealed,
      exerciseOrder: null | [[key], [key,key], ...],  // drag-ordered; superset groups are inner arrays. Also on RP, mobility, warm-up and 5/3/1 workouts, by exercise id
    }, ...
  ],
  // Free Entry workouts (2027-01-01, app-free-entry.js) carry BOTH shapes: the slots above plus exercises[].
  // exerciseOrder then also lists exercise ids, and a slot has `added: true` once it's on the builder
  // (the *Revealed counters stay at their maximum). migrateFreeEntryWorkouts() upgrades older ones.
  // A T1/T2 log entry on a reset carries resetAdjId: the lift-max adjustment its entered weight queued.
  // 5/3/1 (2027-01-01, app-531.js): style '5/3/1', a flat exercises[] plus assistTargets: { push?, pull?, core? }
  // and leadIns?: [ { key, sets, reps } ] (jumps/throws, LEADINS_531), logged under entries['lead_' + key],
  // (rep totals; no key = automatic). A main lift (here or in Free Entry) adds to the RP exercise shape
  //   scheme: '531', plan531: { type, order: '531'|'351', light: 'heavy'|'easy', jump: null | {cycle, pos},
  //     blocks: { leader, anchor, classic: { main: '5spro'|'pr'|'5x5'|'5x5a'|'5x5b'|'beyond'|'lev'|'leva'|'svr'|'svra'|'tap'|'tapa', cap, order: null|'531'|'351', jokers, extra: { key, sets, reps, load, pct, liftId } } } }
  // and an accessory adds assist: 'push'|'pull'|'core'. Those with no slot are Leader 1's and serve Leaders 2-3 (and the anchor, if w.assistOwn lacks A1: older workouts). w.assistOwn
  // lists the cycles (L2, L3, A1, A2) with their own, whose movements carry that slot and whose totals are 'A1:push'.
  // slot 'off' = a dropped list kept because it was logged. A main lift's log entry stamps pos531 (which week it
  // did) and plan531 (the plan it was done under); its sets carry k: 'm' main | 'j' joker | 'x' extra, and a
  // liftId when an extra was done with another lift. Also at531 (when its first
  // rep was logged; misses since the last training max change are counted from it), xMore, tmAdjId, tmDeltaLb, tmSkip.
  // Between-set accessories (app-531-pairs.js): a plan531 block adds between: '' | 'turns' | 'list' | 'each' and hold (training max stays put);
  // extra adds sets2 (sets from the second cycle on). An accessory adds solo (after lifting instead). Sets still log to the
  // movement's own entry; the log adds clock531: { from, to }. Workout: circuit (no main lift, done in rounds), hint, goalMin,
  // noAssist: ['L1'] (none on purpose), repTest: liftId. assistTargets values can be [lo, hi].
  // Timed tests (app-rep-tests.js): accessory setType 'timed', timeSec; its entry has timed (seconds) and startedAt.
  // Cardio made by a 5/3/1 template: cardioKey (so the same prescription is one shared workout) and hint.
  // workoutPrograms[].tpl: the 5/3/1 template it was made from, for the intro in HOW THIS WORKS (app-program-guide.js).
  // sets[].liftId on a GZCL or 5/3/1 entry: what the set was done on, when that isn't the exercise's lift now (a swap).
  // workoutPrograms[].runPlan: 'C25K' | 'C2Triathlon' on the program createRunPlan() made, so it's only made once.
  mesoWorkouts: [],       // MESO1 program's own parallel workout-slot list (built lazily when MESO1 chosen)
  // Logs gain an optional `deload` boolean, STAMPED on first write and never recomputed from dates
  // -- it records what actually happened even if the phase's boundaries move afterwards.
  // progressionLogFor(cycle, id) is the one choke point that reads it; all four cycle walks go
  // through it, so a deload can never become a progression base or read as a failed stage.
  // An optional `deloadStyle` overrides the phase's for that one session.
  // Set extras (2026-12-13, app-set-extras.js), all optional so older logs need no migration:
  //   exercise-list exercise: setType 'giant' (goalReps), 'myorep'; log entry feel = how a giant set went, volX = what each
  //   set counts for that week when not 1 (app-set-types.js). setType may also be 'hold' | 'negative'; holdSec (hold target), negSec
  //   cues: [{text, source}] (optional SEED cues from a preset; shown only while the exercise has no
  //   linked lift with cues of its own, and moved into STATE.liftCues on the first cue edit)
  //   workout.presetKey: the WORKOUT_PRESETS key it was created from (optional, informational only)
  //     (lowering seconds per negative), tempo ('3-1-1-0').
  //   GZCL slot (t1 / t2a-c / t3[i]): tempo.
  //   log entry: quality (1-5 | null), pain (bool), showTempo (bool, the per-set tempo row).
  //   log set: tempo. For a 'hold' exercise, `reps` holds the SECONDS held.
  logs: {},               // key `${cycle}_${workoutId}` -> { date, notes, complete, deload?, deloadStyle?,
                           //   entries: { [entryKey]: { sets: [{weight,reps}...], applied, appliedDeltaLb, appliedAdjustmentId } },
                           //   subs?: { [entryKey]: { liftId, name, muscle, resType, hold, holdSec, forName, target,
                           //            sets: [{weight,reps,rir}...] } } }
                           //   `subs` (2026-12-21) = an exercise swapped for THIS session only (app-ex-subs.js).
                           //   The original's entries[entryKey] stays empty, so its progression holds.
  mesoLogs: {},            // key `${cycle}_${mesoWorkoutId}` -> same shape, for MESO1 program logs
  cardioWorkouts: [],      // dynamic slots, parallel structure to `workouts` but for cardio
                           // (now folded into `workouts` with type 'cardio'). An Interval-style cardio
                           // workout carries rounds / workSeconds / restSeconds and, since 2026-12-13,
                           // optional warmupSeconds / cooldownSeconds (null = none) and exercisesText
                           // ('' = plain work/rest; one exercise per line, optional trailing seconds).
                           // Absent on older saves, which buildIntervalSegments() treats as none.
  cardioLogs: {},          // key `${cycle}_${cardioWorkoutId}` -> { date, notes }
  muscleLandmarks: { ... },// MESO1 volume landmarks (MEV/MAV/MRV/frequency) per muscle group, user-editable
  currentCycle: 1,

  // ---------------- HEALTH & DIET ----------------
  measurements: [          // body measurement log entries
    { id, date, fields: { weight, bf, neck, shoulders, chest, rArm, lArm, rForearm, lForearm,
                           waist, bellybutton, pelvis, rThigh, lThigh, rCalf, lCalf },  // canonical cm/kg, sparse (only logged fields present)
      photos: [ 'data:image/jpeg;base64,...' ] },
    ...
  ],
  weightLog: [ { id, date, weightLb, calories, cardioCalories }, ... ],
  labs: [                  // lab panels. Sparse and dated, the same shape `measurements` uses: a
    { id, date, notes,     // marker that draw didn't include simply isn't a key
      values: { [markerKey]: number } },
    ...
  ],
  labSettings: {
    extended,              // show the fuller marker list in the entry form
    sort: 'group'|'alpha',
    // Per-marker overrides of the SHIPPED ranges, stored sparsely -- an untouched marker has no
    // entry here at all, so a changed default in a later release still reaches anyone who never
    // edited it, and clearing a box restores the default rather than meaning "no bound".
    ranges: { [markerKey]: { ref?: {low?,high?}, target?: {low?,high?}, unit? } },
    custom: [ LabMarker ],  // your own markers; start unbounded, since the app has no default to
  },                        // offer for something it has never heard of

  // STALE BELOW (goals): STATE.goals is gone -- migratePhasesToOneTimeline() folded it into one
  // phase timeline anchored at STATE.phaseOrigin, each phase holding diet + training. Coming next:
  // STATE.programs (Phases & Blocks, docs/PHASE_BLOCKS_SPEC.md; src/app-programs.js). PERSISTED since
  // stage 3a: migratePhasesToPrograms() converts phases/phaseOrigin/phaseShelf once (marker
  // STATE.programsMigrated), files them under STATE.legacyPhaseBackup, and deletes the old keys.
  //   programs: [{ id, name, startDate, status, targetWeightLb, targetDate, endedOn?,  (endedOn: END PHASE's
  //     last day run -- caps programEnd()/programTrackTimeline(); absent = runs its natural length)
  //     nutrition: { offsetDays, blocks: [{ id, kind, label, weeks|null, weightGoal, calorieTarget,
  //                  calorieSetOn, pinned, mealPlan, mealRotation, mealRotationDays }] },
  //     (stage 4: pinned=false means AUTO -- calorieTarget is re-derived from kind/rate/maintenance;
  //      a 'reverse' block keeps calorieTarget null and ramps weekly -- see app-block-kinds.js)
  //     training:  { offsetDays, blocks: [{ id, kind: 'training'|'deload'|'retest'|'activeRest', label,
  //                  weeks|null, exercisePlan, workoutRotationDays, rotationAnchorDays, deloadStyle,
  //                  planFrom?: 'previous'|'own', restLead?, keepNutrition? }] } }]
  goals: [                 // at most ONE un-archived goal per `kind`; the UI refuses to create a second
    { id, kind: 'weight'|'exercise', name, startDate, targetDate,
      startWeightLb, targetWeightLb,   // WEIGHT goals only; canonical lb, like weightLog. An exercise
                                       // goal has no weight target and so no pace or projection
      archived, createdAt },           // archiving is the only way a goal ends -- nothing auto-completes
    ...        // one weight + one exercise goal active at a time; each owns ONE scarce resource
               // (calories / training), which is what removes any precedence rule between them
  ],
  // NOTE: STATE.exercisePlan (further up) keeps its meaning as THE PLAN IN EFFECT BEFORE ANY BLOCK
  // EXISTS. Nothing was migrated into a phase -- someone who never makes a training goal sees the
  // app exactly as it was. exercisePlanInEffect(date) in app-phases.js picks between them.
  lifts: [                 // lifts you ADDED. The shipped LIFT_LIBRARY is never copied in here --
    { id, name, short, muscle },   // allLifts() concatenates, so the shipped list can grow between
    ...                            // releases with no migration. A lift is PURE IDENTITY: no tiers,
  ],                               // no training max, no program. It outlives any plan using it,
                                   // which is why targets/PRs hang off liftId and not exercise ids
  exTargets: [             // an exercise goal's named ambitions -- its progress IS its targets
    { id, goalId, kind: '1rm'|'repMax'|'cardioTime'|'cardioVolume',
      liftId, weightLb, reps,          // lift targets; 245x3 does NOT satisfy 225x5 (no e1RM, so a
                                       // set must meet or exceed BOTH numbers)
      distance, minutes, unit,         // cardio targets; a run is a run, so no lift to resolve
      createdAt },
    ...        // measured SINCE the goal started; the lifetime best shows alongside as context.
               // No projection: strength and cardio move in steps and stalls
  ],
  programRuns: [ { id, programId, startDate, weeks /* null = ongoing */, deload, fresh /* weeks restart */, replacesPhase, phaseId /* the Phase it started in; moves with it */,   // app-program-runs.js
    orders: [ { from, order: [dayIndex] } ], endedOn, closed, wids /* only once the program is deleted */,
    // A 5/3/1 accessory (assist: 'push'|'pull'|'core') with planned: true has a sets x repMin-repMax scheme.
    rp: { goal, comeback, pushes, deloadFrom, start: { exId: n },                                  // RP programs (app-rp-program.js)
      block /* 'b1'|'b2'|'b3'|'meta'|'resens'|'rest', missing = 'b1' */, pairs: { workoutId: [exId, exId] },
      ex: { exId: { sets, reps: [lo, hi], swap? /* liftId */, lb? } } } | null } ],   // app-rp-blocks.js
    // An RP session's log also gets: rp: { done, sore: { muscle }, adj: { exId: n }, light: [muscle], perf: { muscle }, off }
    // log.subs[exId].block = run id when an RP block swapped the lift in; log.noSwap: { exId } = the usual lift that day.
    // An exercise's kind: 'compound' | 'isolation' overrides the guess from its name.
    // Set changes live there, so clearing a session undoes them. Exercises gain rirFixed; landmarks gain learnedOn.
  workoutPrograms: [ { id, name, weeks /* null = ongoing */, rp /* { goal, comeback, basics? 1-3, meta? bool, recover? 'resens'|'rest'|'' } or null */, createdAt,   // BUILDER > PROGRAMS (app-workout-programs.js).
    days: [ [ { id, kind: 'workout' | 'stack', refId, when? /* 'L' | 'A': only in its 5/3/1 plan's leader or anchor weeks */ } ] ] } ],   // One array per day of the loop; [] = rest. NOT `programs` (Phases).
  stacks: [                // several workouts done as one ("Leg Day" = warm-up -> mobility -> lift ->
    { id, name,            // cardio), added 2026-12-21. Placed in a rotation as a plan entry
      workoutIds,          // { kind: 'stack', refId }; rawPlannedWorkoutsOn() expands it into one
      createdAt },         // { kind: 'workout', stackId, stackEntryId } per member, so each member
  ],                       // still logs to its own history. Order = the order you do them. See
                           // src/app-stacks.js.
  skills: [                // anything you're learning. Guitar became the first one on 2026-09-15;
    { id, name,            // STATE.life.guitar is kept as the fallback rather than deleted --
      color,               // see src/app-skill-templates.js. `color` is assigned by
                           // registerSkill(), never by defaultSkill(): "least used among existing
                           // skills" only has an answer at the moment one JOINS the list
      archived,            // still RESOLVES as a time category (so its logged hours keep their
                           // label) but is no longer OFFERED. This is what deleting used to be
      createdAt,
      lists: [
        { id, name,
          tiered,          // group items under TIER headings, or render one flat run
          items: [
            { id, name, detail, detail2, tier,
              // Scheduling. The four rungs (NEW / LEARNING / PROFICIENT / EXPERT) are DERIVED from
              // `interval` by skillItemBand(), never stored -- a bad rating collapses the interval
              // and the rung follows it back down with no bookkeeping. Nothing writes these yet;
              // the session engine does. loadState() backfills them, so a skill saved before that
              // lands needs no migration of its own.
              reps, ease, interval, dueIn, lastPractised,
              deferrals,   // sessions running this item was cut to fit. Sorts first next time, so
                           // nothing starves; back to 0 the moment it makes a block
              mastered },  // the ONE stored rung: a claim you make, not something the app observes
            ...            // progress lives ON the record. The guitar catalogues keyed it by ARRAY
          ] },             // INDEX into a shipped constant, so reordering one item silently moved
        ...                // every status after it. Same reasoning as lifts.
      ],
      practiceLog: [                     // what a session DID, as one structure -- not a list of
        { id, date, minutes, notes,     // ids beside a map of ratings beside a map of minutes.
          moves: [ { itemId,            // A parallel shape here would be the same failure the
                     rating,            // Skill model exists to avoid. Empty for hand-logged
                     spentSec } ] },    // entries -- they moved nothing.
        ...
      ] },
  ],
  skillSession: null | {   // the practice block you are in the MIDDLE of. In STATE, not UI: a
    skillId, date,         // session spans real minutes at a guitar or a desk, and a reload or a
    minutes,               // backgrounded phone must not lose it. One at a time.
    items: [ { itemId, listId, minutes, isNew, stale,
               rating,     // 'again'|'hard'|'good'|'easy'|null -- held HERE until you CONFIRM, so
                           // a mis-tap is one more tap rather than an interval to unpick
               timerEndsAt,// the focus timer's end time (not a counter -- survives backgrounding)
               spentSec,   // what the timer actually banked. 0 when you never ran one
               master } ], // mastery taken in the summary, applied at commit
    deferredIds,           // cut to fit; they get their deferrals bump when the session finishes
    overflow,              // null | { shortfall, count } -- only when it's a real shortfall, not a trim
    reviewing,             // in the pre-commit summary. A MODE of the session, so a reload mid-
                           // review comes back where you left off
    notes,                 // carried between the block and the summary, which both show the field
  },
  skillTargets: [         // named ambitions per skill. Mirrors exTargets, and differs in ONE way:
    { id, skillId,        // an exercise target is monotonic, a skill target is not -- an item's
      kind: 'items'|'minutes',   // rung is derived from its interval, so a bad rating pulls it
      listId,             // items only; null = any list in the skill        // back down
      rung,               // items only: count at this rung OR BETTER. Never 'new'
      count,              // how many items, or how many minutes
      byDate,             // null = a standing ambition rather than a deadline
      createdAt,          // also the window START for a minutes target
      reachedOn },        // STAMPED the first time it was hit, and never cleared. The live count
    ...                   // shows beside it when it has since slipped -- hiding a regression to
  ],                      // protect a tick would be the app flattering you

  phases: [                // a goal's blocks, IN ORDER -- array position is the phase order
    { id, goalId, kind: 'weight', label,
      weeks,                           // the LENGTH. Start dates are DERIVED by running sum from
                                       // goal.startDate, never stored -- see src/app-phases.js
      direction: 'deficit'|'maintain'|'surplus',  // carries the sign
      ratePctPerWeek,                  // unsigned magnitude, %bw/wk, rounded to 2dp
      calorieTarget,                   // null | number. While set, beats STATE.diet.tdee as what the
                                       // Diet log compares against -- see calorieTargetForDate()
      calorieSetOn,                    // null | 'YYYY-MM-DD'. When you last set/accepted/declined a
                                       // target; the weekly drift re-check counts from here
      // -- exercise blocks (kind: 'exercise') carry a plan instead of the four fields above --
      exercisePlan,                    // { 0..6: [{id, kind, refId, minutes}] }. kind is 'workout'
                                       // or 'skill'; minutes only means anything on a skill.
                                       // Seeded as a deep COPY of the
                                       // plan in effect where the block starts -- NEVER a shared
                                       // reference, or editing the new block rewrites the old one
      deloadTrailing,                  // undefined|true = last week is a deload; false = off. Applies
                                       // at DISPLAY time only; the saved workout is never edited
      deloadStyle,                     // { setsPct, repsPct, weightPct (50-100), accExercises }
      activeRestWeeks,                 // LEADING weeks of active rest. Week 1 = a real deload of the
                                       // OUTGOING plan; later weeks carry no plan at all
      createdAt },
    ...                                // migrateState() drops any phase whose goal is gone
  ],
  diet: {
    tdee: null | number,
    proteinG: null | number, fatG: null | number, carbG: null | number,
    calc:  { weight, weightUnit, sex, height, heightUnit, age, activity },  // TDEE calculator inputs
    macro: { energy, energyUnit, weight, weightUnit, proteinPerUnit, fatPerUnit, carbPerUnit },  // macro calculator inputs
    meals: [ { id, name, unitSystem, items: [{id, foodId, qty, unit}], createdAt, updatedAt } ],  // saved meals, Meal Builder
    // mealPlan: RETIRED. Every plan belongs to a PHASE (phase.mealPlan, phase.exercisePlan), and a
    // plan is keyed by position in the phase's ROTATION -- slot 0 is the phase's first day, a date
    // resolves to daysSinceStart % phase.workoutRotationDays -- or, for meals when
    // phase.mealRotation is 'week', by absolute weekday. Read through plannedWorkoutsOn(date) /
    // plannedMealsOn(date), never by indexing a plan yourself: a weekday index silently assumes a
    // seven-day rotation. Workout logs are keyed (session ordinal, workoutId) -- the Nth time you
    // did that workout -- derived when a log opens, never a global counter. See app-phases.js
    // "Rotations" and app-state.js "Which cycle a session is".
  },

  // ---------------- SCHEDULE / DAILY LIFE ----------------
  life: {
    dailyLog: {},          // date -> { [anchorId]: true,          (fixed daily habit completion)
                           //           sleepHours, sleepQuality,  // AM quick-log chips
                           //           restingHR,                 // bpm; AM, added 2026-09-15
                           //           bpSystolic, bpDiastolic,   // mmHg; written and cleared
                           //                                      // TOGETHER -- half a reading
                           //                                      // is not a reading
                           //           steps, waterMl }            // PM quick-log chips
                           // Sparse and freeform -- see LOG_FIELDS in app-home.js for the whole set
                           // and setOrClear() for how a field is written/cleared. All of these plus
                           // weightLog's weight/bodyFatPct/bodyWaterPct feed the Body tab's trend
                           // chart via WEIGHT_METRICS + metricSeries() in app-body.js.
    periodicLog: {},        // anchorId -> last-done date string     (weekly/periodic check-ins)
    anchors: [ { id, start: 'HH:MM', end: 'HH:MM', label, detail } ],   // user-editable, seeded from DEFAULT_DAILY_ANCHORS
    periodic: [ { id, label, cadenceDays, cadenceLabel } ],             // seeded from DEFAULT_PERIODIC_ANCHORS
    schedules: [ { id, name, days: [0-6], wakeStart, wakeEnd, bedStart, bedEnd,
                    activities: [{id, start, end, title, description}] } ],  // Schedule -> Setup -> Schedule Builder
    // RETIRED 2026-09-15. Guitar became the first real Skill (STATE.skills). This is read ONCE by
    // migrateGuitarToSkill() and then left alone -- the screens went, the data stays, so a mapping
    // that turns out wrong can be redone against the original. Nothing writes these maps any more.
    guitar: { chordStatus: {}, songStatus: {}, techStatus: {},          // status: 0 none / 1 learning / 2 learned,
              practiceLog: [], chordLearnedDate: {}, songLearnedDate: {},  // all keyed by ARRAY INDEX into the
              migratedToSkill },   // stamped once, so the carry-across can never run twice
    skinCycleStart: null | dateString,   // 4-night skincare rotation start (Longevity)
    supplementLog: {},                    // date -> { [suppName]: true }
  },

  // ---------------- NOTES ----------------
  // RETIRED as of 2026-09-17 and never written to again — the pre-migration copy, kept on purpose.
  // migrateNotesToEntries() (src/app-entries.js) reads it once and leaves it exactly as it was; a
  // migration that deletes its own source has no way back if it turns out to have mangled
  // something. Safe to drop only once the move has been confirmed against real data.
  notes: [
    { id, date, createdAt, title, bodyHtml,   // bodyHtml is sanitized rich text
      tag,                                     // one of NOTE_TAGS keys: idea | todo | win | issue | reflect | general
                                                //   ('win' currently displays as "Experience" — labels are
                                                //   overridable per-user via settings.noteTagNames)
      photos: [ 'data:image/jpeg;base64,...' ] },
    ...  // older entries may only have a plain `text` field and/or no `photos`
  ],

  // The live Notes section. ONE record shape for all six kinds of entry, which is what lets
  // search, sort, tagging, linking and checklists each be written once — see src/app-entries.js
  // and docs/NOTES_SPEC.md. Everything starts as a Quick note and earns a type later.
  entries: [
    { id,
      type,                 // 'quick' | 'journal' | 'writing' | 'travel' | 'recipe' | 'hub'
      title,                // optional — the UI falls back to the body's first line
      body,                 // light Markdown as PLAIN TEXT; `[[id]]` tokens link to other entries
      fields: {},           // per-type template values (recipe: ingredients/servings/time/steps),
                            //   plus `unsorted` for text Convert couldn't place
      tags: [],             // freeform, lowercase, no '#', no duplicates
      favorite,
      links: [],            // app-links.js's cross-entity [{type, id}] — an entry-to-entry link is
                            //   {type:'note', id}. NOT a second link array; see NOTES_SPEC's header
      photos: [],
      hubItems: [],         // hubs only: ordered [{id, note}] — array order IS display order, and
                            //   `note` is that member's line of context, owned by the HUB (the same
                            //   entry in two hubs needs two different reasons for being there)
      createdAt, updatedAt, // updatedAt drives the "Edited" sort; touchEntry() is the only writer
      deleted },            // tombstone, so a deletion survives a sync instead of being re-pulled
    ...
  ],
  reminders: [ { id, date, time, title, notes, createdAt } ],
  // Confirmed ingredient-name -> foodId, so a name only has to be matched once ever. Keyed by the
  // NORMALISED name (lowercase, punctuation stripped) — see normaliseFoodName() in
  // src/app-recipe-match.js, which is applied to both sides of every comparison.
  // Lives under STATE.diet; listed here for findability.

  // ---------------- BUDGET ----------------
  budget: {
    monthlyIncome: 0,       // base recurring take-home, all sources combined
    recurring: [             // flat list of monthly bills/subscriptions — config, not month-scoped
      { id, name, amount, category,   // category is a key into BUDGET_CATEGORIES
        active,                        // counts toward the budget bar's reserved slice when true
        isSavings },                   // true = this outflow is savings/investment, not spending —
                                        //   rendered with the --savings color instead of --bad, and
                                        //   split out into its own budget-bar segment + legend line
    ],
    incomeLog: {},           // 'YYYY-MM' -> [{id, date, amount, source}]   — one-off additional income
    incidentals: {},         // 'YYYY-MM' -> [{id, date, amount, category, note}]  — one-off spending
  },
}
```

## Notable cross-references

- `BUDGET_CATEGORIES` (Housing, Utilities, Insurance, Subscriptions, Debt, Transport, Groceries,
  Dining, Entertainment, Shopping, Health, Other) is a fixed color-coded list, not user-editable.
- `NOTE_TAGS` (`idea`, `todo`, `win`, `issue`, `reflect`, `general`) has a fixed set of *keys* and
  default colors; only the display *label* is user-overridable per-key via
  `settings.noteTagNames`. The `win` key's shipped default label is now "Experience" (renamed
  from "Win") — the key itself was left unchanged so it stays stable across saves.
- `AESTHETIC_ACCENTS[aestheticKey]` and `AESTHETICS` are **not** part of `STATE` — they're
  static config objects in code, not user data. Only the *chosen keys* (`settings.aesthetic`,
  `settings.accentByAesthetic`) are persisted.
- Any field introduced for a new feature should follow the existing convention: canonical units
  (lb/cm) stored, display-unit conversion at render time; dates as `'YYYY-MM-DD'` strings; IDs via
  the shared `uid()` helper.


## STATE.workoutSwaps (stage 5)
`[{ id, date, fromId, toId }]` -- on `date`, planned workout `fromId` is replaced by `toId`. OFF days are
`life.scheduleExceptions` (scheduleId null) with `reason` ('holiday'|'travel'|'sick'|'custom') and, for
custom, `calories` ('maintenance'|'plan'|number) and `training` ('skip'|'keep').


## STATE.mealPlans (BUILDER > Meal plans)
`[{ id, name, tag, layout, week, split, createdAt }]`. `tag` is `'' | 'cut' | 'bulk' | 'maint'`, a label for searching only. `layout` is
`'week'` (`week`: days 0–6 by weekday, Sunday 0) or `'training'` (`split`: 0 training day, 1 rest day); both are kept so switching loses
nothing. Entries are `{ id, mealId }`, as in a block's own `mealPlan`. A nutrition block uses one through `mealPlanId` (a link, not a
copy); without it the block's own `mealPlan` and `mealRotation` apply. A training day has lifting or cardio planned (`isTrainingDay()`).

## STATE.extraWorkouts (WEEK screen)
`[{ id, date, kind: 'workout' | 'stack', refId }]` -- a workout added to one day with +. `plannedWorkoutsOn()` appends them,
also on days off. No log exists until it is opened. Food log items ticked off a planned meal carry `pid`, the plan entry's id
(beside `g` / `gname`, the group and name of the meal they came in).


## STATE.retestTests / STATE.retestResults (retest checklist)
`retestTests`: null (= DEFAULT_RETEST_TESTS) or `[{ id, group, name, kind: 'reps'|'sec'|'len'|'deg', lower?, hint? }]`.
`retestResults`: `[{ id, testId, date, value, note, step? }]` -- one per test per Retest block; lengths in cm;
skills use testId `ladder:<id>` and record the step tested. See `src/app-retest.js`.
