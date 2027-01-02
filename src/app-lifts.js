// app-lifts.js -- The lift library: one durable way to name a lift.
//
// One part of the former single app.js (see docs/ARCHITECTURE.md > "Source layout"). Classic
// <script>; LIFT_LIBRARY is a top-level const, so this file must load before anything whose own
// const initializer reads it (nothing does today) -- see app-goals.js's header on load order.
//
// ---- Why this exists ----
// Nothing in the app could name a lift durably. GZCL's T1/T2 used to reference one of six fixed
// categories, T3 slots used FREE TEXT, and flat-list exercises had only a name and a uid() unique
// to that exercise in that workout -- three identity schemes for one kind of thing.
//
// And an exercise id can never be the answer, because phases own plans: every new block builds a new
// plan with new uid()s, so a target pointing at an exercise id would break at EVERY block boundary --
// the exact thing the phases feature exists to make routine. Lift identity has to outlive the plan,
// by construction.
//
// A Lift is the ONE record for a movement: its name, what it trains, and -- since the exercise-
// identity arc -- its own training maxes (STATE.liftMaxes) and cues (STATE.liftCues, src/app-cues.js), both
// sparse and keyed by lift id. Categories are gone; a T1/T2 slot names a lift directly. See "LIFT
// MAXES" below for the model and the migration that dissolved them.
//
// ---- Equipment leads the name ----
// Barbell Bench Press, Dumbbell Bench Press, Incline Barbell Bench Press. A bare "Bench Press" is
// exactly what shouldn't exist: those are three different lifts with three different loads and three
// different progressions, and collapsing them would corrupt all three histories at once. A shorter
// `short` rides along for log rows, so precision in the library costs nothing where space is tight.
//
// Names are free text and you can add your own -- the shipped list sets the pattern, and keeping a
// hand-added lift distinct is then yours to get right.

const LIFT_LIBRARY = [
  // ---- Chest ----
  { id: 'bb-bench', name: 'Barbell Bench Press', short: 'BB Bench', muscle: 'Chest' },
  { id: 'bb-incline-bench', name: 'Incline Barbell Bench Press', short: 'Inc BB Bench', muscle: 'Chest' },
  { id: 'bb-decline-bench', name: 'Decline Barbell Bench Press', short: 'Dec BB Bench', muscle: 'Chest' },
  { id: 'bb-close-grip-bench', name: 'Close-Grip Barbell Bench Press', short: 'CG Bench', muscle: 'Triceps' },
  { id: 'db-bench', name: 'Dumbbell Bench Press', short: 'DB Bench', muscle: 'Chest' },
  { id: 'db-incline-bench', name: 'Incline Dumbbell Bench Press', short: 'Inc DB Bench', muscle: 'Chest' },
  { id: 'db-flye', name: 'Dumbbell Flye', short: 'DB Flye', muscle: 'Chest' },
  { id: 'cable-flye', name: 'Cable Flye', short: 'Cable Flye', muscle: 'Chest' },
  { id: 'cable-crossover', name: 'Cable Crossover', short: 'Crossover', muscle: 'Chest' },
  { id: 'machine-chest-press', name: 'Machine Chest Press', short: 'Mach Press', muscle: 'Chest' },
  { id: 'pec-deck', name: 'Pec Deck', short: 'Pec Deck', muscle: 'Chest' },
  { id: 'push-up', name: 'Push-Up', short: 'Push-Up', muscle: 'Chest', res: 'bodyweight' },
  { id: 'dip-chest', name: 'Chest Dip', short: 'Chest Dip', muscle: 'Chest', res: 'bodyweight' },

  // ---- Back ----
  { id: 'bb-deadlift', name: 'Barbell Deadlift', short: 'Deadlift', muscle: 'Back' },
  { id: 'bb-sumo-deadlift', name: 'Sumo Barbell Deadlift', short: 'Sumo DL', muscle: 'Back' },
  { id: 'bb-rack-pull', name: 'Barbell Rack Pull', short: 'Rack Pull', muscle: 'Back' },
  { id: 'bb-row', name: 'Barbell Row', short: 'BB Row', muscle: 'Back' },
  { id: 'bb-pendlay-row', name: 'Pendlay Barbell Row', short: 'Pendlay Row', muscle: 'Back' },
  { id: 'db-row', name: 'Dumbbell Row', short: 'DB Row', muscle: 'Back' },
  { id: 'chest-supported-row', name: 'Chest-Supported Dumbbell Row', short: 'CS Row', muscle: 'Back' },
  { id: 'kroc-row', name: 'Kroc Row', short: 'Kroc Row', muscle: 'Back' },
  { id: 'inverted-row', name: 'Inverted Row', short: 'Inv Row', muscle: 'Back', res: 'bodyweight' },
  { id: 'tbar-row', name: 'T-Bar Row', short: 'T-Bar Row', muscle: 'Back' },
  { id: 'cable-seated-row', name: 'Seated Cable Row', short: 'Cable Row', muscle: 'Back' },
  { id: 'lat-pulldown', name: 'Lat Pulldown', short: 'Pulldown', muscle: 'Back' },
  { id: 'cable-straight-arm-pulldown', name: 'Straight-Arm Cable Pulldown', short: 'SA Pulldown', muscle: 'Back' },
  { id: 'pull-up', name: 'Pull-Up', short: 'Pull-Up', muscle: 'Back', res: 'bodyweight' },
  { id: 'chin-up', name: 'Chin-Up', short: 'Chin-Up', muscle: 'Back', res: 'bodyweight' },
  { id: 'machine-row', name: 'Machine Row', short: 'Mach Row', muscle: 'Back' },

  // ---- Quads ----
  { id: 'bb-back-squat', name: 'Barbell Back Squat', short: 'Back Squat', muscle: 'Quads' },
  { id: 'bb-front-squat', name: 'Barbell Front Squat', short: 'Front Squat', muscle: 'Quads' },
  { id: 'bb-deficit-deadlift', name: 'Deficit Deadlift', short: 'Deficit DL', muscle: 'Back' },
  { id: 'bb-pause-deadlift', name: 'Paused Deadlift', short: 'Pause DL', muscle: 'Back' },
  { id: 'sling-shot-bench', name: 'Sling Shot Bench Press', short: 'Sling Shot', muscle: 'Chest' },
  { id: 'legs-up-bench', name: 'Legs-Up Bench Press', short: 'Legs-Up Bench', muscle: 'Chest' },
  { id: 'bb-pause-squat', name: 'Paused Barbell Back Squat', short: 'Pause Squat', muscle: 'Quads' },
  { id: 'safety-bar-squat', name: 'Safety Bar Squat', short: 'SSB Squat', muscle: 'Quads' },
  { id: 'hack-squat', name: 'Hack Squat', short: 'Hack Squat', muscle: 'Quads' },
  { id: 'leg-press', name: 'Leg Press', short: 'Leg Press', muscle: 'Quads' },
  { id: 'db-bulgarian-split-squat', name: 'Dumbbell Bulgarian Split Squat', short: 'BSS', muscle: 'Quads' },
  { id: 'db-walking-lunge', name: 'Dumbbell Walking Lunge', short: 'DB Lunge', muscle: 'Quads' },
  { id: 'db-squat', name: 'Dumbbell Squat', short: 'DB Squat', muscle: 'Quads' },
  { id: 'db-goblet-squat', name: 'Goblet Squat', short: 'Goblet Squat', muscle: 'Quads' },
  { id: 'leg-extension', name: 'Leg Extension', short: 'Leg Ext', muscle: 'Quads' },
  { id: 'db-step-up', name: 'Dumbbell Step-Up', short: 'Step-Up', muscle: 'Quads' },

  // ---- Hams ----
  { id: 'bb-romanian-deadlift', name: 'Barbell Romanian Deadlift', short: 'BB RDL', muscle: 'Hams' },
  { id: 'db-romanian-deadlift', name: 'Dumbbell Romanian Deadlift', short: 'DB RDL', muscle: 'Hams' },
  { id: 'db-stiff-leg-deadlift', name: 'Stiff-Leg Dumbbell Deadlift', short: 'DB SLDL', muscle: 'Hams' },
  { id: 'bb-stiff-leg-deadlift', name: 'Stiff-Leg Barbell Deadlift', short: 'SLDL', muscle: 'Hams' },
  { id: 'lying-leg-curl', name: 'Lying Leg Curl', short: 'Lying Curl', muscle: 'Hams' },
  { id: 'seated-leg-curl', name: 'Seated Leg Curl', short: 'Seated Curl', muscle: 'Hams' },
  { id: 'nordic-curl', name: 'Nordic Hamstring Curl', short: 'Nordic', muscle: 'Hams', res: 'bodyweight' },
  { id: 'back-extension', name: 'Back Extension', short: 'Back Ext', muscle: 'Hams' },
  { id: 'good-morning', name: 'Barbell Good Morning', short: 'Good Morning', muscle: 'Hams' },

  // ---- Glutes ----
  { id: 'bb-hip-thrust', name: 'Barbell Hip Thrust', short: 'Hip Thrust', muscle: 'Glutes' },
  { id: 'glute-bridge', name: 'Barbell Glute Bridge', short: 'Glute Bridge', muscle: 'Glutes' },
  { id: 'cable-kickback', name: 'Cable Glute Kickback', short: 'Kickback', muscle: 'Glutes' },
  { id: 'hip-abduction', name: 'Machine Hip Abduction', short: 'Abduction', muscle: 'Glutes' },
  { id: 'db-reverse-lunge', name: 'Dumbbell Reverse Lunge', short: 'Rev Lunge', muscle: 'Glutes' },
  { id: 'kb-swing', name: 'Kettlebell Swing', short: 'KB Swing', muscle: 'Glutes' },
  { id: 'db-sumo-deadlift-glute', name: 'Dumbbell Sumo Deadlift', short: 'DB Sumo', muscle: 'Glutes' },

  // ---- S Delts (side/lateral) ----
  { id: 'db-lateral-raise', name: 'Dumbbell Lateral Raise', short: 'Lat Raise', muscle: 'S Delts' },
  { id: 'cable-lateral-raise', name: 'Cable Lateral Raise', short: 'Cable Lat Raise', muscle: 'S Delts' },
  { id: 'machine-lateral-raise', name: 'Machine Lateral Raise', short: 'Mach Lat Raise', muscle: 'S Delts' },
  { id: 'bb-upright-row', name: 'Barbell Upright Row', short: 'Upright Row', muscle: 'S Delts' },

  // ---- F Delts (front) ----
  { id: 'bb-overhead-press', name: 'Barbell Overhead Press', short: 'OHP', muscle: 'F Delts' },
  { id: 'bb-push-press', name: 'Barbell Push Press', short: 'Push Press', muscle: 'F Delts' },
  { id: 'db-shoulder-press', name: 'Dumbbell Shoulder Press', short: 'DB Press', muscle: 'F Delts' },
  { id: 'db-arnold-press', name: 'Arnold Press', short: 'Arnold', muscle: 'F Delts' },
  { id: 'machine-shoulder-press', name: 'Machine Shoulder Press', short: 'Mach OHP', muscle: 'F Delts' },
  { id: 'db-front-raise', name: 'Dumbbell Front Raise', short: 'Front Raise', muscle: 'F Delts' },

  // ---- R Delts (rear) ----
  { id: 'db-rear-delt-flye', name: 'Dumbbell Rear Delt Flye', short: 'Rear Flye', muscle: 'R Delts' },
  { id: 'cable-face-pull', name: 'Cable Face Pull', short: 'Face Pull', muscle: 'R Delts' },
  { id: 'band-pull-apart', name: 'Band Pull-Apart', short: 'Pull-Apart', muscle: 'R Delts', res: 'band' },
  { id: 'reverse-pec-deck', name: 'Reverse Pec Deck', short: 'Rev Pec Deck', muscle: 'R Delts' },
  { id: 'cable-rear-delt-flye', name: 'Cable Rear Delt Flye', short: 'Cable Rear Flye', muscle: 'R Delts' },

  // ---- Traps ----
  { id: 'bb-shrug', name: 'Barbell Shrug', short: 'BB Shrug', muscle: 'Traps' },
  { id: 'db-shrug', name: 'Dumbbell Shrug', short: 'DB Shrug', muscle: 'Traps' },
  { id: 'trap-bar-shrug', name: 'Trap Bar Shrug', short: 'TB Shrug', muscle: 'Traps' },
  { id: 'farmers-carry', name: "Farmer's Carry", short: "Farmer's", muscle: 'Traps' },

  // ---- Biceps ----
  { id: 'bb-curl', name: 'Barbell Curl', short: 'BB Curl', muscle: 'Biceps' },
  { id: 'ez-bar-curl', name: 'EZ-Bar Curl', short: 'EZ Curl', muscle: 'Biceps' },
  { id: 'db-curl', name: 'Dumbbell Curl', short: 'DB Curl', muscle: 'Biceps' },
  { id: 'db-incline-curl', name: 'Incline Dumbbell Curl', short: 'Inc Curl', muscle: 'Biceps' },
  { id: 'db-hammer-curl', name: 'Dumbbell Hammer Curl', short: 'Hammer Curl', muscle: 'Biceps' },
  { id: 'cable-curl', name: 'Cable Curl', short: 'Cable Curl', muscle: 'Biceps' },
  { id: 'preacher-curl', name: 'Preacher Curl', short: 'Preacher', muscle: 'Biceps' },
  { id: 'db-concentration-curl', name: 'Concentration Curl', short: 'Conc Curl', muscle: 'Biceps' },

  // ---- Triceps ----
  { id: 'cable-pushdown', name: 'Cable Triceps Pushdown', short: 'Pushdown', muscle: 'Triceps' },
  { id: 'cable-rope-pushdown', name: 'Rope Triceps Pushdown', short: 'Rope Pushdown', muscle: 'Triceps' },
  { id: 'cable-overhead-extension', name: 'Overhead Cable Triceps Extension', short: 'OH Ext', muscle: 'Triceps' },
  { id: 'db-skullcrusher', name: 'Dumbbell Skullcrusher', short: 'DB Skulls', muscle: 'Triceps' },
  { id: 'ez-skullcrusher', name: 'EZ-Bar Skullcrusher', short: 'EZ Skulls', muscle: 'Triceps' },
  { id: 'dip-triceps', name: 'Triceps Dip', short: 'Tri Dip', muscle: 'Triceps', res: 'bodyweight' },
  { id: 'db-kickback', name: 'Dumbbell Triceps Kickback', short: 'Tri Kickback', muscle: 'Triceps' },

  // ---- Forearms ----
  { id: 'bb-wrist-curl', name: 'Barbell Wrist Curl', short: 'Wrist Curl', muscle: 'Forearms' },
  { id: 'bb-reverse-curl', name: 'Barbell Reverse Curl', short: 'Rev Curl', muscle: 'Forearms' },
  { id: 'dead-hang', name: 'Dead Hang', short: 'Dead Hang', muscle: 'Forearms', res: 'bodyweight', hold: true },
  { id: 'wrist-roller', name: 'Wrist Roller', short: 'Wrist Roller', muscle: 'Forearms' },

  // ---- Calves ----
  { id: 'standing-calf-raise', name: 'Standing Calf Raise', short: 'Std Calf', muscle: 'Calves' },
  { id: 'seated-calf-raise', name: 'Seated Calf Raise', short: 'Seated Calf', muscle: 'Calves' },
  { id: 'leg-press-calf-raise', name: 'Leg Press Calf Raise', short: 'LP Calf', muscle: 'Calves' },

  // ---- Abs ----
  { id: 'cable-crunch', name: 'Cable Crunch', short: 'Cable Crunch', muscle: 'Abs' },
  { id: 'hanging-leg-raise', name: 'Hanging Leg Raise', short: 'Hang Leg Raise', muscle: 'Abs', res: 'bodyweight' },
  { id: 'plank', name: 'Plank', short: 'Plank', muscle: 'Abs', res: 'bodyweight', hold: true },
  { id: 'ab-wheel', name: 'Ab Wheel Rollout', short: 'Ab Wheel', muscle: 'Abs', res: 'bodyweight' },
  { id: 'decline-sit-up', name: 'Decline Sit-Up', short: 'Decline Sit-Up', muscle: 'Abs', res: 'bodyweight' },
  { id: 'pallof-press', name: 'Cable Pallof Press', short: 'Pallof', muscle: 'Abs' },
  { id: 'machine-crunch', name: 'Machine Crunch', short: 'Mach Crunch', muscle: 'Abs' },

  // ---- Neck ----
  { id: 'neck-harness-extension', name: 'Neck Harness Extension', short: 'Neck Ext', muscle: 'Neck' },
  { id: 'neck-curl', name: 'Plate Neck Curl', short: 'Neck Curl', muscle: 'Neck' },

  // ---- Rings (2026-12-21) ----
  // `res` is the resistance an accessory exercise defaults to when you pick one of these (see
  // assignLiftRef): 'ring' logs a strap notch per set, because ring rows, push-ups, flys and the like
  // get harder by moving the rings, not by adding load. Dips, pull-ups and the like are 'bodyweight',
  // whose "+/- wt" box still logs a belt or vest. `hold` makes it a timed hold. Lifts without `res` leave the exercise's setting alone.
  { id: 'ring-row', name: 'Ring Row', short: 'Ring Row', muscle: 'Back', res: 'ring' },
  { id: 'ring-pull-up', name: 'Ring Pull-Up', short: 'Ring Pull-Up', muscle: 'Back', res: 'bodyweight' },
  { id: 'ring-chin-up', name: 'Ring Chin-Up', short: 'Ring Chin-Up', muscle: 'Back', res: 'bodyweight' },
  { id: 'ring-muscle-up', name: 'Ring Muscle-Up', short: 'Ring MU', muscle: 'Back', res: 'bodyweight' },
  { id: 'ring-face-pull', name: 'Ring Face Pull', short: 'Ring Face Pull', muscle: 'R Delts', res: 'ring' },
  { id: 'ring-biceps-curl', name: 'Ring Biceps Curl', short: 'Ring Curl', muscle: 'Biceps', res: 'ring' },
  { id: 'ring-dip', name: 'Ring Dip', short: 'Ring Dip', muscle: 'Chest', res: 'bodyweight' },
  { id: 'ring-push-up', name: 'Ring Push-Up', short: 'Ring Push-Up', muscle: 'Chest', res: 'ring' },
  { id: 'ring-archer-push-up', name: 'Archer Ring Push-Up', short: 'Archer Ring PU', muscle: 'Chest', res: 'ring' },
  { id: 'ring-fly', name: 'Ring Fly', short: 'Ring Fly', muscle: 'Chest', res: 'ring' },
  { id: 'ring-triceps-extension', name: 'Ring Triceps Extension', short: 'Ring Tri Ext', muscle: 'Triceps', res: 'ring' },
  { id: 'ring-support-hold', name: 'Ring Support Hold', short: 'Ring Support', muscle: 'Triceps', res: 'bodyweight', hold: true },
  { id: 'ring-fallout', name: 'Ring Fallout', short: 'Ring Fallout', muscle: 'Abs', res: 'ring' },
  { id: 'ring-l-sit', name: 'Ring L-Sit', short: 'Ring L-Sit', muscle: 'Abs', res: 'bodyweight', hold: true },
];

// Shipped list first, then anything added by hand. Concatenated rather than merged into STATE on
// load: the shipped list can grow between releases without a migration, and a hand-added lift can
// never be silently replaced by a later shipped one with the same id, because ids are slugs the
// library owns and uid()s are what added lifts get.
function allLifts() { return LIFT_LIBRARY.concat(Array.isArray(STATE.lifts) ? STATE.lifts : []); }
function liftById(id) { return id ? (allLifts().find(l => l.id === id) || null) : null; }
function liftsByMuscle(muscle) { return allLifts().filter(l => l.muscle === muscle); }
// Falls back to whatever the thing already called itself, so a workout with no liftId yet still
// renders its own name rather than a blank or an id.
// ---- Nicknames ----
//
// Your own shorthand for a library lift, and the thing that replaced LINK NAMES entirely.
//
// That screen existed because a slot could hold free text -- you typed "Leg Press", and later had
// to go and tell the app which library lift you meant. A whole review queue to repair a mismatch
// the app had invited. Now every slot names a real lift outright, so there is nothing to reconcile
// and nothing to review; if what you want to SEE is "Leg Press" rather than "Barbell Leg Press",
// that is a display preference, not an identity problem. Set it where you set the max.
//
// Sparse and keyed by liftId, the same pattern as liftCues and liftMaxes -- LIFT_LIBRARY is a
// source constant with nowhere to put per-user data. It overrides `short`, never `name`: the full
// name stays the lift's identity, so two people's nicknames can never make one lift read as two.
function liftNicknames() {
  if (!STATE.liftNicknames || typeof STATE.liftNicknames !== 'object') STATE.liftNicknames = {};
  return STATE.liftNicknames;
}
function liftNickname(id) { return (liftNicknames()[id] || '').trim(); }
function setLiftNickname(id, value) {
  const v = (value || '').trim();
  if (v) liftNicknames()[id] = v; else delete liftNicknames()[id];
  saveState(); render();
}
function liftName(id, fallback) { const l = liftById(id); return l ? l.name : (fallback || ''); }
// YOUR name for it, or its own. This is what every surface that used to print liftName() now calls:
// with no nickname set it returns exactly what it always did, so nothing is renamed for anyone who
// hasn't asked for it. That distinction matters -- the library's `short` ("BB Bench") is a different
// thing from a nickname, and quietly promoting it everywhere would rename half the app.
function liftLabel(id, fallback) {
  const l = liftById(id);
  if (!l) return fallback || '';
  return liftNickname(id) || l.name;
}
// The SHORT form, nickname first, then the library's own abbreviation. Only for places that were
// already showing an abbreviation -- the lift-link chip beside a full name in the builder.
function liftShort(id, fallback) {
  const l = liftById(id);
  if (!l) return fallback || '';
  return liftNickname(id) || l.short || l.name;
}

// The nickname editor, folded shut by default and using exactly the disclosure renderCuesRow()
// already established -- same caret, same "the header IS the signal" colouring when it holds
// something. It shipped as a permanently-open text input whose placeholder was the lift's own name,
// which read as a nickname that was already set; the field looked full and did nothing.
//
// Collapsed, the header shows the nickname itself. That is the answer to "I set one and don't see
// it anywhere": the first place it has to appear is right where you typed it.
function liftNicknameOpen(liftId) { return !!(VIEW.liftNicknameOpen && VIEW.liftNicknameOpen[liftId]); }
function toggleLiftNicknameEditor(liftId) {
  if (!VIEW.liftNicknameOpen) VIEW.liftNicknameOpen = {};
  if (VIEW.liftNicknameOpen[liftId]) delete VIEW.liftNicknameOpen[liftId];
  else VIEW.liftNicknameOpen[liftId] = true;
  render();
}
function renderLiftNicknameRow(liftId) {
  if (!liftId) return '';
  const nick = liftNickname(liftId);
  const open = liftNicknameOpen(liftId);
  return `
    <div class="lift-note ${nick ? 'has-note' : ''} ${open ? 'is-open' : ''}" style="margin-bottom:8px;">
      <button class="lift-note-head" onclick="toggleLiftNicknameEditor('${liftId}')" aria-expanded="${open}">
        <span class="lift-note-caret">${open ? '&minus;' : '+'}</span>
        <span class="lift-note-label">Nickname${nick ? ' &middot; ' + escapeHtml(nick) : ''}</span>
      </button>
      ${open ? `
        <div class="lift-note-body">
          ${/* No placeholder standing in for a value. It used to show the lift's own short form,
                which looked like a nickname that was already set. */''}
          <input class="lift-note-input" type="text" value="${escapeHtml(nick)}"
                 onchange="setLiftNickname('${liftId}', this.value)">
          <div class="lift-note-hint">A shorthand for this exercise, used where the full name won't fit — the session screen, the workout's slot list, a chart label. Leave it empty to use the full name.</div>
        </div>` : ''}
    </div>`;
}
function liftIsCustom(id) { return !!(Array.isArray(STATE.lifts) && STATE.lifts.some(l => l.id === id)); }

function addCustomLift(name, muscle, short) {
  const trimmed = (name || '').trim();
  if (!trimmed) return null;
  const lift = { id: uid(), name: trimmed, short: (short || '').trim() || trimmed, muscle: muscle || null };
  if (!Array.isArray(STATE.lifts)) STATE.lifts = [];
  STATE.lifts.push(lift);
  return lift;
}

// ---- "Did you mean" ----
//
// Fuzzy matching earns its place HERE and nowhere near the code that actually assigns a lift. It
// generates candidates for a person to choose between; a wrong automatic merge fuses two lifts'
// histories permanently, while a wrong suggestion costs a glance.
//
// Scored on shared words rather than edit distance, because the failure this has to handle is a
// missing qualifier ("Bench Press" vs "Barbell Bench Press"), not a typo. Edit distance would rank
// "Bench Press" closest to itself-plus-one-word and bury the three real candidates behind it.
function liftNameWords(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/[\s-]+/).filter(Boolean);
}
function liftSuggestions(name, limit) {
  const want = liftNameWords(name);
  if (!want.length) return [];
  return allLifts()
    .map(l => {
      const have = liftNameWords(l.name);
      const shared = want.filter(w => have.includes(w)).length;
      // Every wanted word present is a strong signal even when the library name adds qualifiers --
      // which is exactly the "Bench Press" -> "Barbell Bench Press" case.
      const coverage = shared / want.length;
      return { lift: l, score: coverage * 2 + shared / Math.max(have.length, 1) };
    })
    .filter(x => x.score > 0.5)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit || 3)
    .map(x => x.lift);
}
// An EXACT name match, case- and space-insensitive. The only automatic assignment there is, because
// it isn't a guess.
function liftByExactName(name) {
  const key = liftNameWords(name).join(' ');
  if (!key) return null;
  return allLifts().find(l => liftNameWords(l.name).join(' ') === key) || null;
}

// ---- Everything still naming a lift by free text ----
//
// Deliberately a REVIEW list rather than a migration that runs on load. Assigning these is a
// judgement call with permanent consequences, so the app gathers them and waits.
function unlinkedLiftRefs() {
  const out = [];
  // Categories used to appear here: a GZCL category could name a lift in free text and needed
  // linking to a library entry. They have dissolved into lifts, so there is nothing left to link --
  // a T1/T2 slot names a lift outright.
  (STATE.workouts || []).forEach(w => {
    (w.exercises || []).forEach(ex => {
      if (ex.name && !ex.liftId) out.push({ kind: 'exercise', id: ex.id, workoutId: w.id, name: ex.name, muscle: ex.muscle || null, label: w.name });
    });
    (w.t3 || []).forEach((slot, idx) => {
      if (slot.name && !slot.liftId) out.push({ kind: 't3', id: String(idx), workoutId: w.id, name: slot.name, muscle: slot.muscle || null, label: w.name + ' · T3' });
    });
  });
  return out;
}

function assignLiftRef(ref, liftId) {
  const lift = liftById(liftId);
  if (!lift) return;
  const w = (STATE.workouts || []).find(x => x.id === ref.workoutId);
  if (!w) return;
  if (ref.kind === 'exercise') {
    const ex = (w.exercises || []).find(x => x.id === ref.id);
    // The name follows the lift, so the two can't drift apart afterwards. The lift is the identity
    // now; leaving a stale free-text name beside it is how you end up with two answers again.
    if (ex) {
      const prev = liftById(ex.liftId);
      if (ex.liftId !== liftId) delete ex.kind;   // compound or isolation was about the old lift
      if (ex.liftId && ex.liftId !== liftId && (ex.gz || is531Main(ex))) { keepSetsAs(w.id, ex.id, ex.liftId); gzLiftChanged(ex); }
      ex.liftId = liftId; ex.name = lift.name; if (lift.muscle) ex.muscle = lift.muscle;
      // A lift that knows how it's loaded (rings, bodyweight moves) sets that too; others leave it
      // alone -- unless it was the PREVIOUS lift's default, so Push-Up -> Barbell Bench goes back to
      // weight instead of keeping a bodyweight box for a barbell.
      if (lift.res && RP_RES_TYPES[lift.res]) ex.resType = lift.res;
      else if (prev && prev.res && ex.resType === prev.res) ex.resType = 'weight';
      if (lift.hold && ex.setType !== 'hold') ex.setType = 'hold';
      // ...and the same for a hold that only came from the previous lift (Plank -> Ab Wheel).
      else if (!lift.hold && prev && prev.hold && ex.setType === 'hold') ex.setType = 'straight';
    }
  } else if (ref.kind === 't3') {
    const slot = (w.t3 || [])[Number(ref.id)];
    // `enabled` follows the name, as updateT3Name() has always done: picking a lift into an empty
    // slot is what switches that slot on.
    if (slot) {
      slot.liftId = liftId; slot.name = lift.name; slot.enabled = true; if (lift.muscle) slot.muscle = lift.muscle;
      // T3 logs load or ring height. A ring-height lift switches the slot to notches; any other pick
      // goes back to load, except a bodyweight one (L-sit...), which leaves the slot's choice alone.
      if (lift.res === 'ring') slot.resType = 'ring';
      else if (lift.res !== 'bodyweight') slot.resType = 'weight';
    }
  }
}

// ---- The muscle-first picker ----
//
// Muscle group first, then the lift. Choosing Chest and seeing a dozen options beats scrolling a
// list of two hundred, and muscle alone makes the list short enough that no second filter is worth
// the extra tap. Rendered inline where it's used rather than as a modal, so the thing you're naming
// stays on screen beside it.
function openLiftPicker(token, currentLiftId) {
  // currentLiftId is kept on the picker, not just passed to the markup, so setLiftPickerQuery()
  // below can regenerate the list on its own without a re-render handing it back.
  UI.liftPicker = { token, currentLiftId: currentLiftId || null, muscle: (liftById(currentLiftId) || {}).muscle || null, query: '' };
  render();
}
function closeLiftPicker() { UI.liftPicker = null; render(); }
function setLiftPickerMuscle(m) { if (UI.liftPicker) { UI.liftPicker.muscle = m || null; render(); } }
// Patch the list ONLY -- a render() from a keystroke replaces #app wholesale, destroying the input
// being typed into and dropping the caret (and, on a phone, the keyboard) after every letter. Same
// fix as setLiftMaxQuery, setLinkPickerQuery and setHubPickerQuery. Muscle and close still render:
// they are single deliberate taps, and the input is not focused for either.
function setLiftPickerQuery(q) {
  if (!UI.liftPicker) return;
  UI.liftPicker.query = q;
  const box = document.getElementById('liftPickerBody');
  if (box) box.innerHTML = liftPickerBodyHtml();
}
// Everything between the search box and "NOT IN THE LIST?": the muscle chips (which typing hides,
// because a query already spans every muscle) and the results. Both change on every keystroke, so
// both have to be inside the patched region -- patching only the list would leave the chips behind.
function liftPickerBodyHtml() {
  const p = UI.liftPicker;
  if (!p) return '';
  const q = (p.query || '').trim();
  const list = q ? allLifts().filter(l => liftNameWords(l.name).join(' ').indexOf(liftNameWords(q).join(' ')) >= 0)
                 : (p.muscle ? liftsByMuscle(p.muscle) : []);
  const chips = q ? '' : `
    <div class="lift-muscles">
      ${MUSCLE_GROUPS.map(m => `
        <button class="btn btn-sm ${p.muscle === m ? 'btn-primary' : ''}" onclick="setLiftPickerMuscle('${m}')">${m}</button>`).join('')}
    </div>`;
  const rows = list.length ? `
    <div class="lift-list">
      ${list.map(l => `
        <button class="lift-row ${l.id === p.currentLiftId ? 'lift-row-current' : ''}" onclick="onPickLift('${p.token}','${l.id}')">
          <span class="lift-row-name">${escapeHtml(l.name)}</span>
          <span class="lift-row-short">${escapeHtml(l.short || '')}</span>
        </button>`).join('')}
    </div>`
    : `<div style="font-size:11px; color:var(--text-faint); padding:6px 0;">
         ${q ? 'No lift matches that. Add it below if it’s missing.' : 'Pick a muscle group to see its lifts.'}
       </div>`;
  return chips + rows;
}

// `token` identifies what's being named. The picker doesn't know or care what that is -- it routes
// back through onPickLift(token, liftId), which parses the token and calls the right setter. That
// keeps one picker serving flat exercises, T3 slots and the review screen without any of them
// knowing about each other. (T1/T2 slots use renderExerciseSearch() with a "tier:" token.)
function renderLiftPicker(token, currentLiftId) {
  const open = UI.liftPicker && UI.liftPicker.token === token;
  const cur = liftById(currentLiftId);
  if (!open) {
    return `<button class="btn btn-sm btn-block lift-pick-btn" onclick="openLiftPicker('${token}','${currentLiftId || ''}')">
      ${cur ? escapeHtml(cur.name) : '+ CHOOSE A LIFT'}
    </button>`;
  }
  const p = UI.liftPicker;
  // A search box spanning every muscle, for when you know the name and don't want two taps. It
  // narrows the same list the muscle chips do; it never creates anything. The chips and the list
  // both live in #liftPickerBody so a keystroke can replace them without touching the input.
  return `
    <div class="lift-picker">
      <div class="row" style="margin-bottom:8px;">
        <span class="subtle-label" style="margin-bottom:0;">CHOOSE A LIFT</span>
        <button class="btn btn-sm btn-ghost" onclick="closeLiftPicker()">CLOSE</button>
      </div>
      <input type="text" placeholder="Search all lifts…" value="${escapeHtml(p.query || '')}"
             oninput="setLiftPickerQuery(this.value)" style="margin-bottom:8px;">
      <div id="liftPickerBody">${liftPickerBodyHtml()}</div>
      <div class="lift-add">
        <div class="subtle-label" style="margin:10px 0 6px;">NOT IN THE LIST?</div>
        <div style="font-size:11px; color:var(--text-faint); margin-bottom:8px; line-height:1.5;">
          Lead with the equipment — <b style="color:var(--text)">Barbell</b> Bench Press, not Bench Press.
          Three different loads and three different progressions live under that one bare name.
        </div>
        <input type="text" id="newLiftName_${token}" placeholder="e.g. Landmine Press" style="margin-bottom:6px;">
        <div class="field-row" style="align-items:flex-end;">
          <label class="field" style="margin-bottom:0;"><span class="lbl">Short form</span>
            <input type="text" id="newLiftShort_${token}" placeholder="optional"></label>
          <label class="field" style="margin-bottom:0;"><span class="lbl">Muscle</span>
            <select id="newLiftMuscle_${token}">
              ${MUSCLE_GROUPS.map(m => `<option value="${m}"${m === p.muscle ? ' selected' : ''}>${m}</option>`).join('')}
            </select></label>
        </div>
        <button class="btn btn-sm btn-block" style="margin-top:8px;" onclick="createLiftFromPicker('${token}')">ADD THIS LIFT</button>
      </div>
    </div>`;
}

// The compact form used inline in the Workout Builder: one line showing what this is linked to, or
// a prompt if it isn't, expanding into the full picker in place. The exercise's own name field stays
// right above it -- linking sets the name from the lift, so the two can't drift apart afterwards.
function renderLiftLink(token, liftId) {
  const open = UI.liftPicker && UI.liftPicker.token === token;
  if (open) return `<div style="margin-bottom:8px;">${renderLiftPicker(token, liftId)}</div>`;
  const lift = liftById(liftId);
  return `
    <button class="lift-link ${lift ? 'lift-link-set' : ''}" onclick="openLiftPicker('${token}','${liftId || ''}')">
      <span class="lift-link-k">LIFT</span>
      <span class="lift-link-v">${lift ? escapeHtml(lift.name) : 'not linked — tap to choose'}</span>
      ${lift && liftShort(lift.id) !== lift.name ? `<span class="lift-link-short">${escapeHtml(liftShort(lift.id))}</span>` : ''}
    </button>`;
}

// ---- The exercise SEARCH field (2026-10-18) ----
//
// "For accessory (and T3 for the P-Zero) exercises, I think the custom entry can become a search bar
// for finding an exercise like with the maxes. Then we can just remove the LIFT LINK functionality
// since the choice would be forced anyway, or they can add a custom one with whatever name."
//
// The slot used to be a FREE-TEXT name with a separate "LIFT: not linked - tap to choose" button
// under it -- two controls for one decision, and a name typed into the first quietly linked to
// nothing, so its history never joined up with the same movement anywhere else. Now the name field
// IS the search: whatever you end up with is a real library lift, either one you picked or a custom
// one created from what you typed. There is no unlinked state left to fall into, which is why the
// LINK control can go.
//
// Nothing commits without a TAP. Leaving the field after typing half a word does not create a lift
// called "Cab"; it leaves the slot as it was. Enter takes the top result. Clearing the field and
// leaving it empties the slot, which is how a slot was always cleared.
const EXERCISE_SEARCH_LIMIT = 6;
function exSearchId(token) { return 'exs_' + String(token).replace(/[^a-zA-Z0-9]/g, '_'); }
// T1/T2 slots ("tier:<workoutId>:<t1|t2a|t2b|t2c>") load from a training max, so the lifts you
// have one for sort first and the rest carry a "no max" tag.
function isTierToken(token) { return String(token).startsWith('tier:'); }
function exerciseSearchMatches(q, token) {
  const query = String(q || '').trim();
  if (!query) return [];
  const words = liftNameWords(query);
  const cat = assistCatOfToken(token);   // a 5/3/1 accessory slot only finds its own muscles
  const hits = allLifts().filter(l => {
    if (cat && !inAssistCat(cat, l)) return false;
    const name = liftNameWords(l.name + ' ' + (l.short || ''));
    return words.every(w => name.some(n => n.startsWith(w)));
  });
  // Exact name first, then a name STARTING with the query, then shortest -- a lift named for what
  // you typed beats one that merely mentions it.
  const key = words.join(' ');
  const rank = (l) => {
    const n = liftNameWords(l.name).join(' ');
    return n === key ? 0 : n.startsWith(key) ? 1 : 2;
  };
  // A sub's search puts the replaced exercise's muscle first (app-ex-subs.js).
  const subMuscle = isSubToken(token) ? subTokenMuscle(token) : null;
  const maxFirst = isTierToken(token) ? (l) => (liftHasMax(l.id) ? 0 : 1)
    : subMuscle ? (l) => (l.muscle === subMuscle ? 0 : 1) : () => 0;
  return hits.sort((a, b) => (rank(a) - rank(b)) || (maxFirst(a) - maxFirst(b)) || (a.name.length - b.name.length))
    .slice(0, EXERCISE_SEARCH_LIMIT);
}
// onmousedown preventDefault keeps the input focused through the tap, so its blur cannot tear the
// list down before the tap lands.
function exerciseSearchHitHtml(token, l) {
  const tag = isTierToken(token) && !liftHasMax(l.id) ? 'no max' : (l.muscle || '');
  return `
    <button type="button" class="ex-search-hit" onmousedown="event.preventDefault()"
            onclick="pickExerciseSearch(${jsArg(token)}, ${jsArg(l.id)})">
      <span>${escapeHtml(l.name)}</span>${tag ? `<i>${escapeHtml(tag)}</i>` : ''}
    </button>`;
}
// What a T1/T2 field offers before you type: every lift you have a max for, A-Z.
function tierDefaultListHtml(token) {
  const withMax = allLifts().filter(l => liftHasMax(l.id)).sort((a, b) => a.name.localeCompare(b.name));
  if (!withMax.length) return `<div class="ex-search-list"><div class="ex-search-note">No maxes yet \u2014 type to search every exercise.</div></div>`;
  return `<div class="ex-search-list"><div class="ex-search-note">WITH A MAX \u00b7 or type to search all</div>${withMax.map(l => exerciseSearchHitHtml(token, l)).join('')}</div>`;
}
function exerciseSearchResultsHtml(token, q) {
  const query = String(q || '').trim();
  if (!query) return isTierToken(token) ? tierDefaultListHtml(token) : isSubToken(token) ? subDefaultListHtml(token) : assistCatOfToken(token) ? assistListHtml(token, assistCatOfToken(token)) : '';
  const cat = assistCatOfToken(token);
  const hits = exerciseSearchMatches(query, token);
  const exact = liftByExactName(query);
  const rows = hits.map(l => exerciseSearchHitHtml(token, l)).join('');
  const custom = cat ? assistNewHtml(token, cat, query) : exact ? '' : `
    <button type="button" class="ex-search-hit ex-search-new" onmousedown="event.preventDefault()"
            onclick="createExerciseSearch(${jsArg(token)})">
      <span>+ Add &ldquo;${escapeHtml(query)}&rdquo; as a new exercise</span>
    </button>`;
  return `<div class="ex-search-list">${rows}${custom}</div>`;
}
// Patches the list only -- never render() from a keystroke, or the field loses focus each letter.
function onExerciseSearchInput(token, value) {
  const box = document.getElementById(exSearchId(token) + '_r');
  if (box) box.innerHTML = exerciseSearchResultsHtml(token, value);
}
function onExerciseSearchKey(evt, token) {
  if (evt.key !== 'Enter') return;
  evt.preventDefault();
  const v = /** @type {HTMLInputElement} */ (evt.target).value;
  const top = exerciseSearchMatches(v, token)[0];
  if (top) pickExerciseSearch(token, top.id);
  else if (String(v || '').trim() && !assistCatOfToken(token)) createExerciseSearch(token);
}
// Tapping into a T1/T2 field selects its text (so typing replaces it) and opens the with-a-max list.
function onExerciseSearchFocus(token, input) {
  const cat = isSubToken(token) ? null : assistCatOfToken(token);
  if (!isTierToken(token) && !cat) return;
  input.select();
  const box = document.getElementById(exSearchId(token) + '_r');
  if (box) box.innerHTML = cat ? assistListHtml(token, cat) : tierDefaultListHtml(token);
}
// Leaving the field: an emptied field clears the slot; anything else is left exactly as it was and
// the results close. Deferred a beat so a tap on a result, which blurs first on touch, still lands.
function onExerciseSearchBlur(token, input) {
  if (isSubToken(token)) return;   // the sub picker keeps its list open; CANCEL closes it
  const v = String(input.value || '').trim();
  setTimeout(() => {
    if (!v) { clearExerciseSlot(token); return; }
    const box = document.getElementById(exSearchId(token) + '_r');
    if (box) box.innerHTML = '';
  }, 150);
}
function pickExerciseSearch(token, liftId) { onPickLift(token, liftId); }
/** @param {string} token @param {string} [muscle] */
function createExerciseSearch(token, muscle) {
  const input = /** @type {HTMLInputElement} */ (document.getElementById(exSearchId(token)));
  const name = input ? input.value.trim() : '';
  if (!name) return;
  const existing = liftByExactName(name);
  if (existing) { onPickLift(token, existing.id); return; }
  const lift = addCustomLift(name, muscle || exerciseSlotMuscle(token), '');
  if (lift) { showToast(`Added \u201c${lift.name}\u201d to your exercises`); onPickLift(token, lift.id); }
}
// The slot a token points at, so a custom lift can take the muscle already chosen for it.
function exerciseSlotOf(token) {
  const [kind, wid, id] = String(token).split(':');
  const w = (STATE.workouts || []).find(x => x.id === wid);
  if (!w) return null;
  if (kind === 't3') return (w.t3 || [])[Number(id)] || null;
  if (kind === 'tier') return w[id] || null;
  if (kind === 'ex') return (w.exercises || []).find(x => x.id === id) || null;
  return null;
}
function exerciseSlotMuscle(token) {
  if (isSubToken(token)) return subTokenMuscle(token);
  const s = exerciseSlotOf(token); return (s && s.muscle) || null;
}
function clearExerciseSlot(token) {
  const slot = exerciseSlotOf(token);
  if (!slot || (!slot.name && !slot.liftId)) return;
  if ('name' in slot) slot.name = '';
  slot.liftId = null;
  if (String(token).startsWith('t3:') || isTierToken(token)) slot.enabled = false;
  saveState(); render();
}
function renderExerciseSearch(token, name, placeholder) {
  const id = exSearchId(token);
  return `<div class="ex-search">
    <input type="text" enterkeyhint="search" id="${id}" class="ex-search-input" value="${escapeHtml(name || '')}"
           placeholder="${escapeHtml(placeholder || 'Search exercises\u2026')}" autocomplete="off"
           oninput="onExerciseSearchInput(${jsArg(token)}, this.value)"
           onkeydown="onExerciseSearchKey(event, ${jsArg(token)})"
           onfocus="onExerciseSearchFocus(${jsArg(token)}, this)"
           onblur="onExerciseSearchBlur(${jsArg(token)}, this)">
    <div id="${id}_r"></div>
  </div>`;
}

function createLiftFromPicker(token) {
  const name = inputVal('newLiftName_' + token);
  if (!(name || '').trim()) { showToast('Give the lift a name'); return; }
  const existing = liftByExactName(name);
  // An exact name match is not a guess, so reusing it is safe -- and it stops the library filling up
  // with duplicates of itself.
  if (existing) { showToast('That lift already exists — using it'); onPickLift(token, existing.id); return; }
  const lift = addCustomLift(name, inputVal('newLiftMuscle_' + token), inputVal('newLiftShort_' + token));
  if (lift) onPickLift(token, lift.id);
}

// The one routing point. A token is "<kind>:<args>", parsed here so no caller has to.
function onPickLift(token, liftId) {
  const parts = String(token).split(':');
  const kind = parts[0];
  // No 'cat' kind any more -- categories dissolved into lifts, so a T1/T2 slot has nothing to link.
  if (kind === 'sub') { UI.liftPicker = null; applyExerciseSub(token, liftId); return; }
  if (kind === 'ex') {
    assignLiftRef({ kind: 'exercise', workoutId: parts[1], id: parts[2] }, liftId);
  } else if (kind === 't3') {
    assignLiftRef({ kind: 't3', workoutId: parts[1], id: parts[2] }, liftId);
  } else if (kind === 'tier') {
    // A T1/T2 slot is on exactly when it names a lift (same rule as updateTierAssign()).
    const slot = exerciseSlotOf(token);
    if (slot) { slot.liftId = liftId; slot.enabled = !!liftId; }
  } else if (kind === 'extarget') {
    const t = (STATE.exTargets || []).find(x => x.id === parts[1]);
    if (t) t.liftId = liftId;
  } else if (kind === 'review') {
    assignLiftRef({ kind: parts[1], id: parts[2], workoutId: parts[3] || null }, liftId);
  }
  UI.liftPicker = null;
  saveState();
  render();
}

// ---- bestForLift(): the resolver targets and the PR log both needed ----
//
// "Exercise PR log" sat on the backlog unbuilt, and it is this feature seen from the other side: a
// PR log asks "when did I hit a new best?", a target asks "how far am I from a best I've named?"
// Both need the same missing thing, so it's built once.
//
// Mapping a LOG ENTRY back to a lift is the whole job, and it differs by workout shape:
//   GZCL T1/T2  entry key is the tier -> workout[tier].liftId
//   GZCL T3     entry key is 't3_<i>' -> workout.t3[i].liftId
//   flat list   entry key IS the exercise id -> that exercise's liftId
// Walking every log once and asking each entry which lift it was is cheaper, and far less fragile,
// than four call sites each re-deriving it.
function liftIdForLogEntry(workout, entryKey) {
  if (!workout) return null;
  if (entryKey.indexOf('t3_') === 0) {
    const slot = (workout.t3 || [])[Number(entryKey.split('_')[1])];
    return (slot && slot.liftId) || null;
  }
  if (entryKey === 't1' || entryKey === 'ultra' || entryKey === 't2a' || entryKey === 't2b' || entryKey === 't2c') {
    // Straight off the slot. It used to hop through a category -- slot -> categoryId -> category ->
    // liftId -- which is the mapping layer this arc removed; a tier slot names a lift directly now.
    const tier = workout[entryKey === 'ultra' ? 't1' : entryKey];
    return (tier && tier.liftId) || null;
  }
  const ex = (workout.exercises || []).find(e => e.id === entryKey);
  return (ex && ex.liftId) || null;
}

function entryLoadIsRingHeight(workout, entryKey) {
  if (entryKey.indexOf('t3_') === 0) {
    const slot = ((workout && workout.t3) || [])[Number(entryKey.slice(3))];
    return !!(slot && slot.resType === 'ring');
  }
  const ex = ((workout && workout.exercises) || []).find(e => e.id === entryKey);
  return !!(ex && ex.resType === 'ring');
}
// Every set ever logged for a lift, newest first. `since` bounds it -- a goal is about what you do
// DURING it, so a 225 from two years ago doesn't complete one set today.
//
// Deload sets are excluded. They're deliberately reduced work, so counting one toward a personal
// best would be as wrong as letting it become a progression base -- the same reasoning
// progressionLogFor() exists for, applied to a different question.
function liftSetHistory(liftId, since) {
  if (!liftId) return [];
  const out = [];
  Object.keys(STATE.logs).forEach(k => {
    const log = STATE.logs[k];
    if (!log || !log.date || logIsDeload(log)) return;
    if (since && log.date < since) return;
    const workoutId = k.slice(k.indexOf('_') + 1);
    const workout = getWorkout(workoutId);
    if (!workout) return;
    // A sub (app-ex-subs.js) is its own lift's history: push-ups done in place of bench are push-ups.
    Object.keys(log.subs || {}).forEach(entryKey => {
      const sub = log.subs[entryKey];
      if (sub.liftId !== liftId || sub.resType === 'ring') return;
      (sub.sets || []).forEach(s => {
        const weightLb = Number(s.weight), reps = Number(s.reps);
        if (!isFinite(weightLb) || !isFinite(reps) || weightLb <= 0 || reps <= 0) return;
        out.push({ date: log.date, weightLb, reps, workoutId, workoutName: workout.name });
      });
    });
    Object.keys(log.entries || {}).forEach(entryKey => {
      const entryLift = liftIdForLogEntry(workout, entryKey);
      // A ring-height exercise logs a strap notch in the weight column -- not a load.
      if (entryLoadIsRingHeight(workout, entryKey)) return;
      (log.entries[entryKey].sets || []).forEach(s => {
        if ((s.liftId || entryLift) !== liftId) return;   // a 5/3/1 extra set can name its own lift
        const weightLb = Number(s.weight), reps = Number(s.reps);
        if (!isFinite(weightLb) || !isFinite(reps) || weightLb <= 0 || reps <= 0) return;
        out.push({ date: log.date, weightLb, reps, workoutId, workoutName: workout.name });
      });
    });
  });
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

// ---- "Last time at this weight": the grey numbers on the log screen ----
// Two lookups, both the most recent earlier session, never a record, and never a deload:
//   lastSameLoad  straight sets (T3, RP, 5/3/1 accessories): same exercise in the SAME workout, so a new
//                 plan starts blank. Compared set by set, plus a total.
//   lastAmrapAt   AMRAP and PR sets: follows the lift across workouts, since that's what shows you
//                 beating an old block after starting a new one lighter.
function sameLoad(a, b, resType) {
  const blank = v => v === '' || v === undefined || v === null;
  if (resType === 'bodyweight') return String(blank(a) ? '' : a).trim() === String(blank(b) ? '' : b).trim();
  if (blank(a) || blank(b)) return false;
  if (resType === 'band') return String(a) === String(b);
  return Math.abs(Number(a) - Number(b)) < 0.1;   // a kg entry round-trips through lb
}
const repsLogged = s => s.reps !== '' && s.reps !== undefined && s.reps !== null;
function isEarlierLog(log, thisLog) { return !!(log && log !== thisLog && log.date && !logIsDeload(log) && log.date < (thisLog.date || todayStr())); }
// loads: what each row is showing. Null when this weight hasn't been done here before.
function lastSameLoad(workoutId, entryKey, log, loads, resType) {
  /** @type {any} */
  let best = null;
  logsForWorkout(workoutId).forEach(({ log: l }) => {
    const sets = (l.entries && l.entries[entryKey] && l.entries[entryKey].sets) || [];
    if (!isEarlierLog(l, log) || (best && l.date <= best.date)) return;
    if (sets.some(s => repsLogged(s) && sameLoad(s.weight, loads[0], resType))) best = { date: l.date, sets };
  });
  if (!best) return null;
  const at = (sets, load) => sets.filter((s, i) => repsLogged(s) && sameLoad(load(s, i), loads[0], resType)).reduce((n, s) => n + (Number(s.reps) || 0), 0);
  return {
    date: best.date, load: loads[0], resType, total: at(best.sets, s => s.weight),
    today: at(log.entries[entryKey].sets, (s, i) => loads[i]),
    reps: loads.map((w, i) => { const s = best.sets[i]; return s && repsLogged(s) && sameLoad(s.weight, w, resType) ? s.reps : ''; }),
  };
}
function lastAmrapAt(liftId, weightLb, log) {
  if (!liftId || !(Number(weightLb) > 0)) return null;
  let best = null;
  Object.keys(STATE.logs).forEach(k => {
    const l = STATE.logs[k];
    if (!isEarlierLog(l, log) || (best && l.date <= best.date)) return;
    const sep = k.indexOf('_'), w = getWorkout(k.slice(sep + 1));
    if (!w) return;
    Object.keys(l.entries || {}).forEach(key => {
      const entry = l.entries[key], sets = entry.sets || [], ex = (w.exercises || []).find(e => e.id === key);
      const hit = (s) => { if (s && repsLogged(s) && sameLoad(s.weight, weightLb, 'weight')) best = { date: l.date, reps: s.reps }; };
      if (is531Main(ex)) {
        if (!sets.some(s => (s.liftId || ex.liftId) === liftId)) return;
        const ses = session531(w, ex, Number(k.slice(0, sep)));
        sets.forEach((s, i) => { if ((s.liftId || ex.liftId) === liftId && isMax531(ses, rowTarget531(entry, ses, i))) hit(s); });
      } else if (isGz(ex)) {
        sets.filter(s => s.max && (s.liftId || ex.liftId) === liftId).forEach(hit);
      } else if (TIER_SCHEMES[key] && liftIdForLogEntry(w, key) === liftId) {
        const st = TIER_SCHEMES[key].stages[entry.stage || 0];
        if (st && st.amrapLast) hit(sets[st.sets - 1]);
      }
    });
  });
  return best;
}
// Sits inside the reps box, at its right edge. Goes last in the row.
function lastRepsMark(reps) {
  return reps === '' || reps === undefined || reps === null ? ''
    : `<span class="last-reps" role="img" aria-label="Last time at this weight: ${escapeHtml(String(reps))}">${escapeHtml(String(reps))}</span>`;
}
// A small grey arrow beside a target that moved since the last full session. `by` adds how much, already formatted.
// Neutral on purpose: up isn't good and down isn't bad, it's only what's different today.
function changeMark(now, was, by) {
  if (now === null || now === undefined || was === null || was === undefined) return '';
  const d = Number(now) - Number(was);
  return !isFinite(d) || Math.abs(d) < 0.05 ? '' : `<span class="chg" role="img" aria-label="${d > 0 ? 'up' : 'down'}${by ? ' ' + by : ''} from last time">${d > 0 ? '\u2191' : '\u2193'}${by || ''}</span>`;
}
function weightMark(lb, wasLb) { return changeMark(lb, wasLb, wasLb === null || wasLb === undefined || lb === null ? '' : fmt(Math.abs(Number(lbToDisplay(lb)) - Number(lbToDisplay(wasLb))), 1)); }
// Under an AMRAP or PR set, where there's no total line to say what the number is.
function lastAmrapLine(last, weightLb) {
  return last ? `<div class="last-total">Last time at ${fmtWeight(Number(weightLb))} ${weightUnitLabel()}: <b>${last.reps}</b> reps</div>` : '';
}
function lastTotalLine(last, unit) {
  if (!last) return '';
  const blank = last.load === '' || last.load === undefined || last.load === null;
  const at = last.resType === 'weight' ? `${fmtWeight(last.load)} ${weightUnitLabel()}` : last.resType === 'ring' ? `notch ${escapeHtml(String(last.load))}`
    : last.resType === 'bodyweight' ? 'bodyweight' + (blank ? '' : ' ' + escapeHtml(String(last.load))) : escapeHtml(String(last.load));
  return `<div class="last-total">Last time at ${at}: <b>${last.total}</b> ${unit || 'reps'} total${last.today ? ` &middot; today ${last.today}` : ''}</div>`;
}

// The best set for a lift, by two different definitions of "best" -- because "I want 225 on the bar"
// and "I want to own 225 for five" are different ambitions, and one number can't answer both.
//
// `heaviest` is the top weight at any rep count. `bestAtReps(n)` is the top weight moved for AT
// LEAST n reps, which is what a rep-max target needs.
function bestForLift(liftId, since) {
  const sets = liftSetHistory(liftId, since);
  if (!sets.length) return null;
  let heaviest = null, mostReps = null;
  sets.forEach(s => {
    if (!heaviest || s.weightLb > heaviest.weightLb) heaviest = s;
    if (!mostReps || s.reps > mostReps.reps) mostReps = s;
  });
  return {
    sets,
    heaviest,
    mostReps,
    lastDate: sets[0].date,
    sessions: new Set(sets.map(s => s.date)).size,
    // The heaviest set that also hit at least `reps`. Null when nothing has.
    bestAtReps: (reps) => sets.reduce((best, s) =>
      (s.reps >= reps && (!best || s.weightLb > best.weightLb)) ? s : best, null),
  };
}

// Cardio has no identity problem to solve -- a run is a run -- so these read every cardio log rather
// than resolving a lift. Interval-style cardio tracks rounds, not distance, and simply contributes
// nothing here.
function cardioSessionsInRange(since, until) {
  const out = [];
  const cardioIds = new Set(workoutsByType('cardio').map(w => w.id));
  Object.keys(STATE.logs).forEach(k => {
    const workoutId = k.slice(k.indexOf('_') + 1);
    if (!cardioIds.has(workoutId)) return;
    const log = STATE.logs[k];
    if (!log || !log.date) return;
    if (since && log.date < since) return;
    if (until && log.date > until) return;
    out.push({
      date: log.date, workoutId,
      minutes: Number(log.actualMinutes) || 0,
      distance: Number(log.actualDistance) || 0,
      unit: (getWorkout(workoutId) || {}).targetDistanceUnit || 'mi',
    });
  });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// ---- Exercise targets ----
//
// Four types. 1RM and Rep Max borrow vocabulary the app already speaks -- TEST_CONV_MAP has carried
// 1RM/5RM/10RM for training-max work all along. Keeping them as two NAMED types rather than one
// weight x reps field is what makes the intent legible.
//
// Three of the four are personal bests: monotonic, achieved the moment you touch them. Total volume
// is cumulative and window-bounded -- meaningful only inside the goal, always climbing, reset by the
// next one. Worth not rendering all four as the same bar.
const EX_TARGET_TYPES = [
  { key: '1rm', label: '1RM', needs: ['lift', 'weight'], cumulative: false },
  { key: 'repMax', label: 'Rep max', needs: ['lift', 'weight', 'reps'], cumulative: false },
  { key: 'cardioTime', label: 'Time for a distance', needs: ['distance', 'minutes'], cumulative: false },
  { key: 'cardioVolume', label: 'Total distance', needs: ['distance'], cumulative: true },
];
function exTargetType(key) { return EX_TARGET_TYPES.find(t => t.key === key) || EX_TARGET_TYPES[0]; }

// Where a target stands: current, target, gap. Deliberately NO projection -- weight loss is roughly
// linear against a deficit, which is what makes projecting it defensible, but strength and cardio
// move in steps and stalls. A straight line through them would be confidently wrong most of the
// time, and that is worse than saying nothing.
function exTargetProgress(target, goal) {
  const since = goal ? goal.startDate : null;
  const type = exTargetType(target.kind);
  const out = { target, type, since, reached: false, current: null, currentLabel: '—', targetLabel: '', gapLabel: null, lifetime: null, pct: 0 };

  if (type.key === '1rm' || type.key === 'repMax') {
    const want = Number(target.weightLb) || 0;
    const reps = type.key === 'repMax' ? (Number(target.reps) || 1) : 1;
    out.targetLabel = `${fmt(lbToDisplay(want), 1)} ${weightUnitLabel()}${type.key === 'repMax' ? ` × ${reps}` : ''}`;
    const best = bestForLift(target.liftId, since);
    const hit = best && best.bestAtReps(reps);
    // 245 x 3 does NOT satisfy 225 x 5. Forced by ruling out e1RM: with no formula you can't compare
    // across rep ranges, so a set must meet or exceed BOTH numbers. Conservative, and never wrong in
    // the direction that matters.
    if (hit) {
      out.current = hit.weightLb;
      // A 1RM target asks "is that weight on the bar?", so the rep count isn't part of the answer --
      // printing it would read as a rep max and blur the distinction the two types exist to keep.
      out.currentLabel = type.key === '1rm'
        ? `${fmt(lbToDisplay(hit.weightLb), 1)} ${weightUnitLabel()}`
        : `${fmt(lbToDisplay(hit.weightLb), 1)} ${weightUnitLabel()} × ${hit.reps}`;
      out.reached = hit.weightLb >= want;
      out.pct = Math.max(0, Math.min(100, (hit.weightLb / want) * 100));
      if (!out.reached) out.gapLabel = `${fmt(lbToDisplay(want - hit.weightLb), 1)} ${weightUnitLabel()} to go`;
      out.currentDate = hit.date;
    } else {
      out.currentLabel = best ? `nothing at × ${reps} yet` : 'not logged yet';
    }
    // The lifetime best sits alongside as context -- useful precisely when the goal IS getting back
    // to something you've done before.
    const life = bestForLift(target.liftId, null);
    const lifeHit = life && life.bestAtReps(reps);
    if (lifeHit && (!hit || lifeHit.weightLb > hit.weightLb)) {
      out.lifetime = `${fmt(lbToDisplay(lifeHit.weightLb), 1)} ${weightUnitLabel()} × ${lifeHit.reps} on ${fmtGoalDate(lifeHit.date)}`;
    }
    return out;
  }

  if (type.key === 'cardioTime') {
    const dist = Number(target.distance) || 0;
    const mins = Number(target.minutes) || 0;
    out.targetLabel = `${fmt(dist, 2)} ${target.unit || 'mi'} in ${fmtMinutes(mins)}`;
    // Lowest minutes on ANY session that actually covered the distance. A session that fell short
    // can't count however fast it was.
    const qualifying = cardioSessionsInRange(since, null).filter(s => s.distance >= dist && s.minutes > 0);
    if (qualifying.length) {
      const best = qualifying.reduce((b, s) => (!b || s.minutes < b.minutes) ? s : b, null);
      out.current = best.minutes;
      out.currentLabel = fmtMinutes(best.minutes);
      out.reached = best.minutes <= mins;
      out.pct = Math.max(0, Math.min(100, (mins / best.minutes) * 100));
      if (!out.reached) out.gapLabel = `${fmtMinutes(best.minutes - mins)} faster to go`;
      out.currentDate = best.date;
    } else {
      out.currentLabel = `nothing at ${fmt(dist, 2)} ${target.unit || 'mi'} yet`;
    }
    return out;
  }

  // Total distance: cumulative and window-bounded. It only means anything inside the goal's dates,
  // always climbs, and the next goal starts it over.
  const want = Number(target.distance) || 0;
  out.targetLabel = `${fmt(want, 1)} ${target.unit || 'mi'}`;
  const sessions = cardioSessionsInRange(since, goal ? goal.targetDate : null);
  const total = sessions.reduce((s, x) => s + x.distance, 0);
  out.current = total;
  out.currentLabel = `${fmt(total, 1)} ${target.unit || 'mi'}`;
  out.reached = total >= want;
  out.pct = want > 0 ? Math.max(0, Math.min(100, (total / want) * 100)) : 0;
  if (!out.reached) out.gapLabel = `${fmt(want - total, 1)} ${target.unit || 'mi'} to go`;
  out.sessionCount = sessions.length;
  return out;
}

function fmtMinutes(mins) {
  const m = Math.floor(Math.abs(mins));
  const s = Math.round((Math.abs(mins) - m) * 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

// ---- The PR log ----
//
// The same resolver, asked the other question. Every lift you've ever logged, with its heaviest set
// and its best at a few common rep counts -- which is exactly what a rep-max target reads, so the
// two can never disagree about what your best is.
function renderPrLog() {
  const seen = new Map();
  Object.keys(STATE.logs).forEach(k => {
    const workout = getWorkout(k.slice(k.indexOf('_') + 1));
    if (!workout) return;
    Object.keys(STATE.logs[k].entries || {}).forEach(entryKey => {
      const id = liftIdForLogEntry(workout, entryKey);
      if (id) seen.set(id, true);
    });
  });
  const rows = Array.from(seen.keys())
    .map(id => ({ lift: liftById(id), best: bestForLift(id, null) }))
    .filter(r => r.lift && r.best)
    .sort((a, b) => b.best.lastDate.localeCompare(a.best.lastDate));
  if (!rows.length) {
    return emptyState('No PRs yet. Link your exercises to lifts in Builder → Workouts → Lifts, then log some sets — a PR needs a durable name to hang off.');
  }
  return `
    <div style="font-size:11px; color:var(--text-dim); margin:14px 0; line-height:1.6;">
      Read from the same resolver your targets use, so the two can never disagree about what your best
      is. Deload sets are excluded — reduced work on purpose isn’t a personal best.
    </div>
    <div class="stack">
      ${rows.map(r => {
        const reps = [1, 3, 5, 10].map(n => ({ n, set: r.best.bestAtReps(n) })).filter(x => x.set);
        return `
          <div class="panel">
            <div class="ehead">
              <div style="font-weight:700; font-size:14px;">${escapeHtml(r.lift.name)}</div>
              ${r.lift.muscle ? `<span class="lift-muscle-chip" style="background:${muscleColor(r.lift.muscle) || 'var(--surface2)'};">${r.lift.muscle}</span>` : ''}
            </div>
            <div style="font-size:11px; color:var(--text-faint); margin-bottom:8px;">
              ${r.best.sessions} session${r.best.sessions === 1 ? '' : 's'} · last ${fmtGoalDate(r.best.lastDate)}
            </div>
            <div class="pr-grid">
              ${reps.map(x => `
                <div class="pr-cell">
                  <div class="pr-reps">${x.n} rep${x.n === 1 ? '' : 's'}+</div>
                  <div class="pr-weight mono">${fmt(lbToDisplay(x.set.weightLb), 1)}</div>
                  <div class="pr-date">${fmtGoalDate(x.set.date)}</div>
                </div>`).join('')}
            </div>
          </div>`;
      }).join('')}
    </div>`;
}

// Setup notes were folded into Cues (STATE.liftCues), which live in src/app-cues.js.

// ================= LIFT MAXES =================
//
// A lift owns its own training maxes. This is the inversion Arc 2 is for.
//
// It used to work the other way round: STATE.categories held six fixed buckets (Squat, Bench,
// Deadlift, OHP, Back, Bonus), each owning FOUR independent tier records (T1/T2a/T2b/T2c) with
// their own test weight, conversion and TM -- plus one shared muscle, an upper/lower flag, and a
// free-text `exerciseName` on each T2 so a "Squat-tracked T2" could actually be a Leg Press. A
// workout's T1/T2 slot pointed at the CATEGORY, and an exercise pointed at a lift, and a category
// pointed at a lift too. Three identities for one movement, joined by links.
//
// Now: the slot points at a LIFT, and the lift carries its maxes. That deletes the mapping layer
// outright, and with it the rename/swap ambiguity -- there is no shared category record left for a
// rename to silently rewrite, so changing what a slot points at is always and only a swap.
//
// ---- One test per SCHEME, not per tier ----
// A lift stores two tested results: `t1` and `t2`. T2a, T2b and T2c all read the same `t2` and
// differ by their own TIER_SCHEMES intensity (0.80 / 0.75 / 0.75) and rep ladder. That loses
// nothing: the old per-tier maxes existed because all four tiers belonged to one category, and now
// three T2 slots hold three different LIFTS, each with its own number. The only case that shares a
// figure is the same lift in two T2 slots, which should share one.
//
// Sparse, and keyed by liftId, exactly like STATE.liftCues -- LIFT_LIBRARY is a source constant
// with nowhere to put per-user data, and a lift you have never tested has no entry at all.
function liftMaxes() {
  if (!STATE.liftMaxes || typeof STATE.liftMaxes !== 'object') STATE.liftMaxes = {};
  return STATE.liftMaxes;
}
// 't1' or 't2' -- which tested number a tier slot reads. ULTRA is a T1 variant and shares its max.
function liftSchemeOf(tierKey) { return (tierKey === 'ultra' || tierKey === 't1' || tierKey === 'T1') ? 't1' : 't2'; }
function defaultLiftMaxEntry(scheme) {
  const testType = scheme === 't1' ? '1RM' : '10RM';
  return {
    testType,
    testWeightLb: 0,
    // Auto-set from the test type, and editable afterwards -- same behaviour the tier rows had.
    conv: convForTest(scheme === 't1' ? 'T1' : 'T2', testType),
    // Increases earned from a logged session, each dated and applied strictly after that date.
    // Dated rather than keyed by session ordinal because the lift is shared across workouts that
    // each count their own sessions -- see liftTmLb() and applySuggestion().
    adjustments: [],
  };
}
// The stored record, or null. Null is the honest answer for a lift nobody has tested -- the caller
// then shows a placeholder rather than a confident 0.
function liftMax(liftId, tierKey) {
  const e = liftId ? liftMaxes()[liftId] : null;
  return (e && e[liftSchemeOf(tierKey)]) || null;
}
// The same, created on demand -- for the editor, which is the only thing allowed to bring one into
// existence. Everything else reads liftMax() and copes with null.
function ensureLiftMax(liftId, tierKey) {
  const scheme = liftSchemeOf(tierKey);
  const all = liftMaxes();
  if (!all[liftId]) all[liftId] = {};
  if (!all[liftId][scheme]) all[liftId][scheme] = defaultLiftMaxEntry(scheme);
  return all[liftId][scheme];
}
// The BASE training max: what you tested, converted. Derived rather than stored -- it used to be a
// `tmLb` field kept in step by recomputeTMs() on every visit to the screen, which is a cached value
// that can go stale, recomputed by a function that had to remember to run.
function liftBaseTmLb(liftId, tierKey) {
  const m = liftMax(liftId, tierKey);
  if (!m) return 0;
  return (Number(m.testWeightLb) || 0) * (Number(m.conv) || 0);
}
// Base plus every increase dated strictly before `asOfDate`. An increase earned in a session dated
// D is queued with fromDate = D and applies from the next session on, so it never affects the
// session that earned it.
function liftTmLb(liftId, tierKey, asOfDate) {
  const m = liftMax(liftId, tierKey);
  if (!m) return 0;
  let total = liftBaseTmLb(liftId, tierKey);
  (Array.isArray(m.adjustments) ? m.adjustments : []).forEach(a => {
    if (a.fromDate && a.fromDate < asOfDate) total += a.deltaLb;
  });
  return total;
}
// Every lift with a max on record, in library order, for the screen that lists them.
function liftsWithMaxes() {
  const all = liftMaxes();
  return allLifts().filter(l => all[l.id] && (all[l.id].t1 || all[l.id].t2));
}
function liftHasMax(liftId) {
  const e = liftMaxes()[liftId];
  return !!(e && (e.t1 || e.t2));
}

// ---- Upper / lower / core ----
//
// DERIVED from the lift's muscle rather than stored beside it. It used to be an `lu` flag you
// toggled by hand on each category, which could therefore disagree with the muscle sitting right
// next to it. Fourteen of the fifteen groups are unambiguous; Abs is the one that is genuinely
// neither, so it gets its own value instead of being filed arbitrarily under one of the others.
const MUSCLE_LU = {
  Chest: 'upper', Triceps: 'upper', 'F Delts': 'upper', 'S Delts': 'upper', 'R Delts': 'upper',
  Back: 'upper', Biceps: 'upper', Traps: 'upper', Forearms: 'upper', Neck: 'upper',
  Quads: 'lower', Hams: 'lower', Glutes: 'lower', Calves: 'lower',
  Abs: 'core',
};
function muscleLU(muscle) { return MUSCLE_LU[muscle] || null; }
function liftLU(liftId) { const l = liftById(liftId); return l ? muscleLU(l.muscle) : null; }

// ---- Push / pull / legs ----
//
// The same derivation as MUSCLE_LU above, for the same reason: a split worth filtering by, taken
// from the muscle rather than stored beside it, so the two can never disagree and nothing has to be
// classified twice. The conventional PPL reading is used -- side delts press, rear delts row, and
// the deadlift rides with Back onto pull.
//
// Abs and Neck are 'other' EXPLICITLY. That is a real answer -- genuinely neither push, pull nor
// legs, the same judgement that gave Abs its own 'core' above -- and it is a different thing from a
// muscle this table has never heard of, which returns null. Muscle names are free text, so a custom
// lift can carry one; those land in their own trailing UNSORTED group rather than being quietly
// filed under OTHER, because only one of the two is something you can do anything about.
const MUSCLE_PPL = {
  Chest: 'push', Triceps: 'push', 'F Delts': 'push', 'S Delts': 'push',
  Back: 'pull', Biceps: 'pull', 'R Delts': 'pull', Traps: 'pull', Forearms: 'pull',
  Quads: 'legs', Hams: 'legs', Glutes: 'legs', Calves: 'legs',
  Abs: 'other', Neck: 'other',
};
function musclePPL(muscle) { return MUSCLE_PPL[muscle] || null; }
function liftPPL(liftId) { const l = liftById(liftId); return l ? musclePPL(l.muscle) : null; }

// ---- The ways a list of lifts can be cut ----
//
// ONE registry, read by the group-by strip, the group headings and the filter chips alike. That is
// the point of it being data: the filter's options ARE the groups, so "filter by muscle" and "group
// by push/pull" can never end up as two controls describing the list differently. Adding a fourth
// way to slice the list is an entry here, not a fourth place to keep in step.
//
// `order` is the order the groups appear in, and any key it doesn't name still gets its own group
// (a custom muscle) rather than disappearing -- see groupLiftsBy().
const LIFT_GROUP_DIMS = {
  muscle: {
    label: 'Muscle',
    of: (l) => l.muscle || null,
    order: () => Object.keys(MUSCLE_COLORS),
    groupLabel: (key) => String(key).toUpperCase(),
    color: (key) => muscleColor(key),
  },
  lu: {
    label: 'Upper / Lower / Core',
    of: (l) => muscleLU(l.muscle),
    order: () => ['upper', 'lower', 'core'],
    groupLabel: (key) => (key === 'core' ? 'CORE' : String(key).toUpperCase() + ' BODY'),
    color: () => null,
  },
  ppl: {
    label: 'Push / Pull / Legs',
    of: (l) => musclePPL(l.muscle),
    order: () => ['push', 'pull', 'legs', 'other'],
    groupLabel: (key) => String(key).toUpperCase(),
    color: () => null,
  },
};
// The group-by choices in select order. 'none' is not a dimension -- it is the absence of one, and
// groupLiftsBy() returns a single unlabelled group for it -- so it lives here rather than in the
// registry above, where every entry has to be able to answer `of()`.
const LIFT_GROUP_CHOICES = ['muscle', 'lu', 'ppl', 'none'];
function liftGroupLabel(dim) { return dim === 'none' ? 'Nothing (flat list)' : (LIFT_GROUP_DIMS[dim] || {}).label || dim; }

// Buckets `lifts` by `dim`, in the dimension's own order. Returns [{ key, label, color, lifts }];
// a null label means "one group, no heading" (dim 'none', or an unrecognised one).
function groupLiftsBy(lifts, dim) {
  const spec = LIFT_GROUP_DIMS[dim];
  if (!spec) return [{ key: null, label: null, color: null, lifts: lifts.slice() }];
  const buckets = new Map();
  lifts.forEach(l => {
    const key = spec.of(l);
    const k = key == null ? '' : key;              // '' is the UNSORTED bucket
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(l);
  });
  const known = spec.order().filter(k => buckets.has(k));
  // A muscle the shipped palette never heard of keeps its own group, alphabetically after the known
  // ones. Only a lift with NO muscle at all is unsorted, and that group sits last.
  const custom = [...buckets.keys()].filter(k => k && known.indexOf(k) < 0).sort();
  const out = known.concat(custom).map(k => ({
    key: k, label: spec.groupLabel(k), color: spec.color(k), lifts: buckets.get(k),
  }));
  if (buckets.has('')) out.push({ key: '', label: 'UNSORTED', color: null, lifts: buckets.get('') });
  return out;
}

// ---- Migration: categories dissolve into lifts ----
//
// Each (category, tier) pair resolved to something you actually lift, and that is what becomes a
// liftId. Three cases, in order:
//
//   1. The tier carried an `exerciseName` override -- "Leg Press for a Squat-tracked T2". That was
//      always a DIFFERENT movement wearing the category's number, and it finally gets to be its
//      own lift with its own max. This is the case the old model handled worst.
//   2. The category was linked to a library lift (cat.liftId). That lift takes the max.
//   3. Neither: a custom lift is created named after the category, so "Bonus" survives as a lift
//      rather than evaporating.
//
// Matching by name is normalised on case and whitespace, so a category called "Bench" and a
// hand-added "bench" don't become two lifts. Merging two later is easy; splitting one is not.
//
// T1 goes to the category's own lift. Each T2 goes to whatever that tier resolved to, and the
// FIRST T2 to claim a given lift wins -- two T2 tiers pointing at one movement meant one number in
// the new model by definition.
function migrateCategoriesToLiftMaxes() {
  if (!Array.isArray(STATE.categories) || !STATE.categories.length) return;
  const norm = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const findOrCreate = (name, muscle) => {
    const n = norm(name);
    if (!n) return null;
    const hit = allLifts().find(l => norm(l.name) === n || norm(l.short) === n);
    if (hit) return hit.id;
    const made = addCustomLift(name, muscle || null);
    if (!made) return null;
    // A DETERMINISTIC id, derived from the name, in place of the uid() addCustomLift() hands out.
    // Migrations here are in-memory and persist with the next natural save, so this one can run
    // on several boots before anything writes it down -- and a fresh uid() each time would mean the
    // same save migrating to a different answer on every launch. Same name, same id, every time.
    // No collision is possible: we only get here when no lift already carries this name.
    made.id = 'lift-' + n.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return made.id;
  };
  // (categoryId, tierKey) -> liftId, so the workout slots below can be repointed to match.
  const resolved = {};
  // The six default categories shipped with fixed ids, and four of them name one specific
  // library lift beyond argument -- P-Zero's "Squat" IS the barbell back squat. Only "Deadlift" and
  // "OHP" happen to match a library short name, so without this an untouched "Bench" carrying real
  // numbers would become a custom lift called "Bench" sitting beside Barbell Bench Press, with the
  // max on the wrong one. Applied only when the category still wears its default name: a user who
  // renamed "Squat" to "Front Squat" meant it, and the name lookup below handles that. An explicit
  // cat.liftId always wins over both. "Back" and "Bonus" name no single lift and fall through.
  const DEFAULT_CATEGORY_LIFT = { squat: 'bb-back-squat', bench: 'bb-bench', deadlift: 'bb-deadlift', ohp: 'bb-overhead-press' };
  const DEFAULT_CATEGORY_NAME = { squat: 'squat', bench: 'bench', deadlift: 'deadlift', ohp: 'ohp' };
  // A category that was never tested AND that no workout slot points at is genuinely nothing, and
  // resolving it would manufacture a custom lift for it -- "Bonus" on every save that shipped with
  // the defaults. Referenced-but-untested still resolves, because the slot needs a lift to name.
  const referenced = new Set();
  (STATE.workouts || []).forEach(w => {
    ['t1', 't2a', 't2b', 't2c'].forEach(tk => { if (w[tk] && w[tk].categoryId) referenced.add(w[tk].categoryId); });
  });
  STATE.categories.forEach(cat => {
    const tiers = cat.tiers || {};
    const anyTested = Object.keys(tiers).some(tf => Number(tiers[tf] && tiers[tf].testWeightLb) > 0);
    if (!anyTested && !referenced.has(cat.id)) return;
    const catMuscle = (tiers.T1 && tiers.T1.muscle) || null;
    const aliased = DEFAULT_CATEGORY_LIFT[cat.id] && norm(cat.name) === DEFAULT_CATEGORY_NAME[cat.id] && liftById(DEFAULT_CATEGORY_LIFT[cat.id])
      ? DEFAULT_CATEGORY_LIFT[cat.id] : null;
    const ownLift = cat.liftId && liftById(cat.liftId) ? cat.liftId
                  : aliased || findOrCreate(cat.name, catMuscle);
    ['T1', 'T2a', 'T2b', 'T2c'].forEach(tf => {
      const t = cat.tiers && cat.tiers[tf];
      if (!t) return;
      const target = (tf !== 'T1' && norm(t.exerciseName))
        ? findOrCreate(t.exerciseName, t.muscle || catMuscle)
        : ownLift;
      if (!target) return;
      resolved[cat.id + ':' + tf] = target;
      // Nothing tested means nothing to carry: a max of 0 is the absence of one, and writing it
      // would put every untouched category on the screen that lists lifts you've tested.
      if (!(Number(t.testWeightLb) > 0)) return;
      const scheme = tf === 'T1' ? 't1' : 't2';
      const all = liftMaxes();
      if (!all[target]) all[target] = {};
      if (all[target][scheme]) return;                 // first tier to claim this lift wins
      all[target][scheme] = {
        testType: t.testType,
        testWeightLb: Number(t.testWeightLb) || 0,
        conv: Number(t.conv) || convForTest(scheme === 't1' ? 'T1' : 'T2', t.testType),
        adjustments: Array.isArray(t.adjustments) ? t.adjustments.slice() : [],
      };
    });
  });
  // Repoint every workout's tier slots. `categoryId` described a link that no longer exists, so it
  // is replaced rather than kept alongside -- leaving both would be the two-fields-one-meaning
  // shape this whole arc is removing.
  (STATE.workouts || []).forEach(w => {
    ['t1', 't2a', 't2b', 't2c'].forEach(tk => {
      const slot = w[tk];
      if (!slot) return;
      if (slot.categoryId) {
        const tf = tk === 't1' ? 'T1' : tk === 't2a' ? 'T2a' : tk === 't2b' ? 'T2b' : 'T2c';
        slot.liftId = resolved[slot.categoryId + ':' + tf] || null;
      }
      delete slot.categoryId;
    });
  });
  delete STATE.categories;
}

// Keeps a stored max readable without every call site guarding. A save can predate any of these
// fields, and an invalid testType would carry a nonsense conversion into every target weight.
function normaliseLiftMaxes() {
  const all = liftMaxes();
  Object.keys(all).forEach(liftId => {
    const entry = all[liftId];
    if (!entry || typeof entry !== 'object') { delete all[liftId]; return; }
    ['t1', 't2'].forEach(scheme => {
      const m = entry[scheme];
      if (!m || typeof m !== 'object') { delete entry[scheme]; return; }
      const group = scheme === 't1' ? 'T1' : 'T2';
      if (testOptionsForTier(group).indexOf(m.testType) === -1) {
        m.testType = scheme === 't1' ? '1RM' : '10RM';
        m.conv = convForTest(group, m.testType);
      }
      m.testWeightLb = Number(m.testWeightLb) || 0;
      m.conv = Number(m.conv) || convForTest(group, m.testType);
      if (!Array.isArray(m.adjustments)) m.adjustments = [];
      // A cached base TM used to be stored here. It's derived now -- see liftBaseTmLb().
      delete m.tmLb;
    });
    // An entry with neither scheme left is no entry: liftsWithMaxes() would otherwise list a lift
    // with nothing on it.
    if (!entry.t1 && !entry.t2) delete all[liftId];
  });
}
