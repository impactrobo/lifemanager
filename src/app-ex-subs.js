// ================= EXERCISE SUBS: swap one exercise, for one session =================
//
// "Say someone needs to work out at home: sub out a single exercise and not make a whole new
// workout. Like swapping barbell bench with push-ups as a one-off."
//
// A sub lives in THAT SESSION'S LOG, never on the workout:
//   log.subs[entryKey] = { liftId, name, muscle, resType, hold, holdSec, forName, target, sets: [{weight, reps, rir}] }
// `hold` logs seconds instead of reps, with the same \u25b6 hold timer as a built hold (holdSec = its target).
// entryKey is the same key the original logs under ('t1' / 'ultra' / 't2a' / 't3_2' / an exercise id).
// Next session the workout opens exactly as built.
//
// The ORIGINAL is HELD, and that comes free: its own log.entries[entryKey] stays empty that day,
// and every progression reader (computeStageState, computeT3StageState, rpExHistoryBaseWeightLb,
// lastRingNotch) already skips a session with nothing logged -- no stage moves, no "missed", and
// the next real bench prefills from the last real bench.
//
// The SUB has its own history: liftSetHistory() reads subs by their liftId, so push-ups done as a
// sub count toward push-up PRs and goals; computeVolumeForWeek() counts them for their muscle.
// Completion (workoutCompletion / rpWorkoutCompletion / isExerciseComplete) treats a subbed
// exercise as done once its sub's sets are logged.
//
// Any exercise can be subbed, GZCL T1/T2 included: the % of training max means nothing for a
// different movement, so a sub always logs plain sets (load or band / bodyweight / ring notch)
// and reps.

function exSubOf(log, entryKey) { return (log && log.subs && log.subs[entryKey]) || null; }
// The entry key a GZCL exerciseOrder key logs under -- an Ultra T1 logs as 'ultra'.
function exSubEntryKey(workout, key) {
  return key === 't1' && workout && workout.t1 && workout.t1.variant === 'ultra' ? 'ultra' : key;
}
// Has this exercise been done today, by the original or by its sub? Reps are the "I did it" signal
// everywhere (see workoutCompletion).
function entryOrSubHasReps(log, entryKey) {
  const has = e => !!(e && e.sets && e.sets.some(s => s.reps !== undefined && s.reps !== ''));
  return has(log && log.entries && log.entries[entryKey]) || has(exSubOf(log, entryKey));
}
function exSubComplete(sub) { return !!sub && countLoggedSets(sub) >= (sub.target || 1); }

// What's being replaced: its name, lift, muscle and how many sets it asks for today.
function subOriginalInfo(workout, entryKey, cycle) {
  const liftId = liftIdForLogEntry(workout, entryKey);
  const lift = liftById(liftId);
  let name = lift ? lift.name : '', muscle = lift ? lift.muscle : null, sets = 3, holdSec = null;
  if (entryKey.indexOf('t3_') === 0) {
    const t = (workout.t3 || [])[Number(entryKey.slice(3))] || {};
    name = name || t.name || ''; muscle = muscle || t.muscle || null; sets = 4;
  } else if (typeof TIER_SCHEMES !== 'undefined' && TIER_SCHEMES[entryKey]) {
    const st = computeStageState(workout.id, entryKey, cycle).stage;
    sets = (TIER_SCHEMES[entryKey].stages[st] || {}).sets || 3;
  } else {
    const ex = (workout.exercises || []).find(e => e.id === entryKey);
    if (ex) {
      name = ex.name || name; muscle = ex.muscle || muscle;
      sets = isGz(ex) ? gzSetCount(workout, ex, cycle) || 3 : rpTargets(workout, cycle, STATE.logs[logKey(cycle, workout.id)], ex).sets || 3;
      if (ex.setType === 'hold') holdSec = holdTargetSec(ex);
    }
  }
  return { name: name || 'this exercise', liftId, muscle, sets, holdSec };
}

// ---- The picker ----
// Token for the shared exercise search field: 'sub:<workoutId>:<entryKey>'.
function isSubToken(token) { return String(token).startsWith('sub:'); }
function subTokenParts(token) {
  const p = String(token).split(':');
  return { workoutId: p[1], entryKey: p.slice(2).join(':') };
}
function subPickId(workoutId, entryKey) { return workoutId + ':' + entryKey; }
function openSubPicker(workoutId, entryKey) {
  VIEW.subPick = subPickId(workoutId, entryKey);
  render();
  requestAnimationFrame(() => {
    const el = document.getElementById(exSearchId('sub:' + workoutId + ':' + entryKey));
    if (el) el.focus();
  });
}
function closeSubPicker() { VIEW.subPick = null; render(); }
function subTokenMuscle(token) {
  const { workoutId, entryKey } = subTokenParts(token);
  const w = getWorkout(workoutId);
  return w ? subOriginalInfo(w, entryKey, trainCycle()).muscle : null;
}
// Before you type: every exercise for the same muscle, A-Z (the original left out).
function subDefaultListHtml(token) {
  const { workoutId, entryKey } = subTokenParts(token);
  const w = getWorkout(workoutId);
  const info = w ? subOriginalInfo(w, entryKey, trainCycle()) : { muscle: null, liftId: null };
  if (!info.muscle) return `<div class="ex-search-list"><div class="ex-search-note">Type to search every exercise.</div></div>`;
  const same = allLifts().filter(l => l.muscle === info.muscle && l.id !== info.liftId).sort((a, b) => a.name.localeCompare(b.name));
  return `<div class="ex-search-list ex-sub-list"><div class="ex-search-note">SAME MUSCLE \u00b7 ${escapeHtml(info.muscle.toUpperCase())} \u00b7 or type to search ${assistCatOfToken(token) ? ASSIST_531[assistCatOfToken(token)].label : 'all'}</div>${same.map(l => exerciseSearchHitHtml(token, l)).join('')}</div>`;
}
function renderSubPicker(workout, entryKey, cycle) {
  const info = subOriginalInfo(workout, entryKey, cycle);
  const token = 'sub:' + workout.id + ':' + entryKey;
  return `<div class="tier-block ex-sub-picker">
    <div class="tier-body">
      <div class="row" style="margin-bottom:8px;">
        <span style="font-weight:700;">Sub out ${escapeHtml(info.name)}</span>
        <button class="btn btn-ghost btn-sm" onclick="closeSubPicker()">CANCEL</button>
      </div>
      <div class="phase-cal-note" style="margin-bottom:8px;">Just for this workout. ${escapeHtml(info.name)} holds where it is \u2014 no progress, no penalty \u2014 and comes back next time.</div>
      ${renderExerciseSearch(token, '', 'Search exercises\u2026').replace(`<div id="${exSearchId(token)}_r"></div>`, `<div id="${exSearchId(token)}_r">${subDefaultListHtml(token)}</div>`)}
    </div>
  </div>`;
}

// ---- Applying / undoing ----
function applyExerciseSub(token, liftId) {
  const { workoutId, entryKey } = subTokenParts(token);
  const w = getWorkout(workoutId);
  const lift = liftById(liftId);
  if (!w || !lift) return;
  const cycle = trainCycle();
  const log = getLog(cycle, workoutId);
  const entry = log.entries[entryKey];
  // A sub replaces an exercise you HAVEN'T done; logged work is never silently set aside.
  if (entry && countLoggedSets(entry) > 0) { showToast('Already logged \u2014 clear its sets first'); closeSubPicker(); return; }
  const info = subOriginalInfo(w, entryKey, cycle);
  if (entry) delete log.entries[entryKey];   // the blank rows the original's block created
  log.subs = log.subs || {};
  log.subs[entryKey] = {
    liftId: lift.id, name: lift.name, muscle: lift.muscle || null,
    resType: RP_RES_TYPES[lift.res] ? lift.res : 'weight',
    // A hold for a hold: a timed lift (L-sit) or one standing in for a timed exercise. The target is
    // the original's when it had one.
    hold: !!lift.hold || !!info.holdSec, holdSec: info.holdSec || 20,
    forName: info.name, target: info.sets,
    sets: Array.from({ length: info.sets }, () => ({ weight: '', reps: '', rir: '' })),
  };
  if (!log.date) log.date = NAV.trainView.date || todayStr();
  VIEW.subPick = null;
  saveState(); render();
}
function undoExerciseSub(workoutId, entryKey) {
  const log = getLog(trainCycle(), workoutId);
  const sub = exSubOf(log, entryKey);
  if (!sub) return;
  if (countLoggedSets(sub) > 0) { showToast('Clear its logged sets to undo the sub'); return; }
  delete log.subs[entryKey];
  if (!Object.keys(log.subs).length) delete log.subs;
  if (sub.block) log.noSwap = Object.assign({}, log.noSwap, { [entryKey]: true });   // or the RP block would put it straight back
  saveState(); render();
}

// ---- Logging into a sub ----
function updateSubSet(workoutId, entryKey, idx, field, value) {
  const log = getLog(trainCycle(), workoutId);
  const sub = exSubOf(log, entryKey);
  if (!sub) return;
  stampDeloadOnLog(log, workoutId);
  if (!sub.sets[idx]) sub.sets[idx] = { weight: '', reps: '', rir: '' };
  const s = sub.sets[idx];
  let justFilledReps = false;
  if (field === 'weight') {
    s.weight = value === '' ? '' : sub.resType === 'ring' ? Number(value) : sub.resType === 'weight' ? displayToLb(value) : value;
  } else if (field === 'reps') {
    const wasBlank = s.reps === '' || s.reps === undefined;
    s.reps = sanitizeReps(value);
    justFilledReps = wasBlank && s.reps !== '';
    // Like the ring NOTCH box elsewhere: a shown "last time" load is saved with the reps.
    if (justFilledReps && (s.weight === '' || s.weight === undefined)) {
      const last = subLastLoad(sub, log, idx);
      if (last !== '') s.weight = last;
    }
  } else {
    s.rir = value === '' ? '' : Number(value);
  }
  const w = sub.block ? getWorkout(workoutId) : null, ex = w && getRpExercise(w, entryKey);
  if (ex) stampVolX(w, ex, sub, log.date || todayStr());
  saveState();
  if (justFilledReps && restTimerSettings().autoStart && (!ex || supersetRoundComplete(w, log, entryKey, idx))) startRestTimer(ex ? rpRestSeconds(w, log, ex) : undefined);
  render();
}
function addSubSet(workoutId, entryKey) {
  const sub = exSubOf(getLog(trainCycle(), workoutId), entryKey);
  if (!sub) return;
  sub.sets.push({ weight: '', reps: '', rir: '' });
  saveState(); render();
}
function removeSubSet(workoutId, entryKey) {
  const sub = exSubOf(getLog(trainCycle(), workoutId), entryKey);
  if (!sub || sub.sets.length <= 1) return;
  sub.sets.pop();
  saveState(); render();
}
function subHoldTarget(sub) { return Math.max(1, Math.round(Number(sub && sub.holdSec) || 20)); }
function setSubHold(workoutId, entryKey, on) {
  const sub = exSubOf(getLog(trainCycle(), workoutId), entryKey);
  if (!sub || !!sub.hold === !!on) return;
  sub.hold = !!on;
  if (!sub.holdSec) sub.holdSec = 20;
  saveState(); render();
}
function setSubHoldSec(workoutId, entryKey, value) {
  const sub = exSubOf(getLog(trainCycle(), workoutId), entryKey);
  const n = Math.round(Number(value));
  if (!sub || !(n > 0)) { render(); return; }
  sub.holdSec = Math.min(600, n);
  saveState(); render();
}
function setSubResType(workoutId, entryKey, value) {
  const sub = exSubOf(getLog(trainCycle(), workoutId), entryKey);
  if (!sub || !RP_RES_TYPES[value] || sub.resType === value) return;
  sub.resType = value;
  sub.sets.forEach(s => { s.weight = ''; });   // a band name is not a notch is not a load
  saveState(); render();
}

// ---- "Last time" for the sub's lift ----
// The most recent OTHER session that logged this lift, as the sub or as a regular exercise, with
// the same resistance type -- so push-ups prefill from your last push-ups wherever you did them.
function subLastSession(sub, thisLog) {
  let best = null;
  Object.keys(STATE.logs).forEach(k => {
    const log = STATE.logs[k];
    if (!log || log === thisLog || !log.date || logIsDeload(log)) return;
    if (thisLog && thisLog.date && log.date > thisLog.date) return;
    const consider = (sets, resType) => {
      if (resType !== sub.resType) return;
      const done = (sets || []).filter(s => s.reps !== '' && s.reps !== undefined);
      if (done.length && (!best || log.date > best.date)) best = { date: log.date, sets: done };
    };
    Object.keys(log.subs || {}).forEach(ek => { const s = log.subs[ek]; if (s.liftId === sub.liftId) consider(s.sets, s.resType); });
    const w = getWorkout(k.slice(k.indexOf('_') + 1));
    if (!w) return;
    Object.keys(log.entries || {}).forEach(ek => {
      if (liftIdForLogEntry(w, ek) !== sub.liftId) return;
      const ex = (w.exercises || []).find(e => e.id === ek);
      const t3 = ek.indexOf('t3_') === 0 ? (w.t3 || [])[Number(ek.slice(3))] : null;
      consider(log.entries[ek].sets, (ex && ex.resType) || (t3 && t3.resType) || 'weight');
    });
  });
  return best;
}
function subLastLoad(sub, log, idx) {
  if (sub.resType === 'bodyweight') return '';
  if (sub.block && sub.lb) return sub.lb;   // the RP block's weight for today
  const last = subLastSession(sub, log);
  if (!last) return '';
  const pick = [last.sets[idx], last.sets[0]].find(x => x && x.weight !== '' && x.weight !== undefined && x.weight !== null);
  return pick ? pick.weight : '';
}
function subLastLine(sub, log) {
  const last = subLastSession(sub, log);
  if (!last) return `First time logging ${escapeHtml(sub.name)} \u2014 log what you do.`;
  const reps = last.sets.map(s => s.reps).join(', ');
  const w0 = last.sets[0].weight;
  const load = w0 === '' || w0 === undefined || w0 === null ? ''
    : sub.resType === 'weight' ? ` @ ${fmt(lbToDisplay(w0), 1)} ${weightUnitLabel()}`
    : sub.resType === 'ring' ? ` @ notch ${w0}` : ` @ ${escapeHtml(String(w0))}`;
  return `Last time (${escapeHtml(last.date)}): <span class="tv">${reps}</span> ${sub.hold ? 'sec' : 'reps'}${load}`;
}

// ---- The sub's block on the log screen ----
function renderSubBlock(workout, cycle, log, entryKey) {
  const sub = exSubOf(log, entryKey);
  const mColor = muscleColor(sub.muscle);
  const res = sub.resType;
  const logged = countLoggedSets(sub);
  const holdRunningIdx = (typeof HOLD_TIMER !== 'undefined' && HOLD_TIMER && HOLD_TIMER.sub && HOLD_TIMER.workoutId === workout.id && HOLD_TIMER.entryKey === entryKey) ? HOLD_TIMER.idx : -1;
  const sets = sub.sets.map((s, i) => {
    const raw = s.weight !== '' && s.weight !== undefined && s.weight !== null ? s.weight : '';
    const lastLoad = raw === '' ? subLastLoad(sub, log, i) : '';
    const onW = `updateSubSet('${workout.id}','${entryKey}',${i},'weight',this.value)`;
    const ghost = lastLoad !== '' ? 'style="opacity:.65;" title="Last time \u2014 saved when you log reps"' : '';
    const wInput = res === 'band' ? renderBandSelect(onW, raw)
      : res === 'ring' ? `<input type="number" inputmode="numeric" step="1" placeholder="notch" aria-label="Ring height (notch) for set ${i + 1}" value="${raw !== '' ? raw : lastLoad}" ${ghost} onchange="${onW}">`
      : res === 'bodyweight' ? `<input type="text" placeholder="+/- wt" value="${escapeHtml(String(raw))}" onchange="${onW}">`
      : `<input type="number" inputmode="decimal" step="0.5" placeholder="wt" value="${raw !== '' ? fmt(lbToDisplay(raw), 1) : (lastLoad !== '' ? fmt(lbToDisplay(lastLoad), 1) : '')}" ${ghost} onchange="${onW}">`;
    return `<div class="set-row-rp">
      <div class="setnum">${i + 1}</div>
      ${wInput}
      <input type="number" inputmode="numeric" min="0" step="1" placeholder="${sub.hold ? 'sec' : 'reps'}" aria-label="${sub.hold ? 'Seconds' : 'Reps'} for set ${i + 1}" value="${s.reps !== undefined ? s.reps : ''}"
        onchange="updateSubSet('${workout.id}','${entryKey}',${i},'reps',this.value)">
      ${sub.hold
        ? `<button class="btn btn-ghost btn-sm hold-btn${holdRunningIdx === i ? ' running' : ''}" aria-label="${holdRunningIdx === i ? 'Stop hold timer' : 'Start hold timer'} for set ${i + 1}"
            onclick="${holdRunningIdx === i ? 'stopHoldTimerEarly()' : `startHoldTimer('${workout.id}','${entryKey}',${i})`}">${holdRunningIdx === i ? '&#9632;' : '&#9654;'}</button>`
        : `<input type="number" inputmode="decimal" step="0.5" min="0" max="5" placeholder="RIR" value="${s.rir !== undefined && s.rir !== null ? s.rir : ''}"
        onchange="updateSubSet('${workout.id}','${entryKey}',${i},'rir',this.value)">`}
      <div></div>
    </div>`;
  }).join('');
  return `
    <div class="tier-block ex-sub-block${exBlockClass(workout.id, entryKey, sub, sub.target)}" ${mColor ? `style="border-left: 4px solid ${mColor};"` : ''}>
      <div class="tier-head done-keep" ${mColor ? `style="background:${hexToRgba(mColor, 0.14)};"` : ''}>
        ${exBlockHead(workout.id, entryKey, `
        <div>
          <div class="tname">${escapeHtml(sub.name)} <span class="ex-sub-tag">${sub.block ? 'SWAP' : 'SUB'}</span></div>
          <div class="tmove">for ${escapeHtml(sub.forName)}${sub.muscle ? ` <span style="background:${mColor}; color:#1a1a1a; padding:1px 7px; border-radius:10px; font-size:10px; font-weight:700; margin-left:4px;">${escapeHtml(sub.muscle)}</span>` : ''}</div>
        </div>`, sub, sub.target, { sub: true })}
      </div>
      ${exBlockCollapsed(workout.id, entryKey) ? '' : `
      <div class="tier-body">
        ${sub.block ? rpSubLine(workout, cycle, log, entryKey) : ''}<div class="target-line">${subLastLine(sub, log)}</div>
        <label class="field ex-sub-res"><span class="lbl">Resistance</span>
          <select onchange="setSubResType('${workout.id}','${entryKey}',this.value)">
            ${Object.keys(RP_RES_TYPES).map(k => `<option value="${k}" ${k === res ? 'selected' : ''}>${RP_RES_TYPES[k]}</option>`).join('')}
          </select></label>
        <div class="ex-sub-hold-row">
          <label class="field"><span class="lbl">Sets of</span>
            <select onchange="setSubHold('${workout.id}','${entryKey}',this.value === 'hold')">
              <option value="reps" ${sub.hold ? '' : 'selected'}>Reps</option>
              <option value="hold" ${sub.hold ? 'selected' : ''}>Timed hold</option>
            </select></label>
          ${sub.hold ? `<label class="field"><span class="lbl">Hold target (sec)</span>
            <input type="number" inputmode="numeric" min="1" step="1" value="${subHoldTarget(sub)}" onchange="setSubHoldSec('${workout.id}','${entryKey}',this.value)"></label>` : ''}
        </div>
        ${sub.hold ? `<div class="target-line" style="color:var(--text-faint);">&#9654; runs a 3-2-1, then counts down ${subHoldTarget(sub)}s and logs it</div>` : ''}
        <div class="set-row-rp" style="margin-bottom:8px; opacity:.6;">
          <div></div><div style="font-size:10px;color:var(--text-faint); font-weight:700;">${res === 'band' ? 'BAND' : res === 'ring' ? 'NOTCH' : 'WEIGHT'}</div><div style="font-size:10px;color:var(--text-faint); font-weight:700;">${sub.hold ? 'SEC' : 'REPS'}</div><div style="font-size:10px;color:var(--text-faint); font-weight:700;">${sub.hold ? 'TIMER' : 'RIR'}</div><div></div>
        </div>
        ${sets}
        <div style="display:flex; gap:8px; flex-wrap:wrap; margin:8px 0 0;">
          <button class="btn btn-ghost btn-sm" onclick="addSubSet('${workout.id}','${entryKey}')">+ ADD SET</button>
          ${sub.sets.length > 1 ? `<button class="btn btn-ghost btn-sm" style="color:var(--bad)" onclick="removeSubSet('${workout.id}','${entryKey}')">&minus; REMOVE LAST SET</button>` : ''}
          ${logged ? '' : `<button class="btn btn-ghost btn-sm" onclick="undoExerciseSub('${workout.id}','${entryKey}')">${sub.block ? 'USE THE USUAL ONE TODAY' : 'UNDO SUB'}</button>`}
        </div>
        <div style="font-size:11px; color:var(--text-faint); margin-top:6px;">${sub.block ? `Swapped for this block. ${escapeHtml(sub.forName)} is back when it ends.` : `${escapeHtml(sub.forName)} holds this session \u2014 back next time, picking up where it left off.`}</div>
      </div>`}
    </div>`;
}

// The one hook each block renderer calls first: the picker if it's open for this exercise, the sub
// if there is one, else null (render the original as usual).
function exSubIntercept(workout, cycle, log, entryKey) {
  rpPlaceSwap(workout, cycle, log, entryKey);
  if (VIEW.subPick === subPickId(workout.id, entryKey)) return renderSubPicker(workout, entryKey, cycle);
  if (exSubOf(log, entryKey)) return renderSubBlock(workout, cycle, log, entryKey);
  return null;
}
// The SUB button in an original block's header -- only while nothing's logged in it.
function exSubButton(workoutId, entryKey, entry) {
  if (countLoggedSets(entry) > 0) return '';
  return `<button class="btn btn-ghost btn-sm ex-sub-btn" onclick="event.stopPropagation(); openSubPicker('${workoutId}','${entryKey}')"
    aria-label="Sub out this exercise for this workout">SUB</button>`;
}
