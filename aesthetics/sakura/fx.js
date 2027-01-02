/**
 * Sakura — drifting petals.
 *
 * A continuous module like Cartomancer's motes (always on, recycled, nothing tied to taps), with one
 * difference: the canvas sits at z-index 0, over the scene but UNDER #app, so petals pass behind
 * the cards and never cross text you're reading.
 *
 * Petals take --accent, re-read twice a second rather than per frame, because picking an accent
 * doesn't reload this module. destroy() releases the frame handle, the canvas and every listener.
 * Nothing falls under prefers-reduced-motion, and the loop pauses while the tab is hidden.
 *
 * Compiled to fx.js via `npm run build:fx` — the .js is committed; see tsconfig.fx.json.
 */
const PETAL_COUNT = 22;
const COLOR_REFRESH_MS = 500;
function rand(min, max) {
    return min + Math.random() * (max - min);
}
function createSakuraFX() {
    let canvas = null;
    let ctx = null;
    let petals = [];
    let rafId = 0;
    let lastFrame = 0;
    let reduceMotion = null;
    let shades = ['#f9b4c8', '#f2809f'];
    let colorAge = Infinity; // forces a read on the first frame
    function sizeCanvas() {
        if (!canvas || !ctx)
            return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(window.innerWidth * dpr);
        canvas.height = Math.floor(window.innerHeight * dpr);
        canvas.style.width = window.innerWidth + 'px';
        canvas.style.height = window.innerHeight + 'px';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function spawn(anywhere) {
        return {
            x: rand(0, window.innerWidth * 1.3), y: anywhere ? rand(0, window.innerHeight) : rand(-60, -10),
            vx: -rand(0.008, 0.026), vy: rand(0.018, 0.042), size: rand(5, 10),
            angle: rand(0, Math.PI * 2), spin: rand(-0.0012, 0.0012),
            flip: rand(0, Math.PI * 2), flipSpeed: rand(0.0008, 0.0022), phase: rand(0, Math.PI * 2), tint: Math.random() < 0.6 ? 0 : 1,
        };
    }
    /** --accent and a paler mix of it with white. Keeps the last shades if it can't be parsed. */
    function refreshColor(dt) {
        colorAge += dt;
        if (colorAge < COLOR_REFRESH_MS)
            return;
        colorAge = 0;
        const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
        if (!m)
            return;
        const rgb = [m[1], m[2], m[3]].map(h => parseInt(h, 16));
        shades = [0.55, 0.15].map(w => `rgb(${rgb.map(v => Math.round(v + (255 - v) * w)).join(',')})`);
    }
    function step(now) {
        if (!ctx || !canvas)
            return;
        const dt = Math.min(now - lastFrame, 50); // a backgrounded tab can hand us a huge gap
        lastFrame = now;
        refreshColor(dt);
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
        for (const p of petals) {
            p.x += (p.vx + Math.sin(now * 0.0007 + p.phase) * 0.016) * dt;
            p.y += p.vy * dt;
            p.angle += p.spin * dt;
            p.flip += p.flipSpeed * dt;
            if (p.y > window.innerHeight + 20 || p.x < -30) {
                Object.assign(p, spawn(false));
                continue;
            }
            const s = p.size;
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.angle);
            ctx.scale(0.35 + 0.65 * Math.abs(Math.cos(p.flip)), 1); // turning over in the air
            ctx.globalAlpha = 0.9;
            ctx.fillStyle = shades[p.tint];
            ctx.beginPath();
            ctx.moveTo(0, s);
            ctx.bezierCurveTo(-s, s * 0.3, -s * 0.9, -s * 0.8, -s * 0.28, -s);
            ctx.lineTo(0, -s * 0.72);
            ctx.lineTo(s * 0.28, -s);
            ctx.bezierCurveTo(s * 0.9, -s * 0.8, s, s * 0.3, 0, s);
            ctx.fill();
            ctx.restore();
        }
        rafId = requestAnimationFrame(step);
    }
    function start() {
        if (rafId !== 0 || (reduceMotion && reduceMotion.matches))
            return;
        lastFrame = performance.now();
        rafId = requestAnimationFrame(step);
    }
    function stop() {
        if (rafId !== 0)
            cancelAnimationFrame(rafId);
        rafId = 0;
    }
    function onVisibility() {
        if (document.hidden)
            stop();
        else
            start();
    }
    return {
        key: 'sakura',
        init(root) {
            if (canvas)
                return; // idempotent
            reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
            const el = document.createElement('canvas');
            el.id = 'sakuraPetalCanvas';
            el.setAttribute('aria-hidden', 'true');
            el.style.cssText = 'position:fixed;left:0;top:0;z-index:0;pointer-events:none;';
            ctx = el.getContext('2d');
            if (!ctx)
                return;
            canvas = el;
            root.appendChild(el);
            sizeCanvas();
            petals = reduceMotion.matches ? [] : Array.from({ length: PETAL_COUNT }, () => spawn(true));
            window.addEventListener('resize', sizeCanvas);
            document.addEventListener('visibilitychange', onVisibility);
            start();
        },
        destroy() {
            stop();
            petals = [];
            window.removeEventListener('resize', sizeCanvas);
            document.removeEventListener('visibilitychange', onVisibility);
            if (canvas)
                canvas.remove();
            canvas = null;
            ctx = null;
            reduceMotion = null;
            colorAge = Infinity;
        },
    };
}
export default createSakuraFX();
