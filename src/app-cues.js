// ================= CUES (per exercise, follow it everywhere) =================
//
// A cue is a short coaching line you read while doing the movement: "ribs down", "push the floor
// away", "bench at 30°, seat 4". They belong to the EXERCISE, not to a workout or a phase -- add one
// while logging Monday's session and it is there on Thursday's, in next block's phase, and in Setup ->
// Lifts. So they are stored in STATE.liftCues, keyed by liftId, exactly the way setup notes were
// (and they replace setup notes: loadState() turns each old note into cues, one per line).
//
//   STATE.liftCues = { [liftId]: [ { text, source: 'personal' | 'source' | 'standard' } ] }
//
// ---- Exercises that aren't in the library yet ----
// Preset drills (joint circles, stretches) aren't library lifts, so there is nothing to key their cues
// on. Until you edit them, they show the cues the preset shipped with (`slot.cues`, a seed). The first
// edit gives the exercise a home: it links to the library lift with the exact same name, or adds one
// -- an exact name is not a guess, the same rule createExerciseSearch() uses -- and the seeds move
// across. After that the exercise is an ordinary linked lift and every other copy of it with that
// name links to the same cues as soon as it is edited too.
//
// ---- Tokens ----
// Everything takes the same tokens the exercise search already uses, so no caller parses anything:
//   'lift:<liftId>'               a library lift (Setup -> Lifts, GZCL T1/T2 which are always linked)
//   'ex:<workoutId>:<exerciseId>' an exercise-list workout's exercise
//   't3:<workoutId>:<index>'      a GZCL T3 slot
//
// Cues are addressed by index. Every edit re-renders, so an index is never held across a change.

function liftCuesMap() {
  if (!STATE.liftCues || typeof STATE.liftCues !== 'object') STATE.liftCues = {};
  return STATE.liftCues;
}

// What a token points at: its lift (if linked) and the slot object (for seeds and auto-linking).
function cueTarget(token) {
  const t = String(token || '');
  if (t.startsWith('lift:')) {
    const liftId = t.slice(5);
    return liftId ? { liftId, slot: null, name: liftName(liftId) } : null;
  }
  const slot = exerciseSlotOf(t);
  if (!slot) return null;
  return { liftId: slot.liftId || null, slot, name: slot.name || '' };
}

// The cues to show. A linked lift's own list wins once it has any; until then the slot's seeds show,
// so linking a preset drill to an existing, cue-less lift doesn't blank what you were reading.
function cuesFor(token) {
  const tg = cueTarget(token);
  if (!tg) return [];
  const own = tg.liftId ? liftCuesMap()[tg.liftId] : null;
  if (Array.isArray(own) && own.length) return own;
  return (tg.slot && Array.isArray(tg.slot.cues)) ? tg.slot.cues : [];
}

// Returns the liftId the cues are stored under, creating/linking one if the exercise has none. Seeds
// move into the lift the first time it is edited. Null only for a nameless exercise.
function ensureCueLift(token) {
  const tg = cueTarget(token);
  if (!tg) return null;
  let liftId = tg.liftId;
  if (!liftId) {
    if (!tg.name.trim() || !tg.slot) return null;
    let lift = liftByExactName(tg.name);
    if (!lift) {
      lift = addCustomLift(tg.name, tg.slot.muscle || null, '');
      if (lift) showToast(`Added “${lift.name}” to your exercises`);
    }
    if (!lift) return null;
    liftId = lift.id;
    tg.slot.liftId = liftId;
    if (String(token).startsWith('t3:')) tg.slot.enabled = true;
  }
  const map = liftCuesMap();
  if (!Array.isArray(map[liftId]) || !map[liftId].length) {
    const seeds = (tg.slot && Array.isArray(tg.slot.cues)) ? tg.slot.cues : [];
    map[liftId] = seeds.filter(c => c && c.text).map(c => ({ text: String(c.text), source: c.source || 'personal' }));
  }
  if (tg.slot && tg.slot.cues) delete tg.slot.cues;
  return liftId;
}

// Empty map entries are deleted rather than left as [], so "has cues" is just a truthy lookup.
function tidyLiftCues(liftId) {
  const map = liftCuesMap();
  if (Array.isArray(map[liftId]) && !map[liftId].length) delete map[liftId];
}

function addCue(token, text) {
  const t = String(text == null ? '' : text).trim();
  if (!t) return;
  const liftId = ensureCueLift(token);
  if (!liftId) return;
  liftCuesMap()[liftId].push({ text: t, source: 'personal' });
  saveState();
  render();
}
// Editing a shipped cue makes it yours: the dagger meant "not from the routine's source", and once
// you have reworded it, it isn't anyone's but yours.
function updateCue(token, index, text) {
  const t = String(text == null ? '' : text).trim();
  const current = cuesFor(token)[index];
  if (!current) return;
  if (t === current.text) return;
  const liftId = ensureCueLift(token);
  if (!liftId) return;
  const list = liftCuesMap()[liftId];
  if (!list[index]) return;
  if (t) list[index] = { text: t, source: 'personal' };
  else list.splice(index, 1);
  tidyLiftCues(liftId);
  saveState();
  render();
}
function deleteCue(token, index) {
  const liftId = ensureCueLift(token);
  if (!liftId) return;
  const list = liftCuesMap()[liftId];
  if (!list || !list[index]) return;
  list.splice(index, 1);
  tidyLiftCues(liftId);
  saveState();
  render();
}
function moveCueUp(token, index) {
  if (index < 1) return;
  const liftId = ensureCueLift(token);
  if (!liftId) return;
  const list = liftCuesMap()[liftId];
  if (!list || !list[index]) return;
  [list[index - 1], list[index]] = [list[index], list[index - 1]];
  saveState();
  render();
}
function onCueAddKey(evt, token, input) {
  if (evt.key !== 'Enter') return;
  evt.preventDefault();
  const v = input.value;
  input.value = '';
  addCue(token, v);
}

// Which cue lists are open. A map, because opening one exercise's cues has no business closing
// another's, and keyed by token so the builder and the log keep their own state.
function cuesOpen(token) { return !!(VIEW.cuesOpen && VIEW.cuesOpen[token]); }
function toggleCues(token) {
  if (!VIEW.cuesOpen) VIEW.cuesOpen = {};
  if (VIEW.cuesOpen[token]) delete VIEW.cuesOpen[token];
  else VIEW.cuesOpen[token] = true;
  render();
}

// The row itself, shown at the top of an exercise on the log (what you read while setting up), under
// an exercise in the builder, and on each lift in Setup -> Lifts. Shut by default; the header lights
// in --accent when there is something inside, the same signal the old setup-note row used.
function renderCuesRow(token) {
  const tg = cueTarget(token);
  if (!tg || (!tg.liftId && !tg.name.trim())) return '';
  const cues = cuesFor(token);
  const open = cuesOpen(token);
  const tok = jsArg(token);
  const rows = cues.map((c, i) => `
      <div class="cue-row">
        <textarea class="cue-input" rows="${Math.max(1, Math.ceil(c.text.length / 34))}" aria-label="Cue ${i + 1}"
          onchange="updateCue(${tok}, ${i}, this.value)">${escapeHtml(c.text)}</textarea>
        ${c.source === 'standard' ? '<span class="cue-std" title="Standard coaching cue, not from the routine’s source">†</span>' : ''}
        ${i > 0 ? `<button class="cue-btn" title="Move up" aria-label="Move cue up" onclick="moveCueUp(${tok}, ${i})">&uarr;</button>` : '<span class="cue-btn-gap"></span>'}
        <button class="cue-btn cue-del" title="Delete cue" aria-label="Delete cue" onclick="deleteCue(${tok}, ${i})">&times;</button>
      </div>`).join('');
  return `
    <div class="lift-note cues-row ${cues.length ? 'has-note' : ''} ${open ? 'is-open' : ''}">
      <button class="lift-note-head" onclick="toggleCues(${tok})" aria-expanded="${open}">
        <span class="lift-note-caret">${open ? '&minus;' : '+'}</span>
        <span class="lift-note-label">Cues${cues.length ? ' &middot; ' + cues.length : ''}</span>
      </button>
      ${open ? `
        <div class="lift-note-body">
          ${rows}
          <input type="text" class="cue-input cue-add" enterkeyhint="done" placeholder="+ Add a cue (Enter)"
            onkeydown="onCueAddKey(event, ${tok}, this)" onchange="addCue(${tok}, this.value)">
          <div class="lift-note-hint">${tg.liftId
            ? 'Kept with this exercise, not this workout — it follows it into any workout or phase.'
            : `Adding or changing a cue saves “${escapeHtml(tg.name)}” to your exercises, so its cues follow it everywhere.`}
            ${cues.some(c => c.source === 'standard') ? ' † = standard cue, not from the routine’s source.' : ''}</div>
        </div>` : ''}
    </div>`;
}

// ================= WORKOUT NOTES: last time, in grey =================
// Notes stay per workout session. The empty Notes box of a new session shows the most recent earlier
// session's note as its placeholder -- grey, and gone the moment you start typing, so it reminds you
// without ever being copied into this session's log.
function previousSessionNote(workoutId, cycle) {
  const suffix = '_' + workoutId;
  let best = null, bestCycle = -Infinity;
  Object.keys(STATE.logs || {}).forEach(k => {
    if (!k.endsWith(suffix)) return;
    const c = Number(k.slice(0, -suffix.length));
    if (!Number.isFinite(c) || c >= Number(cycle) || c <= bestCycle) return;
    const n = String((STATE.logs[k] || {}).notes || '').trim();
    if (!n) return;
    best = n; bestCycle = c;
  });
  return best;
}
function notesPlaceholder(workoutId, cycle, fallback) {
  const prev = previousSessionNote(workoutId, cycle);
  return prev ? 'Last time: ' + prev : fallback;
}
