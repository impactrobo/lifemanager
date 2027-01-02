// Draws dump.svg, the memory dump behind Retro Terminal. Run: node aesthetics/terminal/art.gen.js
// Used as a MASK, so its colour is irrelevant: theme.css tints it with the chosen phosphor.
const fs = require('fs'), path = require('path');
let seed = 1984;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const WORDS = ['LIFEMAN', 'READY', 'PUSH', 'SLEEP 8H', 'WATER 2L', 'CHECKSUM', 'DEADLIFT', 'ONWARD', 'RUN 5K', 'SAVED OK'] // 8 bytes a line;
let addr = 0x3f20, text = '';
const LINES = 40, LH = 18;
for (let i = 0; i < LINES; i++) {
  const word = i % 4 === 1 ? WORDS[(i >> 2) % WORDS.length] : '';
  let hex = '', asc = '';
  for (let b = 0; b < 8; b++) {
    const v = word[b] ? word.charCodeAt(b) : Math.floor(rnd() * 256);
    hex += v.toString(16).toUpperCase().padStart(2, '0') + ' ';
    asc += v > 47 && v < 91 && v !== 60 && v !== 62 ? String.fromCharCode(v) : '.';
  }
  const line = addr.toString(16).toUpperCase().padStart(6, '0') + '  ' + hex + ' ' + asc;
  text += `<text x="8" y="${i * LH + 13}" textLength="374" opacity="${word ? 1 : 0.55}">${line}</text>`;
  addr += 8;
}
fs.writeFileSync(path.join(__dirname, 'dump.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" width="390" height="${LINES * LH}" viewBox="0 0 390 ${LINES * LH}" font-family="Menlo,Consolas,monospace" font-size="12" xml:space="preserve">${text}</svg>\n`);
