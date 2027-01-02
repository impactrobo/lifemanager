// Draws the five backdrop sigils, one per mana colour. Run: node aesthetics/cartomancer/art.gen.js
// Each is an outline over a blurred copy of itself. The colour is fixed per file because each symbol
// belongs to one palette (theme.css picks the file from <html data-accent>).
const fs = require('fs'), path = require('path');
const ray = (a, r0, r1, w) => { const p = (r, t) => `${(100 + r * Math.cos(t)).toFixed(1)} ${(100 + r * Math.sin(t)).toFixed(1)}`, t = a * Math.PI / 180; return `M${p(r0, t - w)}Q${p((r0 + r1) / 2, t - w * 0.25)} ${p(r1, t)}Q${p((r0 + r1) / 2, t + w * 0.25)} ${p(r0, t + w)}`; };
const SIGILS = {
  sun: ['#f7e6a8', 'M138 100a38 38 0 1 1-76 0a38 38 0 1 1 76 0ZM127 100a27 27 0 1 1-54 0a27 27 0 1 1 54 0Z'
    + Array.from({ length: 16 }, (_, i) => ray(i * 22.5, 46, i % 2 ? 68 : 90, 0.15)).join('')],
  drop: ['#5cb8f5', 'M100 12C118 48 156 84 156 124A56 56 0 0 1 44 124C44 84 82 48 100 12ZM66 122C66 146 82 160 102 161M128 92C136 104 140 114 140 126M100 62C108 78 122 92 126 106'],
  skull: ['#a874e0', 'M100 16C54 16 28 46 28 84C28 106 36 118 48 126C54 130 56 136 56 144V158Q56 164 62 164H138Q144 164 144 158V144C144 136 146 130 152 126C164 118 172 106 172 84C172 46 146 16 100 16Z'
    + 'M50 90C50 74 64 70 76 74C88 78 90 88 86 98C82 108 72 112 62 108C54 105 50 98 50 90ZM150 90C150 74 136 70 124 74C112 78 110 88 114 98C118 108 128 112 138 108C146 105 150 98 150 90Z'
    + 'M100 108L90 128Q95 132 100 127Q105 132 110 128ZM74 164V182Q74 186 79 186H121Q126 186 126 182V164M87 148V186M100 148V186M113 148V186'],
  flame: ['#ff7038', 'M104 10C112 42 88 54 74 78C70 68 68 62 69 52C46 78 38 100 38 122C38 162 66 188 100 188C136 188 162 162 162 124C162 98 148 82 142 60C138 74 132 80 124 86C128 58 122 30 104 10Z'
    + 'M101.5 104.3C103.1 118.4 93.7 123.0 87.5 132.4C82.8 129.3 81.2 124.6 81.2 119.9C73.4 129.3 70.3 137.1 70.3 144.9C70.3 160.5 82.8 169.8 100 169.8C117.1 169.8 129.6 158.9 129.6 143.3C129.6 132.4 123.4 126.2 121.0 116.8C118.7 123.0 115.6 126.2 111.7 127.7C113.2 118.4 109.3 110.6 101.5 104.3Z'],
  tree: ['#62c466', 'M88 132C70 142 48 136 44 120C26 120 16 104 24 90C14 76 24 58 40 58C42 38 62 28 78 36C88 16 118 16 126 36C144 28 162 40 162 58C178 60 186 78 176 92C184 106 174 120 158 120C152 136 130 142 112 132'
    + 'M88 132C90 150 86 166 66 184M112 132C110 150 114 166 134 184M66 184C80 178 88 178 94 188M134 184C120 178 112 178 106 188M94 188C97 180 103 180 106 188'
    + 'M95 132C94 112 84 104 70 96M105 132C106 110 118 104 134 92M100 130V74M100 96L84 78M100 88L116 70'],
};
for (const [name, [colour, d]] of Object.entries(SIGILS)) fs.writeFileSync(path.join(__dirname, `sigil-${name}.svg`),
  `<svg xmlns="http://www.w3.org/2000/svg" width="260" height="260" viewBox="-15 -15 230 230"><defs><filter id="a" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="6"/></filter><filter id="b" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2"/></filter></defs>`
  + `<g fill="none" stroke="${colour}" stroke-linejoin="round" stroke-linecap="round"><path d="${d}" stroke-width="7" filter="url(#a)" opacity=".8"/><path d="${d}" stroke-width="4" filter="url(#b)" opacity=".7"/></g><path d="${d}" fill="none" stroke="${colour}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/></svg>\n`);
