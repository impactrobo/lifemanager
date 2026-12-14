# Phases & Blocks — spec

**Status: approved 2026-12-13. Stage 1 (repeats + duplicate) shipped. Stage 2 (model, converter, resolvers) shipped. Stage 3a (switch-over + Current Phase screen) shipped. Stage 3b (NEW PHASE with a timeframe, blocks inside it, planned Phases) shipped. Stage 3c (Past Phases summaries + SO FAR) shipped. Stage 4 (block types: auto/pinned calories, Diet break, Reverse ramp, Retest) shipped. Stage 5 (OFF days + one-off swaps) shipped. Retest checklist shipped.**

> **3b decisions (2026-12-14), superseding the guided-setup section below:** a Phase is a TIMEFRAME
> (start + length in weeks) created with NEW PHASE; its tracks start EMPTY and you build blocks inside
> it; unplanned weeks and blocks running past the end are SHOWN, not auto-fixed; no automatic
> open-ended Phase on a fresh install (Phases and the planners prompt NEW PHASE; calories sit at
> maintenance and the last plan carries); status is DERIVED from dates -- the Phase governing a date
> is the latest one to have started by then, so a planned Phase takes over on its start date and past
> dates keep their own Phase's plan. It replaces "week flags" (section 6) and
reshapes "date overrides" (section 10) in `docs/TRAINING_PROGRAM_SPEC.md`, and covers the Phase
builder overhaul those raised.

## Why

What exists today is two goals (one weight, one exercise), each with its own chain of "phases". It
works, but:

- There's no single "my 6-month plan" object. It's split across a weight goal and an exercise goal
  that each start on their own date.
- Diet breaks, reverse steps, retests and deloads were going to need **week flags** inside phases.
  That's a third layer, and it overlaps with what a phase already is.
- Setup is a set of editors. There's no guided path from "I want to cut 25 lb by June" to a full
  timeline.
- A workout can appear once per rotation, which blocks "45 min uphill treadmill, 5× a week".

## The model in one picture

```
PHASE  "6-Month Cut & Health"   starts 2026-12-14 (or "Today")   target 165 lb by 2027-06-13
├── NUTRITION TRACK
│     Cut 10w ─ Diet break 2w ─ Cut 8w ─ Reverse 2w ─ Maintain 4w
└── TRAINING TRACK
      Block 1 5w ─ Deload 1w ─ Block 2 5w ─ Retest 1w ─ Block 3 6w ─ Deload 1w ─ Block 4 7w
```

- A **Phase** is the overall plan. It replaces goals.
- It has two **tracks**, and each track is a row of **blocks** that run back to back.
- The tracks have their own block lengths, so diet changes and training changes don't have to fall
  on the same week.
- **No flags.** Every kind of special week is a block of its own: Diet break, Reverse, Deload,
  Retest, Active rest. A 1-week Deload block is a flag that can't fall out of sync.

## Phase

| Field | Notes |
| --- | --- |
| `name` | "6-Month Cut & Health" |
| `startDate` | A date, or "Today" (stores today's date when you confirm). It can be in the future, so you can plan ahead. |
| `targetWeightLb`, `targetDate` | Optional. Same meaning as today's weight goal: the destination and the deadline. |
| `startWeightLb` | Taken from the trend weight at the start, editable. |
| exercise targets | Today's `exTargets` move here (`phaseId` replaces `goalId`). |
| `status` | `planned` (start date in the future) · `active` · `ended` · `archived` |

Rules:

- **One active Phase at a time.** Any number can be `planned`, queued by start date.
- Starting a planned Phase early ends the active one, after a confirm.
- A Phase **ends** on the later of its two tracks' end dates.
  - If nothing is queued after it, **calories hold at maintenance** and the last training block's plan
    keeps running.
  - Both the Daily screen and the workout section then show an **OUT OF PHASE** banner with three
    actions: **PLAN NEXT PHASE**, **EXTEND** (adds weeks to the last blocks) and **DISMISS FOR A WEEK**.
- Dates are still **derived, never stored**. A block stores its length, and every start date is a
  running sum. Extending a block pushes everything after it, exactly as it does now.

## Nutrition track

| Block kind | Calories (auto) | Has |
| --- | --- | --- |
| **Cut** | maintenance − (rate × bodyweight × 3500 ÷ 7) | `ratePctPerWeek` |
| **Bulk** | maintenance + (rate × bodyweight × 3500 ÷ 7) | `ratePctPerWeek` |
| **Maintain** | maintenance | — |
| **Diet break** | maintenance (carbs carry the increase) | — |
| **Reverse** | climbs in **weekly steps** from the previous block's target to maintenance | — |

- "Maintenance" means the rolling TDEE estimate (`rollingTdeeEstimate()`), falling back to
  `STATE.diet.tdee`. It's the same source used now.
- **Auto is the default.** The target re-computes as the TDEE estimate moves, using the existing
  weekly drift re-check. That means it re-offers a change rather than silently moving it under you,
  same as today.
- **PIN** a number on any block to override it. A pinned block never auto-changes.
- **Reverse example:** cutting at 1,850 kcal, maintenance 2,450, and a 3-week Reverse. That gives 2,050 in week 1,
  2,250 in week 2 and 2,450 in week 3. The step is (maintenance − start) ÷ weeks, rounded to 10 kcal.
- The **meal plan** stays on nutrition blocks, where it lives now (`phase.mealPlan` today).
- Rate guidance keeps today's advisory bands, including the mini-cut rule. Those bands are reference
  points, never limits.

## Training track

| Block kind | Plan | Notes |
| --- | --- | --- |
| **Training** | its own rotation plan | Seeded as a **copy** of the previous block's plan, never a shared reference (the existing rule). |
| **Deload** | the previous block's plan, scaled by `deloadStyle` | Replaces `deloadTrailing`. P-Zero workouts still opt out by default. |
| **Retest** | a plan plus the retest checklist | The checklist itself is spec section 9 and lands later. Until then this is a training block that's labelled and highlighted. |
| **Active rest** | none, or light | Replaces `activeRestWeeks`. |

- **Deload calories:** the existing cross-track rule stays. During a Deload block, calories go to
  maintenance *unless* the nutrition block covering that week is pinned. Each Deload block has a
  "Keep my nutrition target" toggle to turn the rule off.
- **Changing workouts after week X** is a new Training block. **DUPLICATE WORKOUT** makes
  "Upper A v2" (a deep copy with a new id, so v1's history stays exactly what it was), and you
  swap it into the new block.
- **Ladders** move up independently of blocks. A block change doesn't reset a ladder.

## Guided setup ("NEW PHASE")

A full-screen, step-by-step flow. BACK keeps everything entered so far.

1. **Name & start**: name; start date with **TODAY** / **NEXT MONDAY** / pick a date.
2. **Goal**: cut / maintain / bulk; target weight and/or target date. It shows the required rate
   and its advisory band live.
3. **Nutrition blocks**: starts with one block covering the whole Phase at the required rate. Quick
   adds: **+ DIET BREAK**, **+ REVERSE**, **+ MAINTAIN**. Lengths can be stepped ±1 week. A bar
   shows how the blocks fill the Phase and whether they still reach the target.
4. **Training blocks**: starts with one Training block on your current plan. Quick adds:
   **+ DELOAD EVERY N WEEKS** (fills them in), **+ RETEST**, **+ NEW BLOCK**. Each block shows its plan
   in one line, with an EDIT PLAN link to the existing Planner.
5. **Review**: both tracks on one timeline with dates, plus calories by week. Then **START** (or
   **SAVE AS PLANNED** for a future date).

After setup, the Phase screen shows the same two-track timeline. Tap a block to edit, drag or ±
its length, insert or delete it. The step-by-step flow is only for creating a Phase.

## Date overrides (on the calendar, not in the Phase)

> **As built (stage 5):** there is no separate `dayOverrides`. An OFF day IS the calendar's existing
> day-off mark (`STATE.life.scheduleExceptions` with `scheduleId: null`) plus a `reason`
> (holiday / travel / sick / custom; custom carries `calories` and `training`), so schedule, workouts,
> meals and calories can't disagree. A rest day is skipped, not shifted. Swaps live in
> `STATE.workoutSwaps`. Set from the Daily screen's ⋯ per day. See `src/app-day-off.js`.

A holiday or a trip is tied to a date, so it lives on the calendar day and doesn't move when a
block is extended.

`STATE.dayOverrides: [{ date, nutrition: 'maintenance' | number | null, training: 'optional' | 'rest' | null, note }]`

- `calorieTargetForDate()` checks the override first, before any block.
- `training: 'rest'` hides that day's planned workouts. `'optional'` shows them greyed out.
- Set from the day view: **⋯ → HOLIDAY / TRAVEL**.

## Repeats and duplicates (small, independent)

- **Repeats:** Cardio, Mobility and Warm-up workouts may appear **more than once per
  rotation**. Weights keep the once-per-rotation rule. Logging already supports it, because each
  session gets its own session number. This lifts the guard in `setPlanEntryRef()` for those types. Program auto-fill (C25K
  etc.) still places each session once, since its sessions are distinct.
- **Duplicate workout:** a builder button. It deep-copies the workout with new exercise ids and
  names it "<name> v2". Logs, cues, ladder positions and history are untouched. Cues follow lifts,
  so the copy shows them too.

## Migration (runs once in `migrateState()`, idempotent)

> **Corrected in stage 2.** The first draft of this table was written from `DATA_MODEL.md`, which was
> stale: goals were already gone (`migratePhasesToOneTimeline()`), and today's app has **one timeline
> of phases** anchored at `STATE.phaseOrigin`. Each phase holds *both* the diet (`weightGoal`,
> `calorieTarget`, `mealPlan`) *and* the training plan (`exercisePlan`, rotation, deload settings).
> The conversion is `programsFromLegacy()` in `src/app-programs.js`.

| Today | Becomes |
| --- | --- |
| `STATE.phases` + `STATE.phaseOrigin` | **One** active Phase ("My plan") starting at `phaseOrigin`, with both tracks starting the same day. |
| Each phase's diet | **One nutrition block**, same weeks. The kind comes from `weightGoal.direction` (Cut / Maintain / Bulk). With no weight goal it's **No target**. A `calorieTarget` you'd set is **pinned**, and per-week rates (`weekRates`) carry over. |
| Each phase's training | Training blocks totalling the same weeks: **[Deload (active rest wk 1)] [Active rest] [Training] [Deload]**. |
| `activeRestWeeks` (leading) | A Deload block (runs the *outgoing* plan, lighter), plus an Active rest block for any further weeks. |
| `deloadTrailing` (last week, on by default) | A 1-week Deload block that runs the Training block's plan on its rotation. |
| 8-day (or any non-7) rotation after active rest | The Training block keeps its old anchor (`rotationAnchorDays`), so no workout moves a day. |
| Active rest + deload filling the whole phase | The Deload block carries that phase's plan itself (`planFrom: 'own'`). |
| Meals on the workout rotation | The nutrition block keeps that rotation length, anchored at its own start (= the old phase start). |
| Perpetual last phase | An open-ended last block on both tracks. |
| Finite last phase | Carries on past its end, as now. Calories go to maintenance (TDEE), which is today's behaviour and the spec's "OUT OF PHASE" rule. |
| `STATE.phaseShelf` | **Saved blocks**: a nutrition + training pair each. |
| Target weight / date | None exists today, so these start empty. New Phases can set them. |

- Workout logs are keyed by workout and session number, so **no log moves**.
- `test_programs_equivalence.js` converts three deliberately awkward timelines and checks **every
  day** against today's resolvers. It checks planned workouts and meals, deload, maintenance,
  active rest, deload style, calories and planned rate, and every day matches.

## Code shape

- `STATE.programs: [{ id, name, startDate, targetWeightLb, targetDate, startWeightLb, status,
  nutrition: { offsetDays, blocks: [...] }, training: { offsetDays, blocks: [...] }, createdAt }]`
  - "programs" in code avoids a clash with today's `STATE.phases` during migration. The screen says
    "Phase" throughout.
- A block: `{ id, kind, weeks | null, ...kind fields }`. Nutrition blocks carry `ratePctPerWeek`,
  `calorieTarget`, `pinned` and `mealPlan`. Training blocks carry `exercisePlan`,
  `workoutRotationDays`, `deloadStyle` and `keepNutrition`.
- These resolvers keep their **names and signatures** and read the new model instead:
  - `phaseForDate()`, `calorieTargetForDate()`, `exercisePlanInEffect()`, `mealPlanInEffect()`
  - `dateIsDeloadWeek()`, `plannedWorkoutsOn()`
  - Every screen that only reads through them needs no change.
- New file `src/app-programs.js` for the Phase screen and the step-by-step setup, so `app-phases.js`
  doesn't grow further. Each stage below deletes old editor code rather than leaving it alongside.

## Build stages (one PR each)

1. **Repeats + Duplicate workout.** Small and independent. Ships first.
2. **Model + converter + resolvers** *(shipped)*. `src/app-programs.js`. Not persisted or wired in
   yet. Proven equal to today's resolvers day by day. Stage 3 switches over when the new screens land,
   so the old editors never have to write to two models at once.
3. **Phase screen + guided setup**, split by agreement into **3a** *(shipped)*: switch-over, the
   CURRENT screen (two tracks of block cards, block editor, EDIT PLAN / EDIT MEALS, OUT OF PHASE);
   **3b**: guided NEW PHASE setup and planned Phases; **3c**: PAST Phases with start → end summaries
   per block and overall (bodyweight via the 7-day trend; every logged exercise first vs last session,
   plus bests). Kept from the old screen by choice: the extreme-cut notice and the calorie re-offer.
   Dropped by choice: the shelf, Compose, and per-week rates (a different rate is a different block).
   Original stage 3 text: The two-track timeline, the step-by-step creation flow, and the
   OUT OF PHASE banner. The old goal/phase editors are removed.
4. **Block kinds:**
   - Diet break, Reverse (stepped), PIN, and auto calories from the TDEE estimate.
   - Deload and Active rest as blocks.
   - Retest as a labelled block.
5. **Date overrides** on the calendar.

## Open questions (decide during stage 3, defaults in brackets)

- Can the training track run **longer** than nutrition, e.g. a final deload past the cut?
  [Yes. The Phase ends at the later track.]
- Should **Reverse** default to 2 weeks or be computed from the size of the calorie gap
  (~100–150 kcal/week)? [Computed, editable.]
- How long should **OUT OF PHASE** stay dismissed? [7 days, then it shows again.]
