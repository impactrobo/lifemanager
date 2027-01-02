# LIFEMan.EXE

Personal life-tracking web app (exercise, schedule, hobbies, health/diet, notes, budget).
Local-first via localStorage. No bundler / no build step to deploy. Read this before making
any change.

The app ships as `index.html` (a ~100-line shell), `styles.css` (base + component styles + the
inline aesthetics), and **`src/app-*.js` — an ordered list of classic `<script>`s, enumerated in
`index.html`** — holding all application logic. They are NOT modules: top-level `function`s stay
global so the inline `onclick=` handlers keep working. There is still no compile step — everything
is served as-is.

**What load order does and doesn't constrain.** A function in any file may call a function in any
other, in either direction: `function` declarations are hoisted and global, and every call happens
long after all 33 files have loaded. What order *does* constrain is anything that runs *while a
file is being evaluated* — a `const` initializer, an `addEventListener` registration — since that
can only reach what earlier files already defined. Two consequences worth knowing:

- `src/app-boot.js` runs the startup sequence and **must stay last**.
- A `const` holding bare references to functions from a later file will throw (and kill the rest of
  its own file's evaluation). `HOME_BOX_RENDERERS` in `src/app-home.js` wraps each renderer in an
  arrow for exactly this reason — see its comment.
- **Two files declaring the same top-level `function` name is completely silent** — the later script
  wins, the earlier one's callers run the wrong body, and nothing throws. One file could never
  collide with itself; twenty-one can. This cost a real bug (`updateGoalField` in both `app-budget.js`
  and `app-goals.js`, so weight-goal edits did nothing), and `test_smoke.js` now guards it.

A dynamic `import()`'s specifier resolves against **the importing script's own URL**, not the
document — so any such path inside `src/` needs `new URL(..., document.baseURI)`, as the FX loader
in `src/app-aesthetics.js` does. DOM `href`/`src` attributes, `fetch()` and
`serviceWorker.register()` are all document-relative and need no such care.

Adding or renaming a file here means updating **two** places: the `<script>` list in `index.html`
and `APP_SHELL` in `sw.js` — and nothing else. `tsconfig` globs `src/*.js`, and the tests read the
script list out of `index.html` via `appSource()`. Bump `CACHE_NAME` when you REMOVE a file, since
`addAll()` rejects wholesale on a single 404 and would silently stop the offline cache from ever
installing.

Maximalist aesthetics additionally get their own lazily-loaded `aesthetics/<key>/theme.css`
(see "Aesthetic file layout" below).

## Read these first, in order
1. `docs/PROJECT_OVERVIEW.md` — what the app is and the design philosophy to preserve
   (single file, no build step, local-first, config-style inline editing, personality over
   neutrality, mobile-first).
2. `docs/ARCHITECTURE.md` — how the code works: render model, CSS design-token system, SVG
   icon convention, testing conventions, build/test/publish workflow. Check the relevant
   section before touching that subsystem.
3. `docs/DATA_MODEL.md` — full shape of STATE. Check before adding/changing any stored field;
   update both `defaultState()` and the merge logic in `loadState()` for any new field.
4. `docs/ROADMAP.md` — known limitations and shipped history. Move a feature to "Recently
   Shipped" when it ships. Don't treat "Ideas Worth Considering" as a request queue.
5. `TESTING_CHECKLIST.md` — a running list of things that need a real device to verify (can't be
   tested from a sandbox with no real network/keyboard/Mail app). Add to it whenever a new
   feature ships something that can only really be confirmed on-device, and check items off as
   they're actually verified — don't let this silently go stale.

## Source of truth
`index.html` + `src/app-*.js` are the entire app. If a doc goes stale relative to them, trust the
files and fix the doc. (The `docs/` folder — PROJECT_OVERVIEW / ARCHITECTURE / DATA_MODEL /
ROADMAP — still describes the pre-split, pre-Cloud-Sync, publish-as-Artifact era in places;
this file and the code are ahead of it.)

## Type checking
`npm run typecheck` runs `tsc` in check-only mode (`allowJs` + `checkJs`, no emit) over
`src/*.js` against the ambient types in `types/app.d.ts`. It is deliberately loose right now
(`strict` / `noImplicitAny` off) and **must stay at zero errors** — treat a new error as a
real signal, not noise to suppress.

- `types/app.d.ts` holds `AppState` (the STATE shape), the `AestheticFX` contract, and shims
  for the CDN globals (`Chart`, `firebase`) and a few `window` props.
- `defaultState()` is annotated `@returns {AppState}`, so that function is the one place the
  full STATE shape is actually enforced — keep `AppState` in sync when you add a field (and
  still add it to `defaultState()` **and** the `loadState()` merge, per DATA_MODEL.md).
- The live `STATE` variable is intentionally left un-annotated for now (a strict annotation
  lights up ~80 legacy call sites); tightening it is a future step, not a regression.
- `.value` / `.checked` / `.src` / `.getContext` are widened onto `HTMLElement` in the d.ts
  so `getElementById(...).value` doesn't need a cast at every call site. Accepted tradeoff.

## Aesthetic file layout
Two kinds of aesthetic, chosen by the `external` flag on the `AESTHETICS` entry:

- **Inline** (`cyberpunk` only) — lives in `styles.css`, ships to everyone. It is the default and the
  fallback for an unknown key, so it must not depend on a second fetch. Its artwork is still in
  `aesthetics/cyberpunk/` and is requested only while it's active.
- **External** (`external: true`, e.g. `frutigeraero`) — CSS lives in
  `aesthetics/<key>/theme.css`, fetched **only when selected**, via the single
  `<link id="aestheticCss">` slot that `applyAestheticStylesheet()` re-points. With 8+
  maximalist themes planned, this is what stops every visitor downloading all of them.

**Inverting light/dark within a theme** (e.g. Y2K Chrome: black backdrop, silver panels with
dark text). Do NOT try to flip `--text*` at `:root` and override classes — ~25 components paint
themselves from `var(--surface)`/`var(--surface2)` rather than `.panel`, and the app's JS sets
`color: var(--text-faint)` **inline** on some backdrop elements, which no class rule can beat.
Instead keep `:root` matching the *backdrop*, and re-declare `--text`/`--text-dim`/`--text-faint`/
`--border`/`--surface` **on the surface elements themselves**. Custom properties inherit, so every
descendant — inline styles included — resolves correctly, and adding a new surface means adding
one selector to that list. See the `SILVER SURFACES` block in `aesthetics/y2k/theme.css`.

Non-obvious rules (both enforced by `test_aesthetic_external.js`):
- `.aesthetic-preview-<key>` (the picker swatch) **must** be in `styles.css`, not `theme.css` —
  the picker renders while a *different* aesthetic is active.
- Scope everything in `theme.css` under `[data-aesthetic="<key>"]`.
- Never override `position` on `.topbar`/`.tabbar` to raise stacking — they rely on
  `sticky`/`fixed` from `styles.css`. Set `z-index` only. (This bit me building Frutiger Aero:
  `position: relative` dropped the tabbar out of the viewport bottom.)
- External themes `@import` their own webfont at the top of `theme.css` rather than adding to
  the shared `<link>`.

Full add-an-aesthetic checklist is in `docs/ARCHITECTURE.md`.

## Aesthetic FX modules (runtime effects per aesthetic)
Effects CSS can't do (particles, canvas, pointer parallax) live in a **real TypeScript module**
per aesthetic. `aesthetics/sakura/` is the reference for a
module that draws on a 2D canvas, `aesthetics/shared/stage.ts` for WebGL.

```
aesthetics/<key>/fx.ts   source — default-exports an AestheticFX (see types/app.d.ts)
aesthetics/<key>/fx.js   COMMITTED build output — this is what the browser loads
```

- The aesthetic sets `fx: true` in its `AESTHETICS` entry; `applyAestheticFX()` lazily
  `import()`s the module on selection and `destroy()`s it before switching away.
- **This is the one compiled part of the codebase.** `npm run build:fx` (tsconfig.fx.json,
  `strict: true`) emits `fx.js` next to `fx.ts`; **commit the .js** — GitHub Pages does no
  build. `npm run typecheck` runs both configs. `test_aesthetic_fx.js` recompiles to a temp
  dir and byte-compares, so a stale `fx.js` fails the suite rather than silently shipping.
- Contract: `init(root)` starts it, `destroy()` releases **everything** — every rAF handle,
  listener and timer — because a leak keeps burning battery under whatever theme comes next.
  Make the rAF loop demand-driven (stop when there's nothing to animate), honour
  `prefers-reduced-motion`, and pause on `document.hidden`.
- Append overlays to `<body>`, never `#app` — `#app.innerHTML` is replaced on every render.
  Mount them as `<canvas aria-hidden="true">`: that's how `test_aesthetic_fx.js` finds a
  drawing module's overlay, so it covers new ones with no test changes.
- A module doesn't have to draw. The other shape is **ambient**: write CSS custom properties on
  `<html>` and let `theme.css` consume them (none does at the moment; Metalheart's parallax did). Two reasons to prefer it when the
  effect is decorative: the theme still renders correctly with the module absent — no JS, or
  `file://` where ES modules can't import — if the CSS supplies a fallback
  (`translate3d(var(--mh-px, 0px), …)`), and the motion stays a compositor-only transform.
  `destroy()` must `removeProperty()` everything it set. `test_aesthetic_fx.js` detects which
  shape a module is (canvas vs. new inline custom properties) and applies the matching
  assertions, so either kind is covered without touching the test.
- ES modules can't load over `file://`, so the module is inert in the `file://`-based tests
  (the import failure is caught and the theme still renders). FX tests must serve over HTTP.

**One real 3D object behind the app** (Hedge's ring, Runic's sword): build it on
`aesthetics/shared/stage.ts`, which owns the WebGL setup, the loop, lost contexts and cleanup; the
theme's `fx.ts` supplies a mesh, a `shade()` function and a pose. A whole scene works too: one quad and a
shader that fills the screen (Y2K's metal, Frutiger Aero's sea). Anything that follows the scroll must
move by `transform` only; repainting cards per scroll step made them flicker on iPhone. Ship a still `.webp` of it on
`#app::before`, hidden by `[data-fx3d]`, for reduced motion and no WebGL.

Cartomancer's altar is a pre-render (Blender via `pip install bpy`, see `altar.gen.py`): one view lit four ways, flickered
together in the shader. Use that for anything needing real wax, gold or soft shadows.

Themes that draw their own artwork keep the script beside it (`aesthetics/<key>/art.gen.js`, seeded;
run it with node and commit the SVGs).

Purely CSS effects (the Hunny bee, Y2K's glints) need no module.

## MAIN COLOR aesthetics (full-palette swap, not an accent tint)
Most aesthetics' `AESTHETIC_ACCENTS` entries are `{label, value}` and picking one only sets
`--accent`. Aesthetics listed in `FULL_PALETTE_AESTHETICS` (`terminal`, `millennium`, `hedge`,
`cartomancer`) instead give each entry a full mini-palette — `applyAccentColor()` writes the whole
`TERMINAL_PALETTE_VARS` list inline on `<html>`, and clears it again when you leave. Picker
wording comes from `PALETTE_PICKER_COPY`; entries can set `swatch` to override the chip colour
(useful when two palettes share an accent). `swatch` may also be a
**gradient** — Hedge's chips are three-band diagonals of each character's own colours, because
four of its eight are some kind of red and their accents alone were indistinguishable. A
gradient there breaks `styles.css`'s selected-chip ring (`box-shadow: … var(--sw)` needs a
colour, and the whole declaration is dropped), so a theme doing this must re-state
`.accent-swatch.active` itself — see the bottom of `aesthetics/hedge/theme.css`.

To make a theme actually respond to the swap, its `theme.css` must **derive** hue-dependent
surfaces from `--bg` / `--surface` / `--surface2` via `color-mix()` rather than hardcoding hex.
Note `--good` is in the swappable set: Millennium Disco uses it as the second hue of each
vibe, so a pick restyles the done/confirm colour too.

### Sizing content inside a re-shaped tile
`.workout-cell` is `aspect-ratio: 1` inside `repeat(3, 1fr)`. If padding leaves less room than
icon + label actually need, the box **grows to fit its content**, the square ratio breaks and
the tiles overrun their grid track (this has now bitten twice — two retired themes'
shaped tiles both pushed the third column off screen). Two things to budget for:
- `styles.css` sizes `.workout-cell .cell-icon svg` with `!important`, so shrinking the icon
  needs `!important` too.
- **The icon's wrapper `<div>` carries an inline `font-size:36px` from `src/app-home.js`**, so its line
  box stays ~42px tall however small you make the SVG inside. That wrapper, not the icon, is
  what the vertical budget actually has to fit.

### Tests that read the clock must pin it
If a test builds fixtures from the time of day (`getHours()`/`getMinutes()`), call
`await pinClock(page)` from `tests/helpers.js` **before** `page.goto()`. `test_smoke.js` fails the
suite if you don't.

The failure it prevents: a fixture says "now ± n minutes" and clamps into a valid day
(`Math.max(0, …)`, `Math.min(1439, …)`); near midnight the clamp puts it on the **wrong side of
now**, so the fixture describes a different day than the test asserts. It fails about twice a year,
looks exactly like a real regression, and costs a stash-and-bisect to disprove. Four tests had or
were one late run away from it.

`setFixedTime`, not `clock.install()` — this app renders through `requestAnimationFrame`, and
faking timers stalls `render()` so `settle()` never resolves.

**A pinned clock makes every Chart.js line look flat.** Chart.js drives its entry animation off
the clock, so a frozen one parks the animation at t=0 forever — the line renders along the bottom
of its axis no matter how long you wait, while the axis, ticks and the surrounding markup are all
correct. It looks exactly like a chart being fed a constant series. A screenshot pass over any
chart therefore has to run **without** `pinClock`, or read `chartInstance.data.datasets[0].data`
instead of trusting the picture. This cost a real "the trend is broken" diagnosis.

### CSS: the "my rule silently lost" family
CSS has no failure mode for a declaration that loses. Every other layer here fails loudly (a
bad reference is a `pageerror`, a type error fails `tsc`); a losing CSS rule renders a page
that merely looks plausible. That's why the same bug kept recurring in four shapes:

1. **An element+attribute base beat a bare class.** `input[type="text"]` is (0,1,1), `.lab-filled`
   is (0,1,0). Bit three times; left fifteen `input[type=…].class` selectors written only to
   out-rank the base.
2. **A component's layout was scoped to one parent.** `.entry-card .ehead` meant `.ehead` alone
   got nothing; six components redeclared flex, two more never did and were silently broken.
3. **A theme rule outranked a component.** `[data-aesthetic="x"] input` at (0,1,1) repainted
   `.lab-filled` under every external theme.
4. **A descendant selector for classes on the same element.** `.lab-move-toward .mono` matches
   nothing when both classes sit on one `<span>`.

**The convention, now enforced:**
- **Bare element selectors carry no specificity.** The base form block in `styles.css` and every
  external theme's generic `input/select/textarea` list are wrapped in `:where(…)`, so a plain
  class always wins over them. Keep it that way when adding either. Pseudo-classes (`:focus`,
  `::placeholder`) are deliberately left out — those are state styling and no class has needed
  to beat them.
- **A reusable class lays itself out.** `.ehead` owns its flex; parents add only spacing. Don't
  scope a component's core layout to a parent.
- **`tests/test_css_contract.js` asserts computed styles**, across every aesthetic, for the
  cases above. It found four live bugs on its first run. When you write a rule that must win
  (a state modifier, a signal that themes mustn't erase), add a one-line contract for it —
  it's the only thing that will tell you when a theme quietly repaints it.
- Themes legitimately restyle component *appearance* (`.panel`, `.btn`). A component *signal*
  that must survive that goes through a custom property + `::before`, the way `--rung` does.

Still true and separate: `[data-aesthetic="x"] .btn` and `[data-aesthetic="x"] .btn-primary`
have **identical specificity** (0,2,0), and `.btn-primary` also carries `.btn` — so source order
decides. Write the neutral `.btn` rule **first**, coloured variants after. And a theme's own
`.btn` outranks `styles.css`'s `.btn-danger`/`.btn-good`, so if you style `.btn` restate those.

## Export
`exportData()` tries the Web Share API first (on iOS this opens the native share sheet, so a backup
can go straight to Files/AirDrop/email) and falls back to a `Blob` + temporary `<a download>` link,
which works in effectively every modern browser. Don't reintroduce a dependency on
`window.claude.*` — those capabilities exist only inside a Claude Artifact and are absent on real
hosting, which silently made "EXPORT BACKUP" do nothing everywhere else. `test_export.js` covers
this with a real captured Playwright download event.

## Cloud Sync (opt-in, added post-launch)
Optional cross-device sync via Firebase — completely inert until someone taps "Enable Cloud
Sync" in Settings. Until then: zero network calls, zero login prompts, behaves exactly like
before. This preserves the local-first philosophy in PROJECT_OVERVIEW.md; sync is an addition,
not a requirement.

- **Auth:** Google popup sign-in or passwordless email-link, both via Firebase Auth (compat SDK,
  loaded via `<script src="...">` from Google's CDN — no bundler, matches the Chart.js pattern
  already in the file).
- **Data:** one Firestore document per user at `users/{uid}`, holding the whole `STATE` blob as
  a JSON string plus its own `updatedAt`. See `firestore.rules` — each user can only read/write
  their own document; this is enforced server-side by Firestore, not just in the app's JS.
- **Sync model:** simple last-write-wins, comparing `STATE.updatedAt` (bumped on every
  `saveState()`) against the remote doc's `updatedAt`. Right level of complexity for one
  person's data synced across their own couple of devices — not built for multi-editor conflict
  resolution.
- **Offline:** Firestore's own offline persistence (`enablePersistence`) means sync keeps
  working (queuing writes, reading last-synced data) with no connection, syncing automatically
  once back online.
- **Sharing this app with others:** works today with zero changes needed — anyone who opens the
  public URL gets their own fully independent, private, local-only instance (everything's
  `localStorage`-based). Cloud Sync is a purely optional feature *you* opted into for your own
  devices; nobody else sees a login screen unless they also tap "Enable Cloud Sync" and sign in
  with their own account, which gives them their own isolated `users/{their-uid}` document.
- **Verified working live:** Google sign-in, and cross-device sync (sign in on two real devices,
  log data on one, "Sync Now" on the other, data appeared) have been confirmed working for real
  on a live deployment. Email-link sign-in specifically hasn't been separately confirmed yet —
  worth trying once, but the underlying mechanism is the same Firebase Auth flow as the
  already-verified Google path.
- **One-time Firebase console setup still needed:** paste `firestore.rules`' contents into
  Firestore's Rules tab (Firebase console), and add the deployed domain (e.g.
  `impactrobo.github.io`) to Authentication → Settings → Authorized domains, or the email-link
  sign-in redirect won't be allowed to complete.

- **Email-link UX note:** tapping the emailed sign-in link opens Safari (an iOS platform
  limitation — only real native apps registered with Apple can intercept links from other apps
  like Mail; a web app can't). To avoid that, the modal now offers a second completion path:
  after sending, it switches into "paste the link here" mode — long-press the link in Mail,
  Copy Link, paste it into the app, tap Complete Sign-In. Runs the exact same
  `signInWithEmailLink()` check, just against pasted text instead of `window.location.href`, so
  it finishes without leaving the installed app. Tapping the link directly still works too as a
  fallback (completes in Safari). A "true 6-digit OTP code by email" alternative was considered
  and explicitly deferred — it would need a real backend (Firebase Cloud Functions, which
  requires upgrading off the free Spark plan) and a separate email-sending service; revisit only
  if the paste flow proves to be a real problem in practice.

## Reminder push notifications (opt-in, added 2026-09-10)
Client side only so far — see `docs/ROADMAP.md` "Web Push reminders" for the full design and
what's still missing (the backend). Inert until "ENABLE REMINDER NOTIFICATIONS" is tapped in
Settings, same discipline as Cloud Sync above.

- **Why a server is required at all:** the web has no working API for scheduling a local
  notification on iOS (the Notification Triggers API never shipped in Safari). Delivery is Web
  Push — a server sends the notification at the right time — which only works while the phone
  has connectivity near that moment. A native wrapper (Capacitor + `@capacitor/local-notifications`)
  is the eventual path to offline/exact-timing delivery; this is the interim, ship-able version.
- **iOS gate:** Push only works for a Home Screen install, never a Safari tab.
  `isInstalledStandalone()` checks `navigator.standalone` (Safari) / the `display-mode: standalone`
  media query and blocks enabling with a toast on iOS until the app is actually installed.
- **VAPID:** `VAPID_PUBLIC_KEY` in `src/app-sync.js` is the public half of a keypair; the matching private
  key is a secret and lives only on the backend (a Cloudflare Worker secret, once deployed) —
  never commit it.
- **Data sent to the backend is deliberately minimal:** only reminder *definitions*
  (`{id, date, time, title}`), not full `STATE`, keyed by push subscription — enabling reminders
  doesn't require Cloud Sync to be on. `queueReminderPushSync()` pushes this on every
  `saveReminder()`/`deleteReminder()`, debounced like `queueCloudPush()`.
- **`REMINDER_BACKEND_URL` points at the deployed Worker** (`reminder-worker/`,
  `https://lifeman-reminders.impactrobo.workers.dev`, live since 2026-09-11).
  `postToReminderBackend()` still guards on `backendConfigured()` so the feature degrades cleanly
  if that URL is ever cleared (e.g. redeploying to a new account). See `reminder-worker/README.md`
  for the Worker's own setup. The RFC 8291/8292 encryption in `sendWebPush()` — the one piece a
  dev sandbox couldn't exercise — is now **verified live** (2026-09-11): a real reminder arrived
  as a system notification on an installed iOS PWA. See `docs/ROADMAP.md` / `TESTING_CHECKLIST.md`
  for what's still unconfirmed (tap-to-open, edit/delete syncing, airplane mode, disabling).
- `sw.js` has the delivery half: a `push` listener (`showNotification()`) and a
  `notificationclick` listener (focuses an existing tab or opens one).

## Adding or moving a section's bottom-bar buttons
The bar is DATA, not control flow: `SECTION_BARS` in `src/app-shell.js`. A section is
`{ nav, set, alias, buttons }`; a button is `{ key, icon, label }` and its onclick and active
state are generated from the section's `set` and `nav`. Odd shapes are still expressible —
`active: () => ...` when "current" isn't a NAV subtab, a function-valued `buttons` for a bar that
changes shape, `cls` for an extra class. A section with no entry (Home) gets no bar, and an empty
bar hides itself rather than painting a blank strip.

`alias` is not optional decoration: it maps RETIRED subtab values onto their successors before the
active check. A nav snapshot carrying an old value otherwise renders the successor's screen with no
button lit — the bar and the screen disagreeing about where you are.

`tests/test_tabbar_registry.js` checks every entry: the setter and icon exist, every key reaches a
distinct screen, aliases point at real keys, and exactly one button lights. Note the trap it was
written for — the setters just assign, so a mistyped key "works" and only breaks downstream, where
an unknown subtab falls through to the section's default.

## Testing
Canonical test files live in `tests/` as individual `test_*.js` Node scripts using Playwright
directly (no test runner) — run each with `node tests/test_whatever.js`; nonzero exit = failure.
`npm test` (`tests/run_all.js`) runs every `test_*.js` in sequence and reports a summary.
See `tests/README.md` for setup. Tests load `file://.../index.html`; the `src/app-*.js` scripts
load fine over `file://` since they're classic (non-module) scripts. A handful of tests assert on
the source text itself ("no render surface hardcodes a section hex") — those use `appSource()`
from `tests/helpers.js`, which reads the script list out of `index.html` so it can never silently
fall behind a further split.

Added alongside the app.js split: `test_smoke.js` (boots clean + every section renders + the
narrow-viewport tabbar guard) and `test_state_persistence.js` (the `loadState()` migration
contract — old saves gain new defaults, keep their data).

`run_all.js` auto-discovers every `test_*.js` in `tests/` and reports the count in its own summary
line — trust that over any number written here. Run the full suite before any publish, and add a
new `test_*.js` whenever a new feature area is added, so coverage stays complete rather than
drifting.

Run the full canonical suite before every publish, screenshot-verify anything visual, and
do a freshness check against whatever's currently live before overwriting a hosted version.

## Hosting & deploying
Deployed via GitHub Pages, served from `index.html` at repo root (which pulls in `styles.css`
+ the `src/app-*.js` scripts). Basic PWA setup (`manifest.json`, `sw.js`, `icons/`) so it installs to an iOS
home screen via Safari's "Add to Home Screen."

**Every deploy that changes `index.html` / any `src/app-*.js` / `styles.css` / an aesthetic MUST bump
`<meta name="app-build" content="...">` in `index.html`.** That stamp is how installed apps
self-update: `autoUpdate()` in `src/app-boot.js` re-fetches the page on launch and on every return to the
foreground, compares the stamp, and reloads if it moved (deferring while a field is focused;
a one-time "Updated to the latest version" toast after). Without a bump, an installed iOS PWA
can stay on a stale build indefinitely (iOS resumes it from a snapshot without re-navigating).
`window._lmCheckForUpdate()` forces a check from the console.

The server marks files fresh for ten minutes, so `sw.js` fetches the app's own files with
`cache: 'no-cache'`. Don't go back to a plain `fetch()`: an update inside that window then runs the
new `index.html` against saved scripts from the last deploy.

`sw.js` is network-first and only for offline caching — `CACHE_NAME` is NOT a per-deploy bump
(see the comment in that file). Cross-device sync is opt-in Cloud Sync (above); manual JSON
export/import is the always-available fallback.
