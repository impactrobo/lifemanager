// app-test-charts.js -- Progress -> TESTS: what your retests show over time.
//
//   RELATIVE STRENGTH  max-rep tests (pull-ups, dips, push-ups, T1 AMRAP) per retest, with your
//                      bodyweight (7-day trend) on that date on a second axis -- reps that hold or rise
//                      while bodyweight falls are getting relatively stronger.
//   EVERY TEST         one small line per test across retests (a single result shows as a number).
//   SKILL MAP          every ladder you're on: its steps, the ones behind you filled, the current one lit.
// Charts are Chart.js, drawn after render by drawTestCharts() (attachBodyHandlers calls it).

const RELATIVE_STRENGTH_TESTS = ['rt-pullups', 'rt-dips', 'rt-pushups', 'rt-t1amrap'];
let testChartInstances = {};

// Every test that has a result, including removed tests and ladders you've left.
function testsWithResults() {
  const rows = retestRows();
  const byId = new Map(rows.map(r => [r.id, r]));
  const ids = [...new Set((STATE.retestResults || []).map(r => r.testId))];
  return ids.map(id => {
    if (byId.has(id)) return byId.get(id);
    const lad = id.startsWith('ladder:') ? ladderById(id.slice(7)) : null;
    const def = DEFAULT_RETEST_TESTS.find(t => t.id === id);
    return { id, group: lad ? 'Skills' : def ? def.group : 'Custom', name: lad ? lad.name : def ? def.name : 'Removed test', kind: def ? def.kind : 'reps', lower: !!(def && def.lower) };
  });
}
function testChartId(id) { return 'tc_' + id.replace(/[^a-zA-Z0-9]/g, '_'); }

function renderTestsTab() {
  const tests = testsWithResults();
  const rel = RELATIVE_STRENGTH_TESTS.filter(id => retestResults(id).length);
  const groups = ['Max reps', 'Skills', 'Power & grip', 'Mobility', 'Custom'];
  const card = (r) => {
    const res = retestResults(r.id);
    const last = res[res.length - 1], first = res[0];
    const unit = retestUnit(r.kind);
    return `<div class="panel tc-card">
      <div class="row"><span class="tc-name">${escapeHtml(r.name)}</span>
        <span class="tc-last mono">${retestToDisplay(r.kind, last.value)} ${unit}</span></div>
      <div class="tc-sub">${res.length} retest${res.length === 1 ? '' : 's'}${res.length > 1 ? ` · ${retestToDisplay(r.kind, first.value)} → ${retestToDisplay(r.kind, last.value)} ${retestDelta(r, last, first)}` : ` · ${fmtGoalDate(last.date)}`}${r.lower ? ' · lower is better' : ''}</div>
      ${res.length > 1 ? `<div class="tc-canvas"><canvas id="${testChartId(r.id)}" height="110"></canvas></div>` : ''}
    </div>`;
  };
  return `
    ${renderRepTestsPanel()}
    <div class="subtle-label" style="margin-bottom:6px;">RELATIVE STRENGTH</div>
    ${rel.length
      ? `<div class="panel"><canvas id="tc_relative" height="200"></canvas>
          <div class="tc-sub" style="margin-top:6px;">Max reps at each retest (left) against bodyweight that day (right, dashed).</div></div>`
      : `<div class="empty-state" style="padding:16px;">Log max reps in a Retest block and they'll chart here against your bodyweight.</div>`}
    <div class="divider"></div>
    <div class="subtle-label" style="margin-bottom:6px;">EVERY TEST</div>
    ${tests.length
      ? groups.concat([...new Set(tests.map(t => t.group))].filter(g => !groups.includes(g))).map(g => {
          const ts = tests.filter(t => (t.group || 'Custom') === g);
          return ts.length ? `<div class="rt-group">${escapeHtml(g.toUpperCase())}</div>${ts.map(card).join('')}` : '';
        }).join('')
      : `<div class="empty-state" style="padding:16px;">No retest results yet. Add a Retest block in Phases; its tests fill this in.</div>`}
    <div class="divider"></div>
    <div class="subtle-label" style="margin-bottom:6px;">SKILL MAP</div>
    ${renderSkillMap()}`;
}

function renderSkillMap() {
  const ladders = retestLadders();
  if (!ladders.length) return `<div class="empty-state" style="padding:16px;">Start a skill ladder from the Builder and it appears here.</div>`;
  return ladders.map(l => {
    const cur = currentLadderStep(l.id);
    const ci = cur ? ladderStepIndex(l, cur) : 0;
    return `<div class="panel sk-card">
      <div class="row"><span class="tc-name">${escapeHtml(l.name)}</span><span class="tc-sub">step ${ci + 1} / ${l.steps.length}</span></div>
      <div class="sk-steps">${l.steps.map((s, i) => `<span class="sk-step${i < ci ? ' sk-done' : i === ci ? ' sk-cur' : ''}" title="${escapeHtml(s.name)} (${escapeHtml(s.level || '')})"></span>`).join('')}</div>
      <div class="sk-now">${cur ? `<b>${escapeHtml(cur.name)}</b> <span class="tc-sub">${escapeHtml(cur.level || '')}</span>` : ''}</div>
      ${l.steps[ci + 1] ? `<div class="tc-sub">next: ${escapeHtml(l.steps[ci + 1].name)}</div>` : '<div class="tc-sub">top of the ladder</div>'}
    </div>`;
  }).join('');
}

// The data behind the charts, as plain values (testable without Chart.js).
function testChartSeries(r) {
  const res = retestResults(r.id);
  if (res.length < 2) return null;
  return { labels: res.map(x => x.date.slice(5)), values: res.map(x => Number(retestToDisplay(r.kind, x.value))), reverse: !!r.lower };
}
function relativeStrengthData() {
  const ids = RELATIVE_STRENGTH_TESTS.filter(id => retestResults(id).length);
  const dates = [...new Set(ids.flatMap(id => retestResults(id).map(x => x.date)))].sort();
  const name = (id) => (retestTests().find(t => t.id === id) || DEFAULT_RETEST_TESTS.find(t => t.id === id) || { name: id }).name;
  return {
    dates,
    series: ids.map(id => ({ id, name: name(id), values: dates.map(d => { const x = retestResults(id).find(r => r.date === d); return x ? Number(x.value) : null; }) })),
    bodyweight: dates.map(d => { const t = trendWeightOn(d); return t ? Number(fmt(lbToDisplay(t.weightLb), 1)) : null; }),
  };
}

function drawTestCharts() {
  Object.keys(testChartInstances).forEach(id => { testChartInstances[id].destroy(); delete testChartInstances[id]; });
  if (typeof Chart === 'undefined') return;
  const st = getComputedStyle(document.documentElement);
  const c = (v) => st.getPropertyValue(v).trim();
  const axis = { ticks: { color: c('--text-faint'), font: { size: 10 } }, grid: { color: c('--border-soft') || c('--border') } };
  const palette = [c('--accent'), c('--good') || '#4caf50', c('--warn') || '#ff9800', c('--text-dim')];

  testsWithResults().forEach(r => {
    const el = document.getElementById(testChartId(r.id));
    const ser = testChartSeries(r);
    if (!el || !ser) return;
    testChartInstances[r.id] = new Chart(el.getContext('2d'), {
      type: 'line',
      data: { labels: ser.labels, datasets: [{ data: ser.values, borderColor: c('--accent'), backgroundColor: 'transparent', tension: 0.2, pointRadius: 3 }] },
      options: { responsive: true, plugins: { legend: { display: false } }, scales: { x: axis, y: Object.assign({ reverse: !!r.lower }, axis) } },
    });
  });

  const rel = document.getElementById('tc_relative');
  if (rel) {
    const { dates, series, bodyweight } = relativeStrengthData();
    /** @type {any[]} */
    const sets = series.map((x, i) => ({ label: x.name, yAxisID: 'y', data: x.values,
      borderColor: palette[i % palette.length], backgroundColor: 'transparent', tension: 0.2, pointRadius: 3, spanGaps: true }));
    if (bodyweight.some(v => v != null)) sets.push({ label: 'Bodyweight (' + weightUnitLabel() + ')', yAxisID: 'y2', data: bodyweight, borderColor: c('--text-faint'), borderDash: [4, 4], backgroundColor: 'transparent', pointRadius: 2, spanGaps: true });
    testChartInstances.__rel = new Chart(rel.getContext('2d'), {
      type: 'line',
      data: { labels: dates.map(d => d.slice(5)), datasets: sets },
      options: {
        responsive: true,
        plugins: { legend: { display: true, labels: { color: c('--text-dim'), boxWidth: 10, font: { size: 10 } } } },
        scales: { x: axis, y: Object.assign({ beginAtZero: true, title: { display: true, text: 'reps', color: c('--text-faint') } }, axis),
          y2: Object.assign({ position: 'right' }, axis, { grid: { drawOnChartArea: false } }) },
      },
    });
  }
}
