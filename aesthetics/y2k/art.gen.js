// art.gen.js — bakes chrome.webp, the room that Y2K's chrome cards reflect, and glare.webp, the
// streak of light that slides over them.
// Run: node aesthetics/y2k/art.gen.js   (needs playwright, only to encode the WebP)
//
// Bands of softbox, sky, horizon and floor, bent the way a not-quite-flat mirror bends them, with
// oil-slick colour along the hard edges. It wraps in both directions. Shown at 480 x 960.
// The glare runs corner to corner of whatever it's stretched over and fades out before its sides.
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const W0 = 480, H0 = 960;
const hash = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 974634777); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
function noise(u, v, f, g, s) {
  const x = u * f, y = v * g, xi = Math.floor(x), yi = Math.floor(y), sm = t => t * t * t * (t * (t * 6 - 15) + 10), a = sm(x - xi), b = sm(y - yi);
  const h = (i, j) => hash(((i % f) + f) % f, ((j % g) + g) % g, s);
  return (h(xi, yi) * (1 - a) + h(xi + 1, yi) * a) * (1 - b) + (h(xi, yi + 1) * (1 - a) + h(xi + 1, yi + 1) * a) * b;
}
// [position, r, g, b] down one period. Two stops close together make a hard mirror edge.
const ROOM = [[0, 252, 253, 255], [0.07, 226, 234, 244], [0.17, 150, 166, 186], [0.235, 62, 72, 90], [0.25, 18, 21, 30], [0.262, 236, 244, 252],
  [0.30, 255, 255, 255], [0.37, 190, 204, 220], [0.47, 104, 118, 140], [0.53, 46, 52, 68], [0.56, 30, 32, 44], [0.572, 206, 198, 220], [0.63, 244, 240, 250],
  [0.68, 255, 255, 255], [0.74, 176, 186, 204], [0.80, 84, 94, 114], [0.812, 222, 232, 242], [0.87, 255, 255, 255], [0.93, 206, 216, 230], [1, 252, 253, 255]];
function room(t) {
  t -= Math.floor(t);
  let i = 0; while (ROOM[i + 1][0] < t) i++;
  const a = ROOM[i], b = ROOM[i + 1], k = (t - a[0]) / (b[0] - a[0]);
  return [1, 2, 3].map(c => a[c] + (b[c] - a[c]) * k);
}
const px_ = Buffer.alloc(W0 * H0 * 4);
for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) {
  const u = x / W0, v = y / H0;
  const bend = 0.20 * (noise(u, v, 2, 3, 1) - 0.5) + 0.07 * (noise(u, v, 4, 7, 2) - 0.5) + 0.05 * Math.sin(2 * Math.PI * (u + v));
  const t = v * 2 + bend;
  // Each colour channel is read a hair apart, which fringes the hard edges like oil on steel.
  const r = room(t - 0.0045)[0], g = room(t)[1], b = room(t + 0.0055)[2], i = (y * W0 + x) * 4;
  const grain = (hash(x >> 3, y, 9) - 0.5) * 3;
  px_[i] = Math.max(0, Math.min(255, r + grain)); px_[i + 1] = Math.max(0, Math.min(255, g + grain)); px_[i + 2] = Math.max(0, Math.min(255, b + grain)); px_[i + 3] = 255;
}
const G = 256, glare = Buffer.alloc(G * G * 4);
const hump = (q, at, wide) => Math.exp(-(((q - at) / wide) ** 2)), ease = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
  const u = (x + 0.5) / G, q = u + (y + 0.5) / G - 1, i = (y * G + x) * 4;
  const layers = [[255, 255, 255, 0.92 * hump(q, 0, 0.075)], [120, 226, 255, 0.34 * hump(q, -0.16, 0.10)], [244, 150, 255, 0.32 * hump(q, 0.16, 0.10)], [60, 74, 98, 0.26 * hump(q, 0.38, 0.13)], [60, 74, 98, 0.20 * hump(q, -0.40, 0.14)]];
  const sum = layers.reduce((a, l) => a + l[3], 0) || 1;
  for (let c = 0; c < 3; c++) glare[i + c] = layers.reduce((a, l) => a + l[c] * l[3], 0) / sum;
  glare[i + 3] = 255 * Math.min(1, sum) * ease(0, 0.3, u) * ease(0, 0.3, 1 - u);
}
(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  for (const [name, px, W, H] of [['chrome', px_, W0, H0], ['glare', glare, G, G]]) {
  const url = await p.evaluate(({ s, W, H }) => { const c = document.createElement('canvas'); c.width = W; c.height = H;
    const raw = atob(s), d = new Uint8ClampedArray(raw.length); for (let i = 0; i < raw.length; i++) d[i] = raw.charCodeAt(i);
    c.getContext('2d').putImageData(new ImageData(d, W, H), 0, 0); return c.toDataURL('image/webp', 0.82); }, { s: px.toString('base64'), W, H });
  fs.writeFileSync(path.join(__dirname, name + '.webp'), Buffer.from(url.split(',')[1], 'base64'));
  }
  await b.close();
})();
