// Draws skyline-far.svg, skyline-near.svg and rain.svg. Run: node aesthetics/cyberpunk/art.gen.js
// Seeded, so re-running without changes writes identical files.
const fs = require('fs'), path = require('path');
let seed = 2077;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const R = (a, b) => a + rnd() * (b - a), I = (a, b) => Math.floor(R(a, b + 1));
const out = (n, s) => fs.writeFileSync(path.join(__dirname, n), s + '\n');
const W = 780; // tiles horizontally; nothing may cross x = 0 / W

// One row of towers. `lit` is the share of windows that are on.
function row({ H, wMin, wMax, hMin, hMax, body, edge, colours, lit, cell, signs }) {
  let x = 0, shapes = '', extra = '';
  const win = colours.map(() => '');
  while (x < W) {
    let w = I(wMin, wMax); if (W - x - w < wMin) w = W - x;
    const h = I(hMin, hMax), y = H - h, step = rnd() < 0.5 ? I(8, 24) : 0, inset = Math.round(w * 0.22);
    shapes += step ? `M${x} ${H}V${y + step}H${x + inset}V${y}H${x + w - inset}V${y + step}H${x + w}V${H}Z` : `M${x} ${H}V${y}H${x + w}V${H}Z`;
    if (rnd() < 0.55) {
      const ax = x + Math.round(w / 2), ah = I(14, 46);
      extra += `<path d="M${ax} ${y}v-${ah}" stroke="${edge}" stroke-width="1.5"/><circle cx="${ax}" cy="${y - ah}" r="1.8" fill="#ff2b5e"/>`;
    }
    const c = I(0, colours.length - 1);
    for (let wy = y + step + 8; wy < H - 6; wy += cell[1]) for (let wx = x + 5; wx < x + w - 6; wx += cell[0])
      if (rnd() < lit) win[rnd() < 0.75 ? c : I(0, colours.length - 1)] += `M${wx} ${wy}h${cell[2]}v${cell[3]}h-${cell[2]}z`;
    if (signs && w > 52 && rnd() < 0.8) {
      // A vertical hologram: a lit frame with made-up glyph strokes. Not real text on purpose.
      const col = ['#ff2bd6', '#00f0ff', '#f5f500'][I(0, 2)], sx = x + w - 20, sy = y + step + 14, n = I(3, 5);
      extra += `<rect x="${sx}" y="${sy}" width="16" height="${n * 17 + 6}" fill="#0d0221" stroke="${col}" stroke-width="1.5"/>`;
      let g = '';
      for (let i = 0; i < n; i++) {
        const gy = sy + 5 + i * 17, gx = sx + 3.5;
        g += `M${gx} ${gy + I(0, 3)}h9`;
        if (rnd() < 0.7) g += `M${gx + 4.5} ${gy}v11`;
        if (rnd() < 0.6) g += `M${gx} ${gy + 7}h9`;
        g += rnd() < 0.5 ? `M${gx + 9} ${gy + 2}l-7 9` : `M${gx} ${gy + 11}h9v-5`;
      }
      extra += `<path d="${g}" fill="none" stroke="${col}" stroke-width="1.7"/>`;
    }
    x += w;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><path d="${shapes}" fill="${body}" stroke="${edge}" stroke-width="1"/>`
    + win.map((d, i) => `<path d="${d}" fill="${colours[i]}"/>`).join('') + extra + '</svg>';
}
out('skyline-far.svg', row({ H: 620, wMin: 44, wMax: 92, hMin: 250, hMax: 560, body: '#1d0b45', edge: '#3a1c74',
  colours: ['#7a3fc4', '#4a63c9', '#a63f9f'], lit: 0.3, cell: [9, 12, 4, 5] }));
out('skyline-near.svg', row({ H: 360, wMin: 50, wMax: 104, hMin: 90, hMax: 290, body: '#12052e', edge: '#5a2b9c',
  colours: ['#ff5fe0', '#3fe9ff', '#ffe066'], lit: 0.24, cell: [10, 13, 5, 6], signs: true }));
let rain = '';
for (let i = 0; i < 34; i++) { const x = I(0, 239), y = I(0, 399), l = I(16, 42); // drawn twice so the tile wraps
  for (const dy of [0, -400]) for (const dx of [0, 240]) rain += `M${x + dx} ${y + dy}l-${(l * 0.15).toFixed(1)} ${l}`; }
out('rain.svg', `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="400" viewBox="0 0 240 400"><path d="${rain}" stroke="#a9dcff" stroke-width="1" stroke-opacity=".55" fill="none"/></svg>`);
