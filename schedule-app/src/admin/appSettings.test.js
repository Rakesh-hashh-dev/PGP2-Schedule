import { describe, expect, it } from 'vitest';
import { clampPercent, experimentKey, linkProblem, moveItem, setSwitch, switchGroups, wrappedState } from './appSettings.js';
import { CORE_MODULES, FEATURE_FLAGS, REGISTRO_FLAGS } from '../components/admin/adminShared.js';

const items = (flags, live = flags) => switchGroups(flags, live).flatMap(group => group.items);
const find = (id, flags, live) => items(flags, live).find(item => item.id === id);

describe('feature switches', () => {
  it('shows every switch the current admin has, and unknown ones too', () => {
    const ids = items({ somethingNew: true, maintenanceMode: false, dispatchEnabled: true }).map(item => item.id);
    for (const item of CORE_MODULES) expect(ids).toContain(`features.${item.key}`);
    for (const item of [...FEATURE_FLAGS, ...REGISTRO_FLAGS]) expect(ids).toContain(item.key);
    expect(ids).toContain('somethingNew');
    // These two have their own controls under Settings.
    expect(ids).not.toContain('maintenanceMode');
    expect(ids).not.toContain('dispatchEnabled');
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('leaves no trace after switching something off and on again', () => {
    for (const live of [{}, { features: {} }, { features: { [CORE_MODULES[0].key]: true } }]) {
      const item = find(`features.${CORE_MODULES[0].key}`, live);
      const off = setSwitch(live, live, item, !item.was);
      expect(off.features[item.key]).toBe(!item.was);
      expect(setSwitch(off, live, item, item.was)).toEqual(live);
    }
    const key = FEATURE_FLAGS[0].key;
    for (const live of [{}, { [key]: true }, { [key]: false }]) {
      const item = find(key, live), changed = setSwitch(live, live, item, !item.was);
      expect(changed[key]).toBe(!item.was);
      expect(setSwitch(changed, live, item, item.was)).toEqual(live);
    }
  });
  it('keeps other unpublished changes', () => {
    const live = {}, flags = { heroBackdrop: 'v2', features: { other: false } };
    expect(setSwitch(flags, live, find(`features.${CORE_MODULES[0].key}`, flags, live), true)).toMatchObject({ heroBackdrop: 'v2', features: { other: false } });
  });
});

describe('small rules', () => {
  it('never opens Wrapped before the day the app allows', () => {
    expect(['2026-12-13', '2026-12-14', '2026-12-24'].map(wrappedState)).toEqual(['planned', 'live', 'live']);
  });
  it('keeps experiments tidy', () => {
    expect(['', '140', -4, '33.4'].map(clampPercent)).toEqual([0, 100, 0, 33]);
    expect(experimentKey('  New  Home ')).toBe('new_home');
  });
  it('moves links without losing any', () => {
    expect(moveItem([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
    expect(moveItem([1, 2, 3], 2, 1)).toEqual([1, 2, 3]);
  });
  it('checks a link', () => {
    const link = { title: 'a', url: 'https://x', start: '2026-12-24', end: '2026-12-25' };
    expect(linkProblem(link, true)).toBe('');
    expect(linkProblem(link, false)).toMatch('https');
    expect(linkProblem({ ...link, end: '2026-12-01' }, true)).toMatch('before');
    expect(linkProblem({ ...link, title: '' }, true)).toMatch('title');
  });
});
