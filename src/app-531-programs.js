// ================= 5/3/1: FULL PROGRAMS =================
//
// The ones 5/3/1 Forever lays out day by day: which lifts share a day, what the cardio is, and how both change
// from leader to anchor. Same form and same result as app-531-templates.js: an ordinary Program you can edit.
// Accessory MOVEMENTS are filled in only where the program names them (Krypteia's pairs, the timed push-up and
// pull-up tests, Kroc rows, the WaLRUS circuit); anywhere else you get the rep totals and pick your own.
//
// A spec:
//   leaders / anchors  the cycle counts on offer, the first being the default. 3 leaders still means 2 anchors.
//   loop               days in the loop. 14 where two workouts alternate over three days a week.
//   work               [{ name, on: [days], lifts: [[lift, leader block, anchor block]], L, A }]. L / A are the accessories and
//                      totals: { moves: [[bucket, lift, {...}]], totals: { push: [lo, hi] } }. circuit: no main lift.
//   cardio             [{ role, on, when, ...what makeCardio531 wants }]
// Blocks are [main, extra, options], as in MAIN_TYPES_531 and EXTRAS_531.
const S_531 = 0, B_531 = 1, D_531 = 2, P_531 = 3;   // LIFTS_531's order
const r10 = (sets) => ({ sets, repMin: 10, repMax: 10 });
// Krypteia: presses pair with dumbbell squats and stiff-leg deadlifts, squats and deadlifts with dips and chin-ups.
const KRYP_UPPER = { moves: [['core', 'db-squat', r10(6)], ['core', 'db-stiff-leg-deadlift', r10(5)], ['pull', 'cable-face-pull', { sets: 4, repMin: 25, repMax: 50, solo: true }]] };
const KRYP_LOWER = { moves: [['push', 'dip-chest', r10(6)], ['pull', 'chin-up', r10(5)], ['pull', 'cable-face-pull', { sets: 4, repMin: 25, repMax: 50, solo: true }]] };
const KRYP_NOTE = 'Every main set is followed by 10 reps of its paired accessory, warm-ups included. Aim to finish each workout in 45 minutes. Use 85% or less for the training max.';
const krypLift = (name, lift, on, kind, blocks) => ({ name, on, lifts: [[lift, blocks[0], blocks[1]]], L: kind, A: kind });
const kryp2 = (between) => [['5spro', 'bbb', { load: 'first', between }], ['pr', 'fsl', { between }]];
// Expert Mode: the same accessories, 10 of BOTH after every set, so 11 sets each.
const krypBoth = (spec) => ({ moves: spec.moves.map(([cat, id, o]) => [cat, id, o.solo ? o : r10(11)]) });
// The book asks for 2-3 easy days alongside it, on a fan bike if you don't already run.
const krypEasy = (on) => [{ role: 'easy', on, min: 30 }];
const TIMED = (sec) => ({ setType: 'timed', timeSec: sec });
const UPPER_LOWER = [[25, 50], [50, 100]].map(r => ({ totals: { push: r, pull: r, core: r } }));
const KROC = { moves: [['pull', 'kroc-row', { sets: 1, repMin: 20, repMax: 50 }]], totals: { pull: [20, 50] } };
const PR_531 = ['pr', 'none'];
// Limited Time: one leader choice per lift, in S, B, D, P order. Leviathan's main sets are the book's "work up to the training max once".
const LIMITED_531 = {
  widow: { label: 'PR sets + Widowmaker', leads: [['pr', 'widow'], ['pr', 'widow'], ['pr', 'widow'], ['pr', 'widow']] },
  bbs: { label: 'Boring But Strong: bench and deadlift', leads: [PR_531, ['lev', 'bbs'], ['lev', 'bbs'], PR_531] },
  bbb: { label: 'Boring But Big: squat and press', leads: [['lev', 'bbb', { load: 'first' }], PR_531, PR_531, ['lev', 'bbb', { load: 'first' }]] },
  mix: { label: 'Boring But Big squat, Boring But Strong bench', leads: [['lev', 'bbb', { load: 'first' }], ['lev', 'bbs'], PR_531, PR_531] },
  '5x5': { label: '5x5/3/1: bench and deadlift', leads: [PR_531, ['5x5', 'none'], ['5x5', 'none'], PR_531] },
};
const WALRUS = { moves: [['push', 'push-up', r10(5)], ['pull', 'chin-up', { sets: 5, repMin: 5, repMax: 5 }], ['core', 'db-bulgarian-split-squat', Object.assign(r10(5), { resType: 'bodyweight' })]] };

const PROGRAMS_531 = {
  kry1: { label: 'Krypteia, part 1', leaders: [2, 1, 3], anchors: [0], loop: 7, note: `Get stronger, bigger and leaner, 4 days a week. ${KRYP_NOTE} The training max stays the same for both cycles. If you can’t finish in 45 minutes, run part 1 again before part 2. Push the accessories in the second cycle. Skip part 1 if you’ve done Krypteia before.`,
    work: [krypLift('Press', P_531, [0], KRYP_UPPER, [['5spro', 'fsl', { between: 'turns', hold: true }]]), krypLift('Squat', S_531, [1], KRYP_LOWER, [['5spro', 'fsl', { between: 'turns', hold: true }]]),
      krypLift('Bench', B_531, [3], KRYP_UPPER, [['5spro', 'fsl', { between: 'turns', hold: true }]]), krypLift('Deadlift', D_531, [4], KRYP_LOWER, [['5spro', 'fsl', { between: 'turns', hold: true }]])], cardio: krypEasy([2, 5]) },
  kry2: { label: 'Krypteia, parts 2 and 3', leaders: [2], anchors: [1], loop: 7, note: `After part 1, with the same training max: squat, bench and deadlift, 3 days a week. Two cycles of 5 x 10, then one with PR sets and 5 x 5. ${KRYP_NOTE}`,
    work: [krypLift('Squat', S_531, [0], KRYP_LOWER, kryp2('turns')), krypLift('Bench', B_531, [2], KRYP_UPPER, kryp2('turns')), krypLift('Deadlift', D_531, [4], KRYP_LOWER, kryp2('turns'))], cardio: krypEasy([1, 3, 5]) },
  kry3: { label: 'Krypteia (Expert Mode)', leaders: [2], anchors: [1], loop: 7, note: 'The repeat version, for after you’ve run Krypteia once. Same lifts and days as parts 2 and 3, but you do 10 reps of both accessories after every main set, warm-ups included, and it still has to fit in 45 minutes. That doubles the accessory work, so start them lighter than last time. Only if you’re in great lifting shape and your form holds when tired. Eat plenty. Use 85% or less for the training max.',
    work: [krypLift('Squat', S_531, [0], krypBoth(KRYP_LOWER), kryp2('each')), krypLift('Bench', B_531, [2], krypBoth(KRYP_UPPER), kryp2('each')), krypLift('Deadlift', D_531, [4], krypBoth(KRYP_LOWER), kryp2('each'))], cardio: krypEasy([1, 3, 5]) },
  sc: { label: 'Strength & Conditioning', leaders: [2], anchors: [1], loop: 14, note: 'For a fitness test: strength, push-ups, pull-ups and running. 3 lifting days, squat and bench taking turns with deadlift and press. Timed push-ups on bench days and pull-ups on press days, then both every day in the anchor. Use 85% for the training max. Only if you already run.',
    work: [
      { name: 'Squat + Bench', on: [0, 4, 9], lifts: [[S_531, ['5spro', 'ssl', { sets: 3 }], PR_531], [B_531, ['5spro', 'ssl'], ['pr', 'fsl', { sets: 3 }]]],
        L: { moves: [['push', 'push-up', TIMED(600)]], totals: { pull: [25, 50], core: [25, 50] } }, A: { moves: [['push', 'push-up', TIMED(300)], ['pull', 'pull-up', TIMED(300)]], totals: { core: [25, 50] } } },
      { name: 'Deadlift + Press', on: [2, 7, 11], lifts: [[D_531, ['5spro', 'ssl', { sets: 3 }], PR_531], [P_531, ['5spro', 'ssl'], ['pr', 'fsl', { sets: 3 }]]],
        L: { moves: [['pull', 'pull-up', TIMED(600)]], totals: { push: [25, 50], core: [25, 50] } }, A: { moves: [['push', 'push-up', TIMED(300)], ['pull', 'pull-up', TIMED(300)]], totals: { core: [25, 50] } } }],
    cardio: [{ role: 'sled', on: [0, 4, 9], n: 4, yd: 50 }, { role: 'sled', on: [2, 7, 11], n: 4, yd: 50, drag: true }, { role: 'run', on: [1, 3, 5, 8, 10, 12], when: 'L', m: 1600 },
      { role: 'run', on: [1, 3, 8, 10], when: 'A', m: 2400 }, { role: 'run', on: [5, 12], when: 'A', m: 3600 }, { role: 'easy', on: [6, 13], min: 20 }] },
  bua: { label: 'Bodybuild the Upper, Athlete the Lower', leaders: [2, 3], anchors: [1, 2], loop: 7, note: 'Size work for bench and press, strength and sprint work for squat and deadlift, 4 days a week, with running. Use 85% for the training max. Only if you’re used to running and jumping.',
    work: [
      { name: 'Press', on: [0], lifts: [[P_531, ['5spro', 'bbb', { load: 'first' }], ['5spro', 'fsl', { sets: 4, reps: 8 }]]], L: UPPER_LOWER[0], A: UPPER_LOWER[0] },
      { name: 'Squat', on: [1], lifts: [[S_531, ['5spro', 'fsl', { sets: 3 }], PR_531]], L: UPPER_LOWER[1], A: UPPER_LOWER[1] },
      { name: 'Bench', on: [3], lifts: [[B_531, ['5spro', 'bbb', { load: 'first' }], ['5spro', 'fsl', { sets: 4, reps: 8 }]]], L: UPPER_LOWER[0], A: UPPER_LOWER[0] },
      { name: 'Deadlift', on: [4], lifts: [[D_531, ['5spro', 'bbs'], PR_531]], L: UPPER_LOWER[1], A: UPPER_LOWER[1] }],
    cardio: [{ role: 'sled', on: [1], n: 10, yd: 40 }, { role: 'sled', on: [4], n: 10, yd: 40, drag: true }, { role: 'run', on: [0, 3], when: 'L', m: 1600 }, { role: 'run', on: [5], when: 'L', m: 2400 },
      { role: 'run', on: [0], when: 'A', m: 2400 }, { role: 'run', on: [3], when: 'A', m: 1600 }, { role: 'run', on: [5], when: 'A', m: 3600 }, { role: 'easy', on: [2, 6], min: 20 }] },
  oc: { label: 'Original 5/3/1 Challenge', leaders: [2], anchors: [2], loop: 14, note: 'PR sets on every lift, 3 days a week, with a lot of bodyweight work: 100 push-ups or dips, 75 pull-ups and 50 ab wheel or back raises a session. The anchor does 50 of each with about 10% of your bodyweight added (a belt or a dumbbell works). Use 85% for the training max.',
    work: [['Squat + Bench', [0, 4, 9], S_531, B_531], ['Deadlift + Press', [2, 7, 11], D_531, P_531]].map(([name, on, a, b]) => ({ name, on, lifts: [[a, PR_531, PR_531], [b, PR_531, PR_531]],
      L: { totals: { push: 100, pull: 75, core: 50 } }, A: { totals: { push: 50, pull: 50, core: 50 } } })),
    cardio: [{ role: 'run', on: [1, 3, 8, 10], when: 'L', m: 1600 }, { role: 'run', on: [1, 3, 8, 10], when: 'A', m: 2400 }, { role: 'sled', on: [5, 12], when: 'L', n: 10, yd: 40 }, { role: 'sled', on: [5, 12], when: 'A', n: 15, yd: 40 }] },
  lt: { label: 'Limited Time', leaders: [2, 3], anchors: [2, 1], loop: 7, versions: LIMITED_531, note: 'Two lifting days and two short bodyweight days, none over about 40 minutes. Each lifting day ends with one all-out set of Kroc rows after a lighter set of 10. Move the days around as your week needs.',
    work: [
      { name: 'Squat + Bench', on: [0], lifts: [[S_531, null, PR_531], [B_531, null, PR_531]], L: KROC, A: KROC },
      { name: 'Deadlift + Press', on: [3], lifts: [[D_531, null, PR_531], [P_531, null, PR_531]], L: KROC, A: KROC },
      { name: 'Bodyweight day', on: [1, 4], lifts: [], L: { totals: { push: [50, 100], pull: [50, 100], core: [50, 100] } } }],
    cardio: [{ role: 'easy', on: [2, 6], min: 25 }] },
  wc: { label: 'The Wendler Classic', leaders: [2], anchors: [1], loop: 7, note: 'Two short lifting days and three bodyweight circuits, each about 30 minutes, with plenty of easy biking. Sled work takes over from the circuits in the anchor. Use 80% or less for the training max.',
    work: [['Squat + Bench', [0], S_531, B_531], ['Deadlift + Press', [3], D_531, P_531]].map(([name, on, a, b]) => ({ name, on, lifts: [[a, ['5x5', 'none'], PR_531], [b, ['5x5', 'none'], PR_531]],
      L: { none: true }, A: { totals: { push: [25, 100], pull: [25, 100], core: [25, 100] } } })).concat(/** @type {any} */ ([{ name: 'WaLRUS circuit', role: 'vest', on: [1, 4, 5], when: 'L', circuit: true, lifts: [], L: WALRUS }])),
    cardio: [{ role: 'sled', on: [1, 4, 5], when: 'A', n: 10, yd: 40 }, { role: 'easy', on: [0, 2, 3, 5, 6], mi: 6, min: 25 }] },
};
// What a full program offers, in the order the form shows it.
function cardioRoles531(P) { return Object.keys(CARDIO_531).filter(r => P.cardio.some(c => c.role === r) || P.work.some(w => w.role === r)); }
function cardioWay531(t, role) { return (t.cardio && t.cardio[role]) || CARDIO_531[role].rec; }

function fillAssist531(w, slot, spec) {
  if (!spec) return;
  (spec.moves || []).forEach(([cat, liftId, o]) => { const l = liftById(liftId);
    w.exercises.push(Object.assign(blankRpExercise(), slot === 'L1' ? {} : { slot }, { assist: cat, liftId, name: l.name, muscle: l.muscle, resType: l.res || 'weight' }, o.setType ? {} : { planned: true }, o)); });
  Object.keys(spec.totals || {}).forEach(c => { w.assistTargets[assistTotalKey531(slot, c)] = spec.totals[c]; });
  if (spec.none) w.noAssist = (w.noAssist || []).concat(slot);
}
/** @param {any[]} b */
function planBlock531([main, extra, o = {}]) {
  const x = extra531(extra);
  ['sets', 'reps', 'load'].forEach(k => { if (o[k]) x[k] = o[k]; });
  return { main, cap: null, jokers: false, between: o.between || '', hold: !!o.hold, extra: x };
}
function createProgram531() {
  const t = VIEW.tpl531, P = PROGRAMS_531[t.key], leads = P.versions ? P.versions[t.version || Object.keys(P.versions)[0]].leads : null;
  const name = allWorkoutPrograms().some(p => p.name === P.label) ? wpFreshName(P.label, allWorkoutPrograms()) : P.label;
  const days = Array.from({ length: P.loop }, () => []), put = (w, on, when) => on.forEach(d => days[d].push(Object.assign({ id: uid(), kind: 'workout', refId: w.id }, when ? { when } : {})));
  P.work.forEach(spec => {
    const way = spec.role ? cardioWay531(t, spec.role) : '';
    if (way === LEAVE_OUT_531) return;
    const w = createWorkout('weights', STYLE_531);
    w.name = `${name}: ${spec.name}`; w.exercises = [];
    if (spec.circuit) { w.circuit = true; w.hint = way === 'vest' ? 'Wear a weight vest of about 10% of your bodyweight, and add to it slowly. 50 push-ups, 25 chin-ups and 50 split squats a leg in all.' : 'Just your bodyweight. 50 push-ups, 25 chin-ups and 50 split squats a leg in all.'; }
    spec.lifts.forEach(([i, lead, anchor]) => {
      const l = liftById(LIFTS_531[i][0]), plan = defaultPlan531();
      plan.type = `la-${t.leaders}-${templateAnchors531(t)}`;
      plan.blocks.leader = planBlock531(lead || leads[i]);
      if (anchor) plan.blocks.anchor = planBlock531(anchor);
      w.exercises.push(Object.assign(blankRpExercise(), { scheme: '531', plan531: plan, liftId: l.id, name: l.name, muscle: l.muscle }));
    });
    fillAssist531(w, 'L1', spec.L);
    if (templateAnchors531(t)) fillAssist531(w, 'A1', spec.A);
    put(w, spec.on, spec.when);
  });
  P.cardio.forEach(c => { const way = cardioWay531(t, c.role); if (way !== LEAVE_OUT_531) put(makeCardio531(c.role, way, c), c.on, c.when); });
  VIEW.tpl531 = null;
  const p = Object.assign(addWorkoutProgram(name, days), { tpl: t.key });
  p.weeks = program531Weeks(p);
  saveState(); render();
  showToast(`Made ${name}`);
  return p;
}
function renderProgramForm531(t, sel) {
  const P = PROGRAMS_531[t.key], roles = cardioRoles531(P), nums = a => a.map(n => [String(n), n ? String(n) : 'None']), a = templateAnchors531(t);
  const dayName = d => MEAL_PLAN_DAY_LABELS[(d + 1) % 7];
  return `<div class="phase-cal-note" style="margin-bottom:8px;">${P.note}</div>
    ${P.versions ? sel('Version', 'version', Object.keys(P.versions).map(k => [k, P.versions[k].label])) : ''}
    ${P.leaders.length + P.anchors.length > 2 ? `<div class="grid-531">${sel('Leader cycles', 'leaders', nums(P.leaders))}
      ${P.anchors[0] ? `<label class="field"><span class="lbl">Anchor cycles</span><select ${t.leaders === 3 || P.anchors.length < 2 ? 'disabled' : ''} onchange="setTemplate531('anchors',this.value)">${options531(nums(P.anchors), a)}</select></label>` : ''}</div>` : ''}
    ${describeProgram531(P, t, 'leader')}${a ? describeProgram531(P, t, 'anchor') : ''}
    <div class="sets-531">THE WEEK <span>if it starts on a Monday</span></div>
    <div class="week-531">${P.work.map(w => `<div><b>${w.name}</b><span>${[...new Set(w.on.map(d => d % 7))].sort().map(dayName).join(', ')}${w.when ? `, ${w.when === 'L' ? 'leader' : 'anchor'} weeks` : ''}</span></div>`).join('')}</div>
    ${P.loop === 14 ? '<div class="note-531">The two workouts take turns, so they swap days each week.</div>' : ''}
    ${roles.length ? `<div class="sets-531">CARDIO <span>all optional</span></div>${roles.map(r => `<label class="field"><span class="lbl">${CARDIO_531[r].label}</span><select onchange="setCardio531('${r}',this.value)">${cardioSelect531(r, cardioWay531(t, r), true)}</select></label>`).join('')}`
      : '<div class="note-531">No cardio is laid out for this one. Add your own easy days in the program if you like.</div>'}`;
}
