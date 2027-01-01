// ================= 5/3/1: CARDIO IN A TEMPLATE =================
//
// Every piece of cardio is optional. A template offers ROLES; for each you pick how to do it, or leave it out.
// Where the book prescribes sled or vest work it's picked already and marked as recommended; swap it if you
// don't have one. What gets made is ordinary cardio workouts on ordinary program days: nothing stays linked.
//
// A program day's entry can carry when: 'L' | 'A': only in the weeks its 5/3/1 plan is on a leader or an anchor
// (runs that go from 1600 m to 2400 m). No `when` = every week. entryOn531() filters them for a date.
const CARDIO_531 = {
  sled: { label: 'Sled or Prowler, and sprints', rec: 'sled', ways: { sled: 'Sled / Prowler', hill: 'Hill sprints', bike: 'Bike intervals' } },
  run:  { label: 'Running', rec: 'run', ways: { run: 'Run', bikerun: 'Bike instead, same effort' } },
  easy: { label: 'Easy cardio', rec: 'bike', ways: { bike: 'Bike', walk: 'Walk', jog: 'Jog' } },
  vest: { label: 'Bodyweight circuits', rec: 'vest', ways: { vest: 'With a weight vest', bw: 'No vest' } },
};
// What the book allows alongside each leader: [hard days at most, easy days]. Prep wants easy work.
const CARDIO_ROOM_531 = { bbb: [2, '3–5'], bbs: [2, '3–5'], ssl: [3, '3–5'], fsl: [3, '3–5'], '5x5': [3, '3–5'], sst: [3, '3–5'], lev: [2, '3–5'], svr: [2, '3–5'], tap: [3, '3–5'], prep: [0, '2–4'] };
// Weekdays, 0 = the program's first day. Hard days share the squat or deadlift day, so the day after stays easier.
const CARDIO_DAYS_531 = { 4: { hard: [0, 3, 4], easy: [2, 5, 6, 1, 4] }, 3: { hard: [0, 4, 2], easy: [1, 3, 5, 6, 2] } };

// One cardio workout per distinct prescription, reused by every day (and program) that asks for the same one.
function cardioWorkout531(key, name, style, fields) {
  const have = STATE.workouts.find(w => w.cardioKey === key);
  if (have) return have;
  const w = createWorkout('cardio', style);
  return Object.assign(w, { name, nameCustomized: true, cardioKey: key }, fields);
}
// way: how you chose to do it. o: { n rounds, yd, drag } for sled work, { m } metres for a run, { min } or { mi } for easy work.
function makeCardio531(role, way, o) {
  const km = STATE.units === 'kg';
  if (role === 'sled') {
    const n = o.n, hint = way === 'sled' ? (o.drag ? `${n / 2} drags forwards, then ${n / 2} backwards, ${o.yd} yards each. Load about 75% of your bodyweight.` : `${n} pushes of ${o.yd} yards. Load about 75% of your bodyweight.`) + ' Half that on a light week.'
      : way === 'hill' ? `${n} hill sprints of about 10 seconds. Walk back down and rest as needed.` : `${n} hard efforts on the bike, with easy pedalling between.`;
    const name = way === 'sled' ? `${o.drag ? 'Sled drag' : 'Sled push'} ${n} × ${o.yd} yd` : way === 'hill' ? `Hill sprints × ${n}` : `Bike intervals × ${n}`;
    return cardioWorkout531(`sled:${way}:${way === 'sled' ? (o.drag ? 'd' : 'p') + o.yd + ':' : ''}${n}`, name, 'Interval', { rounds: n, workSeconds: way === 'hill' ? 10 : 20, restSeconds: 90, hint });
  }
  if (role === 'run') {
    const dist = km ? o.m / 1000 : { 1600: 1, 2400: 1.5, 3600: 2.25 }[o.m];
    if (way === 'bikerun') { const min = { 1600: 12, 2400: 18, 3600: 27 }[o.m]; return cardioWorkout531(`bikerun:${min}`, `Bike, steady ${min} min`, 'Time/Dist/Cal', { targetMinutes: min, hint: `In place of a ${o.m} m run. Push a bit harder than easy.` }); }
    return cardioWorkout531(`run:${o.m}`, `Run ${o.m} m`, 'Time/Dist/Cal', { targetDistance: dist, targetDistanceUnit: km ? 'km' : 'mi', hint: `${o.m} m in all, in pieces of 100–400 m (say ${o.m / 400} × 400 m). Run, don’t sprint. Once you’re used to it, rest about three times as long as each piece took.` });
  }
  const verb = { bike: 'Easy bike', walk: 'Walk', jog: 'Easy jog' }[way];
  if (o.mi && way === 'bike') return cardioWorkout531(`easy:bike:${o.mi}mi`, `Bike ${km ? Math.round(o.mi * 1.6) + ' km' : o.mi + ' miles'}`, 'Time/Dist/Cal', { targetDistance: km ? Math.round(o.mi * 1.6) : o.mi, targetDistanceUnit: km ? 'km' : 'mi', hint: 'Steady, 20–30 minutes. Any time of day.' });
  const min = way === 'walk' ? Math.max(30, o.min || 30) : o.min || 30;
  return cardioWorkout531(`easy:${way}:${min}`, `${verb} ${min} min`, 'Time/Dist/Cal', { targetMinutes: min, hint: 'Easy enough to talk. It should help you recover, not wear you out.' });
}

// ---- Leader weeks and anchor weeks ----
// Which block a program's 5/3/1 plan is on for a date, 'L' or 'A': counted from how many times its first main
// workout has come round, leaving out weeks it sat out for another program's deload.
function runBlock531(run, p, dateStr) {
  const m = wpMain531(p), n = p.days.length;
  if (!m) return null;
  const hits = p.days.map(day => day.some(e => e.refId === m.w.id || (e.kind === 'stack' && expandStackPlanEntries([e]).some(x => x.refId === m.w.id))) ? 1 : 0), loop = hits.reduce((a, b) => a + b, 0);
  const upTo = d => d <= 0 ? 0 : Math.floor(d / n) * loop + hits.slice(0, d % n).reduce((a, b) => a + b, 0);   // in the first d days
  const day = daysBetween(run.startDate, dateStr) + 1, moved = (runTimeline().byRun.get(run.id) || {}).moved || [];
  const sat = moved.reduce((t, from) => { const f = daysBetween(run.startDate, from); return t + upTo(Math.min(day, f + 7)) - upTo(Math.min(day, f)); }, 0);
  const wks = weeks531(plan531(m.ex.plan531));
  return wks[Math.max(0, upTo(day) - sat - 1) % wks.length].slot[0];
}
function entriesOn531(run, p, day, dateStr) {
  if (!day.some(e => e.when)) return day;
  const b = runBlock531(run, p, dateStr);
  return day.filter(e => !e.when || !b || e.when === b);
}
const WHEN_531 = { L: 'Leader weeks', A: 'Anchor weeks' };
function cycleWhen531(programId, d, entryId) {
  const p = workoutProgramById(programId), e = p && p.days[d].find(x => x.id === entryId);
  if (!e || !wpUnlocked(p)) return;
  if (!e.when) e.when = 'L'; else if (e.when === 'L') e.when = 'A'; else delete e.when;
  saveState(); render();
}
// Main lifts follow their own plan, so only what goes with them can be tied to a block.
function renderWhen531(p, d, e, w, locked) {
  if (!wpMain531(p) || (w && is531Workout(w) && mains531(w).length)) return '';
  const label = WHEN_531[e.when] || 'Every week';
  return locked ? (e.when ? `<i>${label}</i>` : '') : `<button class="link-btn wp-when" aria-label="${escapeHtml(wpItemName(e))}, Day ${d + 1}: ${label}. Tap to change" onclick="cycleWhen531('${p.id}',${d},'${e.id}')">${label}</button>`;
}

// ---- The template form ----
const LEAVE_OUT_531 = 'none';
function cardioSelect531(role, cur, rec) {
  const R = CARDIO_531[role], opt = (v, l) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${l}</option>`;
  return opt(LEAVE_OUT_531, rec ? 'Leave it out' : 'None') + Object.keys(R.ways).map(k => opt(k, (k === R.rec ? '★ ' : '') + R.ways[k] + (k === R.rec ? ' (recommended)' : ''))).join('');
}
function setCardio531(role, value) { const t = VIEW.tpl531; t.cardio = Object.assign({}, t.cardio, { [role]: value }); render(); }
function renderCardioForm531(t) {
  const c = t.cardio || {}, room = CARDIO_ROOM_531[t.key];
  const count = (f, max, dflt) => `<label class="field"><span class="lbl">Days a week</span><select onchange="setCardio531('${f}',this.value)">${Array.from({ length: max }, (_, i) => `<option value="${i + 1}" ${Number(c[f] || dflt) === i + 1 ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></label>`;
  const row = (role, lbl, f, max, dflt) => `<div class="grid-531"><label class="field"><span class="lbl">${lbl}</span><select onchange="setCardio531('${role}',this.value)">${cardioSelect531(role, c[role] || LEAVE_OUT_531, false)}</select></label>
      ${c[role] && c[role] !== LEAVE_OUT_531 ? count(f, max, dflt) : ''}</div>`;
  return `<div class="sets-531">CARDIO <span>optional</span></div>
    ${row('sled', 'Hard', 'hardDays', 3, Math.min(2, room[0] || 1))}
    ${row('easy', 'Easy', 'easyDays', 5, 3)}
    <div class="note-531">${room[0] ? `With this leader: up to ${room[0]} hard days, and ${room[1]} easy ones.` : `With this leader: ${room[1]} days, and easy is better.`} Hard days go after the squat or deadlift where they can. You can move or remove any of it after.</div>`;
}
// Puts the picked cardio on the days of an ordinary leader template.
function addCardio531(t, days) {
  const c = t.cardio || {}, room = CARDIO_ROOM_531[t.key], at = CARDIO_DAYS_531[t.days];
  const put = (w, list, n) => list.slice(0, n).forEach(d => { for (let k = d; k < days.length; k += 7) days[k].push({ id: uid(), kind: 'workout', refId: w.id }); });
  if (c.sled && c.sled !== LEAVE_OUT_531) put(makeCardio531('sled', c.sled, { n: 10, yd: 40 }), at.hard, Number(c.hardDays || Math.min(2, room[0] || 1)));
  if (c.easy && c.easy !== LEAVE_OUT_531) put(makeCardio531('easy', c.easy, { min: 30 }), at.easy, Number(c.easyDays || 3));
}
