import { describe, it, expect } from 'vitest';
import {
  STAGES, STORAGE_KEY, normalizeApplication, loadPlacements, savePlacements,
  upcomingDeadlines, stageCounts, mergeTrackerItems, daysBetween, newId,
} from './placements.js';

const app = (o = {}) => normalizeApplication({ company: 'Acme', ...o });
const memory = () => { const m = {}; return { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = v; } }; };

describe('normalizeApplication', () => {
  it('requires a company and defaults the rest', () => {
    expect(normalizeApplication({ role: 'x' })).toBeNull();
    const a = app();
    expect(a.stage).toBe('Applied');
    expect(a.source).toBe('manual');
    expect(a.links).toEqual([]);
  });
  it('rejects bad stages, dates and unsafe links', () => {
    const a = app({ stage: 'Nope', deadline: '12/05/2026', links: [{ label: 'x', url: 'javascript:alert(1)' }, { label: 'ok', url: 'https://a.com' }] });
    expect(a.stage).toBe('Applied');
    expect(a.deadline).toBe('');
    expect(a.links).toHaveLength(1);
  });
  it('generates unique-looking ids', () => {
    expect(newId(1, () => 0.5)).toMatch(/^pl_/);
  });
});

describe('storage', () => {
  it('round-trips and survives corrupt data', () => {
    const s = memory();
    savePlacements([app({ company: 'Z' })], s);
    expect(loadPlacements(s)[0].company).toBe('Z');
    s.setItem(STORAGE_KEY, '{nope');
    expect(loadPlacements(s)).toEqual([]);
  });
});

describe('upcomingDeadlines', () => {
  const items = [
    app({ company: 'Late', deadline: '2026-12-01' }),
    app({ company: 'Soon', deadline: '2026-12-06' }),
    app({ company: 'Far', deadline: '2027-01-30' }),
    app({ company: 'Done', stage: 'Rejected', deadline: '2026-12-05' }),
    app({ company: 'None' }),
  ];
  it('sorts soonest first, flags overdue, hides closed and far', () => {
    const out = upcomingDeadlines(items, '2026-12-04', 14);
    expect(out.map(x => x.app.company)).toEqual(['Late', 'Soon']);
    expect(out[0].overdue).toBe(true);
    expect(out[1].days).toBe(2);
  });
  it('daysBetween is date-only', () => expect(daysBetween('2026-12-04', '2026-12-05')).toBe(1));
});

describe('stageCounts', () => {
  it('counts every stage', () => {
    const c = stageCounts([app({ stage: 'Offer' }), app()]);
    expect(Object.keys(c)).toEqual(STAGES);
    expect(c.Offer).toBe(1);
    expect(c.Applied).toBe(1);
  });
});

describe('mergeTrackerItems', () => {
  it('adds new rows, updates matches, keeps local notes', () => {
    const local = [app({ id: 'a', externalId: 'g1', stage: 'Applied', notes: 'mine' })];
    const merged = mergeTrackerItems(local, [
      { externalId: 'g1', company: 'Acme', stage: 'Interview', deadline: '2026-12-10' },
      { externalId: 'g2', company: 'Beta', stage: 'Test' },
      { company: 'No id' },
    ]);
    expect(merged).toHaveLength(2);
    expect(merged[0]).toMatchObject({ id: 'a', stage: 'Interview', deadline: '2026-12-10', notes: 'mine', source: 'tracker' });
    expect(merged[1]).toMatchObject({ company: 'Beta', source: 'tracker' });
  });
});
