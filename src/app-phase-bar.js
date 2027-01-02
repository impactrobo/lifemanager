// app-phase-bar.js -- the Phase builder's block bar.
//
// One bar the length of the Phase: TRAINING blocks on the top half (orange), NUTRITION blocks on the
// bottom half (green), each segment as wide as its weeks and shaded by type. It answers one question
// while you build -- "how far do my blocks go?" -- so it shows the gap still to plan (dashed) and any
// overrun past the Phase's end (red), with week ticks under it. Not tappable, no today marker.
//
// An open-ended Phase has no end to measure against: the bar spans the longer track plus 4 weeks,
// and an open-ended block fades out to the right.

const PHASE_BAR_OPEN_PAD_WEEKS = 4;

function phaseBarSpanDays(p) {
  const fixed = Number(p.weeks) > 0 ? Number(p.weeks) * 7 : null;
  const trackDays = (key) => programTrackTimeline(p, key).reduce((n, e) => n + (e.weeks || 0) * 7, Math.max(0, Number(p[key] && p[key].offsetDays) || 0));
  const runDays = phaseRuns(p).filter(x => x.end !== WP_NO_END).map(x => daysBetween(p.startDate, x.end) + 1);
  const used = Math.max(trackDays('training'), trackDays('nutrition'), ...runDays);
  if (fixed) return { span: Math.max(fixed, used), phaseDays: fixed };
  return { span: Math.max(7, used) + PHASE_BAR_OPEN_PAD_WEEKS * 7, phaseDays: null };
}

function renderPhaseBarRow(p, key, span, phaseDays, highlightId) {
  const tl = programTrackTimeline(p, key);
  const pct = (days) => Math.max(0, Math.min(100, days / span * 100));
  const segs = tl.map(e => {
    const start = daysBetween(p.startDate, e.startDate);
    const len = e.perpetual ? Math.max(0, span - start) : e.weeks * 7;
    const over = phaseDays != null && start + len > phaseDays;
    const label = e.block.label || (key === 'nutrition' ? nutritionKindLabel(e.block) : trainingKindLabel(e.block));
    return `<div class="pbar-seg pbar-${key === 'nutrition' ? 'n' : 't'}-${e.block.kind || 'open'}${e.perpetual ? ' pbar-open' : ''}${e.block.id === highlightId ? ' pbar-hl' : ''}"
      style="left:${pct(start)}%; width:${pct(len)}%;" title="${escapeHtml(label)} · ${e.perpetual ? 'open-ended' : e.weeks + ' wk'}${over ? ' · past the Phase end' : ''}">
      <span>${escapeHtml(label)}</span></div>`;
  }).join('');
  // What's left to plan in a fixed Phase.
  const usedDays = tl.reduce((n, e) => n + (e.perpetual ? Infinity : e.weeks * 7), Math.max(0, Number(p[key] && p[key].offsetDays) || 0));
  const gap = phaseDays != null && usedDays < phaseDays
    ? `<div class="pbar-gap" style="left:${pct(usedDays)}%; width:${pct(phaseDays - usedDays)}%;"></div>` : '';
  return `<div class="pbar-row pbar-row-${key}">${gap}${segs}</div>`;
}

function renderPhaseBar(p, opts) {
  if (!p || !p.startDate) return '';
  const o = opts || {};
  const { span, phaseDays } = phaseBarSpanDays(p);
  const weeks = Math.ceil(span / 7);
  const every = weeks <= 12 ? 2 : weeks <= 26 ? 4 : 8;
  const ticks = [];
  for (let w = 0; w <= weeks; w += every) ticks.push(`<span style="left:${Math.min(100, w * 7 / span * 100)}%;">${w}</span>`);
  const runs = renderPhaseBarRuns(p, span);
  const overrun = phaseDays != null && span > phaseDays;
  return `<div class="pbar${o.compact ? ' pbar-compact' : ''}" aria-label="Blocks across the Phase">
    ${o.compact ? '' : `<div class="pbar-legend">${runs ? '<span class="pbar-key pbar-key-p"></span>PROGRAMS' : ''} <span class="pbar-key pbar-key-t"></span>TRAINING <span class="pbar-key pbar-key-n"></span>NUTRITION
      <span class="pbar-legend-r">${phaseDays != null ? `${Number(p.weeks)} wk Phase` : 'open-ended Phase'}</span></div>`}
    <div class="pbar-track">
      ${o.compact ? '' : runs}
      ${runs && !p.training.blocks.length ? '' : renderPhaseBarRow(p, 'training', span, phaseDays, o.highlight)}
      ${renderPhaseBarRow(p, 'nutrition', span, phaseDays, o.highlight)}
      ${phaseDays != null ? `<div class="pbar-end" style="left:${phaseDays / span * 100}%;" title="Phase ends"></div>` : ''}
      ${overrun ? `<div class="pbar-over" style="left:${phaseDays / span * 100}%; width:${(span - phaseDays) / span * 100}%;"></div>` : ''}
    </div>
    <div class="pbar-ticks">${ticks.join('')}</div>
    ${o.compact ? '' : `<div class="pbar-note">weeks from the Phase start${overrun ? ' · <b class="pbar-over-text">red = past the Phase end</b>' : ''}</div>`}
  </div>`;
}
