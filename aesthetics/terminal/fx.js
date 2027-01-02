/**
 * Retro Terminal — the tube. One screen-filling shader, all of it behind the cards:
 * the memory dump crawling up, heavy scanlines, a refresh bar rolling down, and a glass face that
 * bulges, so every one of those bends with it and the corners fall away into a dark bezel.
 *
 * Under prefers-reduced-motion, or without WebGL, theme.css's flat version of the same things shows.
 * It can't be a still picture like other themes' because the phosphor colour is the user's choice.
 * The loop and the cleanup are in ../shared/stage.ts.
 *
 * Compiled to fx.js via `npm run build:fx` — the .js is committed; see tsconfig.fx.json.
 */
import { createStage, facet } from '../shared/stage.js';
/** The dump repeats after this many px. */
const TILE_W = 390, TILE_H = 720, ROW = 18;
const WORDS = ['READY..', 'DEADLIFT', 'SQUAT...', 'BENCH...', 'RUN.5K..', 'SLEEP.8H', 'SAVED.OK', 'LIFEMAN.', 'ONWARD..', 'PUSH..RX', 'WATER.2L', 'REST.90S'];
function dump() {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 2048;
    const g = c.getContext('2d');
    if (!g)
        return c;
    g.fillStyle = '#000';
    g.fillRect(0, 0, c.width, c.height);
    g.scale(c.width / TILE_W, c.height / TILE_H);
    g.font = "13px 'JetBrains Mono', ui-monospace, Menlo, monospace";
    g.textBaseline = 'middle';
    let seed = 41;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const hex = (n, wide) => n.toString(16).toUpperCase().padStart(wide, '0');
    for (let r = 0; r < TILE_H / ROW; r++) {
        const y = r * ROW + ROW / 2, word = rnd() < 0.42 ? WORDS[Math.floor(rnd() * WORDS.length)] : '';
        const bytes = Array.from({ length: 8 }, (_, i) => (word ? word.charCodeAt(i % word.length) : Math.floor(rnd() * 256)));
        g.fillStyle = word ? '#fff' : '#8a8a8a';
        g.fillText(hex(0x3f00 + r * 8, 6), 6, y, 48);
        bytes.forEach((b, i) => g.fillText(hex(b, 2), 66 + i * 29, y, 17));
        g.fillText(word || bytes.map(b => (b > 64 && b < 91 ? String.fromCharCode(b) : '.')).join(''), 306, y, 78);
    }
    return c;
}
const quad = [];
facet(quad, 0, [[-3000, -3000, 0], [3000, -3000, 0], [3000, 3000, 0], [-3000, 3000, 0]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
const SHADE = `
uniform vec4 uData[1];     // the glass between the two bars: centre y and half-height, px, then half-width
vec3 shade(vec3 n, vec3 v) {
  vec2 half_ = vec2(uData[0].z, uData[0].y), u = (vPos.xy - vec2(0.0, uData[0].x)) / half_;
  // The bulge. Each side bows by the same share of its own length, so all four have the same arc.
  vec2 q = u * (1.0 + 0.045 * half_.yx / half_ * u.yx * u.yx);
  vec2 px = q * half_;
  vec2 box = abs(px) - half_ + 30.0;
  float edge = length(max(box, 0.0)) + min(max(box.x, box.y), 0.0) - 30.0;    // below zero is glass
  float glass = smoothstep(0.8, -0.8, edge);

  // The refresh bar: a hard front edge going down, a long afterglow above it.
  float bar = 1.25 - 2.9 * fract(uTime / 9.0), d = q.y - bar;
  float glow = d > 0.0 ? exp(-d * 5.0) : exp(d * 70.0), front = exp(-d * d * 5200.0);

  vec2 at = px * (0.94 + 0.03 * dot(q, q));                                    // the middle is a little nearer
  at.x += front * 5.0 * sin(px.y * 0.9 + uTime * 20.0);                        // the picture tears slightly as it passes
  vec2 uv = vec2(at.x / ${TILE_W}.0 + 0.5, -at.y / ${TILE_H}.0 + uTime / 70.0);
  float ink = texture2D(uTex, uv).r, halo = texture2D(uTex, uv, 3.0).r;

  float mid = exp(-dot(q, q) * 1.1);
  vec3 c = uAccent * (0.055 + 0.130 * mid + 0.20 * glow + 0.30 * front);
  c += uAccent * (ink * (0.52 + 0.55 * glow) + halo * (0.26 + 0.25 * glow));
  float line = 0.5 + 0.5 * cos(px.y * 1.5708);                                 // one every 4px, along the curve
  c *= 0.24 + 1.02 * line;
  // Corners and edges fall off.
  float fall = max(0.0, (1.0 - q.x * q.x) * (1.0 - q.y * q.y));
  c *= 0.10 + 0.90 * pow(fall, 0.42);
  // The glass itself: a pale window high on the left, and light caught along the inside of the rim.
  vec2 w = (q - vec2(-0.42, 0.66)) / vec2(0.46, 0.20); w.x += w.y * 0.35;
  c += (uAccent * 0.5 + 0.5) * 0.050 * smoothstep(1.05, 0.75, max(abs(w.x), abs(w.y))) * (0.6 + 0.4 * w.y);
  c += uAccent * 0.20 * exp(-pow((edge + 5.0) / 2.6, 2.0)) * (0.55 + 0.45 * q.y);
  // The bezel, lit by the picture.
  vec3 rim = vec3(0.010) + uAccent * (0.085 * exp(-max(edge, 0.0) / 7.0) + 0.016);
  return mix(rim, c, glass);
}`;
let top = 50, bottom = 72, checked = -1;
const terminalFX = createStage({
    key: 'terminal',
    canvasId: 'terminalCanvas',
    // lvh: the height with the browser's own bars hidden, so it doesn't change as they come and go.
    css: 'left:0;top:0;width:100%;height:100%;height:100lvh;',
    mesh: quad, shade: SHADE, eye: 1000, texture: dump, tile: true,
    pose(t, w, h) {
        // The tube fills whatever the two bars leave. Their SIZES only, never where they are: a phone
        // reports positions late or off during a scroll, and the picture jumped when it caught up.
        if (t < checked || t - checked > 0.5) {
            checked = t;
            const tall = (sel) => { const el = document.querySelector(sel); return el ? el.offsetHeight : 0; };
            top = tall('.topbar');
            bottom = tall('.tabbar');
        }
        return { spin: 0, pitch: 0, lean: 0, x: w / 2, y: h / 2, scale: 1, sparks: [], data: [(bottom - top) / 2, (h - top - bottom) / 2, w / 2, 0] };
    },
});
export default terminalFX;
