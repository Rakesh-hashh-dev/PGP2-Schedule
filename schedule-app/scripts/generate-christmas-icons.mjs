// Regenerate the Christmas tiles with node scripts/generate-christmas-icons.mjs.
import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const asset = name => new URL('../public/' + name, import.meta.url);
const classic = await readFile(asset('termflow-icon.svg'), 'utf8');
const cap = `
  <defs>
    <linearGradient id="velvet" x1="0" y1="0" x2=".8" y2=".65">
      <stop stop-color="#ffac86"/><stop offset=".32" stop-color="#ff4b46"/>
      <stop offset=".7" stop-color="#ec1536"/><stop offset="1" stop-color="#a60536"/>
    </linearGradient>
    <linearGradient id="wool" x1=".38" y1=".2" x2=".52" y2="1">
      <stop stop-color="#fffdf7"/><stop offset=".65" stop-color="#f2efff"/><stop offset="1" stop-color="#c5bce4"/>
    </linearGradient>
    <radialGradient id="puff" cx=".35" cy=".25" r=".8">
      <stop stop-color="#fff"/><stop offset=".62" stop-color="#fffaf4"/><stop offset="1" stop-color="#ccc3ec"/>
    </radialGradient>
  </defs>
  <g transform="rotate(9 128 65)">
    <path fill="url(#velvet)" d="M75 79 Q83 28 126 17 Q176 2 207 53 L192 62 Q179 44 163 45 L174 77Z"/>
    <path fill="#890a30" d="M163 45 Q171 30 184 33 Q173 33 171 42 Q184 44 197 59 L188 64Z"/>
    <path fill="#ff997b" opacity=".52" d="M89 54 Q97 26 137 21 Q108 31 89 54Z"/>
    <path fill="#b70d34" d="M117 62 Q153 56 162 33 Q163 50 153 58 L172 66Z"/>
    <path fill="#ff6370" d="M170 23 Q192 27 202 48 Q188 32 170 23Z"/>
    <path id="brim" fill="url(#wool)" d="M68 77 Q67 69 77 65 Q79 61 86 61 Q95 54 105 55 Q114 50 125 52 Q136 49 146 53 Q156 51 165 56 Q180 57 182 68 Q186 77 177 82 Q172 86 163 82 Q153 83 146 79 Q136 81 127 78 Q114 82 107 81 Q99 86 92 85 Q82 92 75 88 Q66 86 68 77Z"/>
    <use href="#brim" fill="none" stroke="#341046" stroke-opacity=".18" stroke-width="1.5"/>
    <path fill="#fff" opacity=".8" d="M74 76 Q77 65 90 65 Q108 54 130 56 Q98 61 74 76Z"/>
    <path fill="url(#puff)" d="M189 53 Q188 46 196 45 Q201 39 207 44 Q216 42 217 51 Q224 56 219 63 Q218 72 210 72 Q204 79 197 73 Q188 74 188 65 Q181 59 189 53Z"/>
  </g>`;

function tile(scale, rounded = false) {
  const svg = classic.replace('rx="58"', rounded ? 'rx="58"' : 'rx="0"')
    .replace('<ellipse', '<g transform="translate(128 128) scale(' + scale + ') translate(-128 -128)">\n  <ellipse')
    .replace('translate(34.4,34.4)', 'translate(34.4,54.4)')
    .replace(/    <text .*<\/text>/, '')
    .replace('</svg>', cap + '\n  </g>\n</svg>');
  return svg;
}
await writeFile(asset('termflow-christmas.svg'), tile(1, true));
for (const [file, size, scale] of [
  ['christmas-192.png', 192, 1], ['christmas-512.png', 512, 1],
  ['christmas-maskable.png', 512, .84], ['christmas-apple.png', 180, 1],
  ['christmas-favicon.png', 32, 1.07],
]) {
  await writeFile(asset(file), await sharp(Buffer.from(tile(scale)), { density: 288 }).resize(size, size).png().toBuffer());
}

