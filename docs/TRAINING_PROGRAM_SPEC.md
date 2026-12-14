# LIFEMan Training Program — Feature Spec

As of 2026-12-13. Written against commit `ef34e1d` (2026-12-06). Sources of truth for the
training content: the shared Claude Docs **"6-Month Cut & Health Plan — LIFEMan Program"** and
**"Gymnastics Progressions Blueprint — LIFEMan Bodyweight"** (main tab + Mobility workouts tab).
Re-export this file if those docs change.

**Build status: sections 1 (skill ladders — 18 ladders, ladder slots in any exercise-list workout, per-step Setup field, move-up / step-back prompts inside the exercise; built-in ladders with editable targets only), 2 (richer set logging), 3 (interval timer + voice cues) 4 (Cues — per lift in `STATE.liftCues`, replacing setup notes; workout Notes show last session's note as a grey placeholder) and 5 (preset routines — warm-ups, mobility, grip, plyometrics; morning/evening slots dropped by choice, since workouts go on the calendar and a phase can hold several per day) shipped
2026-12-13; the rest not started.** Section 2 departures: schemes are set types (Hold, Negatives)
rather than a separate `method` field; a hold's seconds are stored in `reps`; rating and pain are per
exercise per session (`entry.quality`, `entry.pain`), not per set; `contacts`, `partial`, `gtg` and
`side` are not built yet. Where the code and this document disagree once building starts,
the code wins and the divergence is recorded in `docs/ROADMAP.md`, as with NOTES_SPEC.md.

## Overview

LIFEMan already runs lifting blocks (GZCL tiers, RP-style volume, the lift library, training
maxes), weight phases (cut / maintain / bulk with rate and calorie targets, deloads at maintenance
calories), cardio slots (steady and Interval styles), mobility and warm-up workouts, and a manual
rest timer. This spec adds what the 26-week plan needs on top of that:

1. Bodyweight / skill ladders as an exercise type
2. Richer set logging (holds, tempo, negatives, assistance, quality, method)
3. **An automated interval timer with voice cues (HIIT, holds, tempo)**
4. Cues dropdown per exercise
5. Preset routines (mobility, grip, plyometrics)
6. Program-level week flags (deload, retest, diet break, reverse steps)
7. Morning / evening session slots, gym fallback, missed-session rules
8. Check-in rules engine and daily 1–5 scores
9. Retests and milestones
10. Holiday / date overrides
11. Dashboards (skill map, relative strength, mobility benchmarks)

**Principles (unchanged from the rest of the app)**

- Local-first, no build step, classic `<script>`s, no new dependencies.
- Timers are stored as END TIMES, never counters (same reason as the skill focus timer and the
  rest timer: phones throttle `setInterval` once the screen locks).
- Suggestions, never silent changes: the rules engine proposes a calorie or deload change and
  you accept or dismiss it.
- Every new STATE field goes into `defaultState()`, the `loadState()` merge, `AppState` in
  `types/app.d.ts`, and `docs/DATA_MODEL.md`.

## What already exists and gets reused

| Need | Existing piece | File |
| --- | --- | --- |
| Cut / maintain / bulk blocks, calorie per phase, deload calories | Phases (lengths stored, dates derived) | `app-phases.js` |
| T1/T2/T3, AMRAP, stage changes | GZCL logging | `app-train-log.js`, `app-train-setup.js` |
| One durable identity per movement | `LIFT_LIBRARY`, `STATE.liftMaxes`, `STATE.liftNotes` | `app-lifts.js` |
| Interval cardio definition | `rounds` / `workSeconds` / `restSeconds` on cardio workouts | `app-state.js`, `app-train-setup.js` |
| Timer pattern (end time + sound + vibrate) | Rest timer, skill focus timer | `app-state.js`, `app-skill-session.js` |
| Mobility / warm-up sessions | `exercises[]`-shaped workout types | `app-train-log.js` |
| Weigh-ins, measurements, photos | Weight log, body | `app-body.js`, `app-weight-plan.js` |
| Weekly summary surface | Weekly review | `app-review.js` |

## 1. Bodyweight / skill ladders

A **ladder** is an ordered list of variations of one movement family. Progress is the variation
first, then reps / hold / load inside it.

- Ladders: pulling (incl. muscle-up and one-arm branches), pushing (push-ups, dips), handstand
  (balance + HSPU), L-sit → V-sit, core, legs (pistol, shrimp, Nordic), front lever, back lever,
  planche, rings strength, plyometrics. Contents: the Blueprint doc.
- Each step: name, OG level (string, may be a range or "approx."), method, prescription, unlock
  criterion, regression step, assistance options, cues.
- A ladder step can be placed in a GZCL slot (e.g. weighted dips as T1) or a T2/T3 slot, so
  bodyweight work rides the existing tier logic.
- **Relative load:** a `bwMultiple` = (bodyweight + added load) ÷ bodyweight, using the latest
  weigh-in, so OG-style targets ("L4 at 1.2× BW") recompute as you cut.
- **Unlock check:** after a session, if every logged set meets the step's `unlock`, and quality
  ≥ 4, twice in a row → prompt "Move to the next step?". Three sessions under prescription, or a
  pain flag → suggest the regression step.
- Distinct from the existing **Skills** (guitar-style spaced repetition). Different model,
  different screen; do not merge.

```json
{
  "ladder": {
    "id": "front_lever",
    "name": "Front lever",
    "pattern": "horizontal_pull",
    "armType": "straight",
    "steps": [
      {
        "id": "fl_tuck",
        "order": 2,
        "name": "Tuck front lever",
        "ogLevel": "L4-L5",
        "method": "isometric",
        "prescription": { "sets": [4, 5], "holdSec": [6, 10], "restSec": 120 },
        "unlock": { "metric": "holdSec", "target": 15, "sets": 3 },
        "regression": "fl_prep",
        "assistance": ["band"],
        "cues": [{ "text": "Arms locked", "source": "standard" }]
      }
    ]
  }
}
```

## 2. Richer set logging

Today a set is `{ weight, reps }`. Extend it with optional fields; absent fields mean "not used",
so every existing log stays valid with no migration.

| Field | Values | Notes |
| --- | --- | --- |
| `method` | `reps` \| `isometric` \| `eccentric` \| `assisted` \| `partial` \| `tempo` \| `load` \| `gtg` \| `contacts` | Decides which inputs the set row shows |
| `holdSec` | number | Isometrics, stretch holds |
| `tempo` | `"3-1-1-0"` | lower–pause–lift–pause, digits or `X`; validate `^[0-9X]+-[0-9X]+-[0-9X]+-[0-9X]+$` |
| `eccentricSec` | number | Negatives |
| `assistance` | `{ type: 'band'\|'feet'\|'box', level }` | Lighter band at same reps = progress |
| `addedLoadLb` | number | Belt / DB between feet / vest |
| `side` | `L` \| `R` \| `both` | Per-side drills |
| `contacts` | number | Plyometrics |
| `quality` | 1–5 | Form rating; gates unlocks |
| `painFlag` | boolean | Drives regression prompts |

Tempo is available on **every** exercise type, weighted lifts included.

## 3. Interval timer + voice cues (HIIT, holds, tempo)

**Problem:** cardio Interval workouts store `rounds / workSeconds / restSeconds`, but nothing runs
them — the timer is manual. HIIT needs an automated, hands-free run-through.

### 3a. The timer

- A **segment list** drives everything: `[{ label, kind: 'work'|'rest'|'warmup'|'cooldown',
  seconds }]`. Simple intervals expand from rounds/work/rest; exercise-based circuits (jog → high
  knees → jumping jacks → rest) are written as segments directly.
- Stored as the session's `startedAt` plus the segment list; the current segment is DERIVED from
  `Date.now() - startedAt` (minus paused time), never counted. Background, lock, return: still
  right.
- Controls: start, pause / resume, skip segment, back one segment, stop. Pause stores `pausedAt`
  and adds the gap to `pausedTotalMs`.
- Big full-screen view: segment name, time left, next segment, round x / y, progress ring.
- On finish, auto-fills `actualRounds` / `actualMinutes` on the cardio log (the fields already
  exist).
- Presets from the 6-Month plan: `1:1 ×8`, `1:1 ×10`, Norwegian 4×4 (4 min / 3 min ×4), sprint
  intervals (30 s / 3 min ×6), plus warm-up and cool-down segments. A home "DB circuit" and
  "jump rope" preset as exercise-based examples.
- Same engine runs **hold timers** (count-up with a target line) and **tempo** cues (a beep per
  tempo phase) for the set logger.

```json
{
  "intervalProtocol": {
    "id": "norwegian_4x4",
    "name": "Norwegian 4x4",
    "segments": [
      { "label": "Warm-up", "kind": "warmup", "seconds": 600 },
      { "label": "Hard", "kind": "work", "seconds": 240 },
      { "label": "Easy", "kind": "rest", "seconds": 180 }
    ],
    "repeat": { "from": 1, "to": 2, "times": 4 },
    "cooldown": { "label": "Cool-down", "seconds": 300 }
  }
}
```

### 3b. Voice cues (text-to-speech)

Use the browser's built-in **Web Speech API** (`window.speechSynthesis` +
`SpeechSynthesisUtterance`). It is free, needs no library or server, and uses the device's own
voices, so it fits the no-dependency, local-first rule.

- **What it says:** at each segment change, `"<next label> in 3… 2… 1…"` then `"Go"` / `"Rest"`.
  Halfway call on long segments ("Halfway"), and "Last round" before the final work segment.
  Example: `"Jumping jacks in 3… 2… 1… Go."`
- **Countdown timing:** schedule the "in 3" call so it ends as the segment does: start it at
  `segmentEnd - 3.5 s`, and speak "2", "1" as separate short utterances at 2 s and 1 s, so a slow
  voice can't drift the count.
- **Beeps alongside speech:** a short Web Audio tone on 3-2-1 and a longer one on "Go", plus
  `navigator.vibrate()` where supported, so the cue still lands with the sound off or the voice
  muted. Reuse the rest timer's `sound` / `vibrate` settings.
- **Settings:** voice on/off, voice choice (from `speechSynthesis.getVoices()`, which loads
  asynchronously — listen for `voiceschanged`), rate, volume, "beeps only" mode.
- **iOS:** speech must be started from a user gesture. Speak a short utterance (e.g. "Starting")
  inside the Start button's handler to unlock it for the session. Call `speechSynthesis.cancel()`
  on pause and stop.
- **Screen awake:** request a Screen Wake Lock (`navigator.wakeLock.request('screen')`) while the
  timer runs, re-request on `visibilitychange`, release on stop. Supported in all major browsers;
  on iOS, Home Screen web apps only got full support in iOS 18.4, so older iOS keeps the timer
  correct (end-time model) but the screen may lock and speech may stop. Feature-detect and fall
  back silently.
- **Text sources:** segment `label`, so an exercise-based circuit speaks exercise names with no
  extra data.

```json
{
  "settings": {
    "intervalVoice": {
      "enabled": true,
      "voiceURI": null,
      "rate": 1.0,
      "volume": 1.0,
      "countdownFrom": 3,
      "halfwayCall": true,
      "beepsOnly": false
    }
  }
}
```

## 4. Cues dropdown

- Every exercise (lift, ladder step, mobility drill, grip, plyo) gets a **Cues** section under a
  dropdown arrow on its log screen, collapsed by default.
- Data: `cues: [{ text, source: 'source' | 'standard' | 'personal' }]`. Shipped cues live on the
  library / ladder / preset record; personal cues are sparse in STATE keyed by exercise id (same
  pattern as `liftNotes`, which this generalises — migrate existing `liftNotes` text in as the
  first personal cue).
- Step-aware: a ladder shows the current step's cues; Starting Stretching shows the cues for your
  level.
- Long-press a cue to add a personal one. Readable mid-set without pausing a running timer.
- Remembers open / closed per exercise for the current session (UI state, not STATE).

## 5. Preset routines

One-tap routines that create a mobility / warm-up / grip / plyo workout pre-filled. Same idea as
`SKILL_TEMPLATES`: presets are pure data in `app-data.js`.

- **Mobility:** Daily 10, r/bodyweightfitness Skill Day (4 focuses), Limber 11, GMB wrist
  routine, Tom Merrick five, Knee Ability Zero, Molding Mobility (joint circuit + warm-up),
  Starting Stretching (9 stretches × 3 levels), Attaining the Splits.
- **Grip:** bodyweight hang ladder, forearm mass minimal, r/GripTraining Basic Routine,
  minimal-equipment routine.
- **Plyometrics:** the plyo ladder, logged in foot contacts.
- Drill fields: order, name, sets, reps or `holdSec`, `side`, `level` (for leveled stretches),
  cues, and a `filled` flag for values not given by the source (shown with †).
- Contents: the Blueprint's Mobility workouts tab and the 6-Month plan's grip and plyometrics
  sections.

## 6. Program-level week flags

> **Superseded** by `docs/PHASE_BLOCKS_SPEC.md`: special weeks (diet break, reverse, deload, retest) become blocks, not flags.

Phases already own calories and blocks. Add **week flags** inside a phase:

| Flag | Training | Calories | Notes |
| --- | --- | --- | --- |
| `deload` | Same loads, half sets, easy cardio only, skills half volume | Maintenance (existing rule) | Exists for training goals; add the auto-trigger below |
| `retest` | Adds the retest session list | Unchanged | New |
| `dietBreak` | Normal training | Maintenance (+carbs) | **New** — unlike a deload, training does not drop |
| `reverseStep` | Normal | +N kcal per week | **New** — ramps from cut to maintenance |

Flags store week numbers relative to the phase start, so extending a phase still pushes
everything out (the existing derived-dates rule).

## 7. Day structure: slots, gym fallback, missed sessions

- **Slots:** each day template has `morning` and `evening` (mobility + skills + lifting in the
  morning; cardio in the evening). Today screen lists both in order.
- **Gym fallback:** a "No gym today" button swaps the day's gym workout for its declared home
  version (Lower A → home leg session; bike HIIT → jump rope / DB circuit preset).
- **Missed sessions:** 1–2 missed sessions roll forward; a fully missed week offers "repeat this
  week" and shifts the program end date by a week.

## 8. Check-in rules engine + daily scores

- Daily: weight (exists), steps, sleep hours, energy 1–5, hunger 1–5.
- Every 2 weeks: prompt for waist, compare 7-day average weight with 2 weeks earlier, run the
  rules table, show the suggestion as a card. Accept → write the change to the current phase's
  calorie target; dismiss → logged.
- Rules (from the 6-Month plan):

| Condition | Phase | Suggestion |
| --- | --- | --- |
| Losing < 1 lb/week for 2 weeks | Cut | −150 kcal (carbs, from dinner) |
| Losing > 2 lb/week for 2 weeks | Cut | +100–150 kcal |
| T1 down on 2+ lifts for 2 weeks | Any | Deload week (+100 kcal in a cut) |
| Energy or sleep ≤ 2 for 7 days | Any | Drop 1 HIIT + 1 T3 set per exercise for a week |
| Gaining > 0.5 lb/week for 2 weeks | Maintain | −100 kcal |
| Losing > 0.5 lb/week for 2 weeks | Reverse / maintain | +100–150 kcal |

- The weekly review (`app-review.js`) is the natural place to surface these cards.

## 9. Retests and milestones

> **Checklist shipped (2026-12-14)** as `src/app-retest.js`: a RETEST card on Daily during a Retest block,
> editable test list (`STATE.retestTests`, null = defaults), skills from your ladders, results with
> history (`STATE.retestResults`, lengths in cm) shown on the card and in Phases SO FAR / PAST.
> Milestones (targets scored hit / close / missed) not built. Section 11's skill map, relative strength and
> per-test history shipped as Progress → TESTS (`src/app-test-charts.js`).

- A retest week adds a checklist session: max strict pull-ups, max dips, max push-ups, T1 AMRAP,
  skill step + hold, vertical jump (wall reach) and broad jump (best of 3), max hang and plate
  pinch, mobility benchmarks (deep squat, knee-to-wall, pike, pancake, shoulder flexion, bridge,
  wrist).
- Milestones: per skill, a target per retest week (table in the 6-Month plan). Result scored
  `hit` / `close` / `missed`; a miss keeps you on the current step.

## 10. Date overrides

> **Moved** to `docs/PHASE_BLOCKS_SPEC.md` → "Date overrides": they live on the calendar day, not in a phase.

`overrides: [{ date, nutrition: 'maintenance' | number, training: 'optional' | 'rest' | null,
note }]` — holidays and travel. Checked before phase rules in `calorieTargetForDate()`.

## 11. Dashboards

- **Skill map:** every ladder, current step highlighted, OG level, next milestone and date.
- **Relative strength:** T1 AMRAP results with bodyweight overlaid (and `bwMultiple` for
  weighted dips / chins).
- **Mobility benchmarks:** each test's history.
- **Weight:** daily points, 7-day average, target line per phase (extend the existing chart).

## Data model additions (summary)

| Path | Shape | New / extend |
| --- | --- | --- |
| `STATE.ladders` | `{ [ladderId]: { currentStepId, history: [...] } }` (catalogue is a const) | New |
| log set objects | + `method, holdSec, tempo, eccentricSec, assistance, addedLoadLb, side, contacts, quality, painFlag` | Extend (all optional) |
| `STATE.cues` | `{ [exerciseId]: [{ text, source: 'personal' }] }` | New (absorbs `liftNotes`) |
| `STATE.settings.intervalVoice` | see 3b | New |
| cardio workouts | + `protocolId` or inline `segments[]` | Extend |
| cardio logs | + `startedAt, pausedAt, pausedTotalMs, segmentsDone` | Extend |
| phases | + `weekFlags: { [week]: ['deload'\|'retest'\|'dietBreak'\|'reverseStep'] }`, `reverseStepKcal` | Extend |
| day templates | + `slot: 'morning'\|'evening'`, `homeFallbackId` | Extend |
| `STATE.dailyScores` | `{ [date]: { steps, sleepH, energy, hunger } }` | New |
| `STATE.checkins` | `[{ date, avgWeight, waist, suggestion, accepted }]` | New |
| `STATE.milestones` | `{ [skillId]: { [retestWeek]: { target, result, status } } }` | New |
| `STATE.overrides` | see 10 | New |

## Build order

1. **Interval timer + voice cues** (section 3) — self-contained, highest day-to-day value, and it
   builds the timer engine that holds and tempo reuse.
2. Richer set logging + hold / tempo timers (2, 3).
3. Cues dropdown (4), migrating `liftNotes`.
4. Ladders (1) and preset routines (5).
5. Week flags + date overrides (6, 10).
6. Slots, gym fallback, missed sessions (7).
7. Check-in rules + daily scores (8).
8. Retests, milestones, dashboards (9, 11).

## On-device checks (add to TESTING_CHECKLIST.md as each ships)

- [ ] iOS Home Screen app: voice speaks after tapping Start; continues across all segments.
- [ ] iOS: screen stays awake during a 30-min HIIT (Wake Lock) — note iOS version.
- [ ] Android Chrome: voice + vibrate + wake lock.
- [ ] Lock the phone mid-interval, unlock: timer shows the right segment and time.
- [ ] "Beeps only" with the phone on silent: vibration still fires.
- [ ] Voice list loads (non-empty) on first open after install.
- [ ] Countdown "3… 2… 1… Go" lands on the segment boundary within ~0.5 s.

## ROADMAP entry (paste under "Ideas worth considering" until confirmed)

- **Training program arc — raised 2026-12-13, scoped in
  [`docs/TRAINING_PROGRAM_SPEC.md`](TRAINING_PROGRAM_SPEC.md).** *"I know we have a timer function
  but it is not automated. That's something I think we should build for HIIT."* Bodyweight skill
  ladders, richer set logging (holds, tempo, negatives), an automated interval timer with
  text-to-speech cues, cues dropdowns, mobility / grip / plyo presets, week flags (retest, diet
  break, reverse steps), morning / evening slots, a check-in rules engine, retests and milestones.
  Build order in the spec; the interval timer goes first.
