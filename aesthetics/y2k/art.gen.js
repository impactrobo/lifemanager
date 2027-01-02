// art.gen.js — bakes chrome.webp, the room that Y2K's chrome cards reflect.
// Run: node aesthetics/y2k/art.gen.js   (needs playwright, only to encode the WebP)
//
// Bands of softbox, sky, horizon and floor, bent the way a not-quite-flat mirror bends them, with
// oil-slick colour along the hard edges. It wraps in both directions, because theme.css slides it
// behind each card as the page scrolls. Shown at 480 x 960.
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const W = 480, H = 960;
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
const px = Buffer.alloc(W * H * 4);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const u = x / W, v = y / H;
  const bend = 0.20 * (noise(u, v, 2, 3, 1) - 0.5) + 0.07 * (noise(u, v, 4, 7, 2) - 0.5) + 0.05 * Math.sin(2 * Math.PI * (u + v));
  const t = v * 2 + bend;
  // Each colour channel is read a hair apart, which fringes the hard edges like oil on steel.
  const r = room(t - 0.0045)[0], g = room(t)[1], b = room(t + 0.0055)[2], i = (y * W + x) * 4;
  const grain = (hash(x >> 3, y, 9) - 0.5) * 3;
  px[i] = Math.max(0, Math.min(255, r + grain)); px[i + 1] = Math.max(0, Math.min(255, g + grain)); px[i + 2] = Math.max(0, Math.min(255, b + grain)); px[i + 3] = 255;
}
(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  const url = await p.evaluate(({ s, W, H }) => { const c = document.createElement('canvas'); c.width = W; c.height = H;
    const raw = atob(s), d = new Uint8ClampedArray(raw.length); for (let i = 0; i < raw.length; i++) d[i] = raw.charCodeAt(i);
    c.getContext('2d').putImageData(new ImageData(d, W, H), 0, 0); return c.toDataURL('image/webp', 0.82); }, { s: px.toString('base64'), W, H });
  fs.writeFileSync(path.join(__dirname, 'chrome.webp'), Buffer.from(url.split(',')[1], 'base64'));
  await b.close();
})();
