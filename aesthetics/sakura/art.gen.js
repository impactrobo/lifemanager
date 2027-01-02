// Draws branch.svg, hills.svg, crest.svg and waves.svg. Run: node aesthetics/sakura/art.gen.js
const fs = require('fs'), path = require('path');
let seed = 4023;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const R = (a, b) => a + rnd() * (b - a), f = n => n.toFixed(1);
const out = (n, s) => fs.writeFileSync(path.join(__dirname, n), s + '\n');
const PETAL = 'M0 0C-7-4-8.5-13-3.2-17L0-14.2L3.2-17C8.5-13 7-4 0 0Z';
const defs = `<defs><radialGradient id="g" cx="0" cy="0" r="17" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#e2557f"/><stop offset=".45" stop-color="#f9a9c2"/><stop offset="1" stop-color="#ffe3ec"/></radialGradient>
<g id="b">${[0, 72, 144, 216, 288].map(a => `<path d="${PETAL}" fill="url(#g)" stroke="#e98fac" stroke-width=".5" transform="rotate(${a})"/>`).join('')}${[20, 92, 164, 236, 308].map(a => `<path d="M0 0V-7" stroke="#c23e68" stroke-width=".7" transform="rotate(${a})"/><circle cy="-7.4" r="1" fill="#f4c04e" transform="rotate(${a})"/>`).join('')}</g></defs>`;

// A branch reaching in from the top right, blossoms thickest toward the tips.
let wood = '', bloom = [];
(function grow(x, y, ang, len, w, depth) {
  const steps = 5; let px = x, py = y;
  for (let i = 0; i < steps; i++) {
    ang += R(-0.2, 0.2);
    const nx = px + Math.cos(ang) * len / steps, ny = py + Math.sin(ang) * len / steps, ww = w * (1 - i / steps * 0.45);
    wood += `<path d="M${f(px)} ${f(py)}L${f(nx)} ${f(ny)}" stroke-width="${f(ww)}"/>`;
    if (depth > 0 && rnd() < 0.5 && px > 24) bloom.push([nx + R(-9, 9), ny + R(-9, 9), R(0.55, 1.05)]);
    if (depth < 2 && i > 0 && rnd() < 0.8) grow(nx, ny, ang + (rnd() < 0.5 ? -1 : 1) * R(0.45, 1), len * R(0.42, 0.62), ww * 0.6, depth + 1);
    px = nx; py = ny;
  }
  for (let k = 0; k < 3; k++) if (px > 24) bloom.push([px + R(-14, 14), py + R(-8, 8), R(0.7, 1.15)]);
})(400, 24, Math.PI * 0.95, 300, 11, 0);
out('branch.svg', `<svg xmlns="http://www.w3.org/2000/svg" width="390" height="300" viewBox="0 0 390 300">${defs}<g stroke="#6b4048" stroke-linecap="round">${wood}</g>${bloom.map(([x, y, s]) => `<use href="#b" transform="translate(${f(x)} ${f(y)}) rotate(${Math.floor(R(0, 72))}) scale(${s.toFixed(2)})"/>`).join('')}</svg>`);
out('crest.svg', `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="-20 -20 40 40">${defs}<use href="#b"/></svg>`);

// Misty hills, a snow-capped mountain and a pagoda.
const ridge = (base, amp, step) => { let d = `M0 260V${base}`; for (let x = 0; x < 780; x += step) d += `Q${x + step / 2} ${f(base - R(amp * 0.4, amp))} ${x + step} ${base}`; return d + 'V260Z'; };
let pag = ''; for (let i = 0; i < 5; i++) { const w = 30 - i * 4, y = 190 - i * 17;
  pag += `<path d="M${345 - w} ${y}q${w * 0.5}-3 ${w * 0.55}-8h${f(w * 0.9)}q${f(w * 0.05)} 5 ${f(w * 0.55)} 8z"/><path d="M${f(345 - w * 0.42)} ${y}h${f(w * 0.84)}v9h-${f(w * 0.84)}z"/>`; }
pag += '<path d="M344 114h2v-26h-2z"/>';
out('hills.svg', `<svg xmlns="http://www.w3.org/2000/svg" width="780" height="260" viewBox="0 0 780 260"><defs><linearGradient id="m" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d99bb4"/><stop offset="1" stop-color="#fbdfe7" stop-opacity="0"/></linearGradient></defs>
<path d="M40 230L170 62q12-9 24 0q12-9 24 0L350 230Z" fill="url(#m)"/><path d="M128 116L170 62q12-9 24 0q12-9 24 0l42 54-20-9-14 13-16-15-16 17-18-16-16 13-14-13z" fill="#fff" fill-opacity=".9"/>
<path d="${ridge(190, 44, 130)}" fill="#f1b9cb"/><g fill="#a85a75">${pag}</g><path d="${ridge(206, 34, 97.5)}" fill="#e79cb5"/><path d="${ridge(230, 26, 78)}" fill="#d97f9d"/></svg>`);
// Seigaiha: overlapping wave scales, one row, for the edges of the two bars.
const scale = x => [15, 10.5, 6, 2].map((r, i) => `<circle cx="${x}" cy="0" r="${r}" fill="${i % 2 ? '#fff6f9' : '#f0a5bd'}"/>`).join('');
out('waves.svg', `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="15" viewBox="0 0 30 15">${scale(0)}${scale(30)}${scale(15)}</svg>`);
