# Manual Testing Checklist

Things that can't be verified from the sandbox (no real network to Firebase, no real iOS
keyboard/Mail app, etc.) and need a real device to actually confirm. Check items off as you
verify them; add new ones as new features ship. Automated `tests/*.js` coverage is separate —
see `tests/README.md` for that.

## Programs (running them)
- [ ] START a program: the date box and weekday dropdowns fit and are easy to tap on an iPhone
- [ ] RUN AGAIN: typing over a grey weight brings up the number pad and the box stays in view
- [ ] RP CHECK-IN: soreness buttons and the - / + are easy to hit mid-gym, and SAVE & CONTINUE is easy to reach
- [ ] 5/3/1 TEMPLATES: make one at 3 days a week, add accessories, START on a Monday, and check Home shows Mon / Wed / Fri
- [ ] The days-per-week cells on Set Volume are readable at phone size

## Cloud Sync
- [x] Google sign-in works on a real device
- [x] Cross-device sync round-trip: sign in on device A, log something, "Sync Now" on device B,
      confirm it shows up
- [ ] Email-link sign-in — blocked right now by Firebase's 5-emails/day Spark plan quota; retry
      once the quota resets (or Blaze is on) and confirm the link arrives and signs you in
- [ ] After tapping the email link (which opens Safari) and completing sign-in there, check
      whether reopening the home-screen app icon already shows you as signed in, or whether it
      forgot the session — this tells us if Safari/home-screen-app storage is actually shared on
      your iOS version
- [ ] The new "paste the link here" flow, end to end: send link → copy from Mail → paste into
      the app → confirms sign-in without Safari ever opening
- [ ] The Cloud Sync modal's on-screen-keyboard fix, on an actual device (verified in the
      sandbox with a simulated shrunk viewport, not a real iOS keyboard) — confirm the
      SEND SIGN-IN LINK / COMPLETE SIGN-IN buttons stay reachable with the keyboard up

## PWA / install
- [x] "Add to Home Screen" installs correctly, launches full-screen
- [x] App state survives being backgrounded and reopened (the original Google-Sheets-style worry)

## Export/Import
- [x] Export → share sheet → Save to Files → reopen the file → valid JSON, on real iOS Safari
- [x] Import that file back in → "Backup restored" → data intact

## Aesthetics
- [x] C.R.E.A.M's Home tiles: the chaos emeralds (`aesthetics/cream/gem-*.webp`) were slow to
      first-load on the phone even after the update toast — confirm they now appear promptly, and
      that once cached the tab switch to C.R.E.A.M shows them immediately. Glow halo should follow
      the stone's outline, not a square; icon + label readable over the crown in daylight.

## Reminder push notifications
- [x] Backend deployed 2026-09-11 (`https://lifeman-reminders.impactrobo.workers.dev`) and
      smoke-tested via curl — subscribe/reminders/unsubscribe round-trip, 400/404 cases all
      correct. See `docs/ROADMAP.md` "Web Push reminders".
- [x] On a real installed iOS Home Screen PWA: ENABLE REMINDER NOTIFICATIONS → grant permission →
      subscribe succeeded (no error toast)
- [x] **Verified live 2026-09-11**: a real reminder arrived as a system notification on an
      installed iOS PWA — confirms `sendWebPush()`'s hand-rolled RFC 8291/8292 encryption is
      correct end to end, the one piece that couldn't be tested from the dev sandbox. Arrived
      roughly a minute after the scheduled time, which is expected (the Worker's cron checks
      once a minute) — not a bug, nothing to fix.
- [ ] Tap the notification — confirm it opens/focuses the app rather than doing nothing
- [ ] Edit/delete a reminder while enabled — confirm the backend's copy updates (no stale
      notification for a deleted reminder)
- [ ] Put the phone in airplane mode across a reminder's scheduled time, then reconnect — this is
      the known degradation case (see ROADMAP): confirm it arrives late rather than crashing
      anything, and note whether it arrives at all
- [ ] DISABLE REMINDER NOTIFICATIONS — confirm no more notifications arrive after

## Exercise identity migration (2026-09-16)
The one-time migration that dissolves the six MAXES categories into per-lift maxes runs against
your REAL save the first time the updated build boots. It is covered by `test_lift_maxes.js`
against a synthetic old-shape save, but your actual data is the one fixture the sandbox never had.
- [x] After the update, open Builder → EXERCISES: every lift you had a tested number for is listed,
      with the right T1 / T2 weights and test types. In particular, a "Squat" or "Bench" category
      you never linked should have landed on Barbell Back Squat / Barbell Bench Press — NOT on a
      custom lift called "Squat" beside it. If you see such a duplicate, that category was renamed
      or the alias missed; note which.
- [x] Any T2 that had its own exercise name typed in (e.g. Leg Press under Squat) is now its OWN
      lift on that screen, carrying that T2's number.
- [x] Open each GZCL workout in Builder → WORKOUT: the T1/T2 selects still name the right movement.
- [x] Open today's session on WORKOUTS: target weights match what you'd expect from your TM, and a
      previously queued "+X starting next workout" increase is still applied.

## Weight rate & the long-cut flag (2026-09-16)
`actualPctPerWeekAt()` returned null for every input from the day the weight-plan work shipped
until 2026-09-16 — an off-by-one in its window. Because `weightPlanWeeks()` falls back to a week's
PLANNED rate when the actual is null, **every elapsed week read as planned, and the long-cut flag
could only ever have fired on what you intended rather than what you actually did.** Now fixed, so
the flag is seeing your real weight history for the first time. That's a behaviour change against
real data, and only your own log can confirm it reads correctly.
- [ ] PHASES → weight plan: elapsed weeks now show your ACTUAL rate, not the planned number. A week
      you clearly over- or under-shot should no longer read as exactly what you scheduled.
- [ ] The long-cut flag: it may fire now when it never did before. If it does, check the six-week
      run it's pointing at against what you actually remember doing — a flag on a run that wasn't
      really six hard weeks means the rate is reading wrong, not that you over-cut.
- [ ] Home → YOUR WEEK → WEIGHT: shows a rate and a band at all (it needs ~15 days of weigh-ins). A
      dash here with a full log would mean the window is off again.

## Home quick logs — the save bug (2026-09-16)
Reported from a real device and **never reproduced in the sandbox**, which is itself the evidence:
the sheet committed only on SAVE and its backdrop closed it, so dismissing the iOS number pad by
tapping outside the field discarded everything typed. A headless browser has no keyboard to dismiss,
so the same script passed every time. The fix commits each field as you type — but the diagnosis was
inferred, not observed, so it needs your device to confirm.
- [x] Tap a chip, type a value, then tap **outside the sheet** to dismiss the keyboard. The value
      should be there when you reopen it. (This is the exact gesture that used to lose it.)
- [x] Tap a chip, type a value, then close with the **X**. Same.
- [x] Type a value, then swipe/kill the app without closing the sheet. Reopen — should still be
      there, since it commits on every keystroke.
- [x] Each chip now opens only its own field. Sleep opens with Quality; nothing else pairs.
- [x] **Drag the water number with a finger.** Up adds, down subtracts, 50 mL a step (1 fl oz in
      cups). This is the one thing here that can't be verified at all without a touchscreen — a mouse
      drag passes in the sandbox and proves nothing about Safari's gesture handling. Watch for: the
      page scrolling instead of the number changing (means `touch-action: none` isn't taking), the
      drag dying after one step, or the value jumping when you lift your finger.

## The observation scales (2026-09-16)
Hydration colour and Bristol share one mechanism: several readings a day, each timestamped, resetting
at midnight, one reading per opening of the sheet.
- [x] Hydration colour starts **blank** each morning, with yesterday as a labelled swatch at the left
      of the strip: `YEST ▪ | OLDER ▪▪▪ NOW`. Log two or three across one day, then check the next
      day's YEST swatch is their average.
- [x] Tap a shade, then tap **the same shade again** — it must stay logged. (It used to delete the
      reading, which is the bug that prompted this: two readings the same colour is an ordinary day.)
- [x] Tap a different shade in the same visit — it should *correct* the reading, not add a second.
      Close the sheet, reopen, tap again — now it should be a genuine second reading.
- [x] The **↶ clear** sits at the left of the swatches and only appears once something's selected.
- [x] Bristol (new **STOOL** chip on the PM strip): seven types, tap one, chip shows it. A second
      reading the same day shows as `4 ·2`. Yesterday lists its readings rather than averaging them.
- [x] The PM strip is four chips wide now (calories, water, steps, stool) — confirm it doesn't
      overrun or clip on your device. Related to the tabbar overrun item in ROADMAP.

## Breaking a habit is permanent (2026-09-16)
The only irreversible write in the app. Worth confirming it behaves *before* relying on it, since a
bug here can't be undone by definition.
- [x] Tap the ✗ on a habit: a dialog appears naming that habit and saying it can't be undone.
      Cancel it — the day must be untouched.
- [x] Confirm it. The day locks: tapping ✓ or ✗ again does nothing and shows "That day is locked".
- [x] A **kept** day is still freely changeable, including changing it to broken. Only broken is sealed.
- [x] **The shake and red flash** — does it feel right on a real screen, or is it too much / not
      enough? Timing is 520ms. This is a judgement call that can only be made on the device.
- [x] Turn on iOS **Settings → Accessibility → Motion → Reduce Motion**, then break a habit: the
      shake and flash should be skipped entirely while the toast line still appears.

## The navigation restructure (2026-09-17) — DO FIRST
Seven moves across builds `-23` to `2026.09.17-1`. Most of it is verifiable in a sandbox; what isn't
is that **your installed app carries a saved nav snapshot pointing at tabs that no longer exist**,
and that your real data made the journey. `test_diet_dissolved.js` covers the redirects against a
synthetic snapshot — yours is the one fixture the sandbox never had.
- [x] Open the installed app cold. It should land on a real screen, not a blank one with the bottom
      bar missing its section buttons. (A stale `diet` subtab now redirects to **D&E → MEALS**;
      `longevity` to **BUILDER → SUPPLEMENTS**; `lifts` to **BUILDER → EXERCISES**.)
- [x] Whichever tab it lands on, the bottom bar has the matching button **lit**. A bar and a screen
      disagreeing about where you are is how the last stale-tab bug showed itself.
- [x] **The bottom bar is four buttons now** (DIET & EXERCISE / PHASES / BUILDER / PROGRESS) — down
      from five, then six. Confirmed to fit on device, which closes the ROADMAP overrun item. The
      exercise tab reads DIET & EXERCISE over two lines rather than the D&E initialism, and BODY was
      renamed PROGRESS once WEIGHT and MEASUREMENTS merged into a BODY *sub*tab beneath it.
      *(That first button was renamed **DAILY** on 2026-09-18 — see the section at the bottom.)*
- [x] Your **supplement regimen** is intact under BUILDER → DIET → SUPPLEMENTS — same items, doses,
      stacks and slots. *(This line used to claim "the daily tick is still on Home." It never was —
      the tick sits on the builder screen itself, four taps deep. That's the gap the supplements-
      into-anchors work closes; see the section at the bottom.)*
- [x] Your **calorie and macro targets** show up in PHASES → MEAL PLAN under TARGETS TO MEET, with
      the right phase named as their source.
- [ ] TDEE now sits in its **own panel above** the calorie/macro targets, opened with a disclosure
      arrow rather than a gear, showing the current value even while closed. (TDEE is what the target
      is derived *from*, so it sits above rather than hidden behind what it produces; a gear implies
      "configure this", and what's there is a readout.) Still unticked in the field.
- [x] Your **diet log** history is intact under D&E → MEALS, paging back through days.
- [x] Past phases are under PHASES → ARCHIVED, newest first, and the live ones are still on NEW.
- [x] BODY → COMPARE offers a **MUSCLES** group, and it lists the parts you've actually measured
      twice — not all sixteen.
- [x] Adding a lift to training maxes offers a **Nickname** field under the name, and the shorthand
      shows up where that lift is referenced.

## NetNavis (2026-09-17)
Nothing is selected by default, so none of this appears until you pick one in Settings.
- [x] Settings → NETNAVI: six portraits load. Pick one; tap **HEAR &lt;NAME&gt;** — the dialogue box
      rises from the bottom.
- [x] **The box sits above the bottom bar without colliding with the home indicator.** It carries
      `env(safe-area-inset-bottom)`, which a sandbox viewport can't reproduce.
- [x] Tapping the box advances a line; the last tap closes it. Navigating away closes it too.
- [x] Home → YOUR WEEK → **ASK &lt;NAVI&gt;** delivers your actual week in that Navi's voice, and the
      numbers agree with the headline and chips above it.
- [ ] **Vitalya's register is a judgement call only you can make.** Her profile has her calling you
      something "slightly mean… about being overweight, inactive, or lazy". It ships as written. Read
      it on a real screen on a real week and say whether it lands or grates — the set is one line to
      change, and picking someone else is always the other answer.
- [x] Airplane mode, open the app, tap a Navi: **the portrait still renders.** The six icons are
      precached; a box with a broken portrait is worse than no box.

## Offline cache & self-update (2026-09-17)
`CACHE_NAME` went `lifeman-v16` → `v17` and `APP_SHELL` gained seven entries (`app-navi.js` plus six
portraits). `addAll()` rejects **wholesale** on a single 404, and the failure is silent — the offline
cache simply never installs, and you'd only find out with no signal.
- [x] After updating, put the phone in airplane mode and cold-launch the installed app. It should
      load fully, not show a browser error page.
- [x] The app self-updated to build `2026.09.17-2` without being reinstalled — check the stamp via
      the update toast, or `window._lmCheckForUpdate()` from a console.

## Phases: rotation length, folding cards, planner scope (2026-09-16)
- [x] The bug you reported: **a rotation can now be set to something other than 7 days.** It locks
      only once you've actually logged a session inside that phase, not the moment it starts.
- [x] Phase cards fold, one open at a time; **DONE** closes one and the card shows a brief
      "✓ saved" when a field commits.
- [x] Both planners show **"Adding to which phase"** even when there's only one phase.

## YOUR DAY (2026-09-16)
- [x] Home's day panel is one panel, not two — the old "today's schedule" summary is gone and the
      count moved into the header.
- [x] Let a scheduled activity's time pass without marking it: a **glowing `!`** appears in the
      schedule header. Does the pulse read clearly on a real screen, or is it too subtle / too loud?

## The debug clock (2026-09-17)
Settings → DEBUG CLOCK. `nowDate()` is the app's only wall-clock read, so shifting it moves the
app's entire idea of "now" — date **and** time. **Anything logged while it's shifted is really
written to the shifted date**, so this is a real write path, not a preview.
- [x] The −1w / −1d / +1d / +1w buttons and NEXT MONDAY move the date, and the red banner appears.
      The banner is deliberately not dismissable.
- [x] The −1h / −15m / +15m / +1h buttons and the time field move the TIME independently, and the
      clock keeps *running* from wherever you put it (set 9pm, wait a minute, it reads 9:01pm).
      This is what makes "watch a scheduled activity pass" testable at all.
- [x] The shift and the banner survive backgrounding, force-closing and relaunching.
- [x] BACK TO THE REAL DATE & TIME clears everything, banner included.

## PROGRESS → BODY: weight and measurements merged (2026-09-17)
WEIGHT and MEASUREMENTS were two subtabs, two buttons, two forms for one act of stepping on a scale
with a tape in your hand. Now one BODY tab, one form, keyed by **date** — which is what retires the
old "replace today's entry?" prompt: a second entry on one day is no longer a shape you can create.
The bottom-bar tab is renamed **PROGRESS**.
- [x] Nothing logged today → **+ ADD ENTRY**; something logged → **Δ EDIT TODAY'S ENTRY**; it
      reverts on its own when the day turns (verify with the debug clock above).
- [x] Tapping **any** entry card — not just today's — opens it with its own numbers and its own date.
      Re-dating on save was a real bug: the save path used to read `#mDate`/`#wDate`, which don't
      exist on an edit form, and fell back to today.
- [x] Circumferences fold behind a DETAILED MEASUREMENTS disclosure, which opens itself when the
      day being edited actually has measurements. OTHER 1 / OTHER 2 sit after the calves.
- [x] Sleep, Quality and Resting HR are on this form **and** on Home, reading and writing the same
      daily-log entry — genuinely two-way, not a synced copy. Someone who never opens Home can still
      log sleep. (This was the call that mattered: a field you cannot reach is worse than a third store.)
- [ ] **Your flag, now shipped — re-check this one.** An entry is the day's whole record. **Water**
      and **Steps** are on the form (water in whichever unit you've set), stool and urine are behind
      the toilet button, and the card shows all of it. **Deleting a card takes the whole day** —
      every daily field, the weigh-in, the measurements and that day's bathroom readings. Log a day
      with a bit of everything, delete it, and confirm nothing survives on Home either.
- [ ] Days you only drank water still do **not** appear as entries — that would bury the days you
      actually weighed in. Save water-only from the form and the toast says where it went rather
      than looking like nothing happened.
- [ ] Switch **water units** (Settings → cups/mL) and reopen the form: the number must convert, not
      be reinterpreted. 2000 mL should read as ~8.5 cups, and typing 8.5 cups should store ~2010 mL.

## Phases: the shelf and the popup editor (2026-09-17)
Adding a phase used to start it immediately, which made planning two blocks in a row impossible to
do calmly. A new phase now lands on `STATE.phaseShelf` instead. `phaseTimeline()` never sees the
shelf, so no date-chaining or projection code changed.
- [x] **+ ADD PHASE** does not start anything. It appears under NOT SCHEDULED.
- [x] With nothing deliberate running: **SAVE AND BEGIN** starts it today (replacing an unlogged
      placeholder outright rather than ending it mid-week — phases run in whole weeks).
- [x] With a real phase running, the same button reads **QUEUE NEXT** and schedules it to start the
      day the current one ends.
- [x] **SAVE FOR LATER** leaves it shelved, and that survives a relaunch.
- [ ] The editor is a **popup** now (2026-09-17). Nine phases got added unnoticed because each new
      card landed below the shelf and off-screen; a modal can't be scrolled away from.
- [ ] **Every field on a shelved phase commits** — rate %bw/wk, goal weight, label, weeks, rotation
      days, meal rotation. Fifteen mutators looked the phase up in `STATE.phases` only, so on a
      shelved phase all fifteen silently wrote nothing. They use `anyPhaseById()` now. If any field
      on a shelved phase refuses to stick, there is a sixteenth.

## Settings CLOSE stays red (2026-09-17)
- [ ] Settings → the **X CLOSE** in the bottom bar is red on every aesthetic — check Hedge
      and Cartomancer especially. Greying the bar out in those was written as
      `[data-aesthetic="x"] .tabbar button`, which **ties** `.tabbar button.tabbar-close` on
      specificity and wins on source order because `theme.css` loads after `styles.css`. A losing
      CSS rule renders a plausible-looking page and says nothing — `test_css_contract.js` now asserts
      CLOSE's computed colour across all 23 aesthetics so a new theme can't quietly repaint it.

## NetNavi voice (2026-09-17)
- [ ] **Vitalya's register, take two.** 💅 is retired — it read as a bit she was doing rather than a
      reaction she was having, which is the difference between the two halves of her brief. Her
      palette is now 🙄 unimpressed, 😬 wincing on your behalf, 😐 flat deadpan, and a long trailing
      "……" in the places where the funniest thing she can do is not finish the sentence. One line
      stays deliberately bare — "N habits broken. Absolutely not." — because it can share a box
      with the 😬 above it, and the same face twice reads as a tic. Read her on a real week.

## Notes rebuilt on the entry model — Phase 1 (2026-09-17)
`docs/NOTES_SPEC.md` Phase 1. `tests/test_notes.js` covers the migration, the Markdown renderer
(including six hostile-input cases), all four sorts, checkboxes, search and tag suggestions against
a synthetic old-shape save — **your real Notes data is the one fixture the sandbox never had**, and
this is the only migration in the app that can destroy something you personally wrote.
- [ ] **Every note you had is there**, with its own date, title, text and photos. Count them
      against what you remember before writing anything new.
- [ ] **Formatting survived the move from rich text to Markdown.** Bold, italic and both list
      kinds convert; **underline does not** — the spec's format set has no syntax for it, so those
      words are now plain. Check any note where underline carried meaning.
- [ ] **Your tags came across as their names**, lowercased. Notes that were on *General* now have
      no tag, because General meant "unfiled" rather than a label.
- [ ] **Your recipes are still recipes** — ingredients, servings and ADD TO MEALS all intact. They
      deliberately did NOT flatten into quick notes; that would have broken a working feature.
- [ ] The tag palette and Notes' own SETUP screen are **gone on purpose**. Colour is carried by the
      entry type now (six colours, one per type), which is what lifts the old twelve-tag cap.
- [ ] Delete a note: it goes, and the toast offers **UNDO** for a few seconds. Take it, and the
      note comes back whole.
- [ ] Type a checklist (`- [ ]`, or the ☐ Todo toolbar button), save, then tick items from the
      rendered view. Each tick saves immediately — force-close the app to prove it.
- [ ] Enter on a list line continues the list; Enter on an empty item ends it. This is the one
      editor behaviour that needs a real iOS keyboard to judge.
- [ ] The sort you pick is still there after a relaunch; the filter and search are deliberately not.
- [ ] Photos still attach, up to four, and open full-size.

## Notes Phase 5 — Meals & shopping (2026-09-17) — the rebuild is complete
`tests/test_recipe_match.js` covers the parser, all five statuses, the repairs, the remembered
mappings and the combining maths. What it can't judge is whether the matcher guesses *well* against
the foods you actually use, which is the only question left.
- [ ] Open a recipe with written ingredients and tap **⟳ MATCH WRITTEN INGREDIENTS TO FOODS**.
      Read the five rows: green is matched, amber wants an answer, red found nothing.
- [ ] **Does it parse your way of writing?** Try "1 1/2 tsp salt", "2.5 kg potatoes", "- 3 tbsp
      olive oil", "1 cup flour (plus more for dusting)". If a line you'd really write comes out
      wrong, tell me the line.
- [ ] Use each repair: **YES** on a "did you mean", **PICK…** for another food, **CREATE** for one
      that doesn't exist, an amount for a bare name, a unit for a mismatch, and **SKIP**.
- [ ] Save, then run the match **again** — everything you confirmed should now match with no
      prompts at all. That's the payoff for doing it once.
- [ ] A skipped ingredient shows on the recipe in an amber **"Not counted"** box, and rides along to
      the Meal. Confirm the macro totals visibly exclude it rather than pretending.
- [ ] **ADD 1 SERVING / ADD WHOLE BATCH** still work, and the resulting meal appears as a chip on
      the recipe.
- [ ] Edit the recipe afterwards: the chip should say **"recipe updated"** with **RE-IMPORT**.
      Nothing updates on its own — confirm that, then re-import and check the meal changed.
- [ ] **PHASES → MEAL PLAN → SHOPPING LIST → GENERATE** now offers two destinations. Try
      **SAVE AS A CHECKLIST NOTE**: it lands in Notes tagged `shopping`, linked to its recipes.
- [ ] Tick a few items off, then **⟳ UPDATE LIST**. Items still on the list keep their ticks — a
      half-done shop should stay half done.
- [ ] **Check the combining.** If two planned meals use the same food in different units, it should
      be one line with the amounts added. Different measures that can't convert (cups vs grams)
      stay separate on purpose.

## Notes Phase 4 — Convert (2026-09-17)
The type chip is a button now: tap it to turn a Quick note into a Journal, Writing, Travel, Recipe
or Hub — and back. `tests/test_entry_convert.js` checks every rule in the spec's table, every
type-to-type path, and that no line is ever lost. What it can't judge is whether the rules guess
*well* on your actual notes, which is the only question that matters here.
- [ ] Write a messy Quick note with a bit of everything — a numbered list, "2 cups flour", a
      bulleted line, "Serves 4", "Book the tickets", a URL, and some plain prose. Convert it to
      **Recipe**, then read the review screen. **Does the split match what you'd have done?**
- [ ] Convert the same note to **Travel** instead. Different rules apply — the numbered list and
      the flour should now be unsorted, the bullet should become packing.
- [ ] **UNSORTED is the thing to watch.** Anything no rule claimed lands there, and it stays on the
      entry in an amber box afterwards. Confirm nothing you wrote ever disappears.
- [ ] Use **MOVE** on a sorted line and **PLACE** on an unsorted one. BACK returns to the type
      choice without losing anything.
- [ ] **UNDO on the toast** puts the note back exactly as it was — type, body, every field.
- [ ] Convert a typed entry **back to Quick**: everything flattens into the body in field order.
- [ ] Convert something with **links in it to a Hub**: the linked lines become real members, and
      the rest of each line becomes that member's line of context.
- [ ] Empty template fields show as **"+ Add …"**, never as blank boxes. Tap one and type.
- [ ] **Recipes specifically:** converting must not disturb ingredients you'd already matched to
      real foods — check ADD TO MEALS still works and the macros are unchanged. The written list
      ("INGREDIENTS, AS WRITTEN") and the matched rows ("MATCHED INGREDIENTS") are two different
      things on purpose; Phase 5 is the bridge between them.
- [ ] **A judgement call:** are twelve fixed rules the right ones? If something consistently lands
      in the wrong place, tell me the line and where it should have gone — the rules are a table,
      and adding to it is cheap.

## Notes Phase 2 — Links (2026-09-17)
`tests/test_entry_links.js` is the spec's own acceptance list turned into assertions, including a
1,000-entry timing check. What it can't judge is the two real *gestures*, both of which need a
touchscreen and an on-screen keyboard.
- [ ] **Type `[[` in a note's body.** The suggestion list appears. Every word you type has to be in
      the title but the ORDER doesn't matter — "notes setup" should find "Setup notes". Tap one.
- [ ] **With the iOS keyboard up, is the suggestion list actually visible?** It sits under the
      textarea and gets scrolled into view; the keyboard is what makes this uncertain, and it's the
      single most likely thing to be wrong on a real phone. If it's hidden, say so and it moves
      above the textarea instead.
- [ ] Type `[[` and a name that doesn't exist, then pick **Create as a new note** — the note is
      made, the link works, and you stay in the note you were writing.
- [ ] Save a note whose `[[ ]]` names nothing: you're asked whether to create it, rather than the
      brackets silently staying in the prose.
- [ ] **Edit mode shows `[[Setup notes]]`, not `[[b7x9…]]`.** Rename the target, reopen: the link
      text follows the new name everywhere, in view AND in the editor.
- [ ] **Press and hold an inline link.** A card appears with the target's title and first sentence.
      Releasing must NOT navigate — it stays so you can read it. Tapping the card opens the target.
      Judge the hold duration (450ms): too twitchy, too slow, or about right?
- [ ] Follow a link, then the **back chevron** top-left returns you to where you came from.
- [ ] **LINKED FROM** shows the sentence each link sits in, and reads as prose — no raw `[[ ]]`.
- [ ] **UNLINKED MENTIONS**: write a note that names another by title without linking. It should be
      offered, and LINK IT should turn that text into a working link.
- [ ] Delete a note something links to: the link reads **"Deleted note"**, struck through. Undo
      from the toast and the link works again.

## Notes Phase 3 — Hubs (2026-09-17)
`tests/test_hubs.js` covers ordering, context lines, nesting, membership and deletion. What it
can't judge is whether the hub is a good way to work, which is the actual question here.
- [ ] **+ HUB** on the Notes list makes an empty hub and opens it. Give it a name and an intro —
      the body text IS the intro, there's no second field.
- [ ] **+ ADD ENTRY** gathers notes into it. The picker won't offer anything already in the hub,
      and won't offer the hub itself.
- [ ] **Move up / move down** reorder the list, and the arrows go dead at the ends rather than
      wrapping around. Force-close and relaunch — the order is still yours.
- [ ] Give a member a **line of context** ("Start here — diagnose before touching anything"). Open
      that note directly: the line shows under LINKED FROM beside the hub's name, marked IN HUB.
- [ ] Put the **same note in two hubs** and give it a different context line in each. They must not
      overwrite one another — the line belongs to the hub, not the note.
- [ ] **Remove a member.** The note itself must still exist in the list afterwards; this is the one
      place the difference between "remove" and "delete" really matters.
- [ ] **Put a hub inside a hub.** It should show with a square yellow dot, and tapping it goes in.
- [ ] **Delete a hub.** Its members all survive, and it disappears from their LINKED FROM.
- [ ] From any note, **+ ADD TO HUB** → pick an existing hub, or "NEW HUB WITH THIS IN IT".
- [ ] **A judgement call, not a bug:** reordering is buttons, not drag. Does that feel right on a
      phone, or is dragging worth building properly? (It would mean generalising Home's edit-mode
      drag, which is why it isn't here yet.)

## Stool & urine as tracked measurements (2026-09-17)
Both scales were already logged on Home; now the day's figures reach BODY and COMPARE.
`tests/test_bathroom.js` covers the maths, the local-day filing and the shared store.
- [ ] **PROGRESS → BODY**: a toilet button sits beside ADD/EDIT ENTRY, with a count badge. Tap it —
      **both** scales appear in one sheet.
- [ ] Tap a few shades on each. Every tap ADDS a reading (not a correction — that's Home's rule),
      each shows as a removable chip, and the running average and count are shown.
- [ ] The line at the bottom says what the day's two figures will be. Those are what reach the
      entry card and COMPARE — check the card underneath shows **Trips** and **Hydration**.
- [ ] Log a reading on **Home's PM strip** instead, then reopen this sheet: it should be there.
      There is one log, two ways in — if they ever disagree, that's the bug to report.
- [ ] **COMPARE → BODY** now offers Stool Consistency, Bathroom Trips, Hydration Colour and Urine
      Readings. Chart a couple of weeks and see whether the frequency line is actually useful when
      you change fibre — that's the question this was built for.
- [ ] Fill in **yesterday** from the sheet (open it from a past entry) and confirm the readings file
      under that day, not today.

## Notes opens on a blank note; DAILY (2026-09-18)
The sandbox can prove the note is created and swept. What it can't judge is whether landing in a
text field every time is right **on a phone** — the iOS keyboard may spring up on arrival, which is
either exactly what you wanted or an ambush when you only meant to look something up.
- [ ] Tap NOTES. You land in an empty note with the cursor ready, and **NEW is lit** on the bottom
      bar — that was the reported bug.
- [ ] Does the keyboard come up on its own? Say whether that's welcome or whether arriving should
      wait for you to tap the body first.
- [ ] Leave without typing (tap another section, or VIEW ALL). Go back to VIEW ALL: **no new
      "Untitled" card**. Do this several times — the count must not creep.
- [ ] Type one line, navigate away without pressing anything, come back via VIEW ALL: it's there,
      with what you typed.
- [ ] Force-quit the app while sitting in an empty note, reopen: no blank card in the list.
- [ ] From the landing note, tap a `[[link]]` or a link chip to another note. Press back — you
      should return to the **list**, not to an empty note.
- [ ] Press NEW while already in an untouched empty note: nothing happens (you're already in one).
      Press NEW with something typed: a fresh note opens and **the typed one is kept**.
- [ ] Check the note list for anything blank that predates this build — old empty notes are swept on
      first launch, so this is really "confirm nothing you wanted went with them".
- [ ] The exercise tab now reads **DAILY** on one line, not DIET & EXERCISE over two. Four buttons,
      even weights. Confirm it still reads as the today screen and not as something vaguer.

## Training Maxes: group & filter (2026-09-18)
BUILDER → WORKOUT → EXERCISES. The sandbox can prove the buckets are right; what it can't judge is
whether the split matches how *you* think about your own training.
- [ ] The **GROUP BY** control sits under ROUNDING. Switch between Muscle / Upper·Lower·Core /
      Push·Pull·Legs / Nothing and confirm the list reorganises each time and nothing disappears.
- [ ] Tap a chip — say CHEST, or PUSH — and only that group shows, with the chip lit. Tap it again
      to clear. The other chips stay put so you can move between groups without clearing first.
- [ ] Does **PUSH / PULL / LEGS** agree with how you actually split your week? The one to check is
      the deadlift — it's filed under Back, so it lands on **pull**. If you train it on leg day,
      say so and it's a one-line change.
- [ ] Anything landing in **OTHER** (abs, neck) or **UNSORTED** that surprises you. UNSORTED should
      only ever hold a lift with a custom muscle the app doesn't know.
- [ ] The choice of grouping should still be there next time you open the app; the **filter should
      not** — you should arrive seeing everything. Confirm both.
- [ ] With enough lifts to scroll, is grouping actually faster than the old flat list, or is the
      chip row just more to read? This is the question the whole thing turns on.

## Two field bugs fixed (2026-09-18)
Both reported from the phone, both fixed as a class rather than one screen — so the thing to check
is the OTHER overlays and the OTHER search boxes, not just the two that were broken.
- [ ] **PHASES → tap a phase.** The editor's title is visible at the top, editable, and the DONE
      button is reachable at the bottom. Neither is under a bar.
- [ ] Try that in **two or three different aesthetics** — the cause was aesthetic-driven, so a fix
      that only worked in one would look fine until you switched themes.
- [ ] Other overlays, same question — nothing clipped under the top or bottom bar: the **AM/PM log
      sheet** on Home, the **+ LINK** picker, the **bathroom sheet** on BODY, Notes' **hub picker**
      and **Convert** sheet, and **Settings → Cloud Sync**.
- [ ] **BUILDER → EXERCISES → + ADD A LIFT.** Type a whole word. The keyboard stays up, every letter
      lands, and the list narrows as you go — no re-tapping the field between letters.
- [ ] Same for the **exercise picker** in the Workout Builder (tap LIFT on an exercise), which had
      the identical bug and wasn't reported. And the **Notes search**, which already worked.

## Notes: read mode vs edit mode (2026-09-18)
- [ ] Open a note with a checklist from VIEW ALL. **Tick a box** — it ticks, and you stay reading.
      No jump into the editor, no raw `- [x]` markdown.
- [ ] Tap the title, the body text, a heading: nothing happens. Reading is just reading now.
- [ ] The **pencil** is top-right with the date beside it. Tap it → the editor, with the button lit.
      Tap it again → back to reading, with whatever you typed kept.
- [ ] **SAVE** is gone in read mode and present while editing. Confirm nothing feels lost by that —
      a ticked box should survive closing the note and reopening it without ever pressing SAVE.
- [ ] Tapping NOTES still drops you straight into a new note **ready to type**, not behind a pencil.
- [ ] A note with no title: the heading area is simply absent rather than an empty box. Does that
      read as intentional, or does it want a muted "Untitled"?

## A left-open phase editor no longer follows you back (2026-09-18)
- [ ] Open a phase, then leave **without** pressing DONE — tap another section, or another subtab
      (BUILDER). Come back to PHASES: you get the phase **list**, and the page scrolls normally.
- [ ] Same via the **Back** arrow in the top bar.
- [ ] Pressing DONE still works as before, and still toasts "Saved".
- [ ] Now that switching between DAILY / PHASES / BUILDER / PROGRESS closes open panels: check
      nothing you expected to stay open now shuts on you when you switch subtabs and come back.
      Half-finished forms on BODY and the Workout Builder are the ones worth trying.

## PHASES: SCHEDULE / COMPOSE / ARCHIVED (2026-09-18)
- [ ] The sub-nav reads **SCHEDULE / COMPOSE / ARCHIVED**. SCHEDULE is the old NEW tab, unchanged.
- [ ] COMPOSE with nothing picked: just the sentence, the phase cards, and the shelf note — **no
      plan buttons at all** until you choose. Confirm that reads as calm rather than as something
      missing.
- [ ] Tap a phase → chips light, the phase stays named at the top with its state colour bar.
      **WORKOUT PLAN** and **MEAL PLAN** should each be exactly the screen you already know, minus
      the "Adding to which phase" dropdown (COMPOSE asks that once now).
- [ ] The real check: pick an **upcoming** phase, add a workout to a day, then switch to MEAL PLAN
      and add a meal. Go to SCHEDULE, open that phase, and confirm **both** landed on it — not on
      whatever phase today falls in. That mix-up was possible before and is what this change closes.
- [ ] **CHANGE** returns you to the picker.
- [ ] Anything on the shelf gets a note under the cards saying it can't be planned onto yet. Is that
      the right call, or would you rather be able to compose a phase before scheduling it?
- [ ] Your existing plans are all still there — nothing about how a plan is stored changed, only
      which screen asks which phase you mean.

## Navigation: sections on the bar, hold to cross (2026-09-18/19)
The sandbox can prove every path works. What it can't judge is whether the hold feels right in the
hand, which is the whole question here.
- [ ] **Home**: the bar is PROD / WELLNESS / HOBBIES / FINANCIAL / NOTES, each with its colour along
      the top edge. Tap one — you land in it, and the bar becomes its subtabs.
- [ ] **Hold a section on Home** → its subtabs; pick one and you land there directly. Is 450ms the
      right wait, or does it feel sticky?
- [ ] **Hold any button inside a section** → Home plus the five sections. Same question.
- [ ] Holding must NOT select the label or leave a selection stuck to your finger, and must not also
      press the button you were holding. Both were reported; both should be gone.
- [ ] The bar should be the **same height** on Home and inside a section. It grew 4px before.
- [ ] Swiping up on the bar should do **nothing** now. Confirm it never fires by accident coming in
      and out of the app — that was the main complaint.
- [ ] The **house button** next to the gear goes Home and disappears once you're there. The wordmark
      no longer navigates — check that doesn't feel like a loss.
- [ ] Settings → **HANDED** → LEFTY. The header's two button groups swap. Live with it for a bit and
      say whether it wants to reach further than the header.
- [ ] **Back** now walks subnavs: DAILY → PHASES → BUILDER, then Back three times should retrace
      those, and only then leave for Home.
- [ ] Do you ever use **FORWARD**? I'd drop it; it's a browser habit, not an app one.

## FINANCIAL rebuilt (2026-09-18/19)
- [ ] **OVERVIEW**: the bar is on top, then INCIDENTALS / SAVINGS / GOALS. Add an income and a
      charge; both land in the right dropdown with the right totals on the closed headers.
- [ ] Fund a goal from **OVERVIEW → GOALS** without leaving the month. Confirm it shows up in the
      goal's contributions and, if you ticked the box, as an incidental too.
- [ ] **RECURRING**: the three totals up top are always all three; tapping one jumps to its tab.
      Does that read better than the paragraph that was there?
- [ ] Add a savings line under **SAVE & INVEST** — no "is this savings?" checkbox, categories are
      Savings / Investing only. Then edit it and use **MOVE TO RECURRING CHARGES** to confirm a
      mis-filed line can still get out.
- [ ] **YEARLY** on an income source: check the /mo total divides by twelve.
- [ ] Income sources and charges are **readouts** with a pencil — but the ACTIVE checkbox still
      works without entering edit mode. That's the one that matters day to day.
- [ ] Every add form: hit SAVE with an empty amount. The form should **stay open** with what you
      typed still in it.
- [ ] Open a charge from a **link chip** somewhere (a note or a goal) and confirm it lands on the
      tab that actually contains it, not just on the RECURRING screen.
- [ ] Your existing budget data should be untouched — only which screen shows what moved.

## The debug clock is a popup (2026-09-19)
Moved out of Settings and onto a clock button in the header, left of the house. The reason is the
gesture: shift the clock, then look at *this* screen — walking out to Settings and back lost the
screen you were testing. The controls themselves are unchanged. The sheet shares the phase editor's
layout rather than carrying its own copy, so the safe-area fix that rescued the phase editor from
under the top bar applies here by construction.
- [ ] The **clock button** is left of the house on every screen, Home included (unlike the house,
      it is never a no-op). Three buttons on the right now — does that crowd the wordmark?
- [ ] Tap it from a section: the popup opens **over the screen you were on**, title readable at the
      top, DONE reachable at the bottom, neither under a bar.
- [ ] Shift the date, then DONE — you land back where you started, not in Settings. This is the
      whole point of the change; if it doesn't feel faster, say so.
- [ ] The popup **stays open** while you make several moves (+1d then +1h), and the red banner
      appears the moment the shift is non-zero.
- [ ] Navigate to another section with it open: the popup closes but **the shift stays on**. A
      navigation quietly cancelling a data-affecting setting would be much worse than a stuck popup.
- [ ] Settings → DEBUG CLOCK is a readout plus **OPEN THE CLOCK**, opening the same popup. Confirm
      there is no second set of controls anywhere.
- [ ] Try it in two or three aesthetics, as with the phase editor — same class of bug, same check.

## The service worker was breaking reminder sign-up (2026-09-19)
Reported from the phone: ENABLE REMINDER NOTIFICATIONS failed with *"FetchEvent.respondWith
received an error: Returned response is null."* Nothing was wrong with the backend (its CORS
preflight answered 200 while the report was being written) and nothing was wrong with sign-in —
reminders go to the Cloudflare Worker and never touch Firebase. The service worker's fetch handler
re-issued the POST itself, that fetch rejected, and the fallback resolved `caches.match()`, which
yields **undefined** on a miss. `respondWith(undefined)` IS that error message. It now leaves
non-GET requests alone entirely, and an offline cache miss answers a real 503 instead of undefined.
- [ ] **ENABLE REMINDER NOTIFICATIONS now succeeds** (grant permission, no error toast). This is
      the fix; everything below is making sure it didn't cost anything.
- [ ] If it still fails, **the message should now be a real one** — naming the backend, a status
      code, or the network — rather than anything about `FetchEvent` or `respondWith`. Send me
      whatever it says; that message is now trustworthy.
- [ ] **Airplane mode, cold-launch the installed app.** It must still load fully from cache. The
      offline path was touched, so the previously-verified offline launch needs re-confirming.
- [ ] With the app open and offline, move around a few screens — no blank panels or missing charts
      where a cached file used to appear.
- [ ] **Cloud Sync still works** (Sync Now, signed in). Its requests are POSTs too, so they now
      take the same untouched path the reminder POST does.
- [ ] Then carry on with the four unchecked items under **Reminder push notifications** near the
      top — tapping a notification, editing a reminder, airplane mode across a due time, and
      DISABLE. Those were blocked behind this bug.

## The NOW card painted over the day pane's edge (2026-09-20)
Reported on Hedge: *"the scheduled item is hanging outside the bounds of the container."* Eight
aesthetics draw a panel's edge as an **inset box-shadow** rather than a border — millennium rings
9px deep, hedge 7px, cartomancer 5px. An inset shadow is painted, not laid out, so the box model
knows nothing about it: the day pane padded 2px vertically and the NOW card, the one row with a
background of its own, sat up to 7px *inside* the ring and painted over it. Measuring rectangles
found nothing wrong, twice — which is exactly why it needed your eyes.
- [ ] **Hedge, late evening** (use the debug clock to get to ~9:50pm if it's not): the NOW card sits
      clear of the panel's bright inner edge on all four sides. This is the report.
- [ ] Same on **Millennium** and **Cartomancer** — they ring deeper and shallower respectively, and
      millennium at 9px was worse than the one you caught.
- [ ] The day pane is **~16px taller** now. On Home, does that cost anything you miss? It was
      deliberately the tightest pane in the app, and this is the trade.
- [ ] A few other aesthetics for sanity — the ones with an ordinary 1px border shouldn't have
      changed at all beyond the extra height.
- [ ] Midday, with rows above and below the NOW card: still reads correctly, nothing doubled up.

## Notes editor: the stray `]]`, and converting a blank note (2026-09-20)
Both reported while working this list. The `[[ ]]` button drops a **closed** pair in and parks the
caret inside it; `entryTokenAtCaret()` only ever looks at text *before* the caret, so that closer
was never part of the typed query and the replacement brought its own — `[[Title]]]]`. Typing `[[`
by hand never showed it, which is why the report names the button. Separately, converting an empty
note stopped on a review screen with nothing on it to review.
- [ ] **The `[[ ]]` button, then pick a note.** Exactly one `]]`, and the link works when you save.
      This is the report.
- [ ] Type `[[` **by hand** in the middle of an existing sentence and pick a note — the words after
      the caret must still be there. The fix consumes a closer *if there is one*, and the failure
      mode of getting that wrong is eating two of your characters.
- [ ] Use the button **mid-sentence** too, not just on an empty line.
- [ ] **Convert a blank note** (named but nothing typed) to another type: it converts straight away
      with a toast, no review screen. Take the **UNDO** and confirm it really goes back.
- [ ] **Convert a note with content** — the review screen still appears, and nothing is written
      until you confirm it. The shortcut must only skip a review that would have been empty.
- [ ] A note whose lines all land in **UNSORTED** still gets reviewed. Unsorted is content, and it's
      the pile worth looking at.

## Notes: fields render when you read them (2026-09-20)
Asked for as *"have Steps automatically be a numbered list, and as listed ingredients a bulleted
list"*. It generalised: template fields had **no read rendering at all** — every one was a
`<textarea>` in both modes, so a recipe you were cooking from showed its steps in a grey edit box
while the note's own body rendered properly an inch above. Now `lines` fields carry a per-field
list hint and go through the same renderer the body uses.
- [ ] **Open a recipe.** Steps are a numbered list, Ingredients are bullets, and both read like a
      recipe rather than a form. This is the ask.
- [ ] A recipe where you **already typed `1.` or `-`** — no doubled markers ("1. 1. Preheat").
- [ ] **Prose fields stay prose**: a Writing note's Draft and a Journal's Notes must NOT become
      bullets. Outline, Gratitude, Places, To-do and Packing should.
- [ ] **Press the pencil.** The textarea comes back with **exactly what you typed** — no numbers or
      dashes baked in. Save and reopen to be sure nothing was written into your text.
- [ ] A **Travel note's Packing list** written as `- [ ] socks`: the boxes are now real and tickable
      where you read them, and the card's "3/5" counter follows.
- [ ] **Empty fields no longer show "+ Add" in read mode** — they appear once you hit the pencil.
      Does that feel right, or do you want the prompts visible while reading?
- [ ] **No pencil on the cards in VIEW ALL** any more — tapping the card opens the note, and the
      pencil inside it edits. Confirm nothing feels harder to reach.

## Notes: backspacing a `[[link]]` (2026-09-20)
Reported as *"backspacking the [[ ]] links causes a bit of visual insanity as the view goes up and
down constantly"*. Deleting one `]` left `[[Title]`, which reads as an **open** token — so the
suggestion list reappeared and scrolled itself into view on every keystroke. A finished link is now
one object: one Backspace selects it whole, the next removes it.
- [ ] Put the cursor at the end of a `[[link]]` and press **Backspace once**: the whole link
      highlights, nothing is deleted, and **no suggestion list appears**. Press again — it's gone.
- [ ] No jumping. This is the whole report, and it can only be judged on a real screen.
- [ ] Put the cursor **inside** a link and backspace: ordinary editing, the picker opens as before.
      That path is meant to still work — it's how you retarget a link.
- [ ] Select a link by hand and press Backspace: deletes the selection, as always.

## Back / Forward arrows hidden; the wordmark stopped colliding (2026-09-20)
Asked for: *"time to hide the back and forth arrows. Very confusing when you go through a note link
and then the separate back arrow pops up. But if you hit the big back arrow in the header you're
something else."* Two different "back"s on one screen — the entry's own chevron walks note → note,
the header arrow undid the last screen change. The header pair is gone; the machinery stays because
Settings' CLOSE calls `goBack()`.

Separately, and **not caused by that change**: the wordmark is centred in the whole bar while the
button groups are absolutely positioned, so it knew nothing about them. Adding the debug clock on
2026-09-19 made it three buttons and the wordmark began running *under* them below ~380px — 8px of
overlap at 360, 28px at 320. 390 cleared by 7px, which is why the screenshot missed it.
- [ ] **No Back / Forward arrows in the header.** The left side is empty; does the bar look
      unbalanced with three buttons on the right and nothing on the left?
- [ ] **Follow a note link.** Only one back control now — the chevron inside the note, next to the
      type chip. Press it: back to the previous note. This was the whole confusion.
- [ ] **Settings → X CLOSE** still returns you to the screen you opened Settings from, not Home.
      That button calls the same nav history the arrows used, so it's the thing most likely to
      break from this.
- [ ] Moving between subtabs and sections: everything still reachable in one tap from the bottom
      bar, and the **house** still gets you Home. Anywhere you feel stranded, say so.
- [ ] **The wordmark.** It scales with screen width now and never touches the buttons. Yours should
      look unchanged at 390+; if it looks smaller or clipped, that's worth flagging.

## From your field-log notes, round one (2026-09-21)
Five things off the 66 items you worked through.
- [ ] **Press and hold a link.** The preview should appear with your thumb resting still — no need
      to move it — and **no Safari menu**. The hold cancelled on any movement at all, and a finger
      on glass never stops moving; separately, iOS's own long-press menu was taking the gesture.
- [ ] Drag properly (more than ~12px) while holding: the preview should NOT appear. That's the
      difference between a hold and a scroll, and it's what the tolerance has to keep.
- [ ] **Write `[[Something That Doesn't Exist]]` and leave edit mode with the pencil.** You should
      be asked whether to create it. Before, only the SAVE button asked — and SAVE only exists
      while editing, so the pencil committed a dead link silently.
- [ ] **MATCH WRITTEN INGREDIENTS** now sits directly under the Ingredients box and appears as soon
      as you type in it — no closing and reopening the note.
- [ ] **Imperial volume in the parser.** Try "1 pint cream", "2 quarts stock", "1/2 gallon milk",
      "6 fl oz water". Imperial *weight* (lb, oz, pound, ounce) already worked; volume was the hole,
      and the measure word was being swallowed into the food name.
- [ ] These are **US** measures — a US pint is 473mL, not the imperial 568mL — because the app's
      cup, tbsp and tsp are already US. If you think in imperial pints, say so.
- [ ] **"2 sticks butter", "3 cloves garlic", "1 large onion" are still not parsed.** Those are
      counted, not measured, and need their own vocabulary. Flag this if it's in your way.
- [ ] Small ones: the convert screen says **"Body"** not "Body / intro", and PHOTOS states the
      **4-photo limit** up front instead of only via a toast when you pick a fifth.

## Field-log round two (2026-09-24)
- [ ] **Hold a link.** No Safari menu *and* no runaway selection. Declining the callout made iOS
      fall through to text selection instead, which is why the whole screen lit up. Selection is
      suppressed on the link only — check you can still select and copy a paragraph around it.
- [ ] **Tap a note card anywhere** — the date, the type chip, the counters, a recipe's pills. All
      of it opens the note now; only the title block used to.
- [ ] The **star** and the **X** on a card still do their own job and don't open the note.
- [ ] **Grams on oils and sauces.** Meal Builder → add olive oil: the unit list is mL *and* g
      (cup/tbsp/tsp/fl oz *and* oz in US mode). 91.3 g should read the same calories as 100 mL —
      oil is 0.913 g/mL, and the app now declares that per food rather than assuming 1.
- [ ] The same for soy sauce, hot sauce, the juices, the milks and bone broth.
- [ ] A **custom food you create yourself** has no density, so it won't offer grams. Does that
      read as sensible, or do you want to be asked for a density when creating one?
- [ ] **Shopping list**: plan one meal using oil by volume and another using it by weight — they
      should combine into one line, not two.
- [ ] Meal Builder's unit toggle now says **US**, not IMPERIAL.

## Swipe right to leave a note (2026-09-24)
Asked for as *"trying to flip through notes and it's a pain to go to VIEW ALL or scrolling all the
way down to DONE if you picked the wrong one"*, narrowed to *"should go back to the list, and yes
only in READ mode not edit mode"*. DONE stays — this is an accelerator, not the only exit.
- [ ] **Open a note and swipe right.** Back to the list. This is the ask.
- [ ] Reach a note by tapping a `[[link]]`, then swipe: you land on **the note you came from**, not
      the list. Same rule the back chevron follows.
- [ ] **Scroll the note normally**, including long flicks that wander sideways — you should never be
      thrown out. This is the one that decides whether the gesture is liveable.
- [ ] **Edit mode ignores it**: a horizontal drag there moves the caret, as always.
- [ ] Swiping **left** does nothing. Say if you want a forward half.
- [ ] Open Convert (the type chip) and swipe — the sheet handles it, you don't also leave the note.
- [ ] Long-press to select text, drag, release — no navigation.
- [ ] Is **70px** the right distance, and does it ever fire when you didn't mean it? That's the only
      thing here I can't judge from a sandbox.

## Recurring charges get a frequency (2026-09-26)
Charges were implicitly monthly — every total summed the amount straight. They now carry the same
frequency an income source does, and a **yearly** one also says how it should land: *divide per
month* (a twelfth every month, what to set aside) or *on its date* (the whole amount in its renewal
month, what actually leaves the account). This is the first time the recurring totals depend on
**which** month you're looking at, so the month arrows are the thing to exercise.
- [ ] **Add your hiking app**: $35, Yearly, ON ITS DATE, renews Oct 1. The row should read
      *$35 · Yearly · on Oct 1*.
- [ ] Step the month arrows: it's in **October's** total and absent from every other month. Check
      November and next October.
- [ ] Add another yearly charge set to **DIVIDE PER MONTH** — it should read `/mo` and appear in
      every month at a twelfth.
- [ ] **Your existing charges are untouched** and still count as monthly. Nothing should have
      changed in this month's totals except the new lines.
- [ ] Try **Weekly** and **Bi-Weekly** — the row shows the derived `/mo` figure.
- [ ] Type a name and amount, *then* change the frequency: what you typed must still be there. The
      form re-renders when the yearly controls appear.
- [ ] Pick ON ITS DATE and save **without** a date — it should stop you.
- [ ] **The savings checkbox is gone** from both the add and edit forms. Adding under SAVE & INVEST
      is what makes something savings now.
- [ ] Both **MOVE** buttons work — a charge to SAVE & INVEST and back. That's the only way to
      re-file something now, so it matters more than it did.
- [ ] Check the **budget bar** still splits spend and savings correctly in a month containing an
      on-date renewal.

## Overspend carries into next month (2026-09-26)
The greyed-area answer rather than the extra-savings-need one: last month's overspend is money
already gone, so it takes a bite out of what this month has available rather than setting you a
target. Settings → **OVERSPEND** switches between ONE MONTH (default) and STACKING.
- [ ] **Overspend a month** (use the debug clock to move between months), then look at the next one:
      a grey hatched block at the **right end** of the bar, and Remaining is lower by that amount.
- [ ] The legend names it — *Last month's overspend* on ONE MONTH, *Carried debt* on STACKING.
- [ ] **ONE MONTH**: overspend twice in a row, then check the third month only carries the second
      one. A bad month is paid for once.
- [ ] **STACKING**: same setup — the third month should carry **both**.
- [ ] **STACKING pays down**: follow an overspend with a month that comes in under. The debt should
      shrink, and a big surplus should take it to zero and **stop there** — you can clear it, not
      build credit for a future blow-out.
- [ ] Switch the setting back and forth on a real month and confirm the number changes the way you
      expect. This is the one where your own data is the only real test.
- [ ] **Months before you started using the app must not invent debt.** Page back far enough that
      there's nothing logged — no phantom carried amount should appear.
- [ ] Is the grey block **too subtle or too loud**? It's deliberately the dullest thing on the bar,
      since it's about a month you can no longer act on.

## PERFORMANCE: done vs targets, over a range (2026-09-26)
A new screen covering everything — training, habits, daily targets, weight, practice and money.
Reached from **Home → YOUR WEEK → PERFORMANCE OVER A RANGE**, and it closes back to where you came
from like Settings does. The weekly review was generalised rather than copied, so the week box and
this screen read the same function.
- [ ] Open it. The headline reads **"N of M areas on track"** — not a blended percentage. Does
      counting areas tell you what you wanted, or do you miss a single score?
- [ ] **A dash means unjudgeable** (no plan, no target, nothing logged) and counts neither way.
      Check the areas you haven't set up show a dash rather than a ✗.
- [ ] Try each preset: THIS MONTH / LAST MONTH / 3 MONTHS / YTD, then a **custom** From/To.
- [ ] The line under the dates states the span, e.g. *"31 days · 4 weeks + 3 days"*. Training plans
      and the weight rate are week-anchored, so a month really does end in a partial week — is
      saying so useful, or just noise?
- [ ] It also says **money is counted over whole months**. A range starting mid-March still counts
      all of March, because a recurring charge belongs to a month rather than a day. Does that
      match what you'd expect from a custom range?
- [ ] **Cross-check one month against the real screens** — open FINANCIAL for the same month and
      confirm spending and saved agree. That's the number most worth distrusting.
- [ ] **Habits**: a day you simply didn't mark should NOT count against you; a broken one should.
      Verify with a month where you marked a few days and skipped the rest.
- [ ] A very long range (YTD) — does it stay fast, and do the numbers look sane?
- [ ] Anything you expected to see on this screen that isn't here.

## Supplements fold into anchors (2026-09-27)
A supplement's "when" is now an **anchor on your schedule**, and the tick is that anchor's own —
`dailyLog[date][anchorId]`, one tap for the whole group. This closes the gap where supplements had
no daily surface at all: the only tick was four taps deep in BUILDER. No migration was needed —
`wake`, `breakfast`, `dinner` and `bed` were already anchor ids.
- [ ] **Home → YOUR DAY.** Your supplements appear as chips under the anchor they're attached to,
      with their doses. Medicine shows in the accent colour.
- [ ] **Tap the anchor row** — one tick covers the whole group. This is the ask ("should just be
      one… if you're on multiple supplements it would be a huge pain").
- [ ] **Your regimen is intact**: same items, doses, stacks. Check names and doses against what you
      had. This is the one thing a sandbox can't verify.
- [ ] **BUILDER → SUPPLEMENTS** now groups by anchor in schedule order with times, and has **no
      ticks** — it defines the regimen, Home logs it. Does that division read right?
- [ ] **Anything on "Midday"** appears under an amber *NOT ON YOUR SCHEDULE* heading, because no
      anchor is called that. Open one and pick a real anchor — does the picker show your actual
      day? (If you have no midday supplements you won't see this section at all.)
- [ ] The **"When"** picker lists your anchors with their times, not the old fixed five.
- [ ] Move a **stack** to a different anchor — every member should move with it.
- [ ] Do the chips make the day timeline **too busy**? They're deliberately the quietest thing on
      the row, but you're the one reading it at 6am.
- [ ] `breakfast`'s stock detail still says "vitamin D / omega-3 here if supplementing", which now
      sits right above the real chips. Worth editing that anchor's detail, or does it still read?

## Cycling anchors are editable (2026-09-27)
An anchor could already rotate — skin cycling did — but the steps only ever came from a preset.
Now any anchor can be made to cycle, on any length, with steps you write. The cycle length **is**
the number of steps; there's no separate "every N days" field to disagree with it.
- [ ] **PROD → SCHEDULE → Setup → an anchor → ↻ MAKE THIS CYCLE.** It starts as a 2-day cycle.
      Add days, name them, write details.
- [ ] **The key one: editing must not move tonight.** Note what today says, add a day, and check
      today is unchanged. Then remove a day — still unchanged. The cycle re-anchors so the edit
      takes effect going forward.
- [ ] **Reordering DOES change tonight** — today's position in the cycle stays and what you moved
      there is what shows. Is that what you'd expect, or would you rather it followed the step?
- [ ] Remove days until only one is left: it should offer to **stop rotating** rather than leave a
      one-step "cycle" repeating forever.
- [ ] Your **skin cycling** anchor should be untouched, still on the right night.
- [ ] Try a non-skin cycle — a 3-day lift split, alternating drills — and check it reads sensibly
      on Home's day timeline as *"Anchor — step title"*.
- [ ] **Cycle started** date: use it when a cycle really began on a specific day (the add/remove
      buttons handle keeping your place; this is for correcting the anchor point itself).

## Recipes: star rating, Tasting notes, Description (2026-09-27)
`rating` was free text nobody had used, so it was replaced outright with a five-glyph widget you
tap or drag in half-steps. The glyph is a **theme token** — rings on Hedge, a block on Terminal,
stars elsewhere — set by one CSS declaration per aesthetic.
- [ ] **Open a recipe and rate it.** Tap anywhere across the glyphs; drag to adjust. Halves should
      feel natural — the glyph under your thumb fills at least half.
- [ ] Does **drag** work well on a real screen, or does the page try to scroll under it? That's the
      one thing I can't judge from here.
- [ ] The **✕** clears a rating back to nothing.
- [ ] **Switch aesthetics** — Hedge gives rings, Terminal a block, Sakura a blossom. Everything else keeps stars. Any theme you'd want its own
      shape for is one line.
- [ ] **Tasting notes** sits right under the rating, as asked.
- [ ] On a recipe, the leading text box is now **half height and called Description** (in Convert
      too). Everywhere else it's still Body at full height. Is 6 rows right?
- [ ] The rating shows **without needing "+ Add"** — empty glyphs are the invitation. Fields that
      are still text (Source) stay collapsed.

## Weight is a weekly average now (2026-09-27)
Built to the method you described from your old spreadsheet: **a week's weight is the sum of every
weigh-in in that week over the number of weigh-ins that week.** It replaces a 28-day sliding trend
window whose answer for week 4 depended on weeks 1–3. One weigh-in is a mean of one, so you always
get a number; a week with none is bridged (a 2-week gap with 2 lb lost reads as 1 lb/wk for both)
**and still flagged MISSED WEIGH-INS**, which is the pairing you asked for.
- [ ] **PROGRESS → BODY → Weight** has a new **WEEKLY AVERAGE** table under the chart. Check your
      real weeks against what you'd have worked out yourself — this is the one thing the sandbox
      can't verify, because it has never seen your log.
- [ ] A week you **skipped entirely** shows a red **MISSED WEIGH-INS** line, with the bridged rate
      still beside it. Is showing both right, or should a missed week show no rate at all?
- [ ] A week with **fewer than 5 weigh-ins** carries a `*`. Is 5 the right line, or should it be 4?
- [ ] `~` marks a rate that was spread across a week with no weigh-ins.
- [ ] The **week you're in** reads *"so far"* with no rate — it's in progress, not missed. Confirm
      it never gets flagged.
- [ ] **14 weeks** are shown. Too many, too few?
- [ ] **PHASES → a weight phase → Actual** now reads the same weekly averages, and says what it
      rests on ("over 6 weeks of averages · 1 missed"). A phase that started today says *"not yet"*
      — it needs one complete week, which is a much shorter wait than the old 14 days.
- [ ] **Home → YOUR WEEK → WEIGHT** shows the weekly rate and the missed flag. Review a week you
      know you skipped and confirm it says so.
- [ ] **The long-cut flag reads this now.** It may move, because a missed week used to fall back to
      your PLANNED rate and now gets a real bridged one. If it fires on a run you don't recognise,
      tell me which weeks.

## One name, one food (2026-09-27)
Your flag — *"the same food twice doesn't combine"* — turned out not to be a shopping-list bug at
all. The combining was right; the app was letting you save **two food records with the same name**,
and two ids are two of everything: two shopping lines, two sets of macros in the diet log, and a coin
toss over which one a recipe matches to. Prevention plus a merge tool for the ones already there.
- [ ] **BUILDER → DIET → MY FOODS.** Any name you have twice is flagged on **both** cards with a
      **MERGE** button. Do you actually have duplicates in your real data? That's the thing I can't
      check from here.
- [ ] **MERGE** names how many references it will move before you press it — meals, diet log, recipe
      ingredients, remembered matches. Check that count looks right, then merge and confirm the
      shopping list now shows **one** line with the amounts added.
- [ ] Merging **can't be undone**. Is the warning strong enough, or does this want an UNDO toast like
      deleting a note has?
- [ ] **Add a custom food using a name you already have.** You should get a prompt, not a silent
      second copy. Case and punctuation count as the same name — "onion" collides with "Onion".
- [ ] **USE THE ONE I ALREADY HAVE** — throws away what you typed. From a recipe's CREATE button it
      should wire the ingredient straight to the food that was already there.
- [ ] **OVERWRITE** — keeps the same food, so everything already using it picks up the new numbers.
      Worth testing on a food that's in a saved meal: the meal's calories should change, and the meal
      should not break.
- [ ] **SAVE AS NEW** forces a distinct name, as you asked. It opens seeded with "Onion (2)" — is
      that the right suggestion, or would you rather it opened empty?
- [ ] A **built-in** food can be merged into but never deleted or overwritten. Try saving a custom
      food named after one that ships with the app (e.g. "Chicken breast") and see if that reads
      sensibly.

## Recipes → Meals: one per scale, and RE-IMPORT you can actually find (2026-09-27)
Your flag — *"it is not an overwrite but an addition… 2x full and 2x batch… the number chips will
keep growing"*. Two things were wrong, and neither was the one in the note: **RE-IMPORT always did
update in place**, but it was rendered by a function nobody ever called, so it was unreachable — and
the ADD buttons never knew a meal already existed, so every press made another one.
- [ ] **Delete the duplicate meals you already have** (BUILDER → DIET → ALL MEALS). Nothing migrates
      them; the fix stops new ones.
- [ ] **Open a recipe.** There's a new **IN MEALS** block at the bottom of the recipe fields, with a
      chip per meal and the ADD buttons. Does it belong there, or higher up?
- [ ] **ADD 1 SERVING / ADD WHOLE BATCH** disappear once you have that scale. Delete the meal and the
      button comes back.
- [ ] **Edit the recipe**, then look at the chip: struck-through name, a **!** mark, **OUT OF DATE**,
      and **RE-IMPORT** right there. Is that clear enough, or still too quiet?
- [ ] **RE-IMPORT** updates the meal in place — same meal, new numbers. Anything that planned it
      keeps working. Check a meal you've actually put in a week's plan.
- [ ] **Rename a meal** (e.g. "Weeknight curry (1 serving)" → "Tuesday curry"), edit the recipe, then
      RE-IMPORT. It must still come back as **one serving** — this was broken: the scale was read out
      of the name.
- [ ] From **VIEW ALL**, a recipe whose meals are behind says *"Its meals are out of date"* on the
      card. Enough, or do you want the fix on the card too?
- [ ] **Colour check, everywhere amber is used:** skipped-ingredient boxes, Convert's UNSORTED
      marker, the matcher's "needs an amount" rows. Those were all painted with a colour token that
      didn't exist, so they've been rendering colourless the whole time. They should now be visibly
      amber on every aesthetic — worth a look on a few themes.

## Four small fixes from your own notes (2026-09-28)
All four were things you flagged on items you'd already passed. Nothing was broken — they read wrong.
- [ ] **PHASES → the extreme-cut notice.** Renamed from "long cut", and rebuilt as three parts: what
      you did, what it costs, what clears it. Is it big enough now, and does the middle part actually
      explain what's wrong? That's the bit you said was missing.
- [ ] A run that's **building but hasn't tripped** still says "cutting hard" — it only becomes an
      *extreme cut* once it fires, which is how I read "at that point". Right call?
- [ ] **PHASES → MEAL PLAN → the TDEE row.** Now the same style as FINANCIAL → OVERVIEW → Incidental,
      with a hint at what's behind it. Obvious enough?
- [ ] **A recipe's macro tabulation** has a per-serving line under the total — macros as well as
      calories. Check it against a recipe where you know the numbers.
- [ ] Type something non-numeric in **Servings** ("makes about a dozen"). The per-serving row should
      *vanish*, not show a broken number. A recipe serving **1** shouldn't show it either.
- [ ] **Write an ingredient line you don't match** (or match, then delete one from MATCHED). A note
      should appear above the ingredient list: *"3 written · 2 matched"* with what to do. Skipping a
      line on purpose must **not** trigger it — that's already said in the amber box.
- [ ] Add an ingredient **by hand** with nothing in the written list. That's a perfectly good recipe
      and must not be flagged.

## Sixteen recipe staples (2026-09-28)
The food database went **122 → 138**. These are the things that were missing from the middle of a
recipe: butter (salted and unsalted), flour, bread, tortilla, sugar, honey, salt, shallot, scallion,
fresh ginger, canned tomatoes, apple, lemon, lime, pork sausage. All are standard reference values,
same basis as the rest of the table — **check anything you use often against the packet.**
- [ ] **Search for each one** in a meal (BUILDER → DIET → MEAL) and sanity-check the calories per
      100 g against a label you have in the kitchen. Butter should be ~717, flour ~364, honey ~304.
- [ ] **A stick of butter is 113 g → 810 cal.** Log it and confirm.
- [ ] **1 tsp salt (6 g) = 2,325 mg sodium.** Worth seeing once — that's most of a day's allowance,
      and it was invisible before.
- [ ] Write `200 g butter` in a recipe and MATCH: it should offer **Butter, salted** first, not
      Peanut butter. Same for `flour` → the flour, not the tortilla. That ordering was a real bug.
- [ ] **Salted vs unsalted butter** are separate foods (632 mg sodium apart). Is having both useful,
      or noise in the picker?
- [ ] Sugar and honey live under **Grains & Carbs** — it's literally "carbs" and they're nothing
      else, but if the pantry list grows, a *Baking & Pantry* category might be the better home.
      Does it read oddly to you?
- [ ] **Still doesn't work** (both known, both on the list): `2 sticks butter` and `3 cloves garlic`
      aren't understood — that's the count-words feature. `2 tsp salt` and `1 cup flour` ask for a
      unit, because a weight food can't be measured by volume yet.
- [ ] Anything you cook regularly that's **still missing**? Tell me and I'll add it — this batch was
      picked on general recipe frequency, not on what's actually in your kitchen.
- [ ] **Fërgesë check (added on request).** Green bell pepper and fresh chili pepper are in now, so
      the whole dish matches: peppers, tomato, garlic, cottage cheese, butter, salt — and liver too
      if you ever make it *me mëlçi*. Build it as a recipe and see whether the macros look right.
      **Green** bell pepper is its own food, not the red one relabelled: about a third fewer calories
      and roughly 60% of the vitamin C.
- [ ] Would **gjizë** be useful as its own food, or does cottage cheese cover it for you?

## Count units: cloves, sticks, and "1 large onion" (2026-09-28)
Recipes are written in cloves and sticks, not grams. Write ingredients the way you actually would
and run **MATCH** — the review sheet now shows what each line weighs *before* you agree to it.
- [ ] **Write a real recipe the way you'd write it** and MATCH. `3 cloves garlic`, `2 sticks butter`,
      `1 large onion`, `4 slices bacon`, `1 head cauliflower`, `2 stalks celery`. Do the gram
      figures look right to you? That's the main thing I can't check from here.
- [ ] **"2 onions" used to be two GRAMS of onion** — matched, confident, and wrong by 55×. It's two
      medium onions (220 g) now. Worth confirming on a real recipe.
- [ ] A bare count says **"assumed medium — change it if not"**. Is that visible enough, or should a
      guessed size be harder to miss?
- [ ] **Change one** via the dropdown — a unit mismatch row now offers `clove` and `head` alongside
      `g`. Does having them in the list help, or clutter it?
- [ ] **"3 cloves chicken"** should be refused as a unit mismatch, not silently reinterpreted.
- [ ] **`2 eggs`** = two of the app's eggs (100 g), because a recipe egg is a large one. **`3 medium
      eggs`** = 132 g. Right call?
- [ ] **Plurals now match** — `2 tomatoes`, `3 potatoes`, `2 lemons`. Check `2 tomatoes` offers the
      *fresh* tomato, not the canned one.
- [ ] **Sizes are per ingredient**, not one multiplier: a large onion is 2.1× a small one, a large
      egg only 1.3×. If any tier looks off for something you cook with, tell me the food.
- [ ] **Still needs a unit by hand:** `1 cup flour`, `2 tsp salt` — a weight food can't be measured
      by volume yet. That's the remaining gap, and it's on the list.
- [ ] Any count word **missing**? The table is in `docs/COUNT_UNITS.md`; adding one is a one-line change.

## Volume measures and Convert undo (2026-09-28)
- [ ] **`1 cup flour`, `2 tsp salt`, `2 tbsp butter`** now convert on their own. Check a few against
      the packet — a cup of flour should read ~125 g, 2 tsp salt ~12 g.
- [ ] A scooped line says **"by volume — weigh it for an exact number"**. Packed vs spooned flour
      differs by ~20%, so the number is real but not exact. Is that caveat pitched right?
- [ ] **Weighing is still the default** — the volume units come after grams in the picker. Right way
      round for you?
- [ ] Try a volume unit on something with **no density** (chicken, rice): it should still refuse,
      because there is nothing to convert with. Anything you'd want to scoop that currently can't be?
- [ ] **Convert a messy note, move a few lines, then UNDO.** Does the depth counter help? Is the
      button pair in the right place, under the review and above CONVERT?
- [ ] Undo a couple, then make a **new** move — REDO should grey out. Standard editor behaviour, but
      worth feeling once.
- [ ] Change the **target type** mid-review: undo history clears, because it belonged to the old plan.

## Recipe variants (2026-09-28)
The one you asked for on the 20th: *"every recipe can become a hub… starts as a duplicate… adjust
timings/ingredients/ratios and annotate to eventually make your perfect dish."*
- [ ] Open a recipe → **VARIANTS** → **+ NEW VARIANT FROM THIS**. You land in the copy, named
      "(2)". Change an amount, then go back to the original.
- [ ] The **comparison table** shows each version's calories *per serving* and the difference against
      the one you're reading. Is per-serving the right basis, or would you rather see per batch?
- [ ] A variant does **not** inherit the rating, tasting notes or photos — it hasn't been made yet.
      Right call, or would you rather start from the parent's rating?
- [ ] Editing a variant's ingredients must **not** change the original. Worth checking directly.
- [ ] A **family hub** appears the first time you duplicate ("<Recipe> — variants"), holding all of
      them. Make a variant *of a variant* — it should join the same family, not start a new one.
- [ ] **ADD TO MEALS** from two different variants: the meals should be distinctly named, which is
      what stops three meals called "Chicken Curry".
- [ ] **The known cost:** every variant is a real note, so it gets its own card in VIEW ALL. With a
      few variants, is that clutter? If so I can collapse family members in the list.

## New note: SAVE saves and backs out (2026-10-14)
- [ ] Start a **new** note: only **SAVE** at the bottom, no DONE. SAVE should save it and drop you
      back on the notes list.
- [ ] Open an **existing** note and edit it: SAVE keeps you in the note (you're mid-revision), and
      DONE is still there to leave.
- [ ] New note with a `[[link to nothing]]`: SAVE should still ask about the missing note first,
      rather than leaving and skipping the question.

## Double-tap a note to edit it (2026-10-14)
- [ ] Open a note in read mode and **double-tap the text**: it should switch to editing with the
      cursor at the end of that text. Does the timing feel right, or does it miss your double-taps?
- [ ] Double-tap a **field** on a recipe (Steps, Ingredients): the cursor should land in *that*
      field, not the main box.
- [ ] A **single** tap must still do nothing — tapping to read shouldn't open the editor.
- [ ] Tick a checklist box twice quickly: it should tick and untick, **not** open the editor.
- [ ] Double-tapping shouldn't zoom the page anywhere in a note.

## Excreta (2026-10-14)
Urine colour and stool are one chip and one sheet now, on the PM strip where Stool used to be.
- [ ] The PM strip reads **Calories · Water · Steps · Excreta**. Excreta shows today's urine shade
      as a dot and the latest stool type as a number — `● / 4` — each a dash until logged.
- [ ] Tap **Excreta**: urine colour on top, then the seven stool types. Logging works exactly as
      before (a tap is a reading; a second tap in the same visit corrects it; ↶ clears).
- [ ] **Water** is just water now — no colour swatches, no colour dot on its chip.
- [ ] The *"on days you hit your water target your colour averaged…"* line moved with the colour
      into Excreta. Does it still read sensibly there?
- [ ] PROGRESS → BODY's bathroom button is unchanged, and its readings still show up on Home.

## New exercises from the Exercises screen (2026-10-18)
- [ ] **BUILDER → WORKOUT → EXERCISES** has **+ NEW EXERCISE** near the top. Add one you actually do
      that isn't in the library.
- [ ] Type a bare name like **"Bench Press"** — it should show the versions already in the library
      (Barbell / Dumbbell / Incline…) before you add a duplicate. An exact match is refused.
- [ ] After adding, it appears under **MY EXERCISES · no max yet** at the bottom. Give it a max with
      **+ MAX** and it moves up into TRAINING MAXES.
- [ ] Open a workout and an exercise slot's lift picker: the new exercise is there to pick.
- [ ] **+ ADD A MAX** (renamed from "+ ADD A LIFT"): search for something that doesn't exist — it now
      offers to create it right there instead of sending you to the Workout Builder.

## T3 and accessory slots are a search now (2026-10-18)
- [ ] Open a **P-Zero** workout → **Tier 3**: each slot is a search box. Type part of a name
      ("hammer") and pick from the list. The slot fills in with the exercise and its muscle.
- [ ] Same on a **Hypertrophy (RP)** workout's exercise list.
- [ ] The **LIFT: not linked — tap to choose** button is gone from both. Anything still missing that
      it used to do for you?
- [ ] Type something that isn't in the library and tap **+ Add "…" as a new exercise**: it becomes a
      custom exercise (it'll appear under BUILDER → EXERCISES → MY EXERCISES) using the muscle
      already set on that slot.
- [ ] Type half a word and tap elsewhere: **nothing should change** — no half-named exercise created.
- [ ] Clear the box and tap away: the slot empties, the same as before.
- [ ] **Enter** on the keyboard picks the top result. Handy, or does it fire by accident?

## Startup survives a bad save (2026-12-06)
Reported: the installed app came up in the original styling with no clock or gear icon. A startup
step was throwing on the saved data and taking the rest of boot (aesthetic, icons, auto-update) with it.
- [ ] Force-quit the installed app and reopen it: your chosen aesthetic is back, and the clock and gear
      are in the top right.
- [ ] If a red **STARTUP ERROR** box appears at the bottom, screenshot it — it names the step and file
      that failed, which is what's needed to fix the underlying data problem. Tap it to dismiss.
- [ ] Next launch after a later deploy shows "Updated to the latest version" (the auto-updater was
      among the things the crash skipped).
- [ ] The error it showed was the one-time workout-model migration choking on a newer workout
      (`workout.t1.enabled`, app-train-log.js:60) — fixed in build 2026.12.06-2. After that update:
      **no red box at all**, and every workout you'd built is still in BUILDER → WORKOUTS.

## Missing training maxes alert, tier fix, Name box (2026-12-06)
- [ ] **BUILDER → WORKOUT → EXERCISES**: if any workout has a T1/T2 lift with no max of that kind, a red
      box under **TRAINING MAXES** lists them ("…require training maxes:"), each with the workout(s)
      using it and **+ ADD MAX**.
- [ ] A lift tested only as T2 but used as a T1 somewhere shows up as **T1** in the list.
- [ ] Tap **+ ADD MAX**: the screen scrolls to that lift's card with the new max row, and the line
      leaves the red box. Enter the tested weight there.
- [ ] Bug fixed alongside: picking a T1/T2 lift in the builder used to save the slot **switched off**,
      so it never appeared when logging. Open **DAILY** on a P-Zero day — do T1/T2 lifts you picked
      recently now show up?
- [ ] **− REMOVE LAST EXERCISE** on a T1/T2 slot, then add it back: it comes back empty, not with the old lift.
- [ ] Every workout type in the builder (Weights, Hypertrophy, Mobility, Warmup) now opens with a
      labelled **Name** box like Cardio's. Renaming there updates the dropdown above.

## Add future items below as new features ship

## Interval timer + voice cues (2026-12-13)
- [ ] Installed iOS Home Screen app: voice speaks after tapping START TIMER and keeps speaking
      through every segment of a full session (iOS only allows speech that starts from a tap)
- [ ] iOS: the screen stays awake for a whole 25-30 min HIIT (Screen Wake Lock; note the iOS
      version — Home Screen apps only got full support in iOS 18.4)
- [ ] Android Chrome: voice, vibration and screen-awake all work
- [ ] Lock the phone mid-interval, unlock: the timer shows the right segment and time, and no
      burst of stale "3… 2… 1… Go" plays
- [ ] Phone on silent / voice cues off: vibration still marks each change (Android; iPhone has no
      web vibration)
- [ ] The Voice dropdown lists the device's voices (it fills in a moment after the timer opens)
- [ ] "Jumping jacks in… 3… 2… 1… Go" lands on the segment change, within about half a second
- [ ] Bluetooth headphones: speech and beeps come through them, over music from another app

## Set extras: hold timer, negative click, bands, tempo (2026-12-13)
- [ ] Hold timer on iOS: the 3-2-1 beeps, the start beep and the end beep all play (audio unlocks on
      the ▶ tap), and the set fills with the target
- [ ] "Tick each second" is audible but not annoying during a 30-60 s hold
- [ ] Lock the phone mid-hold, unlock after it should have ended: the set is filled with the target
- [ ] The negative 1 s click keeps time over a few minutes and stops when tapped again
- [ ] Band picker and MY BANDS editor are usable one-handed on a phone
- [ ] Per-set tempo row fits on a narrow phone without overflowing


## Workout presets (2026-12-13)
- [ ] Builder → Mobility → + FROM PRESET → ADD a routine on the phone; it opens in the builder and is renameable
- [ ] A preset's hold drills run the hold timer on the log; CUES dropdowns open/close with a tap
- [ ] Drop a preset routine into a phase day alongside a lifting workout; both show that day

## Cues + last-session Notes (2026-12-13)
- [ ] Existing setup notes on your lifts show up as Cues after updating (one cue per line)
- [ ] Add a cue on the log with the keyboard's Enter/Done; it appears in the Builder and Setup → Lifts too
- [ ] Editing a preset drill's cue shows the "Added … to your exercises" toast once, not on every edit
- [ ] Next session of a workout: the empty Notes box shows "Last time: …" in grey and clears on typing

## Skill ladders (2026-12-13)
- [ ] Builder → + ADD LADDER on the phone; the ladder card shows; the badge sits clear of the set counter on the log
- [ ] Log a ladder hold with the hold timer; rate form; the Move up? pop-out appears after the second qualifying session
- [ ] Setup typed on the log opens pre-filled next session; MOVE UP renames the exercise in every workout using that ladder
- [ ] Builder → LADDERS scrolls into view in the pill row on a narrow screen

## Repeats + Duplicate workout (2026-12-13)
- [ ] Planner: put the same cardio workout on 5 days; each day's session logs separately on the Daily screen
- [ ] Builder → DUPLICATE: the v2 opens, edits to it don't change the original, and the original's history is unchanged

## Phases & Blocks 3a (2026-12-14)
- [ ] After updating, your existing phases appear as nutrition + training blocks on the same dates; today's workouts and calorie target are unchanged
- [ ] Phases → tap a block card → the editor sheet opens; change weeks with − / +; EDIT PLAN opens that block's planner, DONE returns
- [ ] Rename the Phase at the top; it sticks after closing and reopening the app
- [ ] (When a Phase ends) OUT OF PHASE shows on Phases and on the workout screen; EXTEND 4 WEEKS clears it

## Phases & Blocks 3b (2026-12-14)
- [ ] With no Phase: Phases shows "No Phase yet"; NEW PHASE → TODAY → 26 weeks → CREATE; both tracks empty and "26 weeks not planned"
- [ ] + BLOCK on Nutrition fills the Phase; shorten it and the gap note updates
- [ ] NEW PHASE starting in the future appears under UP NEXT, opens, and its blocks can be planned

## Phase bar + TESTS tab (2026-12-14)
- [ ] Phases → CURRENT: the bar shows training (top, orange) and nutrition (bottom, green); lengthening a block past the Phase end turns the overrun red
- [ ] Progress → TESTS: charts draw (Chart.js loads from the CDN on a real device), the skill map lights your current step

## Retest checklist (2026-12-14)
- [ ] During a Retest block, Daily shows the RETEST card; entering a result ticks it and the count goes up
- [ ] EDIT TESTS: add a custom test, rename one, change a unit, remove one; it's still there next retest
- [ ] After the block, Phases → SO FAR (or PAST) lists the results; at the next retest each row shows "last …" and the change

## Phases & Blocks 5 (2026-12-14)
- [ ] Daily → ⋯ on a future day → MARK OFF → Holiday for 2 days: both show OFF, diet log shows maintenance, the day after shows the normal workout
- [ ] ⋯ → SWAP a workout for one from "Any workout": tile shows ⇄ and logging it works; UNDO restores
- [ ] Calendar day view's "Mark this day different" shows the same OFF day (and REMOVE there clears it on Daily)

## Phases & Blocks 4 (2026-12-14)
- [ ] Add + REVERSE after a cut: the editor lists weekly steps ending at maintenance; MEALS / diet log show this week's step
- [ ] Type a calorie number: chip flips to PINNED; change Type → number stays; AUTO → number re-derives
- [ ] Add + RETEST: card is highlighted and the Daily workout screen shows RETEST WEEK during it

## Phases & Blocks 3c (2026-12-14)
- [ ] After a few logged sessions, Phases → CURRENT → SO FAR shows bodyweight and each exercise's first → last
- [ ] (When a Phase is replaced) PAST shows it with overall + per-block summaries; tapping a block opens/closes it

## 5/3/1 (2027-01-01)
- [ ] Log a real 5/3/1 session on the phone: one tap on a set's circle logs it as written, and the keyboard
      doesn't cover the row you're typing in
- [ ] With auto-start on, the rest timer starts after a main set, an extra set and an accessory set

## Last time at this weight (2027-01-01)
- [ ] On the phone, the grey number in a reps box is readable and doesn't run into the reps you type (RP rows are the narrowest)

## Full 5/3/1 programs and timed tests (2027-01-01)
- [ ] Krypteia: log a real session on the phone. Accessories follow each main set, rest starts after the accessory, and the minutes look right.
- [ ] 10-minute test: lock the phone mid-test and come back. The clock is still right, and it beeps at the end if the app is open.
- [ ] A sled, hill or bike workout opens with its instructions, and the interval timer runs.
- [ ] Krypteia (Expert Mode): one real session. The screen is long (22 accessory sets); check it's easy to keep your place.

## Guides and swaps (2027-01-01)
- [ ] 5/3/1 accessory field: tapping it opens the list above the keyboard, it scrolls, and a tap picks the movement.

## GZCL programs (2027-01-01)
- [ ] Jacked & Tan 2.0: log a real session. Finding the rep max and then the back-off sets is clear, and the prefilled weights look right.
- [ ] GZCLP: miss a rep on purpose; next time that lift shows 6 x 2+ at the same weight.

## Supersets (2027-01-01)
- [ ] RP workout in Builder: press and drag one exercise onto another with a finger. They join up, and the log shows them together.

## RP set types (2027-01-01)
- [ ] Giant set and myoreps: log one of each at the gym. The next row is easy to reach, and the rest timer only starts after the last mini-set.
- [ ] Myoreps: a set under 5 greys out the rest, and fixing the number opens them again.

## RP blocks (2027-01-01)
- [ ] RP program: in week 2 a lift shows "Up ... from last time" and a weight you can load.
- [ ] End a block: DAILY offers the next one, and its suggested weights look right for the new reps.
- [ ] Metabolite: the superset is easy to follow, and the rest timer runs 1 minute after the pair.
- [ ] Swap a lift when starting Metabolite: it shows in the workout as SWAP, and the old one is back in the next block.
- [ ] In the gym: the grey arrows beside weight, sets and RIR are readable, and the 5 3 1 D icons fit beside long lift names.

## WEEK screen (2027-01-02)
- [ ] TODAY: the meal tick boxes and thin workout buttons are easy to hit with a thumb, and long names still read well.
- [ ] + meal: with the keyboard open you can still search, pick a food and reach ADD TO TODAY.
- [ ] Tick a meal on one device with Cloud Sync on: it shows ticked on the other.

## Programs in a phase (2027-01-02)
- [ ] PHASES → + PROGRAM: pick one, start it, and check WEEK shows its workouts from the right day
- [ ] The start form in the sheet scrolls and its date box fits on your iPhone

## BUILDER (2027-01-02)
- [ ] The four buttons at the top are easy to hit, and MEAL PLANS isn't cut off on your iPhone
- [ ] + NEW → pick something → the sheet closes and the new item opens; ‹ goes back to the list (or the program it's in)
- [ ] Typing in the Programs, Exercises and Meal plans search keeps the keyboard up
- [ ] Put a TRAINING / REST meal plan on your phase and check WEEK shows the right meals on a lifting day and a rest day

## Rebuilt aesthetics (2027-01-02)
- [ ] Cyberpunk, Terminal, Sakura and Hunny: scrolling stays smooth on your iPhone while the background moves
- [ ] In daylight, small grey text is readable in all four
- [ ] The moving parts (rain, petals, screen band, falling drop) aren't distracting while logging a workout
- [ ] Millennium Disco: the mirrorball turns smoothly and the page still scrolls smoothly under it
- [ ] Runic sword actually moves on iPhone (it looked stuck edge-on in build -44, probably the still standing in), including right after switching from Hedge
- [ ] Hedge ring and Runic sword: they turn smoothly, scrolling stays smooth, and they come back after the app has been in the background a while
- [ ] Hedge gems: a few seconds after choosing Hedge they cross the top smoothly, then again about every 24 seconds
- [ ] Y2K Chrome: scrolling stays smooth (its metal fills the screen, so it's the heaviest theme), card reflections slide as you scroll, and text is readable over them
- [ ] Y2K Chrome: cards no longer flicker while scrolling, slow or fast
- [ ] Frutiger Aero: scrolling stays smooth with the water, bubbles and fish running, and the view pans gently with the page
- [ ] Metalheart: cables and signals run smoothly while scrolling, and labels are readable over the cables
- [ ] Retro Terminal: the curved scanlines look even (no shimmer or wavy bands) and the rolling bar is smooth while scrolling
- [ ] Retro Terminal: the background no longer jumps when a scroll finishes
- [ ] Hunny: the honey drips smoothly while scrolling and doesn't jump when a scroll finishes
- [ ] Cartomancer (Rapidity): candlelight flickers smoothly while scrolling, and scroll edges look right on tall and short cards
