// Draws comb.svg, drip.svg and cap.svg. Run: node aesthetics/honey/art.gen.js
const fs = require('fs'), path = require('path');
let seed = 606;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const f = n => +n.toFixed(1);
const out = (n, s) => fs.writeFileSync(path.join(__dirname, n), s + '\n');
// Pointy-top cells, 52 wide and 45 per row; 5 x 6 of them so the mix of cells doesn't visibly repeat.
const CW = 52, RH = 45, NX = 5, NY = 6, W = CW * NX, H = RH * NY;
const hex = (cx, cy, r) => { let d = ''; for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i - Math.PI / 2; d += `${i ? 'L' : 'M'}${f(cx + r * Math.cos(a))} ${f(cy + r * Math.sin(a))}`; } return d + 'Z'; };
const cells = {}; let art = '';
const kind = (c, r) => { const k = `${(c + NX) % NX},${(r + NY) % NY}`; if (!(k in cells)) { const v = rnd(); cells[k] = v < 0.6 ? 'honey' : v < 0.82 ? 'wax' : 'empty'; } return cells[k]; };
for (let r = -1; r <= NY; r++) for (let c = -1; c <= NX; c++) {
  const cx = c * CW + (((r % 2) + 2) % 2 ? CW : CW / 2), cy = r * RH + 22, k = kind(c, r);
  art += `<path d="${hex(cx, cy, 27)}" fill="url(#${k})"/>`;
  if (k === 'honey') art += `<path d="M${cx - 15} ${cy - 2}q1-12 13-15q-7 6-9 15q-2 3-4 0z" fill="#fff" fill-opacity=".5"/><circle cx="${cx - 12}" cy="${cy + 7}" r="1.8" fill="#fff" fill-opacity=".45"/>`;
  if (k === 'wax') art += `<path d="M${cx - 12} ${cy - 5}q12-7 24 0M${cx - 13} ${cy + 4}q13 6 26-1" fill="none" stroke="#b97a1e" stroke-opacity=".4" stroke-width="1.5"/>`;
}
for (let r = -1; r <= NY; r++) for (let c = -1; c <= NX; c++) {
  const cx = c * CW + (((r % 2) + 2) % 2 ? CW : CW / 2), cy = r * RH + 22;
  art += `<path d="${hex(cx, cy, 28.6)}" fill="none" stroke="#9c5510" stroke-width="6.5"/><path d="${hex(cx, cy - 0.8, 28.6)}" fill="none" stroke="#f0ac3c" stroke-width="3.6"/>`;
}
out('comb.svg', `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>
<linearGradient id="honey" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3a91c"/><stop offset=".55" stop-color="#d97e08"/><stop offset="1" stop-color="#b65c04"/></linearGradient>
<linearGradient id="wax" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6d48a"/><stop offset="1" stop-color="#dca548"/></linearGradient>
<radialGradient id="empty"><stop offset="0" stop-color="#7d4209"/><stop offset="1" stop-color="#a65d12"/></radialGradient></defs>${art}</svg>`);
// Honey running over an edge: `w` must tile, so the first and last x share a height.
function drip(w, lip, runs) {
  let d = `M0 0H${w}V${lip}`, x = w;
  for (const [gap, rw, len] of runs) { x -= gap; d += `Q${f(x + gap / 2)} ${lip - 1.5} ${f(x)} ${lip + 1}V${lip + len}a${rw / 2} ${rw / 2} 0 0 1-${rw} 0V${lip + 1}`; x -= rw; }
  return d + `Q${f(x / 2)} ${lip - 1.5} 0 ${lip}Z`;
}
const body = (w, h, d, shine) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f7b42c"/><stop offset=".5" stop-color="#e88d0c"/><stop offset="1" stop-color="#c26605"/></linearGradient></defs><path d="${d}" fill="url(#h)" stroke="#9c5510" stroke-width="1"/><path d="${shine}" stroke="#fff" stroke-opacity=".65" stroke-width="2" stroke-linecap="round" fill="none"/></svg>`;
out('drip.svg', body(260, 40, drip(260, 7, [[18, 14, 18], [20, 10, 7], [26, 16, 25], [22, 9, 5], [30, 13, 14], [18, 10, 21]]), 'M6 2.5H254M213.5 9v11M170 10v15M52 8v12'));
out('cap.svg', body(120, 22, drip(120, 4, [[14, 9, 7], [12, 11, 13], [20, 8, 4]]), 'M6 1.8H114M77 6v8'));
