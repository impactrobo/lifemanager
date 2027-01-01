// ================= STARTING OUTPUT at the bottom of a training block =================
//
// What the block's plan asks for in its FIRST week: sets per muscle across every strength workout in it,
// and cardio minutes split into HIIT and LISS. Worked out from the plan each time; nothing is stored.
// A rotation that isn't 7 days is averaged to a week, so it can sit beside the weekly landmarks.
// Programs running alongside (app-program-runs.js) aren't part of the block, so they aren't counted.

// A workout's starting sets: [{ muscle, sets }]. GZCL counts stage 1 and a T3's four straight sets; 5/3/1
// counts week 1 main and extra sets, plus accessories that have a scheme. One set only in reps has no number.
function startingSets(w) {
  const out = [], add = (muscle, sets) => { if (sets > 0) out.push({ muscle: muscle || null, sets }); };
  const lift = (id, sets) => { const l = liftById(id); if (l) add(l.muscle, sets); };
  if (is531Workout(w)) {
    mains531(w).forEach(ex => {
      const plan = plan531(ex.plan531), wk = weeks531(plan)[0], block = plan.blocks[wk.block], x = (block && block.extra) || { key: 'none' };
      lift(ex.liftId, mainSets531(block.main, wk.wk, wk.pr).length);
      lift(x.liftId || ex.liftId, extraCount531(x, wk.wk));
    });
    w.exercises.forEach(ex => { if (ex.assist && ex.planned && !ex.slot) add(ex.muscle, ex.sets); });
    return out;
  }
  (w.exercises || []).filter(ex => !isGz(ex) || (ex.liftId && !(ex.gz.wk && ex.gz.wk[0] > 1))).forEach(ex => add(ex.muscle, tidySets((Number(ex.sets) || 0) * setVolX(w, ex))));
  if (!w.t1) return out;
  [[w.t1, w.t1.variant === 'ultra' ? 'ultra' : 't1'], [w.t2a, 't2a'], [w.t2b, 't2b'], [w.t2c, 't2c']].forEach(([slot, key]) => {
    if (slot && slot.enabled && slot.liftId) lift(slot.liftId, TIER_SCHEMES[key].stages[0].sets);
  });
  (w.t3 || []).forEach(t => { if (t.enabled && t.name) add(t.muscle, 4); });
  return out;
}
// { kind: 'hiit' | 'liss', min } for a cardio workout; min is null when it has no time to go on.
// Intervals are HIIT, everything else LISS. C25K and C2Triathlon read the week you'd be on when the
// block starts. Minutes are the whole session, warm-up and rests included.
function startingCardio(w, startDate) {
  if (w.style === 'Interval') {
    const s = (Number(w.rounds) || 0) * ((Number(w.workSeconds) || 0) + (Number(w.restSeconds) || 0));
    return { kind: 'hiit', min: s ? (s + (Number(w.warmupSeconds) || 0) + (Number(w.cooldownSeconds) || 0)) / 60 : null };
  }
  const session = w.programTag === 'C25K' ? c25kSession : w.programTag === 'C2Triathlon' ? c2triSession : null;
  if (!session) return { kind: 'liss', min: Number(w.targetMinutes) || null };
  const cycle = logsForWorkout(w.id).reduce((m, s) => s.log.date && s.log.date < startDate ? Math.max(m, s.cycle) : m, 0) + 1;
  const text = session(cycle - freshBase(w.id, cycle), w.programSlotIdx || 0) || '', m = /~(\d+) min/.exec(text) || /^(\d+) min/.exec(text);
  return { kind: 'liss', min: m ? Number(m[1]) : null };
}
function blockStats(e) {
  const plan = e.block.exercisePlan || {}, n = rotationDaysOf(e.block), k = 7 / n;
  const s = { muscles: {}, sets: 0, untagged: 0, hiit: 0, liss: 0, noTime: [], has531: false, rotation: n };
  for (let d = 0; d < n; d++) {
    const today = new Set();
    expandStackPlanEntries(plan[d] || []).forEach(it => {
      const w = it && it.kind === 'workout' ? getWorkout(it.refId) : null;
      if (!w) return;
      if (w.type === 'cardio') {
        const c = startingCardio(w, e.startDate);
        if (c.min) s[c.kind] += c.min * k; else if (!s.noTime.includes(w.name)) s.noTime.push(w.name);
      } else if (w.type === 'weights') {
        if (is531Workout(w) && w.exercises.some(ex => ex.assist && !ex.planned && !ex.slot)) s.has531 = true;
        startingSets(w).forEach(x => {
          s.sets += x.sets * k;
          if (!x.muscle) { s.untagged += x.sets * k; return; }
          const m = s.muscles[x.muscle] || (s.muscles[x.muscle] = { sets: 0, days: 0 });
          m.sets += x.sets * k;
          if (!today.has(x.muscle)) { today.add(x.muscle); m.days += k; }
        });
      }
    });
  }
  return s;
}
function toggleBlockStats() { VIEW.blockStatsOpen = !VIEW.blockStatsOpen; render(); }
function renderBlockStats(e) {
  if (!e || !e.block.exercisePlan || e.block.kind === 'activeRest') return '';
  const s = blockStats(e), open = VIEW.blockStatsOpen, r = Math.round;
  const cardio = s.hiit + s.liss, sum = [s.sets ? `${r(s.sets)} sets` : '', cardio ? `${r(cardio)} min cardio` : ''].filter(Boolean).join(' \u00b7 ');
  const head = `<button class="stats-head" aria-expanded="${!!open}" onclick="toggleBlockStats()"><b>STARTING OUTPUT</b><span>${sum || 'nothing planned yet'}</span><i>${open ? '&#9650;' : '&#9660;'}</i></button>`;
  if (!open) return `<div class="block-stats">${head}</div>`;
  const rows = MUSCLE_GROUPS.filter(m => s.muscles[m]).map(m => {
    const v = s.muscles[m], sets = r(v.sets), lm = STATE.muscleLandmarks[m];
    const zone = !lm ? '' : sets < lm.mev ? 'below MEV' : sets > lm.mrv ? 'over MRV' : sets >= lm.mavLo && sets <= lm.mavHi ? 'in MAV' : 'above MEV';
    return `<div class="stats-row"><span><i style="background:${muscleColor(m)};"></i>${m}</span>${renderFreqBar(r(v.days), lm, true)}
      <b class="mono">${sets}<small>${zone}</small></b></div>`;
  }).join('');
  const notes = [
    s.untagged ? `${r(s.untagged)} set${r(s.untagged) === 1 ? ' has' : 's have'} no muscle picked, so only the total counts ${r(s.untagged) === 1 ? 'it' : 'them'}.` : '',
    s.has531 ? '5/3/1 accessories with no sets picked aren\u2019t counted.' : '',
    s.noTime.length ? `No minutes set for ${s.noTime.map(escapeHtml).join(', ')}.` : '',
  ].filter(Boolean).map(t => `<div class="phase-cal-note">${t}</div>`).join('');
  return `<div class="block-stats">${head}
    <div class="phase-cal-note">A week, at the start of the block${s.rotation === 7 ? '' : ` (averaged from its ${s.rotation}-day rotation)`}.</div>
    ${rows ? `<div class="subtle-label">SETS PER MUSCLE</div>${rows}` : ''}
    ${cardio ? `<div class="subtle-label">CARDIO MINUTES</div>
      <div class="stats-row"><span>HIIT</span><b class="mono">${r(s.hiit)}</b></div>
      <div class="stats-row"><span>LISS</span><b class="mono">${r(s.liss)}</b></div>
      <div class="stats-row"><span>Total</span><b class="mono">${r(cardio)}</b></div>` : ''}
    ${notes}</div>`;
}
