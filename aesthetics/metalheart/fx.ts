/**
 * Metalheart — chrome cables carrying signals between candy-glass pods, over layered plates.
 *
 * One mesh, four materials, drawn together so the depth sorts itself out:
 *   0  the backdrop: angular plates stacked with shadows and coloured outlines, hex mesh, and a
 *      couple of stray electric arcs. All in the shader, so it follows the accent.
 *   1  the cables, on the same paths cables.svg draws (that file is the record of the layout)
 *   2  chrome fittings: collars and claws
 *   3  the pods: gel-bright glass with a honeycomb set into it
 *
 * Signals run along a lit channel in each cable. A pod flares as one goes through it.
 * Scrolling shifts the cables and each plate by different amounts, which reads as depth.
 *
 * Under prefers-reduced-motion, or without WebGL, theme.css shows still.webp instead.
 * The loop and the cleanup are in ../shared/stage.ts.
 *
 * Compiled to fx.js via `npm run build:fx` — the .js is committed; see tsconfig.fx.json.
 */
import { createStage, facet, rotate, surface } from '../shared/stage.js';
import type { Pose, Spark, Vec3 } from '../shared/stage.js';

/** Paths are in cables.svg's units, 900 x 1600, and get centred with y up. */
const ART_W = 900, ART_H = 1600;
type P = [number, number];
interface Cable { pts: P[]; r: number; z: number; speed: number; }
// Each path is two cubics: start, control, control, middle, control (the first is mirrored), end.
const CABLES: Cable[] = [
  { pts: [[-60, 1180], [200, 1080], [360, 900], [520, 720], [760, 380], [980, 180]], r: 17, z: 20, speed: 210 },
  { pts: [[-60, 1420], [240, 1340], [460, 1120], [600, 880], [820, 480], [980, 320]], r: 11, z: -30, speed: 150 },
  { pts: [[-40, 900], [160, 820], [300, 660], [440, 480], [720, 180], [960, 40]], r: 13, z: -10, speed: 180 },
  { pts: [[960, 700], [700, 760], [520, 900], [380, 1080], [120, 1400], [-40, 1520]], r: 14, z: -60, speed: 165 },
  { pts: [[200, -60], [280, 320], [380, 560], [540, 760], [820, 1080], [960, 1240]], r: 19, z: 58, speed: 240 },
  { pts: [[-60, 1660], [300, 1520], [620, 1260], [780, 940], [900, 620], [940, 440]], r: 12, z: 10, speed: 190 },
];
/** Distance between one signal and the next on a cable. */
const PERIOD = 760;
/** cable, how far along it, half-length, radius */
const PODS = [[2, 0.80, 84, 47], [0, 0.80, 56, 31], [4, 0.62, 100, 56], [3, 0.64, 72, 40], [1, 0.13, 52, 28], [5, 0.44, 64, 35]];

function along(c: Cable, t: number): { p: Vec3; d: P } {
  const [a, b1, b2, m, e1, e] = c.pts, second = t > 0.5, k = second ? t * 2 - 1 : t * 2;
  const q: P[] = second ? [m, [2 * m[0] - b2[0], 2 * m[1] - b2[1]], e1, e] : [a, b1, b2, m], n = 1 - k;
  const at = (i: 0 | 1): number => n * n * n * q[0][i] + 3 * n * n * k * q[1][i] + 3 * n * k * k * q[2][i] + k * k * k * q[3][i];
  const go = (i: 0 | 1): number => 3 * n * n * (q[1][i] - q[0][i]) + 6 * n * k * (q[2][i] - q[1][i]) + 3 * k * k * (q[3][i] - q[2][i]);
  const dx = go(0), dy = -go(1), l = Math.hypot(dx, dy) || 1;
  return { p: [at(0) - ART_W / 2, ART_H / 2 - at(1), c.z + 16 * Math.sin(t * 9 + c.z)], d: [dx / l, dy / l] };
}
/** Arc length against t, so signals run at an even speed. */
const STEPS = 160;
const LENGTHS = CABLES.map(c => {
  const out = [0];
  let last = along(c, 0).p;
  for (let i = 1; i <= STEPS; i++) { const p = along(c, i / STEPS).p; out.push(out[i - 1] + Math.hypot(p[0] - last[0], p[1] - last[1])); last = p; }
  return out;
});
function lengthAt(cable: number, t: number): number {
  const x = Math.max(0, Math.min(STEPS, t * STEPS)), i = Math.min(STEPS - 1, Math.floor(x));
  return LENGTHS[cable][i] + (LENGTHS[cable][i + 1] - LENGTHS[cable][i]) * (x - i);
}
function paramAt(cable: number, s: number): number {
  const l = LENGTHS[cable];
  let i = 0;
  while (i < STEPS - 1 && l[i + 1] < s) i++;
  return (i + (s - l[i]) / (l[i + 1] - l[i])) / STEPS;
}

const mesh: number[] = [];
facet(mesh, 0, [[-2600, -1500, -300], [2600, -1500, -300], [2600, 1500, -300], [-2600, 1500, -300]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
CABLES.forEach((c, i) => surface(mesh, 1 + i / 10, 14, 64, (u, v) => {
  const { p, d } = along(c, v), a = u * Math.PI * 2;
  return [p[0] - d[1] * c.r * Math.cos(a), p[1] + d[0] * c.r * Math.cos(a), p[2] + c.r * Math.sin(a)];
}, (u, v) => [u, lengthAt(i, v)]));
PODS.forEach(([cable, t, half, r], i) => {
  const c = CABLES[cable], { p, d } = along(c, t);
  /** Pod space: x along the cable, then across it, then toward the eye. */
  const place = (x: number, y: number, z: number): Vec3 => [p[0] + d[0] * x - d[1] * y, p[1] + d[1] * x + d[0] * y, p[2] + z];
  const profile = (v: number): number => r * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(v), 2.4)), 0.55);
  surface(mesh, 3 + i / 10, 30, 26, (u, v) => {
    const a = u * Math.PI * 2, x = Math.max(-1, Math.min(1, v * 2 - 1));
    return place(x * half, profile(x) * Math.cos(a), profile(x) * Math.sin(a));
  }, (u, v) => [u * r * 6.28, (v * 2 - 1) * half]);
  for (const end of [-1, 1]) {
    // A collar where the cable goes in: swells, steps down, tapers on to the cable.
    surface(mesh, 2, 22, 30, (u, v) => {
      const a = u * Math.PI * 2, x = half * 0.80 + v * (half * 0.20 + c.r * 2.4);
      const ring = c.r * 1.12 + (r * 0.66 - c.r) * Math.pow(Math.max(0, 1 - v), 1.5) + 2.5 * Math.sin(Math.max(0, v) * 19);
      return place(end * x, ring * Math.cos(a), ring * Math.sin(a));
    });
    // Three claws that lie along the glass and hold it.
    for (let k = 0; k < 3; k++) {
      const turn = k * Math.PI * 2 / 3 + (end > 0 ? 0.5 : 1.55);
      surface(mesh, 2, 8, 12, (u, v) => {
        const a = u * Math.PI * 2, x = 0.94 - 0.82 * v, thick = r * 0.15 * Math.pow(Math.max(0, 1 - v), 0.6) + 0.4;
        const out = profile(x) + thick * 0.35 + thick * Math.cos(a), side = turn + 0.5 * v + (thick * 1.5 * Math.sin(a)) / r;
        return place(end * x * half, out * Math.cos(side), out * Math.sin(side));
      });
    }
  }
});

const SHADE = `
uniform vec4 uData[${PODS.length + 1}];    // first: how far the page has scrolled, 0-1. Then one a pod: how lit it is
vec3 dark() { return uAccent * 0.16 + vec3(0.004, 0.010, 0.014); }
vec3 candy(vec3 a) { return clamp(mix(vec3(dot(a, vec3(0.33))), a, 1.25), 0.0, 1.0); }
// Black chrome: a dark room with a few thin lights in it, so the metal is mostly deep reflection
// and reads as polished from a few clean lines, not from how much white there is.
vec3 room(vec3 r) {
  vec3 c = mix(vec3(0.004, 0.006, 0.009), vec3(0.050, 0.062, 0.074), smoothstep(-0.1, 1.0, r.y));
  float y = r.y + 0.10 * r.x, key = (y - 0.64) / 0.13, low = (y + 0.72) / 0.14;
  c += vec3(0.85) * exp(-key * key) + vec3(0.08, 0.10, 0.12) * smoothstep(0.0, 0.7, y);
  c += candy(uAccent) * 0.55 * exp(-low * low);
  return c;
}
float hexLine(vec2 p, float size, float wide) {
  p /= size; vec2 s = vec2(1.0, 1.7320508), h = s * 0.5;
  vec2 a = mod(p, s) - h, b = mod(p - h, s) - h, g = dot(a, a) < dot(b, b) ? a : b;
  g = abs(g); float d = 0.5 - max(dot(g, vec2(0.5, 0.8660254)), g.x);
  return smoothstep(wide / size, wide / size * 0.35, d);
}
/** Distance to a slab with slanted ends and two corners cut off. */
float plate(vec2 p, vec2 at, vec2 half_, float slant) {
  p -= at; p.x += p.y * slant; vec2 d = abs(p) - half_;
  float box = max(d.x / sqrt(1.0 + slant * slant), d.y);
  return max(box, (p.x + p.y - half_.x - half_.y + 46.0) * 0.7071);
}
void lay(inout vec3 c, float d, vec3 fill, vec3 edge) {
  c *= 1.0 - 0.62 * smoothstep(64.0, 0.0, d) * step(0.0, d);               // shadow it throws on what's below
  c = mix(c, fill, smoothstep(1.2, -1.2, d));
  c += edge * smoothstep(3.0, 1.0, abs(d + 2.0));                           // lit edge
  c += edge * 0.45 * smoothstep(2.2, 0.8, abs(d + 15.0));                   // and a second line inside it
}
float arc(vec2 p, float y, float t, float s) {
  float j = 26.0 * sin(p.x * 0.011 + s) + 13.0 * sin(p.x * 0.037 - t * 1.1 + s * 3.0) + 7.0 * sin(p.x * 0.093 + t * 2.3) + 4.0 * sin(p.x * 0.21 - t * 3.1);
  float d = abs(p.y - y - j * 1.2), head = mod(t * 300.0 + s * 500.0, 2600.0) - 1300.0, on = smoothstep(420.0, 0.0, abs(p.x - head));
  return (1.3 * smoothstep(2.6, 0.6, d) + 0.35 * exp(-d * 0.10)) * on;
}
vec3 backdrop(vec2 p) {
  float scroll = uData[0].x; vec3 tone = candy(uAccent), hot = mix(tone, vec3(1.0), 0.45);
  // The furthest layer glows through the gaps.
  vec3 c = mix(tone * 0.20, tone * 0.50, smoothstep(700.0, -500.0, p.y + 0.5 * p.x));
  c += hot * 0.50 * exp(-dot(p - vec2(210.0, 560.0), p - vec2(210.0, 560.0)) / 70000.0) + hot * 0.42 * exp(-dot(p - vec2(-230.0, -560.0), p - vec2(-230.0, -560.0)) / 90000.0);
  c += hot * 0.16 * hexLine(p + vec2(0.0, scroll * 20.0), 128.0, 3.4);
  vec2 a = p - vec2(0.0, scroll * 34.0), b = p - vec2(0.0, scroll * 62.0), e = p - vec2(0.0, scroll * 96.0);
  float d = plate(a, vec2(-330.0, 330.0), vec2(420.0, 190.0), 0.55);
  lay(c, d, mix(tone * 0.13, tone * 0.30, smoothstep(520.0, 120.0, a.y)) + tone * 0.10 * hexLine(a, 128.0, 3.0), hot * 0.55);
  d = plate(a, vec2(400.0, -190.0), vec2(430.0, 150.0), 0.55);
  lay(c, d, mix(tone * 0.34, tone * 0.14, smoothstep(-40.0, -330.0, a.y)) + tone * 0.14 * hexLine(a, 128.0, 3.0), hot * 0.55);
  d = plate(b, vec2(120.0, 70.0), vec2(250.0, 44.0), 0.55);
  lay(c, d, mix(tone * 0.55, hot * 0.80, smoothstep(-200.0, 240.0, b.x)) * (0.85 + 0.15 * sin(b.y * 1.2)), hot * 0.9);
  d = plate(b, vec2(-380.0, -420.0), vec2(330.0, 92.0), -0.55);
  lay(c, d, dark() + tone * 0.12 * smoothstep(-500.0, -330.0, b.y) + tone * 0.10 * hexLine(b, 64.0, 2.2), hot * 0.7);
  d = plate(e, vec2(480.0, 690.0), vec2(300.0, 60.0), 0.55);
  lay(c, d, dark() * 1.2 + tone * 0.10 * step(0.5, fract(e.x / 9.0)) * step(0.5, fract(e.y / 9.0)), hot * 0.8);
  c += hot * (arc(p, 250.0, uTime * 0.7, 1.0) + arc(p, -520.0, uTime * 0.6, 3.7));
  c *= 0.94 + 0.06 * sin(p.y * 1.6);                                         // scanlines
  return c;
}
vec3 shade(vec3 n, vec3 v) {
  float kind = floor(vMat + 0.01), id = floor((vMat - kind) * 10.0 + 0.5);
  if (kind < 0.5) return backdrop(vObj.xy) * 0.92;
  vec3 r = reflect(-v, n), tone = candy(uAccent), hot = mix(tone, vec3(1.0), 0.55);
  if (kind > 2.5) {
    vec3 body = mod(id, 2.0) < 0.5 ? tone : candy(mix(uAccent, uGood, 0.55));
    float lit = 0.0;
    for (int i = 1; i <= ${PODS.length}; i++) if (abs(float(i) - 1.0 - id) < 0.5) lit = uData[i].x;
    float face = max(dot(n, v), 0.0);
    // Light comes in at the top and pools on the far side, which is what makes it look like a boiled sweet.
    float pool = smoothstep(-0.25, 0.85, dot(n, normalize(vec3(0.25, -0.75, 0.55))));
    vec3 c = body * body * 0.16 + body * 1.10 * pool * pool + mix(body, vec3(1.0), 0.5) * 0.55 * pow(pool, 5.0);
    c += body * body * 0.30 * face * face;
    float cell = hexLine(vUv + vec2(9.0, 4.0), 21.0, 2.6), under = hexLine(vUv + vec2(7.0, 1.5) + n.xy * 5.0, 21.0, 4.0);
    c *= 1.0 - 0.50 * under;
    c = mix(c, mix(body, vec3(1.0), 0.62) * (0.55 + 0.6 * pool), cell * 0.80);
    c += mix(body, vec3(1.0), 0.35) * lit * (0.55 + 0.9 * cell);
    c += vec3(1.0) * smoothstep(0.90, 0.95, dot(n, normalize(vec3(-0.34, 0.66, 0.66)))) * 0.80;          // the wet highlight
    c += hot * 0.9 * pow(1.0 - face, 3.0);
    return c;
  }
  if (kind > 1.5) return 1.0 - exp(-room(r) * 2.0);
  float speed = id < 0.5 ? ${CABLES[0].speed}.0 : id < 1.5 ? ${CABLES[1].speed}.0 : id < 2.5 ? ${CABLES[2].speed}.0 : id < 3.5 ? ${CABLES[3].speed}.0 : id < 4.5 ? ${CABLES[4].speed}.0 : ${CABLES[5].speed}.0;
  // How far behind the last signal this point is.
  float behind = mod(uTime * speed + id * 290.0 - vUv.y, ${PERIOD}.0);
  float pulse = exp(-behind / 62.0) * smoothstep(0.0, 9.0, behind);
  // The cables' lines are placed by position round the tube instead of by reflection. Reflected ones
  // are thinner than a pixel on a cable this slim and break up into dots.
  float q = cos(vUv.x * 6.28319) * (abs(id - 3.0) < 0.5 ? -1.0 : 1.0), key = (q - 0.60) / 0.13, low = (q + 0.84) / 0.10;
  vec3 c = vec3(0.012, 0.016, 0.021) + vec3(0.085, 0.100, 0.115) * smoothstep(-0.2, 0.55, q) * smoothstep(1.0, 0.7, q);
  c += vec3(0.80, 0.86, 0.90) * exp(-key * key) * (0.72 + 0.28 * sin(vUv.y * 0.006 + id * 2.0)) + tone * 0.50 * exp(-low * low);
  float groove = smoothstep(0.052, 0.040, abs(vUv.x - 0.30)), well = smoothstep(0.075, 0.055, abs(vUv.x - 0.30));
  c = mix(c, vec3(0.01), well * 0.85);
  c = mix(c, tone * 0.45, groove);
  c += hot * pulse * (groove * 1.9 + 0.30) + tone * pulse * 0.45;
  return c;
}`;

let pan = 0;
const metalheartFX = createStage({
  key: 'metalheart',
  canvasId: 'metalheartCanvas',
  css: 'left:0;top:0;width:100%;height:100%;',
  mesh, shade: SHADE, eye: 1500,
  pose(t, w, h) {
    pan += (1 - Math.exp(-Math.max(0, window.scrollY) / (h * 1.2)) - pan) * 0.16;
    const scale = Math.max(w / ART_W, h / ART_H) * 1.06;
    const pose: Pose = { spin: 0.035 * Math.sin(t * 0.21), pitch: 0.03 * Math.sin(t * 0.17), lean: 0, x: w / 2, y: h / 2 + 26 - 62 * pan, scale, sparks: [] };
    const data = [pan, 0, 0, 0];
    PODS.forEach(([cable, at], i) => {
      const behind = (((t * CABLES[cable].speed + cable * 290 - lengthAt(cable, at)) % PERIOD) + PERIOD) % PERIOD;
      data.push(0.10 + 0.9 * Math.exp(-behind / 110) + 0.05 * Math.sin(t * 1.3 + i), 0, 0, 0);
    });
    pose.data = data;
    // A small star riding at the front of every signal.
    const sparks: Spark[] = [];
    CABLES.forEach((c, i) => {
      const total = LENGTHS[i][STEPS];
      for (let s = (t * c.speed + i * 290) % PERIOD; s < total; s += PERIOD) {
        const { p } = along(c, paramAt(i, s));
        const q = rotate([p[0] * scale, p[1] * scale, (p[2] + c.r) * scale], pose), near = 1 / (1 - q[2] / 1500);
        sparks.push({ x: pose.x + q[0] * near, y: pose.y - q[1] * near, size: 30, alpha: 0.75, color: [1, 1, 1] });
      }
    });
    pose.sparks = sparks;
    return pose;
  },
});
export default metalheartFX;
