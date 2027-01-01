# Programs: spec

Settled with the user 2027-01-01. Programs own training; Phases become diet only. Status per part below.

## Part 1: run programs (shipped)
`src/app-program-runs.js`. Start dates, several at once, RUN AGAIN with CHECK YOUR WEIGHTS, shared deloads,
locked order after a first start. Runs sit alongside the Phase's own training plan until part 3.

## Part 2: RP programs (shipped)
`src/app-rp-program.js`. Running a template with another goal shifts its starting sets by that goal's landmarks, for
that run only. The user builds their own: **no pre-built RP templates for now** (decided 2027-01-01).
- **Length:** 8 weeks by default (7 hard + 1 deload), 4 to 10 selectable, deload included.
- **PUSH A WEEK:** in the last hard week, up to twice on any length (12 at most). Warn if reps are dropping;
  never block. **DELOAD EARLY** any time.
- **RIR by hard week:** 3 weeks: 3,2,1. 7: 4,3,3,2,2,1,1. 9: 4,4,3,3,2,2,2,1,1. Pushed weeks 0. An exercise with
  its own RIR keeps it. "Coming back" option: starts low, never below 2 RIR, for a first program.
- **Deload:** half sets and reps all week; half weight too in the second half of the week.
- **Goal:** Cut / Maintain / Bulk per program, filled in from the diet Phase. If the diet changes partway, the looser
  of the two limits applies, with no prompt or warning (decided 2027-01-01).
- **CHECK-IN, a screen before the workout:** one soreness tap per muscle since it was last trained in any program
  (not sore / healed early / just in time / still sore). When sets should change, a dropdown opens with that
  muscle's exercises and - / + on each, best candidate marked. Only exercises already in
  that day's workout: no adding a new one for 1 or 2 sets (decided 2027-01-01). SAVE & CONTINUE opens the workout, blank or not.
  Skipped in week 1 and on deloads.
- **End of workout:** one performance rating per muscle (easier / as planned / harder / couldn't match last week),
  filled in from weight, reps and RIR; editable.
- **Set changes are per MUSCLE, not per exercise:**

  | | Easier | As planned | Harder | Couldn't match |
  |---|---|---|---|---|
  | Not sore | +2 | +1 | hold | light session |
  | Healed early | +1 | +1 (hold on a Cut) | hold | light session |
  | Just in time / still sore | hold | hold | hold | light session |

  At most +2 per muscle per week; about 12 sets per muscle and 25 in total per session. Light session = half sets
  and half reps, that day only. Over half the muscles light within two weeks: suggest DELOAD EARLY.
- **Only RP programs change sets.** GZCL and 5/3/1 sets still count towards the landmarks.
- **Landmarks** (`defaultMuscleLandmarks`) are direct sets per week; no half-counting of indirect work. Cut:
  MEV x 7/6, MRV x 0.9. Bulk: MEV x 5/6, MRV x 1.1. Loops that aren't 7 days convert to a weekly average.
- **Learning:** note the set count where performance dropped (sets of 5+ reps only). After 2 to 4 programs, offer
  to change MRV, towards `mrvMax`. Never automatic. A week can be marked "off".
- **Builder tips, never blocks:** a live line per muscle (sets, days, when it would reach the limit); too low, too
  high, too much in one day, fewer days than `freq`. No "missing muscle" flag.

## Part 3: PLAN screen (on hold, user's call 2027-01-01)
Replaces the PHASES tab: one timeline with a row for diet, each program and special weeks. Existing training blocks
become a running program. Keep a backup; remove the old screens only once the new ones match day for day.

## Part 4: library (5/3/1 templates shipped: `src/app-531-templates.js`)
Templates stay open-ended: main lifts and rep ranges are set, accessory movements are the user's (decided 2027-01-01).
C25K, GZCL, and 5/3/1 BBB, Boring But Strong and SSL leading into FSL. Sets, reps and schedule only, never book text.

## Full 5/3/1 programs (2027-01-01)
- All cardio is optional. Sled and vest work is pre-picked and marked recommended because the book prescribes it; accessories
  aren't, except where a program names the exact movement (Krypteia, the timed tests, Kroc rows, WaLRUS).
- Krypteia is two programs: part 1 is leader-only with the training max held, parts 2 and 3 are a normal 2 + 1.
  Expert Mode is the repeat version: parts 2 and 3 with both accessories after every set.
- Programs that alternate two workouts over three days use a 14-day loop, so their light week is one session of each.
- Cardio that changes between leader and anchor is two entries with `when`, worked out from the calendar, not from what's logged.
