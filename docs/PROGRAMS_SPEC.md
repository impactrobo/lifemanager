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

### RP blocks (2027-01-01, `src/app-rp-blocks.js`)
The RP version of leaders and anchors, checked against RP's own spreadsheets (general rules only; no template is
copied). Hypertrophy 1, Hypertrophy 2 (identical), Metabolite, then Resensitization or Active rest, and round again.
Each block is one run; the next is filled in and any other can be picked.

| | Weeks (with deload) | Reps | RIR | Weight a week | Sets | Rest |
|---|---|---|---|---|---|---|
| Hypertrophy | 4 to 10, usually 8 | as saved | the table above | +2% | check-in, up to +2 | yours |
| Metabolite | 4 to 6, usually 5 | as saved, you choose | 3,3,2,1 | +2.5% | start +2 a muscle, then check-in, up to +1 | 60 s |
| Resensitization | 3 to 6, usually 4 | as saved, you choose | 3,3,2 | +5% | down to MV; only ever lowered | yours |
| Active rest | 1 or 2, no deload | 5 to 10 | easy | none, half weight | 2 per muscle, once a week | yours |

- **ADJUST FOR THIS BLOCK**, on the start form for Metabolite and Resensitization: sets, reps and lift for each exercise,
  starting from Hypertrophy's sets, for that block only (`run.rp.ex`). Nothing edits the saved workout.
  - Metabolite: muscles at MEV or more start 2 sets a week higher, never past the limit. Others are left alone, and
    muscles not in the program aren't mentioned.
  - Resensitization: muscles above MV come down to it, keeping 1 set of each exercise; you can go to 0. After that sets
    never go up. The check-in takes 1 off a muscle that's still sore or couldn't match last week.
- **Swaps** are logged as that day's SUB with `block` set, so both lifts keep their own history and the old one is back
  when the block ends.
- **Compound or isolation** is guessed from the name; MOVEMENT in the workout editor overrides it (`ex.kind`).
- **SETS BY REP RANGE** shows the week's sets at 5-10, 10-20 and 20-30 (by the midpoint of each rep range, so 8-12 is
  10-20) beside a guide.
  Hypertrophy 25/50/25 (the book's starting split), Metabolite 15/35/50 (the book's third block in a row),
  Resensitization 75/25/0 (ours; the book says "mostly" 5-10). Shown as Target and Current side by side. Current turns orange up to 10 points over, red past that.
- **Reps never change by themselves between blocks** (decided 2027-01-02). Each exercise has a dropdown of the three ranges,
  in the workout editor (with Custom for anything else) and when starting a block. New RP exercises start at 10-20.
  Active rest is the exception: always 5-10 easy reps.
- **Metabolite supersets:** one a workout, isolation then compound, same muscle preferred. The second starts 20%
  lighter. A pre-exhaust pair counts as 1.5 sets, and the starting sets allow for it.
- **Starting weight** comes from an estimated max (weight, reps, RIR of the better of your last two ordinary sessions)
  turned back into the block's reps and week 1 RIR. Shown in CHECK YOUR WEIGHTS, yours to change.
- **Weekly increase** is a % of week 1's weight, rounded last, so small steps add up. A typed weight takes over; a
  confirmed bigger change replaces the increase instead of adding to it; a week you couldn't match, or an off day,
  holds. Only trained weeks count. Deloads use week 1's weight. Not for giant sets, holds or negatives.
- **Active rest is a deload all the way through**, so it stays out of progression and other lifting programs deload
  with it. The first session of the week with a muscle has its one exercise; emptied days leave the calendar.
- **Recovery blocks are described as a break from high volume**, not as bringing extra growth: the evidence for
  "resensitizing" is weak.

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

## GZCL programs (2027-01-01, `src/app-gzcl.js`, `src/app-gzcl-programs.js`)
- Jacked & Tan 2.0, The Rippler, UHF (5 and 9 weeks) and GZCLP. Their own style ('GZCL'), button and maxes (`STATE.gzMax`):
  nothing is listed under 5/3/1, and P-Zero is unchanged. T1 and T2 are filled in, T3 is the user's, all of it editable.
- GZCLP is not P-Zero: 5x3+, 6x2+, 10x1+, then a 5-rep-max test. P-Zero always keeps 4 sets.
- **P-Zero's numbers are the user's own, on purpose** (confirmed 2027-01-02): adapted towards bodybuilding, so T1 can be left
  out and there's room for extra T3s. T1 starts at 80% and T2 has more reps than the general GZCL guidelines. Don't "correct" them.
- Sources: the author's posts on swoleateveryheight.blogspot.com; Liftosaur's published versions for the weeks he gives
  no numbers for. Those are written as % of a 1-rep max, so most of The Rippler from week 5 and UHF's T2 and offsets are
  converted to his 2-rep max (/ 0.95, rounded). Where they disagree:
  - J&T weeks 7-10 T2B: his table (12/10/8/6) over his prose (15/12/10/6).
  - UHF 9 week 9: no second lift, as the page's text says, though it lists a block deadlift on one day.
- A lift whose variation changes partway (UHF deficit to regular deadlift) is two entries with `wk`.

## Supersets (2027-01-01, `src/app-supersets.js`)
- Every builder works the same way where it can (user's call): drag one exercise onto another under EXERCISE ORDER / SUPERSETS.
- Krypteia programs and the WaLRUS circuit keep their layout: no superset, Between sets or main-lift changes. Movements can
  still be swapped. A copy of a Krypteia workout isn't part of the program, so it can be changed.
- RP sessions count the same with or without supersets. Fewer reps after you start pairing is the user's to read (user's call).

## RP set types (2027-01-01, `src/app-set-types.js`)
- Sources: RP's hypertrophy book, plus its glute, drop set and intensity technique articles on rpstrength.com.
- Weekly count, from RP: myoreps 1 each, giant sets 2/3, a pre-exhaust pair 1.5. Fixed on the day you log it.
- Giant set: RP gives no rule for adding weight. Ours (user's call): once the total is reached it asks how it went, and "Easier"
  prompts more weight. The number of sets doesn't decide it. An RP program never adds sets to one, and it doesn't move the muscle's rating.
- Myoreps follow the program's RIR but never above 2, and can be used in any block. Rest timer waits for the last mini-set.
- A myorep set under 5 reps closes the exercise (user's call).
- No cap on sets per exercise: RP's book gives none, only that about 8 of one lift may be too many, and about 15 a muscle a session.
- A giant set's sets are an estimate for planned volume: 15 reps a set, from P-Zero's T3 (60 in 4). Yours to change.
- For all of these, a weight typed on set 1 carries to the sets after it.
- PRE-EX is an isolation lift followed by a compound that uses the same muscle, judged from the exercise names.
- Left out: down sets (user's call: too loosely defined, and a lot of adjusting mid-workout), pyramid up (not RP), occlusion (too niche), myorep match (built, then dropped by the user: "3 sets" could mean 5 or more, and RP gives no count for it), drop sets as their own type.
- RP's "resensitization" is about a month at maintenance volume, twice a week, mostly 5-10 reps, after a whole training block.
  Not built. "Metabolite" is not a phase of its own: later blocks just shift toward lighter sets.

## Guides and swaps (2027-01-01, `src/app-program-guide.js`)
- The guide starts closed (user's call). It's worked out from the workout as it is now, not stored.
- 5/3/1 accessory slots are locked by muscle. PUSH: chest, triceps, front and side delts. PULL: back, biceps, rear and side
  delts, traps, forearms. SINGLE-LEG / CORE: quads, hams, glutes, calves, abs. Neck fits none of them. Movements added
  earlier stay where they are.
- GZCL T3 shows how many to pick and nothing else: no suggested exercises (user's call).
- The GZCL programs' editor copies P-Zero's layout (user's call): a panel per tier, tempo, and EXERCISE ORDER / SUPERSETS.
- GZCL tiers have P-Zero's add / remove buttons, within what the author suggests (`GZ_COUNTS`): one T2 and 1-3 T3s, or
  2-3 T2s and at least 3 T3s in Jacked & Tan 2.0. 5/3/1 has no such limit: the books count reps, not movements.
