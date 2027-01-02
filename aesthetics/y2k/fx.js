/**
 * Y2K Chrome — liquid metal behind the app, and light that slides over the cards as you scroll.
 *
 * THE METAL. Drops of mercury that drift, merge and split. There's no mesh to them: the one quad
 * covers the screen and the shader works out the surface. Each drop is a sphere, and a soft minimum
 * joins neighbours into one skin. The neat part is that the blended centre it produces gives both
 * the height and the normal exactly, so a pixel costs one pass over the drops and no ray marching.
 *
 * THE CARDS. Each card's background is a window onto chrome.webp, the room it reflects. Here we
 * write where the card is on screen (--y2k-ry, px) whenever that changes, and theme.css turns it into
 * a background position, so reflections run across the metal as it moves. Only cards on screen are
 * touched, and nothing runs while the page is still. Without this module the cards are still
 * chrome, just with a reflection that stays put.
 *
 * Under prefers-reduced-motion neither half runs; theme.css shows metal.webp, a still of the drops.
 * The loop and the cleanup for the metal are in ../shared/stage.ts.
 *
 * Compiled to fx.js via `npm run build:fx` — the .js is committed; see tsconfig.fx.json.
 */
import { createStage, facet } from '../shared/stage.js';
// ---- The metal ----
/** Path of each drop: centre x, y as a share of the screen; reach x, y; speeds; phase; radius px. */
const DROPS = [
    [0.22, 0.20, 0.26, 0.10, 0.19, 0.27, 0.0, 58], [0.66, 0.17, 0.24, 0.09, 0.23, 0.17, 1.9, 44],
    [0.82, 0.46, 0.16, 0.20, 0.17, 0.21, 3.1, 52], [0.20, 0.55, 0.18, 0.18, 0.21, 0.16, 4.4, 46],
    [0.52, 0.74, 0.34, 0.10, 0.15, 0.22, 0.8, 68], [0.50, 0.40, 0.40, 0.26, 0.11, 0.19, 2.6, 34],
    [0.35, 0.86, 0.28, 0.08, 0.25, 0.20, 5.2, 36], [0.74, 0.80, 0.22, 0.14, 0.20, 0.26, 3.9, 30],
    [0.50, 0.50, 0.46, 0.44, 0.13, 0.15, 1.2, 20], [0.50, 0.50, 0.44, 0.40, 0.16, 0.12, 4.0, 15],
    [0.60, 0.60, 0.38, 0.34, 0.22, 0.18, 5.7, 12], [0.30, 0.34, 0.28, 0.28, 0.27, 0.23, 2.1, 17],
    [0.70, 0.30, 0.28, 0.24, 0.24, 0.29, 0.4, 11], [0.44, 0.92, 0.42, 0.06, 0.18, 0.31, 3.5, 24],
];
/** Now and then the whole lot is drawn into one heaving mass, then flung apart again. */
const GATHER_EVERY_S = 38, GATHER_AT_S = 16, GATHER_S = 11;
/** And a bar of light runs down the screen, over the metal and the cards at once. */
const SWEEP_EVERY_S = 12, SWEEP_AT_S = 4, SWEEP_S = 2.4;
const SLANT = 0.35; // the bar leans: it lies along y + SLANT * x. theme.css uses the same angle
const quad = [];
facet(quad, 0, [[-3000, -3000, 0], [3000, -3000, 0], [3000, 3000, 0], [-3000, 3000, 0]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
const SHADE = `
uniform vec4 uData[${DROPS.length + 1}];   // drops: x, y from the middle of the screen, radius. Last: where the light bar is
vec3 room(vec3 r) {
  float bend = 0.10 * sin(r.x * 3.2 + uTime * 0.35) + 0.018 * sin(r.x * 9.0 - r.y * 5.0);
  float h = r.y + bend;
  vec3 sky = mix(vec3(1.15, 1.22, 1.30), vec3(0.20, 0.24, 0.31), smoothstep(0.02, 0.62, h));
  vec3 floor_ = mix(vec3(0.02, 0.022, 0.035), vec3(0.62, 0.60, 0.72), smoothstep(-0.10, -0.80, h));
  vec3 c = mix(floor_, sky, smoothstep(-0.012, 0.012, h));
  c += vec3(2.4) * smoothstep(0.13, 0.03, abs(h - 0.66)) * smoothstep(0.75, 0.25, abs(r.x + 0.15));   // softbox overhead
  c += vec3(0.9) * smoothstep(0.05, 0.0, abs(h + 0.46)) * smoothstep(0.7, 0.3, abs(r.x - 0.1));      // and its bounce
  c += uAccent * 0.8 * smoothstep(0.16, 0.0, abs(r.x - 0.82 + 0.1 * r.y));
  return c;
}
vec3 shade(vec3 n0, vec3 v) {
  vec2 p = vPos.xy, mid = vec2(0.0);
  float sum = 0.0, near = 1e9;
  const float T = 2100.0;                                 // how eagerly drops join, px squared
  for (int i = 0; i < ${DROPS.length}; i++) { vec2 d = p - uData[i].xy; near = min(near, dot(d, d) - uData[i].z * uData[i].z); }
  if (near > 16000.0) { gAlpha = 0.0; return vec3(0.0); }
  for (int i = 0; i < ${DROPS.length}; i++) {
    vec2 d = p - uData[i].xy;
    float w = exp(-(dot(d, d) - uData[i].z * uData[i].z - near) / T);
    sum += w; mid += w * uData[i].xy;
  }
  float q = near - T * log(sum);                          // soft minimum of (distance^2 - radius^2)
  vec2 out_ = p - mid / sum;                              // half its gradient, so also the normal
  float skin = -q / (2.0 * length(out_) + 0.01);          // about how far inside the edge, px
  gAlpha = clamp(skin * 1.4, 0.0, 1.0);
  if (gAlpha <= 0.0) return vec3(0.0);
  vec3 n = normalize(vec3(out_, sqrt(max(-q, 0.0)) + 0.5));
  n = normalize(n + 0.035 * vec3(sin(p.y * 0.055 + uTime * 0.9) + sin(p.x * 0.03 - uTime * 0.6), sin(p.x * 0.05 - uTime * 0.7), 0.0));
  float face = max(n.z, 0.0);
  vec3 c = room(reflect(vec3(0.0, 0.0, -1.0), n));
  // Oil on the surface: the film looks thicker at a slant, so its colour runs in rings to the edge.
  vec3 film = 0.5 + 0.5 * cos(6.2832 * (1.35 * (1.0 - face) + 0.0016 * p.y + vec3(0.0, 0.33, 0.67)));
  c = mix(c, c * (0.35 + 1.5 * film) + film * 0.06, smoothstep(0.05, 0.75, 1.0 - face) * 0.62);
  // The bar of light, bent by the curve of the metal it runs over.
  float bar = -p.y + ${SLANT} * p.x - uData[${DROPS.length}].x + 70.0 * n.y - 40.0 * n.x;
  c += vec3(2.6) * exp(-bar * bar / 900.0) + film * 1.1 * exp(-bar * bar / 9000.0);
  c = 1.0 - exp(-c * 1.25);
  return c * gAlpha;
}`;
let lastScroll = 0;
let push = 0; // where scrolling has shoved the metal, px; springs back
const metal = createStage({
    key: 'y2k',
    canvasId: 'y2kMetalCanvas',
    css: 'left:0;top:0;width:100%;height:100%;',
    mesh: quad, shade: SHADE, eye: 1000, maxDpr: 1.5,
    pose(t, w, h) {
        const data = [];
        const y = window.scrollY, moved = Math.abs(y - lastScroll) > h ? 0 : y - lastScroll; // a new screen isn't a shove
        lastScroll = y;
        push = (push + moved * 0.35) * 0.9;
        push = Math.max(-110, Math.min(110, push));
        const since = (t - GATHER_AT_S + GATHER_EVERY_S) % GATHER_EVERY_S / GATHER_S;
        // Eases in like gravity, hangs, then lets go fast.
        const pull = t < GATHER_AT_S || since > 1 ? 0 : 0.86 * Math.pow(Math.sin(Math.PI * Math.pow(since, 0.8)), 1.6);
        const homeX = w * 0.16 * Math.sin(t * 0.5), homeY = h * 0.12 * Math.sin(t * 0.37);
        for (const [cx, cy, rx, ry, sx, sy, ph, r] of DROPS) {
            const x = w * (cx - 0.5 + rx * Math.sin(t * sx + ph)), y0 = -h * (cy - 0.5 + ry * Math.sin(t * sy + ph * 1.7));
            data.push(x + (homeX - x) * pull, y0 + (homeY - y0) * pull + push * (1.3 - r / 90), r * (1 + 0.06 * Math.sin(t * 0.8 + ph * 3)), 0);
        }
        const k = ((t - SWEEP_AT_S + SWEEP_EVERY_S) % SWEEP_EVERY_S) / SWEEP_S;
        const on = t >= SWEEP_AT_S && k <= 1, reach = h / 2 + SLANT * w / 2 + 160;
        const bar = on ? (k * 2 - 1) * reach : 1e5; // from the middle of the screen, like the drops
        data.push(bar, 0, 0, 0);
        light.sweep(on ? bar + h / 2 + SLANT * w / 2 : null);
        return { spin: 0, pitch: 0, lean: 0, x: w / 2, y: h / 2, scale: 1, sparks: [], data };
    },
});
// ---- The cards ----
const CARDS = '.panel, .entry-card, .note-card, .chart-wrap, .workout-cell, .superset-group, .modal-box, .aesthetic-card, .log-chip';
const PROP = '--y2k-ry';
const BAR = '--y2k-bar-y'; // where the light bar crosses this card; theme.css draws it 300px tall
function createCardLight() {
    let rafId = 0;
    let sweeping = false;
    let watcher = null;
    let reduceMotion = null;
    function update() {
        rafId = 0;
        const cards = document.querySelectorAll(CARDS);
        const h = window.innerHeight;
        // Read every position first, then write, so the browser lays the page out once.
        const moves = [];
        cards.forEach(el => {
            const r = el.getBoundingClientRect();
            if (r.bottom < -40 || r.top > h + 40 || !r.width)
                return;
            const at = Math.round(r.top) + 'px';
            if (el.style.getPropertyValue(PROP) !== at)
                moves.push([el, at]);
        });
        for (const [el, at] of moves)
            el.style.setProperty(PROP, at);
    }
    function queue() {
        if (rafId === 0 && !document.hidden)
            rafId = requestAnimationFrame(update);
    }
    function clear(prop) {
        document.querySelectorAll(CARDS).forEach(el => el.style.removeProperty(prop));
    }
    return {
        /** Called with each frame of the metal, so the two stay in step. null: no bar on screen. */
        sweep(at) {
            if (at === null) {
                if (sweeping) {
                    sweeping = false;
                    clear(BAR);
                }
                return;
            }
            sweeping = true;
            const rects = Array.from(document.querySelectorAll(CARDS), el => ({ el, r: el.getBoundingClientRect() }));
            for (const { el, r } of rects) {
                const y = at - SLANT * (r.left + r.width / 2) - r.top;
                if (r.width && y > -220 && y < r.height + 220)
                    el.style.setProperty(BAR, Math.round(y - 150) + 'px');
                else if (el.style.getPropertyValue(BAR))
                    el.style.removeProperty(BAR);
            }
        },
        start() {
            if (watcher)
                return;
            reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
            if (reduceMotion.matches)
                return;
            // Capture, so a scrolling sheet inside the page counts too.
            document.addEventListener('scroll', queue, { passive: true, capture: true });
            window.addEventListener('resize', queue);
            // Every render replaces #app's contents, and the new cards need placing.
            watcher = new MutationObserver(queue);
            watcher.observe(document.body, { childList: true, subtree: true });
            queue();
        },
        stop() {
            if (rafId !== 0)
                cancelAnimationFrame(rafId);
            rafId = 0;
            document.removeEventListener('scroll', queue, { capture: true });
            window.removeEventListener('resize', queue);
            if (watcher)
                watcher.disconnect();
            watcher = null;
            sweeping = false;
            clear(PROP);
            clear(BAR);
        },
    };
}
const light = createCardLight();
const y2kFX = {
    key: 'y2k',
    init(root) { metal.init(root); light.start(); },
    destroy() { light.stop(); metal.destroy(); },
};
export default y2kFX;
