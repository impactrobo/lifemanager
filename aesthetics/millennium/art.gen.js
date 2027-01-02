// Draws ball.svg, the still mirrorball. Run: node aesthetics/millennium/art.gen.js
// Same geometry as fx.ts, in neutral silver; theme.css shows it when fx.ts isn't drawing.
const fs = require('fs'), path = require('path');
let seed = 1999;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const R = 85, STEP = 0.135, rows = Math.round(Math.PI / STEP), f = n => n.toFixed(1);
let art = '';
for (let r = 0; r < rows; r++) {
  const a = -Math.PI / 2 + r / rows * Math.PI, b = a + Math.PI / rows, lat = (a + b) / 2;
  const n = Math.max(4, Math.round(2 * Math.PI * Math.cos(lat) / STEP)), half = Math.PI / n * 0.87;
  for (let c = 0; c < n; c++) {
    const lon = c / n * Math.PI * 2, face = Math.cos(lat) * Math.cos(lon); if (face < 0.02) continue;
    const nx = Math.cos(lat) * Math.sin(lon), ny = Math.sin(lat);
    const lit = Math.max(0, nx * -0.35 + ny * 0.45 + face * 0.82);
    const v = Math.min(255, (62 + 170 * rnd() * rnd() + 190 * lit ** 7 * (0.5 + rnd())) * (0.4 + 0.6 * face)) | 0;
    const P = (la, lo) => `${f(R + R * Math.cos(la) * Math.sin(lo))} ${f(R - R * Math.sin(la))}`, p = STEP * 0.07;
    art += `<path d="M${P(a + p, lon - half)}L${P(a + p, lon + half)}L${P(b - p, lon + half)}L${P(b - p, lon - half)}Z" fill="rgb(${v},${v},${Math.min(255, v + 8)})"/>`;
  }
}
fs.writeFileSync(path.join(__dirname, 'ball.svg'), `<svg xmlns="http://www.w3.org/2000/svg" width="170" height="170" viewBox="0 0 170 170"><circle cx="85" cy="85" r="85" fill="#0b070c"/>${art}</svg>\n`);
