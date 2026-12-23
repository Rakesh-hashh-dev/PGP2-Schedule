// The New Year greeting card: a 1200 x 1200 PNG painted entirely on this device.
// Every position is hard-coded or seeded, so the same student gets the same card.
import { istDate } from '../../supabase/functions/_shared/diwali.js';
import { drawVectors } from './diwaliCard.js';

/** The year being welcomed: still next year on 31 December (IST). */
export function newYearFor(now = new Date()) {
  const today = istDate(now);
  return Number(today.slice(0, 4)) + (today.slice(5, 7) === '12' ? 1 : 0);
}

const SIZE = 1200;
const TAU = Math.PI * 2;
const SERIF = 'Georgia, "Noto Serif", "Noto Serif Devanagari", "Nirmala UI", serif';
// Didone faces with lining figures; Georgia's old-style numerals sit unevenly.
const NUMERALS = 'Didot, "Bodoni 72", "Bodoni MT", "Playfair Display", Cambria, "Noto Serif", "Times New Roman", serif';

const graphemes = text => typeof Intl.Segmenter === 'function'
  ? Array.from(new Intl.Segmenter().segment(text), part => part.segment)
  : Array.from(text);

/** Shrinks "From <name>" to fit; only a very long name is cut, between graphemes. */
function fitSender(ctx, name, maxWidth) {
  const clean = String(name ?? '').replace(/\s+/g, ' ').trim() || 'A friend';
  let letters = graphemes(clean).slice(0, 60);
  let size = 46;
  const text = () => `From ${letters.join('')}${letters.length < graphemes(clean).length ? '…' : ''}`;
  const set = () => { ctx.font = `italic ${size}px ${SERIF}`; };
  set();
  while (ctx.measureText(text()).width > maxWidth && size > 28) { size -= 1; set(); }
  while (ctx.measureText(text()).width > maxWidth && letters.length > 1) letters = letters.slice(0, -1);
  return text();
}

// A tiny seeded generator, so stars and snow never move between downloads.
function seeded(seed) {
  let state = seed;
  return () => { state = (state * 48271) % 2147483647; return state / 2147483647; };
}

function disc(ctx, x, y, radius, fill) {
  ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(x, y, radius, 0, TAU); ctx.fill();
}

function glow(ctx, x, y, radius, colour, edge) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, colour); gradient.addColorStop(1, edge);
  disc(ctx, x, y, radius, gradient);
}

function sky(ctx) {
  const gradient = ctx.createLinearGradient(0, 0, 0, SIZE);
  gradient.addColorStop(0, '#050a1b'); gradient.addColorStop(.48, '#0d1a3d'); gradient.addColorStop(.78, '#1d3566'); gradient.addColorStop(1, '#3c5a8e');
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, SIZE, SIZE);
  glow(ctx, 600, 430, 520, 'rgba(84,119,190,.30)', 'rgba(84,119,190,0)');
  glow(ctx, 600, 960, 440, 'rgba(244,205,128,.17)', 'rgba(244,205,128,0)');
  const next = seeded(2027);
  for (let index = 0; index < 190; index++) {
    const x = next() * SIZE, y = next() * 800, r = next();
    disc(ctx, x, y, .5 + r * r * 1.5, `rgba(222,234,255,${(.18 + next() * .5).toFixed(2)})`);
  }
}

function burst(ctx, x, y, radius, rgb, rays, turn) {
  glow(ctx, x, y, radius * 1.05, `rgba(${rgb},.16)`, `rgba(${rgb},0)`);
  ctx.lineCap = 'round';
  for (let index = 0; index < rays; index++) {
    const angle = turn + index * TAU / rays;
    const reach = radius * (index % 2 ? .72 : 1);
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const from = reach * .3, drop = reach * .07;
    const trail = ctx.createLinearGradient(x + cos * from, y + sin * from, x + cos * reach, y + sin * reach + drop);
    trail.addColorStop(0, `rgba(${rgb},0)`); trail.addColorStop(1, `rgba(${rgb},.9)`);
    ctx.strokeStyle = trail; ctx.lineWidth = index % 2 ? 1.6 : 2.4;
    ctx.beginPath(); ctx.moveTo(x + cos * from, y + sin * from);
    ctx.quadraticCurveTo(x + cos * reach * .72, y + sin * reach * .72, x + cos * reach, y + sin * reach + drop); ctx.stroke();
    disc(ctx, x + cos * (reach + 7), y + sin * (reach + 7) + drop, index % 2 ? 2 : 3.2, `rgba(${rgb},.95)`);
  }
  disc(ctx, x, y, 3, `rgba(${rgb},.8)`);
}

function sparkle(ctx, x, y, r, colour) {
  ctx.fillStyle = colour; ctx.beginPath(); ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r); ctx.fill();
}

function divider(ctx, y, half) {
  for (const side of [-1, 1]) {
    const line = ctx.createLinearGradient(600 + side * 26, y, 600 + side * half, y);
    line.addColorStop(0, 'rgba(232,196,128,.95)'); line.addColorStop(1, 'rgba(232,196,128,0)');
    ctx.strokeStyle = line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(600 + side * 26, y); ctx.lineTo(600 + side * half, y); ctx.stroke();
    disc(ctx, 600 + side * 18, y, 2.5, '#e8c480');
  }
  sparkle(ctx, 600, y, 12, '#f6dfae');
}

/** A snow-laden fir: overlapping boughs, each with its own cap of snow. */
function pine(ctx, x, base, height, { dark, mid, snow }) {
  const width = height * .54;
  ctx.fillStyle = dark; ctx.fillRect(x - height * .025, base - height * .14, height * .05, height * .16);
  for (let tier = 0; tier < 5; tier++) {
    const top = base - height + tier * height * .15;
    const bottom = top + height * (.27 + tier * .025);
    const half = width * (.19 + tier * .078);
    const boughs = ctx.createLinearGradient(x - half, top, x + half, bottom);
    boughs.addColorStop(0, mid); boughs.addColorStop(1, dark);
    ctx.fillStyle = boughs; ctx.beginPath(); ctx.moveTo(x, top);
    ctx.quadraticCurveTo(x + half * .42, top + (bottom - top) * .68, x + half, bottom);
    ctx.quadraticCurveTo(x + half * .5, bottom - height * .045, x + half * .28, bottom + height * .006);
    ctx.quadraticCurveTo(x, bottom - height * .04, x - half * .3, bottom + height * .008);
    ctx.quadraticCurveTo(x - half * .55, bottom - height * .045, x - half, bottom);
    ctx.quadraticCurveTo(x - half * .42, top + (bottom - top) * .68, x, top); ctx.fill();
    ctx.fillStyle = snow; ctx.beginPath(); ctx.moveTo(x, top);
    const cap = top + (bottom - top) * .56;
    ctx.quadraticCurveTo(x + half * .22, top + (cap - top) * .72, x + half * .48, cap);
    ctx.quadraticCurveTo(x + half * .26, cap - height * .024, x + half * .12, cap + height * .008);
    ctx.quadraticCurveTo(x - half * .04, cap - height * .035, x - half * .2, cap - height * .004);
    ctx.quadraticCurveTo(x - half * .3, cap - height * .03, x - half * .46, cap - height * .006);
    ctx.quadraticCurveTo(x - half * .2, top + (cap - top) * .7, x, top); ctx.fill();
  }
}

// A smooth ridge through [x, y] points, filled down to the foot of the card.
function ridge(ctx, points, from, to) {
  const top = Math.min(...points.map(point => point[1]));
  const gradient = ctx.createLinearGradient(0, top, 0, SIZE);
  gradient.addColorStop(0, from); gradient.addColorStop(1, to);
  ctx.fillStyle = gradient; ctx.beginPath(); ctx.moveTo(0, SIZE); ctx.lineTo(points[0][0], points[0][1]);
  for (let index = 1; index < points.length; index++) {
    const [x0, y0] = points[index - 1], [x1, y1] = points[index];
    const bend = (x1 - x0) * .5;
    ctx.bezierCurveTo(x0 + bend, y0, x1 - bend, y1, x1, y1);
  }
  ctx.lineTo(SIZE, SIZE); ctx.closePath(); ctx.fill();
}

function snowBall(ctx, x, y, radius) {
  const gradient = ctx.createRadialGradient(x - radius * .35, y - radius * .4, radius * .1, x, y, radius * 1.08);
  gradient.addColorStop(0, '#ffffff'); gradient.addColorStop(.55, '#e8f0fc'); gradient.addColorStop(1, '#93a8d3');
  disc(ctx, x, y, radius, gradient);
}

function line(ctx, colour, width, points) {
  ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.beginPath();
  points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke();
}

/** Keeps the card company when there is no companion to show. */
function snowman(ctx, x, base) {
  line(ctx, '#7d5b49', 6, [[x - 48, base - 108], [x - 92, base - 142], [x - 112, base - 140]]);
  line(ctx, '#7d5b49', 4, [[x - 92, base - 142], [x - 96, base - 164]]);
  line(ctx, '#7d5b49', 6, [[x + 48, base - 108], [x + 90, base - 146], [x + 92, base - 168]]);
  line(ctx, '#7d5b49', 4, [[x + 88, base - 143], [x + 112, base - 148]]);
  snowBall(ctx, x, base - 62, 70);
  snowBall(ctx, x, base - 154, 48);
  for (const y of [base - 82, base - 56, base - 30]) disc(ctx, x, y, 6.5, '#263150');
  for (const side of [-1, 1]) { disc(ctx, x + side * 17, base - 169, 6, '#1f2945'); disc(ctx, x + side * 17 - 2, base - 171, 1.8, '#fff'); disc(ctx, x + side * 29, base - 148, 8, 'rgba(238,140,156,.45)'); }
  ctx.fillStyle = '#ee8c3c'; ctx.beginPath(); ctx.moveTo(x - 4, base - 160); ctx.lineTo(x + 46, base - 147); ctx.lineTo(x - 3, base - 143); ctx.closePath(); ctx.fill();
  // Scarf, then a gold-banded hat.
  line(ctx, '#a84357', 22, [[x - 36, base - 115], [x - 12, base - 105], [x + 14, base - 105], [x + 37, base - 116]]);
  line(ctx, '#a84357', 20, [[x - 22, base - 108], [x - 34, base - 62]]);
  line(ctx, '#e8c480', 3, [[x - 41, base - 75], [x - 23, base - 70]]);
  ctx.fillStyle = '#18213f'; ctx.fillRect(x - 31, base - 245, 62, 52); ctx.fillRect(x - 47, base - 198, 94, 12);
  ctx.fillStyle = '#e8c480'; ctx.fillRect(x - 31, base - 211, 62, 10);
}

function snowfall(ctx) {
  const next = seeded(311);
  for (let index = 0; index < 120; index++) {
    const x = 70 + next() * 1060, y = 70 + next() * 1040, depth = next();
    // Flakes stay faint across the message so it reads cleanly.
    const quiet = x > 190 && x < 1010 && y > 170 && y < 720;
    if (!quiet || index % 5 === 0) disc(ctx, x, y, 1.2 + depth * depth * (quiet ? 1.8 : 3.8), `rgba(240,247,255,${quiet ? .3 : (.35 + depth * .45).toFixed(2)})`);
  }
}

function frame(ctx) {
  ctx.strokeStyle = 'rgba(226,188,120,.9)'; ctx.lineWidth = 2.5; ctx.strokeRect(38, 38, 1124, 1124);
  ctx.strokeStyle = 'rgba(226,188,120,.42)'; ctx.lineWidth = 1; ctx.strokeRect(52, 52, 1096, 1096);
  for (const x of [52, 1148]) for (const y of [52, 1148]) { disc(ctx, x, y, 17, '#0b1634'); sparkle(ctx, x, y, 17, '#f0d294'); }
}

export async function downloadNewYearCard({ name, companionElement, year, share = false }) {
  const canvas = document.createElement('canvas'); canvas.width = SIZE; canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Card downloads are unavailable in this browser.');

  sky(ctx);
  burst(ctx, 168, 262, 88, '242,204,126', 22, .1);
  burst(ctx, 1040, 222, 78, '164,200,255', 18, .35);
  burst(ctx, 1036, 488, 58, '238,168,178', 14, .2);
  burst(ctx, 152, 512, 46, '190,214,255', 12, .05);

  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#fbf3e2'; ctx.font = `italic 80px ${SERIF}`; ctx.fillText('Happy New Year', 600, 238);

  const gold = ctx.createLinearGradient(0, 290, 0, 530);
  gold.addColorStop(0, '#fff6dc'); gold.addColorStop(.38, '#f1d392'); gold.addColorStop(.62, '#c9994f'); gold.addColorStop(.82, '#f3d897'); gold.addColorStop(1, '#b98a45');
  ctx.save(); ctx.shadowColor = 'rgba(240,200,120,.38)'; ctx.shadowBlur = 38;
  ctx.fillStyle = gold; ctx.font = `290px ${NUMERALS}`; ctx.fillText(String(year), 600, 515);
  ctx.restore();
  for (const [x, y, r] of [[300, 318, 15], [905, 372, 19], [878, 536, 9], [330, 512, 10]]) sparkle(ctx, x, y, r, 'rgba(255,240,205,.9)');

  divider(ctx, 582, 300);
  ctx.fillStyle = '#f4e8d2'; ctx.fillText(fitSender(ctx, name, 860), 600, 657);
  ctx.fillStyle = '#bccbea'; ctx.font = `27px ${SERIF}`; ctx.fillText(`Wishing you a kind and bright ${year}.`, 600, 708);

  // Far hills and distant trees, then nearer snow and the framing pines.
  ridge(ctx, [[0, 915], [260, 862], [520, 930], [780, 876], [1010, 915], [1200, 868]], '#5b77ad', '#3a548a');
  const far = { dark: '#1d3560', mid: '#2e4b7c', snow: '#a9bde0' };
  for (const [x, y, h] of [[255, 905, 118], [312, 920, 82], [868, 912, 92], [930, 906, 132], [990, 925, 76]]) pine(ctx, x, y, h, far);
  ridge(ctx, [[0, 965], [220, 935], [470, 985], [720, 942], [960, 978], [1200, 930]], '#c4d5f0', '#7e99c8');
  const near = { dark: '#0b2234', mid: '#1f4a58', snow: '#e6effc' };
  pine(ctx, 196, 1020, 305, near); pine(ctx, 96, 1045, 215, near);
  pine(ctx, 1012, 1012, 325, near); pine(ctx, 1112, 1040, 220, near);
  ridge(ctx, [[0, 1035], [240, 1008], [440, 1048], [600, 1022], [790, 1052], [990, 1010], [1200, 1042]], '#f7faff', '#b4c8ea');

  glow(ctx, 600, 890, 190, 'rgba(255,226,166,.30)', 'rgba(255,226,166,0)');
  ctx.save(); ctx.translate(600, 1030); ctx.scale(1, .16); glow(ctx, 0, 0, 160, 'rgba(46,72,128,.5)', 'rgba(46,72,128,0)'); ctx.restore();
  // The art's own ground shadow sits about 5% above the bottom of its box.
  if (companionElement) await drawVectors(ctx, companionElement, 455, 760, 290);
  else snowman(ctx, 600, 1030);
  for (const [x, y, r] of [[418, 858, 11], [792, 826, 14], [760, 975, 7]]) sparkle(ctx, x, y, r, 'rgba(255,238,196,.95)');

  snowfall(ctx);
  frame(ctx);
  ctx.fillStyle = '#2c4270'; ctx.font = '600 21px system-ui, sans-serif'; ctx.fillText('Made with TermFlow', 600, 1118);

  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Could not create the download. Please try again.');
  if (share && navigator.share) {
    const file = new File([blob], `termflow-new-year-${year}.png`, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ title: `Happy New Year ${year}`, files: [file] });
      return 'shared';
    }
  }
  const url = URL.createObjectURL(blob); const link = document.createElement('a');
  link.href = url; link.download = `termflow-new-year-${year}.png`; document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
