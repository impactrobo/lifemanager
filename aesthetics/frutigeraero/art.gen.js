// art.gen.js — paints Frutiger Aero's scene. Run: node aesthetics/frutigeraero/art.gen.js
// (needs playwright, only as a canvas.)
//
//   scene.webp  1024 x 2048, two pictures in one. fx.ts stitches them at a moving waterline:
//     rows 0-1279      sky, sun, clouds, an island on the horizon, then sea
//     rows 1280-2047   the same view from under the water
//   dew.webp    drops of water for the corner of a panel
// Both halves are at one scale, 1778 px to a screen height; the sky starts at the top of the screen
// and the water picture at 0.568 of the way down. They overlap so the waterline has room to move.
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');

function paint() {
  const W = 1024, H = 2048, SPLIT = 1280;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  let seed = 7; const rnd = () => { seed = Math.imul(seed ^ (seed >>> 15), 2246822519) + 1013904223 | 0; return ((seed ^ (seed >>> 13)) >>> 0) / 4294967296; };
  const hash = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
  const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), s = t => t * t * (3 - 2 * t), a = s(x - i), b = s(y - j);
    return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b; };
  const fbm = (x, y, o) => { let v = 0, k = 0.5; for (let i = 0; i < o; i++) { v += k * noise(x, y); x = x * 2.03 + 17; y = y * 2.03 + 9; k *= 0.5; } return v; };
  const lin = (y0, y1, ...st) => { const q = g.createLinearGradient(0, y0, 0, y1); st.forEach(([p, col]) => q.addColorStop(p, col)); return q; };
  const ball = (x, y, r, ...st) => { const q = g.createRadialGradient(x, y, 0, x, y, r); st.forEach(([p, col]) => q.addColorStop(p, col)); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); };
  const HZ = 1068;

  // ---- Sky ----
  g.save(); g.beginPath(); g.rect(0, 0, W, SPLIT); g.clip();
  g.fillStyle = lin(0, HZ, [0, '#2f9fe6'], [0.3, '#62bdf2'], [0.65, '#a9def9'], [1, '#eefaff']); g.fillRect(0, 0, W, HZ);
  ball(800, 210, 760, [0, 'rgba(255,255,255,0.95)'], [0.07, 'rgba(255,255,255,0.75)'], [0.3, 'rgba(255,255,255,0.28)'], [1, 'rgba(255,255,255,0)']);
  g.restore();
  // Clouds: billowed noise, lit from the sun by looking a little way toward it for more cloud.
  const sky = g.getImageData(0, 0, W, HZ), d = sky.data;
  const cloud = (x, y) => {
    const v = y / HZ, sx = x / 210, sy = y / 120;
    const n = fbm(sx + 0.7 * fbm(sx * 1.3, sy * 1.3, 3), sy, 6);
    return Math.max(0, Math.min(1, (n - 0.545 + 0.055 * Math.sin(v * 9 + x / 300)) * 6.5));
  };
  for (let y = 0; y < HZ; y++) for (let x = 0; x < W; x++) {
    const a = cloud(x, y); if (a <= 0) continue;
    const shade = Math.max(0, cloud(x + 14, y - 22) - 0.25) * 0.55, i = (y * W + x) * 4, k = a * a * (3 - 2 * a) * 0.94;
    const col = [255 - 92 * shade, 255 - 52 * shade, 255 - 16 * shade];
    for (let q = 0; q < 3; q++) d[i + q] += (col[q] - d[i + q]) * k;
  }
  g.putImageData(sky, 0, 0);
  ball(800, 210, 190, [0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,250,0.9)'], [1, 'rgba(255,255,255,0)']);

  // ---- Sea ----
  g.fillStyle = lin(HZ, SPLIT, [0, '#3fb4e2'], [0.25, '#1f9fd6'], [1, '#0f86c4']); g.fillRect(0, HZ, W, SPLIT - HZ);
  for (let i = 0; i < 900; i++) { const t = Math.pow(rnd(), 1.5), y = HZ + 2 + t * (SPLIT - HZ), w = 8 + t * 70;
    g.fillStyle = rnd() < 0.55 ? `rgba(255,255,255,${0.12 + 0.3 * rnd()})` : 'rgba(4,92,150,0.16)'; g.beginPath(); g.ellipse(rnd() * W, y, w, 0.8 + t * 2.4, 0, 0, 7); g.fill(); }

  // ---- Glass towers, far off ----
  const tower = (x, w, h, lean) => {
    const y = HZ + 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - h + lean); g.quadraticCurveTo(x + w * 0.5, y - h - 14, x + w, y - h - lean); g.lineTo(x + w, y); g.closePath();
    const q = g.createLinearGradient(x, 0, x + w, 0); q.addColorStop(0, '#d9f3ff'); q.addColorStop(0.35, '#8fcdec'); q.addColorStop(0.5, '#f6fdff'); q.addColorStop(1, '#6fb4da'); g.fillStyle = q; g.fill();
    g.save(); g.clip(); g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 1; for (let k = 8; k < h; k += 8) { g.beginPath(); g.moveTo(x, y - k); g.lineTo(x + w, y - k); g.stroke(); } g.restore();
  };
  g.globalAlpha = 0.9; tower(232, 34, 150, 12); tower(276, 26, 214, 8); tower(308, 38, 118, -10); tower(352, 24, 176, 10); tower(196, 28, 92, 6); tower(384, 34, 88, -8); g.globalAlpha = 1;

  // ---- Island ----
  const IX = 560, base = HZ + 26;
  g.fillStyle = 'rgba(255,255,255,0.75)'; g.beginPath(); g.ellipse(IX, base + 6, 400, 15, 0, 0, 7); g.fill();
  g.fillStyle = lin(base - 40, base + 10, [0, '#fff6d8'], [1, '#e9cf95']); g.beginPath(); g.ellipse(IX, base, 375, 34, 0, Math.PI, 0); g.ellipse(IX, base, 375, 9, 0, 0, Math.PI); g.fill();
  const hill = (x, w, h, a, b) => { g.fillStyle = lin(base - h - 20, base - 8, [0, a], [1, b]); g.beginPath(); g.moveTo(x - w, base - 14); g.bezierCurveTo(x - w * 0.5, base - h * 1.15, x + w * 0.35, base - h * 1.25, x + w, base - 14); g.closePath(); g.fill(); };
  hill(470, 250, 92, '#b9e86a', '#4fa534'); hill(700, 190, 66, '#d3f27e', '#5cb13a');
  for (let i = 0; i < 260; i++) { const x = 250 + rnd() * 620, r = 7 + rnd() * 15, y = base - 16 - rnd() * 18; ball(x - r * 0.3, y - r * 0.3, r * 1.2, [0, 'rgba(190,235,96,0.9)'], [0.55, 'rgba(70,160,52,0.85)'], [1, 'rgba(30,110,44,0)']); }
  const palm = (x, y, h, lean, s) => {
    const tx = x + lean, ty = y - h;
    g.lineCap = 'round';
    for (let i = 0; i <= 40; i++) { const t = i / 40, px = x + lean * t * t, py = y - h * t; g.fillStyle = i % 2 ? '#8d6a42' : '#b98f5d'; g.beginPath(); g.ellipse(px, py, (9 - 4.5 * t) * s, h / 60, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(255,240,200,0.35)'; g.beginPath(); g.ellipse(px + 2.5 * s, py, 1.6 * s, h / 60, 0, 0, 7); g.fill(); }
    for (let f = 0; f < 13; f++) {
      const a = -Math.PI * 0.5 + (f - 6) * 0.37 + (rnd() - 0.5) * 0.15, L = (86 + rnd() * 26) * s, back = f % 2;
      const ex = tx + Math.cos(a) * L, ey = ty + Math.sin(a) * L * 0.62 + L * 0.34, mx = tx + Math.cos(a) * L * 0.55, my = ty + Math.sin(a) * L * 0.75 - 10 * s;
      for (let k = 2; k < 30; k++) { const t = k / 30, px = (1 - t) * (1 - t) * tx + 2 * t * (1 - t) * mx + t * t * ex, py = (1 - t) * (1 - t) * ty + 2 * t * (1 - t) * my + t * t * ey, l = 30 * s * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.12));
        for (const side of [-1, 1]) { g.strokeStyle = back ? (k % 2 ? '#2f8a35' : '#3f9e3c') : (k % 2 ? '#63bd3d' : '#9ddb4e'); g.lineWidth = 2.6 * s; g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px + side * l * 0.35 + Math.cos(a) * l * 0.4, py + l * 0.15, px + side * l * 0.45 + Math.cos(a) * l * 0.5, py + l * 0.75); g.stroke(); } }
    }
    for (let k = 0; k < 4; k++) ball(tx - 8 * s + k * 5 * s, ty + 7 * s, 7 * s, [0, '#c98f52'], [0.7, '#7a4b22'], [1, 'rgba(90,50,20,0)']);
  };
  palm(700, base - 20, 205, 62, 1.0); palm(655, base - 22, 255, -46, 1.1); palm(430, base - 20, 170, -58, 0.85); palm(770, base - 16, 135, 48, 0.75);

  // ---- Under the water ----
  const top = SPLIT, mid = SPLIT + 425;
  g.save(); g.beginPath(); g.rect(0, top, W, H - top); g.clip();
  g.fillStyle = lin(top, H, [0, '#9cecf6'], [0.22, '#55cfea'], [0.6, '#2badd8'], [1, '#1f8fc0']); g.fillRect(0, top, W, H - top);
  // Far reef, hazy.
  for (let i = 0; i < 90; i++) { const x = rnd() * W, r = 24 + rnd() * 70; ball(x, mid + 50 + rnd() * 30, r, [0, 'rgba(40,140,180,0.35)'], [0.7, 'rgba(40,140,180,0.22)'], [1, 'rgba(40,140,180,0)']); }
  const shore = x => mid + 52 + 16 * Math.sin(x / 130) + 9 * Math.sin(x / 47 + 1);
  const im = g.getImageData(0, mid, W, H - mid), e = im.data;
  for (let y = 0; y < H - mid; y++) for (let x = 0; x < W; x++) { const dy = y + mid - shore(x); if (dy < -14) continue;
    const a = Math.min(1, (dy + 14) / 30), rip = 0.5 + 0.5 * Math.sin((dy / (5 + dy * 0.045)) + 5 * fbm(x / 90, y / 60, 3)), i = (y * W + x) * 4, l = 0.90 + 0.13 * rip + 0.10 * (hash(x, y) - 0.5);
    [252, 236, 190].forEach((v, q) => { e[i + q] += (Math.min(255, v * l) - e[i + q]) * a * 0.88; }); }
  g.putImageData(im, 0, mid);
  const brain = (x, y, r, a, b) => { g.save(); g.beginPath(); g.ellipse(x, y, r, r * 0.78, 0, Math.PI, 0); g.closePath(); g.clip(); ball(x - r * 0.3, y - r * 0.5, r * 1.5, [0, a], [1, b]);
    g.strokeStyle = 'rgba(255,255,255,0.30)'; g.lineWidth = 2.2; for (let k = 0; k < 22; k++) { g.beginPath(); for (let t = 0; t <= 30; t++) { const q = -r + 2 * r * t / 30, yy = y - k * r * 0.045 + 5 * Math.sin(t * 1.1 + k * 1.7); t ? g.lineTo(x + q, yy) : g.moveTo(x + q, yy); } g.stroke(); } g.restore(); };
  const branch = (x, y, a, l, w, col) => { if (w < 1.6) return; const ex = x + Math.cos(a) * l, ey = y + Math.sin(a) * l; g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.28)'; g.lineWidth = w * 0.25; g.beginPath(); g.moveTo(x + w * 0.2, y); g.lineTo(ex + w * 0.15, ey); g.stroke(); branch(ex, ey, a - 0.3 - rnd() * 0.3, l * 0.78, w * 0.72, col); branch(ex, ey, a + 0.25 + rnd() * 0.35, l * 0.8, w * 0.72, col); };
  brain(250, mid + 112, 78, '#8ff0c8', '#1f9a93'); brain(860, mid + 104, 96, '#a8ecff', '#2b86c4'); brain(770, mid + 128, 50, '#ffd0e4', '#d4639c');
  branch(345, mid + 118, -1.6, 40, 13, '#ff8a7a'); branch(690, mid + 110, -1.5, 36, 12, '#ffb648'); branch(150, mid + 112, -1.45, 34, 11, '#c58bff'); branch(940, mid + 120, -1.7, 34, 11, '#ff7fa8');
  for (let i = 0; i < 26; i++) { const x = [560, 600, 205, 820][i % 4] + rnd() * 34, h = 70 + rnd() * 90; g.strokeStyle = ['#4fbf4a', '#86d650', '#2f9f5a'][i % 3]; g.lineWidth = 4 + rnd() * 3; g.beginPath(); g.moveTo(x, mid + 120); g.bezierCurveTo(x - 20, mid + 120 - h * 0.4, x + 24, mid + 120 - h * 0.7, x + 6, mid + 120 - h); g.stroke(); }
  g.save(); g.translate(478, mid + 128); g.scale(1, 0.55); g.fillStyle = '#ff9d5c'; g.strokeStyle = '#ffd9a8'; g.lineWidth = 3; g.beginPath(); for (let k = 0; k <= 50; k++) { const a = k / 50 * Math.PI * 2, r = 20 + 20 * Math.pow(0.5 + 0.5 * Math.cos(a * 5), 1.6); k ? g.lineTo(r * Math.cos(a), r * Math.sin(a)) : g.moveTo(r, 0); } g.fill(); g.stroke(); g.restore();
  g.restore();

  // ---- Dew ----
  const o = document.createElement('canvas'); o.width = 440; o.height = 280; const q = o.getContext('2d'), put = [];
  for (let i = 0; i < 900 && put.length < 74; i++) {
    const x = rnd() * 440, y = rnd() * 280, near = 1 - Math.hypot((440 - x) / 440, (280 - y) / 280); if (rnd() > near * 1.1) continue;
    const r = 2 + Math.pow(rnd(), 4) * 17 * near + rnd() * 3; if (x + r > 434 || y + r > 274 || put.some(k => Math.hypot(k[0] - x, k[1] - y) < k[2] + r + 2)) continue; put.push([x, y, r]);
    const fill = q.createLinearGradient(0, y - r, 0, y + r); fill.addColorStop(0, 'rgba(40,130,175,0.30)'); fill.addColorStop(0.55, 'rgba(160,220,242,0.16)'); fill.addColorStop(1, 'rgba(255,255,255,0.75)');
    q.save(); q.shadowColor = 'rgba(10,80,120,0.45)'; q.shadowBlur = r * 0.5; q.shadowOffsetY = r * 0.25; q.fillStyle = fill; q.beginPath(); q.ellipse(x, y, r, r * (0.92 + rnd() * 0.16), 0, 0, 7); q.fill(); q.restore();
    q.strokeStyle = 'rgba(255,255,255,0.65)'; q.lineWidth = Math.max(0.6, r * 0.08); q.stroke();
    q.fillStyle = 'rgba(255,255,255,0.95)'; q.beginPath(); q.ellipse(x - r * 0.34, y - r * 0.42, r * 0.24, r * 0.15, -0.6, 0, 7); q.fill();
  }
  return [c.toDataURL('image/webp', 0.84), o.toDataURL('image/webp', 0.9)];
}
(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  const out = await p.evaluate(paint);
  ['scene', 'dew'].forEach((n, i) => fs.writeFileSync(path.join(__dirname, n + '.webp'), Buffer.from(out[i].split(',')[1], 'base64')));
  await b.close();
})();
