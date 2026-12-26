import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { firstClassStart, readWinterFlags, readWinterPrefs, winterDefaults, winterEffects, winterPresets, saveWinterFlags, saveWinterPrefs, winterCampaign, winterGreeting, winterPhase, winterStorageKey } from './winter.js';
import { adopt, emptyPet, seasonalNeck } from './pet.js';
afterEach(() => vi.unstubAllGlobals());
const ist = value => new Date(`${value}+05:30`);

describe('winter season', () => {
  it('runs on inclusive IST dates', () => {
    expect(winterCampaign(ist('2026-12-22T23:59:59'))).toBeNull();
    expect(winterCampaign(ist('2026-12-23T00:00:00'))).not.toBeNull();
    expect(winterCampaign(ist('2027-01-31T23:59:59'))).not.toBeNull();
    expect(winterCampaign(ist('2027-02-01T00:00:00'))).toBeNull();
  });
  it('obeys the kill switch, admin dates and single-day events', () => {
    const now = ist('2027-01-10T09:00:00');
    expect(winterCampaign(now, { features: { winterDecor: false } })).toBeNull();
    expect(winterCampaign(now, { winter: { start: '2027-01-11', end: '2027-01-12' } })).toBeNull();
    expect(winterCampaign(now, { winter: { start: '2027-02-01', end: '2027-01-01' } })).toBeNull();
    expect(winterCampaign(now, null)).not.toBeNull();
    expect(winterCampaign(ist('2027-01-26T09:00:00'), {}, { key: 'republic' })).toBeNull();
  });
  it('marks each special day and nothing beside it', () => {
    const occasion = day => winterCampaign(ist(`${day}T09:00:00`)).occasion;
    expect(['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26'].map(occasion)).toEqual([null, 'christmas', 'christmas', null]);
    expect(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'].map(occasion)).toEqual([null, 'newyear', 'newyear', null]);
    expect(['2027-01-13', '2027-01-14', '2027-01-15', '2027-01-16'].map(occasion)).toEqual([null, 'sankranti', 'sankranti', null]);
  });
  it('lights fireworks for one night, 8 PM to 2 AM', () => {
    const lit = at => winterCampaign(ist(at)).fireworks;
    expect(['2026-12-31T19:59:59', '2026-12-31T20:00:00', '2027-01-01T01:59:59', '2027-01-01T02:00:00', '2027-01-01T21:00:00', '2026-12-25T21:00:00'].map(lit)).toEqual([false, true, true, false, false, false]);
  });
  it('keeps one preference key when the first day moves into January', () => {
    const key = start => winterCampaign(ist('2027-01-10T09:00:00'), { winter: { start, end: '2027-01-31' } }).key;
    expect(key('2027-01-02')).toBe(key('2026-12-23'));
  });
  it('remembers the last admin switch for offline and first paint', () => {
    const data = new Map(); vi.stubGlobal('localStorage', { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) });
    expect(readWinterFlags()).toBeNull();
    saveWinterFlags({ features: { winterDecor: false, chat: true } });
    expect(winterCampaign(ist('2027-01-10T09:00:00'), readWinterFlags())).toBeNull();
  });
  it.each([['04:59', 'flakes'], ['05:00', 'fog'], ['10:59', 'fog'], ['11:00', 'clear'], ['16:59', 'clear'], ['17:00', 'flakes']])('%s is %s', (time, phase) => {
    expect(winterPhase(ist(`2027-01-05T${time}:00`))).toBe(phase);
  });
  it('remembers a choice per student and survives bad or blocked storage', () => {
    const data = new Map(); vi.stubGlobal('localStorage', { getItem: k => data.get(k), setItem: (k, v) => data.set(k, v) });
    const a = winterStorageKey('a', 'winter:2026'), b = winterStorageKey('b', 'winter:2026');
    saveWinterPrefs(a, { level: 'off', seen: true });
    expect(readWinterPrefs(a)).toEqual({ level: 'off', seen: true });
    data.set(b, '{"level":"blizzard"}'); expect(readWinterPrefs(b)).toEqual({ level: 'full', seen: false });
    vi.stubGlobal('localStorage', { getItem() { throw new Error(); }, setItem() { throw new Error(); } });
    expect(() => saveWinterPrefs(a, {})).not.toThrow(); expect(readWinterPrefs(a).level).toBe('full');
  });
});

describe('winter rendering limits', () => {
  const evening = winterCampaign(ist('2026-12-23T19:00:00'));
  const heavy = { ...winterDefaults, snowfall: 'heavy' };
  const desktop = { allowed: true, limited: false, small: false, reduced: false };
  it('caps heavy snow and depth on phones and limited devices', () => {
    expect(winterEffects(evening, heavy, desktop)).toMatchObject({ snow: 28, layers: 3, sky: 'aurora' });
    expect(winterEffects(evening, heavy, { ...desktop, small: true })).toMatchObject({ snow: 16, layers: 2 });
    expect(winterEffects(evening, heavy, { ...desktop, limited: true })).toMatchObject({ snow: 8, layers: 1 });
  });
  it('keeps motion restrictions independent of the detail setting', () => {
    const full = { ...heavy, performance: 'full' };
    expect(winterEffects(evening, full, { ...desktop, reduced: true }).motion).toBe(false);
    expect(winterEffects(evening, full, { ...desktop, allowed: false }).motion).toBe(false);
    expect(winterEffects(evening, { ...full, motion: false }, desktop).motion).toBe(false);
  });
  it('respects the snow override even on Christmas', () => {
    const christmas = winterCampaign(ist('2026-12-25T12:00:00'));
    expect(winterEffects(christmas, { ...heavy, snowfall: 'none' }, desktop).snow).toBe(0);
  });
});

describe('winter greetings', () => {
  const foggy = { phase: 'fog', occasion: null };
  it('mentions fog only when it is reported', () => {
    expect(winterGreeting({ campaign: foggy, name: 'Asha', firstClass: '08:00', weatherCode: 45 })).toBe('Foggy start, Asha. First class at 8:00 AM.');
    expect(winterGreeting({ campaign: foggy, name: 'Asha', weatherCode: 0 })).toBe('Winter morning, Asha. Stay warm.');
  });
  it('leaves the usual greetings outside mornings and Christmas', () => {
    expect(winterGreeting({ campaign: { phase: 'clear' }, name: 'Asha' })).toBeNull();
    expect(winterGreeting({ campaign: { phase: 'clear', occasion: 'christmas' } })).toBe('Merry Christmas');
  });
  it('greets the special days, turning over at midnight', () => {
    const say = at => winterGreeting({ campaign: winterCampaign(ist(at)), name: 'Asha' });
    expect(say('2026-12-31T23:59:59')).toBe('Last day of 2026, Asha');
    expect(say('2027-01-01T00:00:00')).toBe('Happy New Year, Asha');
    expect(say('2027-01-14T12:00:00')).toBe('Happy Makar Sankranti, Asha');
  });
  it('finds the first class only before the day has begun, ignoring cancellations', () => {
    const row = (code, start, extra) => ({ type: 'class', date: 'd', section: 'Single', code, start, ...extra });
    const classes = [row('SM', '10:00'), row('SM', '08:00', { type: 'cancelled' }), row('SM', '07:00', { date: 'x' })];
    const first = (hour, list = classes, enrolled = { SM: 'Single' }, provisional) => firstClassStart({ classes: list, enrolled, provisional, todayISO: 'd', now: new Date(2027, 0, 5, hour) });
    expect(first(9)).toBe('10:00');
    expect(first(10)).toBeNull();
    expect(first(9, classes, null)).toBeNull();
    // Only their own courses and section count, unless the section is still unknown.
    const mixed = [row('FT', '08:00'), row('SM', '09:00', { section: 'B' }), row('SM', '11:00', { section: 'A' })];
    expect(first(7, mixed, { SM: 'A' })).toBe('11:00');
    expect(first(7, mixed, { SM: 'A' }, new Set(['SM']))).toBe('09:00');
  });
});

describe('winter muffler', () => {
  const pet = { ...adopt(emptyPet(), 'cat', 'Mithai', new Date()), xp: 100000 };
  const wearing = cosmetics => ({ ...pet, cosmetics: { ...pet.cosmetics, ...cosmetics } });
  it('fills an empty neck slot but never replaces a choice', () => {
    expect(seasonalNeck(pet, { winter: true })).toBe('winter');
    expect(seasonalNeck(pet)).toBeNull();
    expect(seasonalNeck(wearing({ accessory: false }), { winter: true })).toBeNull();
    expect(seasonalNeck(pet, { winter: true, wardrobe: false })).toBeNull();
    expect(seasonalNeck(pet, { winter: true, festive: true })).toBe('diwali');
  });
});

describe('winter contrast (WCAG AA)', () => {
  const css = readFileSync('src/styles/winter.css', 'utf8'), base = readFileSync('src/styles.css', 'utf8');
  const tokens = (source, selector) => {
    const at = source.indexOf(`${selector}{`) >= 0 ? source.indexOf(`${selector}{`) : source.indexOf(`${selector} {`);
    expect(at).toBeGreaterThanOrEqual(0);
    return Object.fromEntries([...source.slice(at, source.indexOf('}', at)).matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})/gi)].map(m => [m[1], m[2]]));
  };
  const lum = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4).reduce((s, c, i) => s + c * [.2126, .7152, .0722][i], 0);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  const light = { ...tokens(base, ':root'), ...tokens(css, 'body.theme-winter.theme-winter') };
  const night = { ...light, ...tokens(css, 'body.theme-winter.theme-evening') };
  const dark = { ...light, ...tokens(base, 'html[data-theme="dark"]'), ...tokens(css, 'html[data-theme="dark"] body.theme-winter.theme-winter') };
  it.each([['light', light], ['light evening', night], ['dark', dark]])('%s', (_, t) => {
    for (const bg of ['--bg', '--surface', '--card', '--card-hi', '--bg-start', '--bg-mid']) {
      for (const fg of ['--text', '--muted', '--live-text', '--blue-text', '--amber-text']) expect(ratio(t[fg], t[bg]), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
    for (const fg of ['--text', '--muted']) expect(ratio(t[fg], t['--bg-end']), `${fg} on --bg-end`).toBeGreaterThanOrEqual(4.5);
    expect(ratio(t['--border-input'], t['--card'])).toBeGreaterThanOrEqual(3);
  });
});

describe('winter scene controls', () => {
  const device = { allowed: true };
  const evening = winterCampaign(new Date('2026-12-26T19:00:00+05:30'));
  it('respects individual switches under reported fog', () => {
    const foggy = { ...device, weatherCode: 45 };
    expect(winterEffects(evening, winterPresets.balanced, foggy)).toMatchObject({ fog: true, stars: true, aurora: true });
    expect(winterEffects(evening, winterPresets.minimal, foggy)).toMatchObject({ fog: false, stars: false, aurora: false, motion: false, snow: 0 });
  });
  it('keeps saver static and device limits in force', () => {
    expect(winterEffects(evening, winterPresets.saver, device)).toMatchObject({ motion: false, saver: true, snow: 8 });
    expect(winterEffects(evening, winterPresets.immersive, { ...device, small: true, reduced: true })).toMatchObject({ motion: false, snow: 16 });
  });
  it('thins snowfall toward the configured end', () => {
    const last = winterCampaign(new Date('2027-01-31T20:00:00+05:30'));
    expect(winterEffects(last, winterPresets.balanced, device).snow).toBe(4);
  });
});
