import { describe, expect, it } from 'vitest';
import { isMaintenanceActive } from '../lib/maintenanceGate.js';
import { maintenanceState, mayStop, PUBLISH_FILTERS, versionShare, windowProblem, withoutWindow, withWindow } from './settings.js';

const now = Date.parse('2026-12-24T09:00:00+05:30');

describe('maintenance', () => {
  it('describes what students get now, not what is still unpublished', () => {
    expect(maintenanceState({ maintenanceMode: true }, {}, now)).toMatchObject({ on: true, status: ['good', 'Students can use the app.'], staged: 'Students are locked out as soon as you publish.' });
    expect(maintenanceState({}, { maintenanceMode: true }, now)).toMatchObject({ status: ['bad', 'Students are locked out.'], staged: 'Students get back in when you publish.' });
    expect(maintenanceState({}, undefined, now).staged).toBe('');
  });
  it('follows a planned lock', () => {
    const planned = withWindow({}, '2026-12-24T10:00', '2026-12-24T12:00');
    expect(planned.maintenanceSchedule).toEqual({ start: '2026-12-24T04:30:00.000Z', end: '2026-12-24T06:30:00.000Z' });
    expect(maintenanceState(planned, {}, now)).toMatchObject({ timesChanged: true, status: ['good', 'Students can use the app.'] });
    expect(maintenanceState(planned, planned, now)).toMatchObject({ timesChanged: false, status: ['warn', expect.stringContaining('It locks')] });
    expect(maintenanceState(planned, planned, now + 2 * 3600000).status[0]).toBe('bad');
    expect(maintenanceState(planned, planned, now + 9 * 3600000).status[0]).toBe('good');
    const open = withWindow({}, '2026-12-24T10:00', '');
    for (const flags of [planned, open]) for (const hours of [0, 2, 9]) expect(isMaintenanceActive(flags, now + hours * 3600000)).toBe(maintenanceState(flags, flags, now + hours * 3600000).status[0] === 'bad');
    expect(withoutWindow({ ...planned, a: 1 })).toEqual({ a: 1 });
  });
  it('says what publishing does when the switch and the planned lock overlap', () => {
    const running = { maintenanceSchedule: { start: '2026-12-24T02:30:00Z', end: null } }, both = { ...running, maintenanceMode: true };
    expect(maintenanceState(running, both, now).staged).toMatch(/stay locked out/);
    expect(maintenanceState({}, both, now).staged).toMatch(/get back in/);
    expect(maintenanceState(running, {}, now)).toMatchObject({ switched: false, staged: 'Students are locked out as soon as you publish.' });
    expect(maintenanceState({}, running, now)).toMatchObject({ status: ['bad', 'Students are locked out.'], staged: 'Students get back in when you publish.' });
  });
  it('warns about a planned lock that ends before it starts, and finds the lock that is running', () => {
    const wrong = { maintenanceWindow: { start: '2026-12-25T10:00:00Z', end: '2026-12-25T09:00:00Z' } };
    expect(maintenanceState(wrong, wrong, now).status).toEqual(['warn', expect.stringContaining('ends before it starts')]);
    const mixed = { maintenanceSchedule: { start: '2026-12-20T00:00:00Z', end: '2026-12-21T00:00:00Z' }, maintenanceWindow: { start: '2026-12-24T03:00:00Z', end: '2026-12-24T05:00:00Z' } };
    expect(maintenanceState(mixed, mixed, now)).toMatchObject({ status: ['bad', expect.stringContaining('until')], times: { end: Date.parse('2026-12-24T05:00:00Z') } });
  });
  it('checks the times', () => {
    expect(windowProblem('', '', now)).toMatch(/when it starts/);
    expect(windowProblem('2026-12-24T08:00', '', now)).toMatch(/future/);
    expect(windowProblem('2026-12-24T10:00', '2026-12-24T10:00', now)).toMatch(/after it starts/);
    expect(windowProblem('2026-12-24T10:00', '', now)).toBe('');
  });
});

it('counts who has the latest version', () => {
  expect(versionShare([{ sw_version: '7.9', count: 30, is_latest: true }, { sw_version: '7.8', count: 10, is_latest: false }])).toEqual({ total: 40, updated: 30, name: '7.9', percent: 75 });
  expect(versionShare([])).toMatchObject({ total: 0, percent: 0 });
});

it('sorts scheduled publishes into the filters', () => {
  const rows = ['pending', 'needs_review', 'failed', 'published', 'cancelled'].map(status => ({ status }));
  expect(PUBLISH_FILTERS.map(([id, , test]) => [id, rows.filter(test).length])).toEqual([['all', 5], ['pending', 1], ['stuck', 2], ['past', 2]]);
  expect(rows.filter(mayStop)).toHaveLength(3);
});
