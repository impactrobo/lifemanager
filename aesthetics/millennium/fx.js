/**
 * Millennium Disco — the mirrorball.
 *
 * A sphere of flat mirror tiles, each one reflecting a small made-up room: a few coloured lamps
 * plus uneven darkness. Real ones glitter because every tile is glued on slightly crooked, so each
 * catches a lamp at its own moment as the ball turns. That tiny tilt (TILT) is what sells it, and
 * it's the part a CSS gradient can't do.
 *
 * The canvas is a small square over the corner the ball hangs in, not the whole screen, capped at
 * FPS. It sits at z-index 0: over the room, under #app. theme.css paints ball.svg, a still of the
 * same ball, in the same spot. That's what shows under prefers-reduced-motion (nothing is drawn
 * here at all) or if this module can't load.
 *
 * The lamps are --accent and --good, re-read twice a second because changing vibe doesn't reload
 * the module. destroy() releases the frame handle, the canvas and the listener.
 *
 * Compiled to fx.js via `npm run build:fx` — the .js is committed; see tsconfig.fx.json.
 */
const W = 205, H = 235; // canvas box, pinned to the top right
const CX = 110, CY = 110, R = 85; // must match body::before in theme.css
const STEP = 0.135; // tile size in radians
const TILT = 0.11;
const TURN_MS = 48000; // one full turn
const FPS = 30;
const COLOR_REFRESH_MS = 500;
function unit(x, y, z) {
    const l = Math.hypot(x, y, z);
    return [x / l, y / l, z / l];
}
function parseHex(raw, fallback) {
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(raw.trim());
    return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : fallback;
}
function buildTiles() {
    const tiles = [];
    const rows = Math.round(Math.PI / STEP);
    for (let r = 0; r < rows; r++) {
        const lat0 = -Math.PI / 2 + (r / rows) * Math.PI;
        const lat1 = lat0 + Math.PI / rows;
        const count = Math.max(4, Math.round((2 * Math.PI * Math.cos((lat0 + lat1) / 2)) / STEP));
        for (let c = 0; c < count; c++) {
            tiles.push({
                lat0, lat1, lon: (c / count) * Math.PI * 2, half: Math.PI / count,
                tiltLat: (Math.random() - 0.5) * 2 * TILT, tiltLon: (Math.random() - 0.5) * 2 * TILT,
                tone: 0.72 + Math.random() * 0.5,
            });
        }
    }
    return tiles;
}
function createMillenniumFX() {
    let canvas = null;
    let ctx = null;
    let tiles = [];
    let lamps = [];
    let rafId = 0;
    let lastDraw = 0;
    let angle = 0;
    let colorAge = Infinity; // forces a read on the first frame
    let reduceMotion = null;
    function refreshLamps(dt) {
        colorAge += dt;
        if (colorAge < COLOR_REFRESH_MS)
            return;
        colorAge = 0;
        const cs = getComputedStyle(document.documentElement);
        const a = parseHex(cs.getPropertyValue('--accent'), [255, 122, 24]);
        const g = parseHex(cs.getPropertyValue('--good'), [255, 45, 149]);
        lamps = [
            { dir: unit(-0.55, 0.62, 0.56), color: [255, 252, 244], tight: 26, power: 1.5 },
            { dir: unit(0.75, 0.35, 0.5), color: a, tight: 14, power: 1.25 },
            { dir: unit(-0.8, -0.3, 0.45), color: g, tight: 14, power: 1.2 },
            { dir: unit(0.25, -0.75, 0.6), color: a, tight: 22, power: 0.9 },
            { dir: unit(0.2, 0.9, -0.1), color: g, tight: 18, power: 0.9 },
        ];
    }
    function draw() {
        if (!ctx)
            return;
        ctx.clearRect(0, 0, W, H);
        // The cord and its cap, then the dark grout the tiles are set in.
        ctx.fillStyle = '#8d8790';
        ctx.fillRect(CX - 1, 0, 2, CY - R);
        ctx.fillStyle = '#b9b3bd';
        ctx.fillRect(CX - 9, CY - R - 5, 18, 8);
        ctx.fillStyle = '#0b070c';
        ctx.beginPath();
        ctx.arc(CX, CY, R, 0, Math.PI * 2);
        ctx.fill();
        const glints = [];
        for (const t of tiles) {
            const lon = t.lon + angle;
            const lat = (t.lat0 + t.lat1) / 2;
            if (Math.cos(lat) * Math.cos(lon) < 0.02)
                continue; // round the back
            const nLat = lat + t.tiltLat, nLon = lon + t.tiltLon;
            const nx = Math.cos(nLat) * Math.sin(nLon), ny = Math.sin(nLat), nz = Math.cos(nLat) * Math.cos(nLon);
            // What a viewer straight ahead sees in this tile: the view direction mirrored about its normal.
            const rx = 2 * nz * nx, ry = 2 * nz * ny, rz = 2 * nz * nz - 1;
            const room = 0.5 + 0.5 * Math.sin(rx * 8 + Math.sin(ry * 6) * 2.2);
            const base = (44 + 132 * room * (0.62 + 0.38 * ry)) * t.tone;
            let r = base * 1.02, g = base * 0.98, b = base * 1.08, flash = 0;
            let flashColor = [255, 255, 255];
            for (const l of lamps) {
                const d = rx * l.dir[0] + ry * l.dir[1] + rz * l.dir[2];
                if (d <= 0)
                    continue;
                const wide = Math.pow(d, 4) * 0.34;
                const hot = Math.pow(d, l.tight * 4) * l.power;
                r += l.color[0] * (wide + hot);
                g += l.color[1] * (wide + hot);
                b += l.color[2] * (wide + hot);
                if (hot > flash) {
                    flash = hot;
                    flashColor = l.color;
                }
            }
            const edge = 0.34 + 0.66 * Math.max(0, Math.cos(lat) * Math.cos(lon)); // the rim falls into shade
            r *= edge;
            g *= edge;
            b *= edge;
            if (flash > 0.55) {
                const w = Math.min(1, flash) * 0.75;
                r += (255 - r) * w;
                g += (255 - g) * w;
                b += (255 - b) * w;
            }
            ctx.fillStyle = `rgb(${Math.min(255, r) | 0},${Math.min(255, g) | 0},${Math.min(255, b) | 0})`;
            // Four corners on the sphere, pulled in a little so the grout shows between tiles.
            const la0 = t.lat0 + STEP * 0.07, la1 = t.lat1 - STEP * 0.07;
            const lo0 = lon - t.half * 0.87, lo1 = lon + t.half * 0.87;
            ctx.beginPath();
            ctx.moveTo(CX + R * Math.cos(la0) * Math.sin(lo0), CY - R * Math.sin(la0));
            ctx.lineTo(CX + R * Math.cos(la0) * Math.sin(lo1), CY - R * Math.sin(la0));
            ctx.lineTo(CX + R * Math.cos(la1) * Math.sin(lo1), CY - R * Math.sin(la1));
            ctx.lineTo(CX + R * Math.cos(la1) * Math.sin(lo0), CY - R * Math.sin(la1));
            ctx.fill();
            if (flash > 0.72)
                glints.push({ x: CX + R * nx, y: CY - R * ny, s: Math.min(1.3, flash) * edge, c: flashColor });
        }
        // Sparkle: a small four-point star on each tile that has a lamp dead on.
        ctx.globalCompositeOperation = 'lighter';
        for (const p of glints) {
            const len = 7 + 17 * p.s, w = 1.5;
            ctx.fillStyle = `rgba(${p.c[0]},${p.c[1]},${p.c[2]},${0.1 * p.s})`;
            ctx.beginPath();
            ctx.arc(p.x, p.y, len * 0.4, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = `rgba(255,255,255,${0.85 * Math.min(1, p.s)})`;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y - len);
            ctx.lineTo(p.x + w, p.y - w);
            ctx.lineTo(p.x + len, p.y);
            ctx.lineTo(p.x + w, p.y + w);
            ctx.lineTo(p.x, p.y + len);
            ctx.lineTo(p.x - w, p.y + w);
            ctx.lineTo(p.x - len, p.y);
            ctx.lineTo(p.x - w, p.y - w);
            ctx.fill();
        }
        ctx.globalCompositeOperation = 'source-over';
    }
    function step(now) {
        rafId = requestAnimationFrame(step);
        const dt = now - lastDraw;
        if (dt < 1000 / FPS - 2)
            return;
        lastDraw = now;
        const turn = Math.min(dt, 100); // a backgrounded tab can hand us a huge gap
        angle = (angle + (turn / TURN_MS) * Math.PI * 2) % (Math.PI * 2);
        refreshLamps(turn);
        draw();
    }
    function start() {
        if (rafId !== 0 || (reduceMotion && reduceMotion.matches))
            return;
        lastDraw = performance.now() - 1000;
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
        key: 'millennium',
        init(root) {
            if (canvas)
                return; // idempotent
            reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
            const el = document.createElement('canvas');
            el.id = 'millenniumBallCanvas';
            el.setAttribute('aria-hidden', 'true');
            el.style.cssText = `position:fixed;right:0;top:33px;width:${W}px;height:${H}px;z-index:0;pointer-events:none;`;
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            el.width = Math.round(W * dpr);
            el.height = Math.round(H * dpr);
            ctx = el.getContext('2d');
            if (!ctx)
                return;
            ctx.scale(el.width / W, el.height / H);
            canvas = el;
            root.appendChild(el);
            tiles = buildTiles();
            document.addEventListener('visibilitychange', onVisibility);
            start();
        },
        destroy() {
            stop();
            document.removeEventListener('visibilitychange', onVisibility);
            if (canvas)
                canvas.remove();
            canvas = null;
            ctx = null;
            tiles = [];
            reduceMotion = null;
            colorAge = Infinity;
        },
    };
}
export default createMillenniumFX();
