// test_gzcl_programs.js — GZCLP, The Rippler, Jacked & Tan 2.0 and UHF (src/app-gzcl.js, src/app-gzcl-programs.js):
// what each makes, its weights and sets by week, GZCLP's own 5x3 / 6x2 / 10x1 progression, and that 5/3/1 and P-Zero
// stay out of it.
const { chromium } = require('playwright');
const { settle, installPhaseShim, pinClock } = require('./helpers');
const path = require('path');
const eq = (got, want, why) => { if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${why}:\nexpected ${JSON.stringify(want)}\n     got ${JSON.stringify(got)}`); };
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 390, height: 1600 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  await page.route('**/*', r => r.request().url().startsWith('file://') ? r.continue() : r.abort());
  await installPhaseShim(page);
  await pinClock(page);   // Monday 2026-06-15
  await page.goto('file://' + path.resolve(__dirname, '..', 'index.html'));
  await settle(page);
  const shot = async n => { if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + n + '.png', fullPage: true }); };
  const click = async n => { await page.getByRole('button', { name: n, exact: true }).first().click(); await settle(page); };
  const make = async key => {
    await page.evaluate(() => openWorkoutProgram(null)); await settle(page);
    await click('+ NEW'); await click('GZCL');
    await page.locator('.run-form select').selectOption(key); await settle(page);
    await shot('form-' + key);
    await click('CREATE');
    return page.evaluate(() => {
      const p = window.P = STATE.workoutPrograms[STATE.workoutPrograms.length - 1];
      window.WS = wpWorkouts(p);
      // the sets for workout i, lift j, in a given week: "reps@weight", m = all-out, rm = rep max
      window.at = (i, j, week) => {
        const w = WS[i], ex = w.exercises[j], keep = gzWeek; window.gzWeek = () => week;
        const t = gzToday(w, ex, 1, {}); window.gzWeek = keep;
        return t ? t.rows.map(r => (r.k === 'rm' ? 'rm' : r.k === 'm' ? 'm' : '') + r.reps + (r.pct && t.max ? '@' + round531(t.max * (r.pct + (ex.gz.off || 0)) / 100) : r.ofRm ? '%' + r.ofRm : '')).join(' ') : null;
      };
      return [p.name, p.weeks, p.days.map((d, i) => d.length ? i + ':' + getWorkout(d[0].refId).name : '').filter(Boolean), WS.map(w => w.exercises.map(e => e.gz.tier + ' ' + (e.name || '-')).join(', '))];
    });
  };
  // 4,1: every library lift the programs name exists.
  eq(await page.evaluate(() => Object.values(PROGRAMS_GZ).flatMap(T => T.days.flatMap(d => d[2].flatMap(l => [l[2], (l[3] || {}).of].filter(Boolean)))).filter(id => !liftById(id))), [], 'every lift is in the library');
  eq(await page.evaluate(() => Object.values(GZ).filter(P => P.weeks).flatMap(P => Object.values(P.s).map(s => s.length - P.weeks)).filter(Boolean)), [], 'every scheme covers every week');

  // ---- Jacked & Tan 2.0 ----
  const jt = await make('jt');
  eq(jt.slice(0, 3), ['Jacked & Tan 2.0', 12, ['0:Jacked & Tan 2.0: Squat', '1:Jacked & Tan 2.0: Bench', '3:Jacked & Tan 2.0: Deadlift', '4:Jacked & Tan 2.0: Overhead Press']], 'J&T shape');
  eq(jt[3][0], 'T1 Barbell Back Squat, T2A Deficit Deadlift, T2B Chest-Supported Dumbbell Row, T3 -, T3 -, T3 -', 'T2 filled in, T3 empty');
  const field = page.getByLabel('Best set of Barbell Back Squat, weight');
  eq(await page.locator('.tm-531').count(), 6, 'asks once per lift: squat, deadlift, bench, front squat, press, incline');
  await shot('jt-card');
  await field.fill('300'); await field.press('Tab'); await settle(page);   // 300 x 2
  eq(await page.evaluate(() => [Math.round(gzRepMax('bb-back-squat', 2, todayStr())), gzMaxOn('bb-back-squat', todayStr()).reps, Object.keys(STATE.tm531).length]), [300, 2, 0], 'a 2-rep set is the 2-rep max; 5/3/1 untouched');
  eq(await page.evaluate(() => [1, 5, 6, 7, 10, 12].map(k => at(0, 0, k))), ['rm10 6@210 6@210 m6@210', 'rm2 2@255 2@255 2@255 m2@255', 'rm1', 'rm6 3%85 3%85 3%85 3%85 m3%85', 'rm5 2%90 2%90 m2%90', 'rm1'], 'J&T T1 by week');
  eq(await page.evaluate(() => [at(0, 1, 6), at(0, 2, 7), at(0, 2, 11), at(0, 3, 7), at(0, 3, 11)]), [null, 'rm12 m0%100 m0%100 m0%100', null, null, 'rm12 m0%100 m0%100 m0%100'], 'J&T rests');
  // The log: find a 10-rep max, then the drop sets are there at 70%; same-weight sets follow the rep max.
  await page.evaluate(() => { assignLiftRef({ kind: 'exercise', workoutId: WS[0].id, id: WS[0].exercises[3].id }, 'bb-curl'); NAV.fitnessSubtab = 'workouts'; openWorkoutLog(WS[0].id); }); await settle(page);
  await shot('jt-log');
  eq(await page.locator('.tier-block').count(), 4, 'empty T3 slots stay out of the log');
  const set = async (n, i, kg, reps) => { const wt = page.getByLabel(`Weight, ${n}, set ${i}`, { exact: true }), rp = page.getByLabel(`Reps, ${n}, set ${i}`, { exact: true }); if (kg !== null) { await wt.fill(String(kg)); await wt.press('Tab'); await settle(page); } await rp.fill(String(reps)); await rp.press('Tab'); await settle(page); };
  const row = n => page.getByLabel(`Weight, ${n}`, { exact: true }).inputValue();
  eq([await row('Barbell Back Squat, set 1'), await row('Barbell Back Squat, set 2')], ['', '210'], 'the rep max is yours to find, the rest is set');
  await set('Chest-Supported Dumbbell Row', 1, 60, 15);
  eq(await row('Chest-Supported Dumbbell Row, set 3'), '60', 'max-rep sets use the same weight');
  await set('Barbell Back Squat', 1, 205, 10);
  await page.getByRole('button', { name: 'Log Barbell Back Squat, set 2 as written' }).click(); await settle(page);
  eq(await page.evaluate(() => { const l = STATE.logs[logKey(1, WS[0].id)].entries[WS[0].exercises[0].id].sets; return [l[0].weight, l[0].max, l[1].weight, l[1].reps, l[1].max]; }), [205, true, 210, 6, undefined].map(x => x === undefined ? null : x), 'logged with its weight');
  eq(await page.evaluate(() => rpWorkoutCompletion(1, WS[0])), 'partial', 'partly done');
  // Seven sessions in: week 7's drops come off today's rep max. Week 6's single becomes the new max.
  await page.evaluate(() => { backToGrid(); const w = WS[0]; for (let c = 1; c <= 5; c++) { const l = getRpLog(c, w.id); l.date = shiftDate('2026-05-04', c * 7 - 7); l.entries = { [w.exercises[0].id]: { sets: [{ weight: 200, reps: 5 }] } }; } saveState(); openWorkoutLog(w.id, '2026-06-15'); }); await settle(page);
  eq(await page.locator('.sets-531').first().innerText(), 'WEEK 6 OF 12 no second-tier lifts this week', 'week 6');
  await set('Barbell Back Squat', 1, 330, 1);
  await click('USE IT');
  eq(await page.evaluate(() => [Math.round(gzRepMax('bb-back-squat', 1, '2026-06-15')), gzRepMax('bb-back-squat', 1, '2026-06-16')]), [320, 330], 'new max from tomorrow, today unchanged');
  await page.evaluate(() => { backToGrid(); openWorkoutLog(WS[0].id, '2026-06-22'); }); await settle(page);
  await set('Barbell Back Squat', 1, 260, 6);
  eq(await row('Barbell Back Squat, set 2'), '220', '85% of 260, to the nearest 2.5');
  // Deload: no rep max, and it doesn't count.
  await page.evaluate(() => { backToGrid(); delete STATE.logs[logKey(7, WS[0].id)]; openWorkoutLog(WS[0].id, '2026-06-22'); setWorkoutDeload(trainCycle(), WS[0].id, true); render(); }); await settle(page);
  eq(await page.evaluate(() => gzToday(WS[0], WS[0].exercises[0], 7, STATE.logs[logKey(7, WS[0].id)]).rows.every(r => r.k === 's')), true, 'nothing all-out on a deload');
  await page.evaluate(() => { const l = STATE.logs[logKey(7, WS[0].id)]; l.entries[WS[0].exercises[0].id].sets[0] = { weight: 100, reps: 3 }; l.deload = true; });
  eq(await page.evaluate(() => gzWeek(WS[0], 8)), 7, 'a deload does not move the week');
  // Swapping a T2 drops its borrowed max; the editor shows its weeks.
  eq(await page.evaluate(() => { const ex = WS[0].exercises[1]; const a = gzMaxLift(ex); assignLiftRef({ kind: 'exercise', workoutId: WS[0].id, id: ex.id }, 'bb-romanian-deadlift'); return [a, gzMaxLift(ex)]; }), ['bb-deadlift', 'bb-romanian-deadlift'], 'swapped lift uses its own max');
  await page.evaluate(() => { backToGrid(); editWorkout(WS[0].id); }); await settle(page);
  await page.locator('.gz-weeks summary').first().click();
  await shot('jt-editor');
  eq(await page.locator('.gz-weeks').first().locator('div').nth(6).innerText().then(t => t.replace(/\s+/g, ' ')), '7 6-rep max, then 5 × 3+ at 85% of it', 'every week listed');

  // ---- The Rippler ----
  const rip = await make('rip');
  eq([rip[0], rip[1], rip[3]], ['The Rippler', 12, ['T1 Barbell Bench Press, T2 Incline Barbell Bench Press, T3 -, T3 -', 'T1 Barbell Back Squat, T2 Stiff-Leg Barbell Deadlift, T3 -, T3 -', 'T1 Barbell Overhead Press, T2 Close-Grip Barbell Bench Press, T3 -, T3 -', 'T1 Barbell Deadlift, T2 Barbell Front Squat, T3 -, T3 -']], 'Rippler');
  eq(await page.evaluate(() => { setGzMax('bb-bench', '2026-01-01', 200, 2); setGzMax('bb-incline-bench', '2026-01-01', 200, 5); return [[1, 2, 8, 10, 12].map(k => at(0, 0, k)), [1, 10, 11].map(k => at(0, 1, k)), [1, 10, 11].map(k => (at(0, 2, k) || '').split(' ').filter(Boolean).length)]; }),
    [['5@170 5@170 5@170', '3@180 3@180 3@180 m3@180', '1@195 1@195 1@195 1@195 1@195 1@195 1@195 1@195 m1@195', '1@200', 'rm1'], ['6@160 6@160 6@160 6@160 6@160', '3@200 3@200 3@200 m3@200', null], [5, 2, 0]], 'Rippler weeks');
  eq(await page.evaluate(() => { const w = WS[0], ex = w.exercises[2]; assignLiftRef({ kind: 'exercise', workoutId: w.id, id: ex.id }, 'bb-curl');
    for (let c = 1; c <= 3; c++) { const l = getRpLog(c, w.id); l.date = shiftDate('2026-05-04', c * 7); l.entries = { [ex.id]: { sets: [13, 12, 12, 12, 12].map(reps => ({ weight: 50, reps })) } }; }
    return [gzRipT3(w, ex, 3).lb, gzRipT3(w, ex, 4).lb]; }), [50, 57.5], '61 reps in week 3: up 7.5');

  // ---- UHF ----
  const u9 = await make('uhf9');
  eq([u9[1], u9[2].map(x => x[0]).join(''), u9[3][2], u9[3][3]], [9, '01245', 'T1 Deficit Deadlift, T1 Barbell Deadlift, T2 Legs-Up Bench Press, T3 -, T3 -, T3 -', 'T1 Sling Shot Bench Press, T2 Paused Deadlift, T2 Barbell Deadlift, T3 -, T3 -, T3 -'], 'UHF 9');
  eq(await page.evaluate(() => { setGzMax('bb-deadlift', '2026-01-01', 400, 2); setGzMax('bb-back-squat', '2026-01-01', 300, 2); STATE.gzMax['bb-back-squat'].length = 1;
    return [at(2, 0, 1), at(2, 0, 7), at(2, 1, 6), at(2, 1, 7), at(3, 0, 1), at(0, 0, 4), at(1, 1, 3), at(0, 1, 9), at(4, 0, 1)]; }),
    ['4@300 4@300 m4@300', null, null, '3@360 3@360 m3@360', '4@180 4@180 m4@180', '3@262.5 2@270 1@277.5 1@277.5 1@277.5 1@277.5 m1@277.5', Array(10).fill('1@240').join(' '), null, '4@210 4@210 m4@210'], 'UHF 9 weeks, offsets and the switch to regular deadlifts');
  eq(await page.evaluate(() => [1, 3, 4, 6, 7, 8, 9].map(k => WS[1].exercises.filter((e, j) => e.gz.s === 'psq' && at(1, j, k)).map(e => e.liftId).join())), ['bb-pause-squat', 'bb-pause-squat', 'bb-back-squat', 'bb-back-squat', 'bb-pause-squat', 'bb-pause-squat', ''], 'pause squats, then regular, then pause squats');
  await page.evaluate(() => { NAV.fitnessSubtab = 'workouts'; openWorkoutLog(WS[2].id); }); await settle(page);
  eq(await page.locator('.tier-block .tname').allInnerTexts(), ['Deficit Deadlift', 'Legs-Up Bench Press'], 'only this week’s deadlift shows');
  await shot('uhf-log'); await page.evaluate(() => backToGrid());
  const u5 = await make('uhf5');
  eq([u5[1], u5[3][4], await page.evaluate(() => [at(2, 0, 3), at(2, 0, 5), at(2, 1, 5)])], [5, 'T1 Barbell Front Squat, T2 Close-Grip Barbell Bench Press, T3 -, T3 -, T3 -', ['2@340 2@340 2@340 2@340 m2@340', null, '3@360 2@380 m1@400']], 'UHF 5');

  // ---- GZCLP ----
  const lp = await make('lp');
  eq([lp[1], lp[2].map(x => x.split(': ')[0].split(':')[0] + lp[0] && x.replace('GZCLP: ', '')), lp[3][0]], [null, ['0:A1', '2:B1', '4:A2', '7:B2', '9:A1', '11:B1', '14:A2', '16:B2', '18:A1', '21:B1', '23:A2', '25:B2'], 'T1 Barbell Back Squat, T2 Barbell Bench Press, T3 Lat Pulldown'], 'GZCLP rotates');
  const next = (j, hist) => page.evaluate(([j, hist]) => { const w = WS[0], ex = w.exercises[j]; Object.keys(STATE.logs).filter(k => k.endsWith('_' + w.id)).forEach(k => delete STATE.logs[k]);
    hist.forEach(([lb, reps], i) => { const l = getRpLog(i + 1, w.id); l.date = shiftDate('2026-04-01', i * 7); l.entries = { [ex.id]: { sets: reps.map(r => ({ weight: lb, reps: r })) } }; });
    const c = hist.length + 1, s = gzclpNext(w, ex, c), t = gzToday(w, ex, c, {}); return [s.lb, t.rows.length + 'x' + t.rows[0].reps + (t.rows[t.rows.length - 1].k === 's' ? '' : '+')]; }, [j, hist]);
  const f = (n, r, l) => Array(n - 1).fill(r).concat(l === undefined ? r : l);
  eq(await next(0, []), [null, '5x3+'], 'T1 starts at 5 x 3+');
  eq(await next(0, [[200, f(5, 3, 6)]]), [210, '5x3+'], 'lower body +10');
  eq(await next(0, [[200, f(5, 3, 2)]]), [200, '6x2+'], 'missed: 6 x 2+ at the same weight');
  eq(await next(0, [[200, f(5, 3, 2)], [200, f(6, 2, 1)]]), [200, '10x1+'], 'missed again: 10 x 1+, where P-Zero keeps 4 sets');
  eq(await next(0, [[200, f(5, 3, 2)], [200, f(6, 2, 1)], [200, f(9, 1)]]), [200, '10x1+'], 'an unfinished day is repeated, not failed');
  eq(await next(0, [[200, f(5, 3, 2)], [200, f(6, 2, 1)], [200, f(10, 1, 0)]]), [200, '1x5+'], 'missed the last: test a 5-rep max');
  eq(await next(0, [[200, f(5, 3, 2)], [200, f(6, 2, 1)], [200, f(10, 1, 0)], [180, [5]]]), [152.5, '5x3+'], 'and restart at 85% of it');
  eq([await next(1, [[100, f(3, 10)]]), await next(1, [[100, f(3, 10, 8)]]), await next(1, [[100, f(3, 10)], [105, f(3, 10, 8)], [105, f(3, 8, 6)], [105, f(3, 6, 4)]])], [[105, '3x10'], [100, '3x8'], [115, '3x10']], 'T2: 10s, 8s, 6s, then a bit heavier than it began');
  eq([await next(2, [[60, [15, 15, 24]]]), await next(2, [[60, [15, 15, 25]]])], [[60, '3x15+'], [65, '3x15+']], 'T3 goes up at 25');
  await page.evaluate(() => { NAV.fitnessSubtab = 'workouts'; const w = WS[0]; const l = getRpLog(1, w.id); l.date = '2026-06-10'; l.entries = { [w.exercises[0].id]: { sets: [3, 3, 3, 3, 2].map(r => ({ weight: 200, reps: r })) } }; openWorkoutLog(w.id); }); await settle(page);
  await shot('lp-log');
  await page.evaluate(() => backToGrid()); await settle(page);
  eq(await page.evaluate(() => [TIER_SCHEMES.t1.stages.map(s => s.sets), WS.some(is531Workout), wpMain531(P) || null]), [[4, 4, 4], false, null], 'P-Zero unchanged, and nothing here is 5/3/1');
  // Runs, output, reload.
  eq(await page.evaluate(() => { openRunForm(P.id); const d = VIEW.runForm.deload; startRun(); return [d, startingSets(WS[0]).map(s => s.muscle + s.sets)]; }), [false, ['Quads5', 'Chest3', 'Back3']], 'no scheduled deload; starting output');
  const kept = await page.evaluate(() => JSON.stringify(STATE.gzMax)); await page.evaluate(() => saveState());
  await page.reload(); await settle(page);
  eq(await page.evaluate(() => JSON.stringify(STATE.gzMax)), kept, 'maxes survive a reload');
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('ALL PASSED');
  await browser.close();
})().catch(e => { console.error(e.message); process.exit(1); });
