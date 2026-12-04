import { describe, it, expect } from 'vitest';
import {
  nextTermNumber, romanToInt, intToRoman, preflightFeed, preflightFindings, archiveInstructions,
  loadProgress, saveProgress, stepProgress, itemKey, ROLLOVER_STEPS,
} from './termRollover.js';

const memory = () => { const m = {}; return { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = v; } }; };

describe('roman terms', () => {
  it('increments', () => {
    expect(nextTermNumber('V')).toBe('VI');
    expect(nextTermNumber('IV')).toBe('V');
    expect(nextTermNumber('IX')).toBe('X');
    expect(nextTermNumber('nope')).toBeNull();
    expect(romanToInt('VI')).toBe(6);
    expect(intToRoman(9)).toBe('IX');
  });
});

describe('preflightFeed', () => {
  const feed = {
    TERM: { start: '2027-01-05', end: '2027-03-30', number: 'VI' },
    LEGEND: { AAA: {}, BBB: {}, CCC: {} },
    CLASSES: [
      { type: 'class', code: 'AAA', section: 'A' },
      { type: 'class', code: 'BBB', section: 'C' },
      { type: 'class', code: 'ZZZ', section: 'B' },
      { type: 'holiday', section: '' },
    ],
    STUDENTS: { s1: { AAA: 'A', BBB: 'Single' }, s2: { AAA: 'B', BBB: '' } },
  };
  const report = preflightFeed(feed, {
    areaMap: { AAA: 'F&A', OLD: 'OPS' }, singleCodes: ['AAA', 'GONE'],
    endTermWindow: { from: '2026-12-11', to: '2026-12-20' },
  });
  it('flags unexpected sections and zero-enrolment courses', () => {
    expect(report.unexpectedSections).toEqual(['C', '(blank)']);
    expect(report.zeroEnrolment).toEqual(['CCC']);
    expect(report.enrolments).toMatchObject({ AAA: 2, BBB: 1, CCC: 0 });
  });
  it('flags term-specific leftovers', () => {
    expect(report.classesNotInLegend).toEqual(['ZZZ']);
    expect(report.missingAreas).toEqual(['BBB', 'CCC']);
    expect(report.staleAreas).toEqual(['OLD']);
    expect(report.staleSingleCodes).toEqual(['GONE']);
    expect(report.endTermProblem).toMatch(/outside/);
  });
  it('turns findings into levels', () => {
    const levels = preflightFindings(report).map(f => f.level);
    expect(levels).toContain('error');
    expect(levels).toContain('warn');
    const clean = preflightFeed({ TERM: { start: '2026-12-01', end: '2026-12-30' }, LEGEND: { A: {} }, CLASSES: [{ type: 'class', code: 'A', section: 'Single' }], STUDENTS: { s: { A: 'Single' } } },
      { areaMap: { A: 'x' }, singleCodes: [], endTermWindow: { from: '2026-12-11', to: '2026-12-20' } });
    expect(preflightFindings(clean)).toEqual([{ level: 'ok', text: 'No problems found.' }]);
  });
  it('treats an empty feed as an error', () => {
    expect(preflightFindings(preflightFeed({}))[0].level).toBe('error');
  });
});

describe('archiveInstructions', () => {
  it('builds the file name and index entry', () => {
    const out = archiveInstructions({ term: { start: 's', end: 'e', number: 'V' }, legend: { BAV: { name: 'Biz', credits: '3', area: 'F&A' } } });
    expect(out.file).toBe('term5.js');
    expect(out.entry).toContain('number: "V"');
    expect(out.entry).toContain('BAV: {"name":"Biz","credits":"3","area":"F&A"}');
    expect(out.entry).toContain('import("./term5.js")');
    expect(out.commands).toContain('src/data/archive/term5.js');
  });
});

describe('progress', () => {
  it('persists per term and counts steps', () => {
    const s = memory();
    saveProgress('VI', { [itemKey('archive', 0)]: true }, s);
    expect(loadProgress('VI', s)).toEqual({ 'archive:0': true });
    expect(loadProgress('VII', s)).toEqual({});
    const step = ROLLOVER_STEPS.find(x => x.id === 'archive');
    expect(stepProgress(step, loadProgress('VI', s))).toMatchObject({ done: 1, complete: false });
    s.setItem('pgp2.term-rollover.VI', '[1]');
    expect(loadProgress('VI', s)).toEqual({});
  });
});
