// Draws comb.svg, lip.webp and cap.webp. Run: node aesthetics/honey/art.gen.js
const fs = require('fs'), path = require('path');
let seed = 606;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const f = n => +n.toFixed(1);
const out = (n, s) => fs.writeFileSync(path.join(__dirname, n), s + '\n');
// Pointy-top cells, 52 wide and 45 per row; 5 x 6 of them so the mix of cells doesn't visibly repeat.
const CW = 52, RH = 45, NX = 5, NY = 6, W = CW * NX, H = RH * NY;
const hex = (cx, cy, r) => { let d = ''; for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i - Math.PI / 2; d += `${i ? 'L' : 'M'}${f(cx + r * Math.cos(a))} ${f(cy + r * Math.sin(a))}`; } return d + 'Z'; };
const cells = {}; let art = '';
const kind = (c, r) => { const k = `${(c + NX) % NX},${(r + NY) % NY}`; if (!(k in cells)) { const v = rnd(); cells[k] = v < 0.6 ? 'honey' : v < 0.82 ? 'wax' : 'empty'; } return cells[k]; };
for (let r = -1; r <= NY; r++) for (let c = -1; c <= NX; c++) {
  const cx = c * CW + (((r % 2) + 2) % 2 ? CW : CW / 2), cy = r * RH + 22, k = kind(c, r);
  art += `<path d="${hex(cx, cy, 27)}" fill="url(#${k})"/>`;
  if (k === 'honey') art += `<path d="M${cx - 15} ${cy - 2}q1-12 13-15q-7 6-9 15q-2 3-4 0z" fill="#fff" fill-opacity=".5"/><circle cx="${cx - 12}" cy="${cy + 7}" r="1.8" fill="#fff" fill-opacity=".45"/>`;
  if (k === 'wax') art += `<path d="M${cx - 12} ${cy - 5}q12-7 24 0M${cx - 13} ${cy + 4}q13 6 26-1" fill="none" stroke="#b97a1e" stroke-opacity=".4" stroke-width="1.5"/>`;
}
for (let r = -1; r <= NY; r++) for (let c = -1; c <= NX; c++) {
  const cx = c * CW + (((r % 2) + 2) % 2 ? CW : CW / 2), cy = r * RH + 22;
  art += `<path d="${hex(cx, cy, 28.6)}" fill="none" stroke="#9c5510" stroke-width="6.5"/><path d="${hex(cx, cy - 0.8, 28.6)}" fill="none" stroke="#f0ac3c" stroke-width="3.6"/>`;
}
out('comb.svg', `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>
<linearGradient id="honey" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3a91c"/><stop offset=".55" stop-color="#d97e08"/><stop offset="1" stop-color="#b65c04"/></linearGradient>
<linearGradient id="wax" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6d48a"/><stop offset="1" stop-color="#dca548"/></linearGradient>
<radialGradient id="empty"><stop offset="0" stop-color="#7d4209"/><stop offset="1" stop-color="#a65d12"/></radialGradient></defs>${art}</svg>`);

// Honey over the header's edge (lip.webp, tiles every 390px) and over a card's (cap.webp), drawn by the
// live scene's own shader so the three match. Needs fx.js built, and Playwright (NODE_PATH=$(npm root -g)).
(async () => {
  const http = require('http'), root = path.join(__dirname, '../..');
  const srv = http.createServer((q, r) => {
    const js = q.url.endsWith('.js');
    r.writeHead(200, { 'content-type': js ? 'text/javascript' : 'text/html' });
    r.end(js ? fs.readFileSync(path.join(root, q.url)) : '<!doctype html><html style="--accent:#d9900a"><body style="margin:0">');
  });
  await new Promise(r => srv.listen(0, r));
  const browser = await require('playwright').chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 3, viewport: { width: 500, height: 200 } });
  page.on('console', m => /shader/.test(m.text()) && console.log(m.text()));
  await page.goto('http://127.0.0.1:' + srv.address().port + '/');
  // strands are [x, tip y, bulb r, neck r]; beads are [x, y, r]
  const bake = async (name, w, h, edge, shadow, strands, beads) => {
    const url = await page.evaluate(async ([w, h, edge, shadow, strands, beads]) => {
      const { createStage } = await import('/aesthetics/shared/stage.js'), { mesh, shader } = await import('/aesthetics/honey/fx.js');
      const N = 12, pad = (a, n) => [...a, ...Array(N - a.length).fill(Array(4).fill(0))].map(v => [...v, 0, 0].slice(0, 4)).flat();
      const s = createStage({ key: 'bake', canvasId: 'bake', css: `left:0;top:0;width:${w}px;height:${h}px;`, mesh, shade: shader(N), eye: 1000, maxDpr: 3,
        pose: () => ({ spin: 0, pitch: 0, lean: 0, x: 0, y: 0, scale: 1, sparks: [], data: [edge, 9999, shadow, 0, ...pad(strands), ...pad(beads)] }) });
      s.init(document.body);
      await new Promise(r => setTimeout(r, 600));
      const u = document.getElementById('bake').toDataURL('image/webp', 0.9);
      s.destroy();
      return u;
    }, [w, h, edge, shadow, strands, beads]);
    fs.writeFileSync(path.join(__dirname, name), Buffer.from(url.split(',')[1], 'base64'));
  };
  await bake('lip.webp', 390, 46, -1, 0.42, [[34, 17, 6, 5], [78, 10, 5, 4.5], [117, 14, 6, 5], [160, 9, 5, 4.5], [196, 18, 6.5, 5], [240, 9, 5, 4], [272, 20, 7, 5], [312, 11, 5.5, 4.5], [352, 16, 6, 5]], []);
  await bake('cap.webp', 92, 26, -60, 0.14, [[22, 8, 4, 3.5], [45, 13, 5, 4], [68, 6, 3.6, 3.2]], [[10, -2, 6], [20, -2, 7], [31, -2, 7], [42, -2, 7.5], [53, -2, 7.5], [64, -2, 7], [74, -2, 6.5], [82, -2, 5]]);
  await browser.close();
  srv.close();
})();
