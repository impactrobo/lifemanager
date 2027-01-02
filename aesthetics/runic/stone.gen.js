// stone.gen.js — bakes stone.webp, the slate wall behind the Runic aesthetic.
// Run: node aesthetics/runic/stone.gen.js   (needs playwright, only to encode the WebP)
//
// A height map lit from the upper left: cleft ledges where the slate has split, cracks, and grit.
// Every noise lookup wraps at its own period, so the tile repeats with no seam. theme.css shows it
// at 640px, the same tile as the runes, so a carving always sits on the same bit of stone.
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const N = 1024;
const hash = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 2147483647 - 1e6); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
function noise(x, y, px, py, s) { // value noise, periodic in px by py cells
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const w = (a, p) => ((a % p) + p) % p, h = (a, b) => hash(w(a, px), w(b, py), s);
  return (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v;
}
function fbm(u, v, fx, fy, oct, s) { let a = 0.5, t = 0, n = 0; for (let i = 0; i < oct; i++) { t += a * noise(u * fx, v * fy, fx, fy, s + i); n += a; a *= 0.5; fx *= 2; fy *= 2; } return t / n; }
const H = new Float32Array(N * N), C = new Float32Array(N * N);
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  const u = x / N, v = y / N;
  const wu = u + 0.10 * (fbm(u, v, 4, 4, 4, 11) - 0.5), wv = v + 0.10 * (fbm(u, v, 4, 4, 4, 23) - 0.5);
  const base = fbm(wu, wv, 3, 5, 6, 31) * 9;                       // broad form, in ledges
  const step = Math.floor(base), f = base - step;
  const ledge = step + Math.min(1, Math.max(0, (f - 0.78) / 0.22)) ** 1.5 + f * 0.25;
  const ridge = 1 - Math.abs(fbm(wu, wv, 4, 3, 5, 47) * 2 - 1);    // thin where the noise crosses its middle
  const where = Math.min(1, Math.max(0, (fbm(u, v, 3, 3, 2, 61) - 0.42) * 6));
  const crack = Math.max(0, (ridge - 0.972) / 0.028) * where;
  H[y * N + x] = ledge * 5.2 + fbm(u, v, 24, 40, 5, 71) * 9 + noise(u * 512, v * 512, 512, 512, 83) * 1.1 - crack * 9;
  C[y * N + x] = (0.72 + 0.56 * fbm(u, v, 5, 7, 4, 97)) * (1 - 0.72 * crack);
}
const px = Buffer.alloc(N * N * 4);
const at = (x, y) => H[((y + N) % N) * N + ((x + N) % N)];
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  const nx = at(x - 1, y) - at(x + 1, y), ny = at(x, y - 1) - at(x, y + 1), l = Math.hypot(nx, ny, 2.6);
  const lit = Math.max(0, (nx * -0.55 + ny * -0.62 + 2.6 * 0.56) / l);
  const k = (10 + 82 * Math.pow(lit, 1.5)) * C[y * N + x], i = (y * N + x) * 4;
  px[i] = k * 0.90; px[i + 1] = k * 1.0; px[i + 2] = k * 1.06; px[i + 3] = 255;
}
(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  const url = await p.evaluate(({ s, N }) => { const c = document.createElement('canvas'); c.width = c.height = N;
    const raw = atob(s), d = new Uint8ClampedArray(raw.length); for (let i = 0; i < raw.length; i++) d[i] = raw.charCodeAt(i);
    c.getContext('2d').putImageData(new ImageData(d, N, N), 0, 0); return c.toDataURL('image/webp', 0.6); }, { s: px.toString('base64'), N });
  fs.writeFileSync(path.join(__dirname, 'stone.webp'), Buffer.from(url.split(',')[1], 'base64'));
  await b.close();
})();
