/**
 * Runic — the sword, in 3D.
 *
 * A modelled sword: a six-facet blade with a sunken fuller, a swept guard, a wrapped grip, a
 * pommel and a glowing stone. It is about 1.4 screens long ON PURPOSE. The blade runs up behind
 * the header and the pommel down behind the tab bar, so no end of it is ever seen chopped off;
 * scrolling slides it up a little and brings the pommel into view.
 *
 * It sways about its own length with the rune side always towards you, and every half minute turns
 * right over in one smooth move, so it's never left standing edge-on. The runes come from a small
 * canvas texture, and a pulse of light travels up them.
 *
 * The green is fixed, not --accent, because the wall's lit runes are fixed green SVGs and the two
 * have to agree. Running the loop and cleaning up is all in ../shared/stage.ts. sword.webp is a still
 * of this same sword, shown by theme.css for reduced motion or when WebGL isn't available.
 *
 * Compiled to fx.js via `npm run build:fx` — the .js is committed; see tsconfig.fx.json.
 */
import { createStage, facet, rotate, surface } from '../shared/stage.js';
// Mesh units: the guard is y = 0, the point is y = BLADE, the pommel's foot is about -235.
const BLADE = 960;
const LENGTH = BLADE + 235;
const SWAY_S = 11; // one sway, left and back
const FLIP_EVERY_S = 32; // now and then it turns right over, showing the other face
const FLIP_S = 3;
const SCROLL_RATE = 0.22; // how far the sword travels per px scrolled
const PI2 = Math.PI * 2;
const mesh = [];
// ---- Blade: half of the cross-section, edge to middle, mirrored four ways.
const PROFILE = [[38, 0], [21, 8.5], [17, 4.5], [0, 4.5]];
const taper = (y) => {
    const k = y / BLADE;
    return k < 0.86 ? 1 - 0.26 * k : (1 - 0.26 * 0.86) * Math.sqrt(Math.max(0, (1 - k) / 0.14));
};
// Short rows: the bevel steepens as the blade narrows, and long ones show as steps in the light.
const ROWS = [...Array.from({ length: 34 }, (_, i) => i * 25), 860, 890, 915, 935, 950, BLADE];
for (let r = 0; r + 1 < ROWS.length; r++) {
    const y0 = ROWS[r], y1 = ROWS[r + 1], w0 = taper(y0), w1 = taper(y1);
    for (let i = 0; i + 1 < PROFILE.length; i++)
        for (const sx of [1, -1])
            for (const sz of [1, -1]) {
                const [xa, za] = PROFILE[i], [xb, zb] = PROFILE[i + 1];
                const c = (x, z, y, w) => [sx * x * w, y, sz * z * Math.min(1, w * 1.3)];
                const u = (x) => 0.5 + (sx * sz * x) / 36; // sz flips it so the runes read true on both faces
                facet(mesh, i === 2 ? 1 : 0, [c(xa, za, y0, w0), c(xb, zb, y0, w0), c(xb, zb, y1, w1), c(xa, za, y1, w1)], [[u(xa), y0 / BLADE], [u(xb), y0 / BLADE], [u(xb), y1 / BLADE], [u(xa), y1 / BLADE]]);
            }
}
// ---- Guard: an oval bar swept along a shallow curve, pinched then flared at the tips.
surface(mesh, 2, 56, 20, (u, v) => {
    const k = u * 2 - 1, a = v * PI2, e = Math.abs(k);
    const thick = (19 - 12 * e + 15 * Math.pow(e, 9)) * Math.sqrt(Math.max(0, 1 - Math.pow(e, 40)));
    return [k * 146, -8 - 46 * Math.pow(e, 2.4) + thick * Math.cos(a), thick * 0.82 * Math.sin(a)];
});
// ---- Collar, grip with its spiral wrap, pommel.
surface(mesh, 2, 20, 8, (u, v) => [22 * Math.cos(u * PI2), -18 - 16 * v, 17 * Math.sin(u * PI2)]);
surface(mesh, 3, 28, 90, (u, v) => {
    const a = u * PI2, y = -30 - 152 * v;
    const r = 13.5 + 2.5 * Math.sin(v * Math.PI) + 1.9 * Math.abs(Math.sin(y * 0.17 + a / 2));
    return [r * Math.cos(a), y, r * 0.86 * Math.sin(a)];
});
surface(mesh, 2, 20, 6, (u, v) => [18 * Math.cos(u * PI2), -180 - 9 * v, 15 * Math.sin(u * PI2)]);
surface(mesh, 2, 32, 20, (u, v) => {
    const a = u * PI2, b = v * Math.PI, r = Math.sin(b);
    return [28 * r * Math.cos(a), -208 + 27 * Math.cos(b), 17 * r * Math.sin(a)];
});
// ---- The stones: through the guard, and through the pommel.
for (const [y, s, z] of [[-8, 11, 20], [-208, 10, 19]])
    surface(mesh, 4, 20, 12, (u, v) => {
        const a = u * PI2, b = v * Math.PI;
        return [s * Math.sin(b) * Math.cos(a), y + s * 1.25 * Math.sin(b) * Math.sin(a), z * Math.cos(b)];
    });
/** Elder Futhark in the same 40 x 60 stave box as runes.gen.js. Red is the cut, green its glow. */
const STAVES = ['M14 60V10M2 22L14 8L26 22', 'M8 0V60M8 8L24 16M8 24L24 32', 'M14 60V16M14 16L2 2M14 16L26 2',
    'M8 0V60M8 2L24 12L8 24M8 24L26 58', 'M26 2L10 18L26 34L10 50', 'M6 4V56M30 4V56M6 4L30 56M6 56L30 4',
    'M8 0V60M8 14L22 24L8 34', 'M18 4L30 26L18 48L6 26Z', 'M6 0V60M30 0V60M6 22L30 38', 'M18 2L30 18L18 34L6 18ZM12 30L4 58M24 30L32 58',
    'M8 0V60M8 10L26 2M8 26L26 18', 'M4 4L32 56M32 4L4 56', 'M8 0V60M8 4L24 14L8 24M8 28L24 40L8 52'];
function runeTexture() {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 2048;
    const g = c.getContext('2d');
    if (!g)
        return c;
    g.fillStyle = '#000';
    g.fillRect(0, 0, c.width, c.height);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.globalCompositeOperation = 'lighter';
    const pitch = 142;
    STAVES.forEach((d, i) => {
        g.save();
        // Canvas row 0 is v = 0, the guard end, so each stave is drawn upside down to stand up on the blade.
        g.translate(32, 120 + i * pitch);
        g.scale(1.05, -1.25);
        g.translate(-17, -30);
        const p = new Path2D(d);
        for (const [w, a] of [[20, 0.10], [14, 0.16], [9, 0.28]]) {
            g.strokeStyle = `rgba(0,255,0,${a})`;
            g.lineWidth = w;
            g.stroke(p);
        }
        g.strokeStyle = '#f00';
        g.lineWidth = 4.2;
        g.stroke(p);
        g.restore();
    });
    return c;
}
const SHADE = `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
const vec3 RUNE = vec3(0.25, 0.95, 0.55);
vec3 room(vec3 r) {
  vec3 c = mix(vec3(0.035, 0.045, 0.05), vec3(0.34, 0.39, 0.42), smoothstep(-0.5, 0.9, r.y * 0.6 + r.x * -0.5));
  c += vec3(0.80, 0.88, 0.92) * smoothstep(0.24, 0.05, abs(r.x + 0.50)) * smoothstep(-0.9, 0.1, r.y); // window, left
  c += vec3(0.55, 0.60, 0.64) * smoothstep(0.16, 0.03, abs(r.x - 0.68));                            // slit, right
  c += RUNE * 0.26 * smoothstep(0.1, -0.7, r.y);                                                     // light from below
  return c;
}
vec3 shade(vec3 n, vec3 v) {
  float m = floor(vMat + 0.5);
  float beat = 0.5 + 0.5 * sin(uTime * 0.9);
  if (m > 3.5) { // stone
    float f = max(dot(n, v), 0.0);
    return RUNE * (0.25 + 0.75 * pow(f, 1.5)) * (0.75 + 0.45 * beat) + vec3(0.9) * pow(max(dot(reflect(-v, n), normalize(vec3(-0.5, 0.6, 0.62))), 0.0), 40.0);
  }
  if (m > 2.5) { // leather
    float wrap = abs(sin(vObj.y * 0.17 + atan(vObj.z, vObj.x) * 0.5));
    float d = max(dot(n, normalize(vec3(-0.55, 0.45, 0.7))), 0.0);
    vec3 c = mix(vec3(0.05, 0.028, 0.015), vec3(0.36, 0.215, 0.115), smoothstep(0.05, 0.6, wrap));
    return c * (0.25 + 1.15 * d) + vec3(0.22, 0.17, 0.12) * pow(d, 14.0) + RUNE * 0.05;
  }
  vec3 nn = n;
  if (m < 1.5) { // hammered, folded steel
    float fold = noise(vec2(vObj.x * 0.10 + 3.0 * noise(vObj.xy * vec2(0.03, 0.012)), vObj.y * 0.035) * 3.0);
    nn = normalize(n + vec3((fold - 0.5) * 0.022, (noise(vObj.xy * vec2(0.9, 0.05)) - 0.5) * 0.03, 0.0));
    vec3 c = room(reflect(-v, nn)) * vec3(0.86, 0.94, 1.0);
    c *= 0.72 + 0.42 * fold;
    float wave = fract(uTime / 7.0) * 1.7 - 0.25;
    float lit = 0.42 + 0.20 * beat + 1.5 * exp(-49.0 * (vUv.y - wave) * (vUv.y - wave));
    if (m > 0.5) { // the fuller, with its runes
      c = min(c, vec3(0.5)) * 0.26;
      vec3 t = texture2D(uTex, vUv).rgb;
      c = mix(c, c * 0.25, t.r) + RUNE * t.g * lit * 0.85 + mix(RUNE, vec3(1.0), 0.55) * t.r * lit;
    } else {
      c += RUNE * 0.10 * lit;
      c += vec3(0.30) * smoothstep(34.0, 38.0, abs(vObj.x) / max(0.3, 1.0 - 0.26 * vObj.y / ${BLADE}.0)); // honed edge
    }
    return 1.0 - exp(-c * 1.35);
  }
  vec3 c = room(reflect(-v, n)) * vec3(0.95, 0.97, 1.0) + 0.05; // silver fittings
  c += RUNE * 0.16 * smoothstep(90.0, 0.0, abs(vObj.x)) * (0.6 + 0.4 * beat);
  return 1.0 - exp(-c * 1.5);
}`;
let drift = 0;
export default createStage({
    key: 'runic',
    canvasId: 'runicSwordCanvas',
    css: 'left:0;top:0;width:min(100%,560px);height:100%;'
        + 'background:radial-gradient(190px 46% at 176px 46%, rgba(79,224,140,0.24), rgba(79,224,140,0) 100%);',
    mesh, shade: SHADE, eye: 1500, texture: runeTexture,
    pose(t, _w, h) {
        const want = Math.min(window.scrollY * SCROLL_RATE, h * 0.3);
        drift += (want - drift) * 0.16;
        const k2 = Math.min(1, (t % FLIP_EVERY_S) / FLIP_S), flip = t < FLIP_EVERY_S ? 0 : k2 * k2 * (3 - 2 * k2);
        const scale = (h * 1.42) / LENGTH;
        const pose = { spin: 0.1 + 0.62 * Math.sin((t / SWAY_S) * PI2) + flip * Math.PI, pitch: 0.05, lean: -0.055 + 0.012 * Math.sin(t * 0.5),
            x: 6 + 150 * scale, y: h * 0.7 - drift + 5 * Math.sin(t * 0.8), scale, sparks: [] };
        // A glint that runs up whichever edge is nearer the window.
        const k = (t / 9) % 1, y = k * BLADE * 0.9;
        const p = rotate([-38 * taper(y) * Math.sign(Math.cos(pose.spin)), y, 0], pose);
        pose.sparks.push({ x: pose.x + p[0] * scale, y: pose.y - p[1] * scale, size: 54,
            alpha: 0.8 * Math.sin(k * Math.PI) * Math.abs(Math.cos(pose.spin)), color: [0.6, 1, 0.8] });
        return pose;
    },
});
