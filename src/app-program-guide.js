// ================= HOW THIS WORKS, similar-lift swaps, and what each 5/3/1 accessory slot takes =================
//
// The guide is a closed dropdown on a 5/3/1 or GZCL program's card and in each of its workouts' editors. It reads the
// workout as it is now, so it stays true after you edit it. Only the one-line intro comes from the template
// (program.tpl, or GZ's own key).

// ---- Dropdowns that stay open when the page redraws ----
function guideBox(id, title, body, cls) {
  return `<details class="guide ${cls || ''}" ${VIEW.openDetails.has(id) ? 'open' : ''} ontoggle="noteDetails(${jsArg(id)}, this.open)"><summary>${title}</summary><div>${body}</div></details>`;
}
function noteDetails(id, open) { if (open) VIEW.openDetails.add(id); else VIEW.openDetails.delete(id); }
function guideList(rows) { return `<dl>${rows.filter(Boolean).map(([t, d]) => `<dt>${t}</dt><dd>${d}</dd>`).join('')}</dl>`; }

// ---- Similar lifts ----
// Same movement, best match first. main: fits as a T1 or a 5/3/1 main lift, so it can be loaded heavy for low reps.
const SIMILAR_LIFTS = [
  { main: ['bb-back-squat', 'bb-front-squat', 'safety-bar-squat', 'bb-pause-squat'], more: ['hack-squat', 'leg-press', 'db-goblet-squat'] },
  { main: ['bb-deadlift', 'bb-sumo-deadlift', 'bb-deficit-deadlift', 'bb-pause-deadlift', 'bb-rack-pull'], more: ['bb-romanian-deadlift', 'bb-stiff-leg-deadlift', 'good-morning', 'db-romanian-deadlift'] },
  { main: ['bb-bench', 'bb-incline-bench', 'bb-close-grip-bench', 'bb-decline-bench', 'legs-up-bench', 'sling-shot-bench'], more: ['db-bench', 'db-incline-bench', 'machine-chest-press', 'dip-chest'] },
  { main: ['bb-overhead-press', 'bb-push-press'], more: ['db-shoulder-press', 'machine-shoulder-press', 'db-arnold-press', 'bb-incline-bench'] },
  { main: [], more: ['chest-supported-row', 'bb-row', 'bb-pendlay-row', 'db-row', 'cable-seated-row', 'tbar-row', 'machine-row'] },
  { main: [], more: ['lat-pulldown', 'pull-up', 'chin-up', 'cable-straight-arm-pulldown'] },
];
function similarLifts(liftId, mainOnly) {
  const own = liftById(liftId), f = SIMILAR_LIFTS.find(x => x.main.concat(x.more).includes(liftId));
  if (!own) return [];
  if (f) return (mainOnly && f.main.includes(liftId) ? f.main : f.main.concat(f.more)).filter(id => id !== liftId && liftById(id));
  return allLifts().filter(l => l.muscle && l.muscle === own.muscle && l.id !== liftId).map(l => l.id).slice(0, 10);
}
// Lifts already in the workout are left out.
function renderSimilar(w, ex, mainOnly) {
  const list = similarLifts(ex.liftId, mainOnly).filter(id => !w.exercises.some(e => e.liftId === id));
  return list.length ? `<label class="field"><span class="lbl">Swap for something similar</span><select onchange="if(this.value)onPickLift('ex:${w.id}:${ex.id}',this.value)">${options531([['', 'Keep ' + ex.name]].concat(list.map(id => [id, liftName(id)])), '')}</select></label>` : '';
}
// Before a lift is swapped, its logged sets are marked as what they were, so they never count as the new lift's.
function keepSetsAs(workoutId, exId, liftId) {
  logsForWorkout(workoutId).forEach(({ log }) => (((log.entries || {})[exId] || {}).sets || []).forEach(s => { if (repsLogged(s) && !s.liftId) s.liftId = liftId; }));
}

// ---- 5/3/1 accessories: each slot only takes its own muscles ----
function assistCatOfToken(token) {
  const p = String(token).split(':');
  if (p[0] !== 'ex' && p[0] !== 'sub') return null;
  const w = getWorkout(p[1]), ex = w && (w.exercises || []).find(e => e.id === p.slice(2).join(':'));
  return ex && ASSIST_531[ex.assist] ? ex.assist : null;
}
function inAssistCat(cat, l) { return ASSIST_531[cat].muscles.includes(l.muscle); }
// What an accessory field offers before you type: everything that fits, by muscle.
function assistListHtml(token, cat) {
  const A = ASSIST_531[cat], all = allLifts().filter(l => inAssistCat(cat, l)).sort((a, b) => a.name.localeCompare(b.name));
  return `<div class="ex-search-list ex-sub-list">${A.muscles.map(m => {
    const list = all.filter(l => l.muscle === m);
    return list.length ? `<div class="ex-search-note">${m.toUpperCase()}</div>${list.map(l => exerciseSearchHitHtml(token, l)).join('')}` : '';
  }).join('')}</div>`;
}
// Typed something that isn't in this slot's list: say where it belongs, or ask what it trains.
function assistNewHtml(token, cat, query) {
  const A = ASSIST_531[cat], known = liftByExactName(query);
  if (known && inAssistCat(cat, known)) return '';
  if (known) {
    const to = Object.keys(ASSIST_531).find(c => inAssistCat(c, known));
    return `<div class="ex-search-note">${escapeHtml(known.name)} is ${known.muscle ? 'a ' + known.muscle + ' exercise' : 'not under a muscle'}${to ? `, so it goes under ${ASSIST_531[to].label}` : ', so it doesn’t count as a 5/3/1 accessory'}.</div>`;
  }
  return `<div class="ex-search-note">ADD &ldquo;${escapeHtml(query)}&rdquo; AS A NEW EXERCISE FOR</div><div class="assist-new">${A.muscles.map(m =>
    `<button type="button" class="btn btn-ghost btn-sm" onmousedown="event.preventDefault()" onclick="createExerciseSearch(${jsArg(token)}, '${m}')">${m}</button>`).join('')}</div>`;
}

// ---- What a 5/3/1 leader or anchor asks for ----
const BLOCK_ABOUT_531 = {
  leader: 'The building part: lots of steady work, and you never go all out unless it says so.',
  anchor: 'The pushing part, after a light week: less extra work, so you have something left for the heavy sets.',
};
function extraText531(x) {
  const E = EXTRAS_531[x.key];
  if (x.key === 'none') return 'None';
  if (E.fixed) return E.label + (E.note ? '. ' + E.note : '');
  const at = x.load === 'pct' ? `${x.pct}% of your training max` : x.load === 'second' ? 'the second main set’s weight' : 'the first main set’s weight';
  return `${E.label}: ${E.total ? `${E.total} reps in as many sets as you need` : `${x.sets} × ${x.reps}${x.sets2 ? ` (${x.sets2} × ${x.reps} in the second cycle)` : ''}`} at ${at}`;
}
function rangeText(t) { return t.lo === t.hi ? String(t.lo) : t.lo ? `${t.lo}–${t.hi}` : `up to ${t.hi}`; }
// "50–100 reps each of push, pull and single-leg or core", split up when they differ.
function assistText531(range) {
  const names = { push: 'push', pull: 'pull', core: 'single-leg or core' }, by = new Map();
  Object.keys(ASSIST_531).forEach(c => { const k = rangeText(range(c)); by.set(k, (by.get(k) || []).concat(names[c])); });
  return [...by.entries()].map(([k, c]) => `${k} reps ${c.length > 1 ? 'each ' : ''}of ${c.length > 1 ? c.slice(0, -1).join(', ') + ' and ' + c[c.length - 1] : c[0]}`).join('; ');
}
function blockRows531(b) {
  const M = MAIN_TYPES_531[b.main];
  return [['Main sets', `${M.label}. ${M.note}`], ['Extra sets', extraText531(b.extra)], b.jokers && !M.hard && !EXTRAS_531[b.extra.key].heavy ? ['Jokers', 'Optional heavier sets after the top one, on days it moves well'] : null];
}
// Under the Leader and Anchor pickers in the template form.
function describeBlock531(b, name, note) {
  const range = c => assistRange531({}, c, name === 'leader' ? 'L1' : 'A1', [assistDay531(b, name)], false);
  return `<div class="about-531"><div>${BLOCK_ABOUT_531[name]}</div>${note ? `<div><b>${note}</b></div>` : ''}${guideList(blockRows531(b).concat([['Accessories', `${assistText531(range)}, every workout`]]))}</div>`;
}
// The same for a full program, where each lift can have its own. Lifts that do the same thing share a line.
function describeProgram531(P, t, name) {
  const at = name === 'leader' ? 1 : 2, leads = P.versions ? P.versions[t.version || Object.keys(P.versions)[0]].leads : null, by = new Map(), acc = [];
  P.work.forEach(w => {
    w.lifts.forEach(l => {
      const raw = l[at] || (at === 1 && leads ? leads[l[0]] : null);
      if (!raw) return;
      const b = planBlock531(raw), x = b.extra, k = `${MAIN_TYPES_531[b.main].label}${x.key === 'none' ? ', no extra sets' : ', then ' + extraText531(x)}`;
      by.set(k, (by.get(k) || []).concat(LIFTS_531[l[0]][1]));
    });
    const spec = at === 1 ? w.L : w.A;
    if (!spec || spec.none || (w.when && w.when !== (at === 1 ? 'L' : 'A'))) return;
    const moves = (spec.moves || []).map(([, id, o]) => liftName(id) + (o.setType === 'timed' ? ` (${o.timeSec / 60}-minute test)` : '')), totals = spec.totals || {};
    const pick = Object.keys(totals).filter(c => !(spec.moves || []).some(m => m[0] === c));
    acc.push([w.name, [moves.length ? moves.join(', ') : '', pick.length ? 'you pick ' + pick.map(c => `${Array.isArray(totals[c]) ? totals[c].join('–') : totals[c]} reps ${ASSIST_531[c].label.toLowerCase()}`).join(', ') : ''].filter(Boolean).join('; ')]);
  });
  const same = acc.length > 1 && acc.every(a => a[1] === acc[0][1]);
  return `<div class="sets-531">${name.toUpperCase()}</div><div class="about-531"><div>${BLOCK_ABOUT_531[name]}</div>${guideList([...by.entries()].map(([k, l]) => [[...new Set(l)].join(', '), k]))}
    ${acc.length ? `<div><b>Accessories</b></div>${guideList(same ? [['Every workout', acc[0][1]]] : acc)}` : ''}</div>`;
}

// ---- HOW THIS WORKS: 5/3/1 ----
function runText531(plan) {
  const P = PLANS_531[plan.type], n = (k, w) => `${k} ${w} cycle${k === 1 ? '' : 's'}`;
  return plan.type === 'classic' ? 'Two 3-week cycles, then a light week.'
    : `${n(P.leaders, 'leader')}, then a light week${P.anchors ? `, ${n(P.anchors, 'anchor')}, then a week that tests your training max` : ''}. A cycle is 3 sessions of each lift.`;
}
function assistGuide531() {
  return Object.keys(ASSIST_531).map(c => `<b>${ASSIST_531[c].label}</b>: ${ASSIST_531[c].hint}`).join('<br>');
}
function guideWorkout531(w) {
  const mains = mains531(w), slots = slots531(w), rows = [];
  if (mains.length) rows.push(['How it runs', runText531(plan531(mains[0].plan531))]);
  ['leader', 'anchor'].forEach(k => {
    if (!slots.some(s => s[0] === k[0].toUpperCase()) || plan531((mains[0] || {}).plan531).type === 'classic') return;
    rows.push([k === 'leader' ? 'Leader' : 'Anchor', BLOCK_ABOUT_531[k] + mains.map(ex => { const b = plan531(ex.plan531).blocks[k]; return `<br>${mains.length > 1 ? `<b>${escapeHtml(ex.name || 'Main lift')}</b>: ` : ''}${MAIN_TYPES_531[b.main].label}${b.extra.key === 'none' ? ', no extra sets' : ', then ' + extraText531(b.extra)}.`; }).join('')]);
  });
  if (mains.length) rows.push(['Main lift', 'Set its training max: a recent hard set and a percentage. Every weight comes from that. Keep it a big barbell lift. The swap list has the ones that fit, and a new lift needs its own training max.']);
  rows.push(['Accessories', `Pick 1 or 2 movements for each group, and share its total reps between them. The box shows how many.<br>${assistGuide531()}`]);
  if (slots.length > 1) rows.push(['Where to add them', 'The tabs above the accessories are the cycles. Fill in Leader 1 first. The anchor has its own list. The others copy the one before unless you change them.']);
  return guideBox('guide:' + w.id, 'HOW THIS WORKS', guideList(rows));
}
// ---- HOW THIS WORKS: GZCL ----
const GUIDE_GZ = {
  jt: { t3n: 3, t3: 'Pick 3 per workout. A 4th is fine if you’re recovering well.', t2: 'T2A has set weights and supports the main lift. T2B is a rep max, then max-rep sets, usually for your back or shoulders. T2C is optional and works like T2B.', on: 'Each day you find a rep max, from 10 reps down to a single. The single in week 6 can become your new max for the second half.' },
  rip: { t3n: 2, t3: 'Pick 2 per workout. Use one weight for all sets, and it moves up every 3 weeks if you got enough reps.', t2: 'More reps on a lift that helps the T1. None in weeks 11 and 12.', on: 'Every weight is set for you. They climb for two weeks, then ease off for one. Week 12 tests your 1-rep max.' },
  uhf9: { t3n: 3, t3: 'Pick 3 per workout, resting about a minute between sets.', t2: 'The opposite of the T1: a lower-body lift on upper-body days, and the other way round. Keep it that way if you swap.', on: 'Every weight is set for you, in three-week waves. Week 9 is light, with no T2.' },
  uhf5: { t3n: 3, t3: 'Pick 3 per workout, resting about a minute between sets.', t2: 'The opposite of the T1: a lower-body lift on upper-body days, and the other way round. Keep it that way if you swap.', on: 'Every weight is set for you and climbs to your 2-rep max in week 5.' },
  lp: { t3n: 1, t3: 'One per workout, already filled in with back work. Add 1 or 2 more once the sessions feel easy.', t2: 'The same four lifts as T1, lighter and for more reps: 3 × 10, then 3 × 8, then 3 × 6.', on: 'Type a weight the first time. Get every rep and it goes up next time. Miss, and the sets change at the same weight.' },
};
function t3Count(w) { const list = w.exercises.filter(e => isGz(e) && e.gz.tier === 'T3'); return { slots: list.length, done: list.filter(e => e.liftId).length }; }
function t3CountText(w, key) { const t = t3Count(w), n = GUIDE_GZ[key].t3n; return t.done >= n ? `${t.done} picked` : `${t.done} of ${n} picked`; }
function gzKeyOf(w) { const ex = w.exercises.find(isGz); return ex ? ex.gz.p : null; }
function guideRowsGz(key) {
  const G = GUIDE_GZ[key];
  return [['How it runs', `${GZ[key].weeks ? GZ[key].weeks + ' weeks. ' : 'No end date. '}${G.on}`],
    ['T1', 'The main lift: heavy, few reps. Keep it a big barbell lift. The swap list has the ones that fit.'],
    ['T2', `${G.t2} Swap it for something similar, but not the same lift as the T1.`],
    ['T3', `${G.t3} Choose any muscles you want more work for.`],
    GZ[key].base ? ['Maxes', 'Enter a recent hard set for each lift. A lift you swap in uses its own max, so it needs one too.'] : null];
}
function guideWorkoutGz(w) {
  const key = gzKeyOf(w);
  return key ? guideBox('guide:' + w.id, 'HOW THIS WORKS', guideList(guideRowsGz(key))) : '';
}

// ---- On the program's card ----
function guideProgram(p) {
  const list = wpWorkouts(p), gz = list.find(w => isGzWorkout(w) && gzKeyOf(w)), lifts = list.filter(is531Workout), m = lifts.find(w => mains531(w).length);
  let rows = null, intro = '';
  if (gz) { intro = PROGRAMS_GZ[gzKeyOf(gz)].note; rows = guideRowsGz(gzKeyOf(gz)); }
  else if (m) {
    const all = Object.assign({}, TEMPLATES_531, PROGRAMS_531), T = all[p.tpl] || Object.values(all).find(x => x.label === p.name), plan = plan531(mains531(m)[0].plan531), has = list.some(w => w.type === 'cardio');
    intro = T ? T.note : '';
    rows = [['How it runs', runText531(plan)], plan.type === 'classic' ? null : ['Leader', BLOCK_ABOUT_531.leader], PLANS_531[plan.type].anchors ? ['Anchor', BLOCK_ABOUT_531.anchor] : null,
      ['You set', 'A training max for each main lift. Tap a workout below to do that, swap a lift, or pick accessories.'],
      ['Accessories', `For each group, 1 or 2 movements that add up to the reps shown. The leader and the anchor have separate lists.<br>${assistGuide531()}`],
      has ? ['Cardio', 'All optional. Remove any you don’t want.'] : null];
  }
  return rows ? guideBox('guide:' + p.id, 'HOW THIS WORKS', `${intro ? `<p>${intro}</p>` : ''}${guideList(rows)}`) : '';
}
