// test_cues.js — per-exercise Cues (app-cues.js) and last-session Notes in grey.
//
// What matters:
//
// CUES BELONG TO THE EXERCISE. A cue added in one workout shows in every other workout, slot kind and
// screen that uses the same lift (exercise list, GZCL T1 via 'lift:', T3, Setup -> Lifts), and
// survives a reload.
//
// UNLINKED EXERCISES GET A HOME ON FIRST EDIT. Editing a preset drill's cues links it to the library
// lift of the exact same name, or adds one, and its shipped cues move across — never duplicated.
//
// SETUP NOTES BECOME CUES. A save with the old STATE.liftNotes loads as personal cues, one per line,
// and the old map is gone. Running the migration twice adds nothing.
//
// NOTES CARRY OVER AS A PLACEHOLDER ONLY. A new session's Notes box shows the latest earlier session's
// note as grey placeholder text; it is never copied into the new log.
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
  await page.route('**/*', route => route.request().url().startsWith('file://') ? route.continue() : route.abort());

  // ---- 1. Migration from setup notes, before boot ----
  await page.goto(APP_PATH);
  await settle(page);
  const mig = await page.evaluate(() => {
    const id = LIFT_LIBRARY[0].id;
    // Simulate an old save the same way loadState() sees one: put liftNotes back and re-run the
    // normalisation through a real reload of the stored blob.
    const raw = JSON.parse(JSON.stringify(STATE));
    raw.liftNotes = { [id]: 'Bench at 30°\n\nSeat 4' };
    raw.liftCues = { [id]: [{ text: 'Seat 4', source: 'personal' }] };
    return { id, raw };
  });
  const storageKey = await page.evaluate(() => STORAGE_KEY);
  await page.evaluate(({ k, raw }) => localStorage.setItem(k, JSON.stringify(raw)), { k: storageKey, raw: mig.raw });
  await page.reload();
  await settle(page);
  const after = await page.evaluate(id => ({
    cues: (STATE.liftCues[id] || []).map(c => c.text + '/' + c.source),
    gone: !('liftNotes' in STATE),
  }), mig.id);
  check(JSON.stringify(after.cues) === JSON.stringify(['Seat 4/personal', 'Bench at 30°/personal']),
    'liftNotes should migrate to personal cues, one per line, no duplicates: ' + JSON.stringify(after.cues), failures);
  check(after.gone, 'STATE.liftNotes should be dropped after migration', failures);

  // ---- 2. Unlinked preset drill: seeds show, first edit links + moves them ----
  const link = await page.evaluate(() => {
    const before = (STATE.lifts || []).length;
    const w = createWorkoutFromPreset('starting-stretching');
    const ex = w.exercises[0];                       // Shoulder extension, 2 shipped cues, unlinked
    const tok = 'ex:' + w.id + ':' + ex.id;
    const seeded = cuesFor(tok).length;
    const wasLinked = !!ex.liftId;
    addCue(tok, 'Breathe out into it');
    const lift = liftById(ex.liftId);
    const r = {
      seeded, wasLinked, linkedNow: !!lift, liftName: lift && lift.name, added: STATE.lifts.length - before,
      cues: cuesFor(tok).map(c => c.text), seedsGone: !('cues' in ex),
    };
    // A second copy of the same preset links to the same lift at creation and shows the edited list.
    const w2 = createWorkoutFromPreset('starting-stretching');
    const ex2 = w2.exercises[0];
    r.secondLinked = ex2.liftId === ex.liftId;
    r.secondSees = cuesFor('ex:' + w2.id + ':' + ex2.id).map(c => c.text).includes('Breathe out into it');
    // And a T3 slot / Setup->Lifts token on that lift see it too.
    r.liftTokenSees = cuesFor('lift:' + ex.liftId).length === r.cues.length;
    r.liftId = ex.liftId;
    r.tok = tok;
    return r;
  });
  check(link.seeded === 2 && !link.wasLinked, 'preset drill should start unlinked with its 2 shipped cues', failures);
  check(link.linkedNow && link.liftName === 'Shoulder extension' && link.added === 1, 'first edit should add + link a library lift: ' + JSON.stringify(link), failures);
  check(link.cues.length === 3 && link.cues[2] === 'Breathe out into it', 'seeds should move across, then the new cue: ' + JSON.stringify(link.cues), failures);
  check(link.seedsGone, 'seed cues should be removed from the exercise once moved', failures);
  check(link.secondLinked && link.secondSees, 'a second copy should link to the same lift and see the edit', failures);
  check(link.liftTokenSees, 'lift: token should read the same list', failures);

  // ---- 3. Edit, reorder, delete; editing a standard cue makes it personal ----
  const edits = await page.evaluate(({ tok, liftId }) => {
    STATE.liftCues[liftId][0].source = 'standard';
    updateCue(tok, 0, 'Arms straight, chest through');
    const src0 = STATE.liftCues[liftId][0].source;
    moveCueUp(tok, 2);
    const order = cuesFor(tok).map(c => c.text);
    updateCue(tok, 0, '   ');                      // blank = delete
    deleteCue(tok, 0);
    deleteCue(tok, 0);
    return { src0, order, emptyKeyGone: !(liftId in STATE.liftCues) };
  }, link);
  check(edits.src0 === 'personal', 'rewording a standard cue should make it personal', failures);
  check(edits.order[1] === 'Breathe out into it', 'move up should swap with the cue above: ' + JSON.stringify(edits.order), failures);
  check(edits.emptyKeyGone, 'an emptied list should delete its map key', failures);

  // ---- 4. Persistence + the row renders in builder, log, setup ----
  const persisted = await page.evaluate(({ tok }) => { addCue(tok, 'Persist me'); return true; }, link);
  await page.reload();
  await settle(page);
  const ui = await page.evaluate(async ({ liftId }) => {
    const kept = (STATE.liftCues[liftId] || []).map(c => c.text);
    const w = STATE.workouts.find(x => x.exercises && x.exercises[0] && x.exercises[0].liftId === liftId);
    const tok = 'ex:' + w.id + ':' + w.exercises[0].id;
    const shut = renderCuesRow(tok);
    toggleCues(tok);
    const open = renderCuesRow(tok);
    toggleCues(tok);
    return {
      kept,
      shutLit: /has-note/.test(shut) && /Cues &middot; 1/.test(shut) && !/cue-input/.test(shut),
      openHasInputs: (open.match(/<textarea class="cue-input"/g) || []).length === 1 && /cue-add/.test(open),
      setupRow: /Cues/.test(renderCuesRow('lift:' + liftId)),
      nameless: renderCuesRow('ex:nope:nope') === '',
    };
  }, link);
  check(persisted && JSON.stringify(ui.kept) === '["Persist me"]', 'cues should survive a reload: ' + JSON.stringify(ui.kept), failures);
  check(ui.shutLit, 'a shut row with cues should be lit and show a count, no inputs', failures);
  check(ui.openHasInputs, 'an open row should show one input per cue plus the add field', failures);
  check(ui.setupRow && ui.nameless, 'lift: token renders; an unknown token renders nothing', failures);

  // ---- 5. Notes: last session's note as the placeholder only ----
  const notes = await page.evaluate(async () => {
    const w = createWorkout('weights', 'Free Entry');
    STATE.logs[logKey(1, w.id)] = { date: '2026-12-01', entries: {}, notes: 'Old note', complete: true };
    STATE.logs[logKey(2, w.id)] = { date: '2026-12-03', entries: {}, notes: 'Shoulder felt tight', complete: true };
    STATE.logs[logKey(3, w.id)] = { date: '2026-12-05', entries: {}, notes: '', complete: true };
    const r = {
      at4: previousSessionNote(w.id, 4),
      at2: previousSessionNote(w.id, 2),
      at1: previousSessionNote(w.id, 1),
      ph: notesPlaceholder(w.id, 4, 'fallback'),
      fb: notesPlaceholder(w.id, 1, 'fallback'),
    };
    return r;
  });
  check(notes.at4 === 'Shoulder felt tight', 'latest earlier non-empty note should win: ' + notes.at4, failures);
  check(notes.at2 === 'Old note' && notes.at1 === null, 'only EARLIER sessions count', failures);
  check(notes.ph === 'Last time: Shoulder felt tight' && notes.fb === 'fallback', 'placeholder text', failures);

  await browser.close();
  const all = failures.concat(errors);
  if (all.length) {
    console.log('test_cues.js: FAIL');
    all.forEach(f => console.log('  - ' + f));
    process.exit(1);
  }
  console.log('test_cues.js: PASS');
})();
