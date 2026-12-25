import { describe, expect, it } from 'vitest';
import { accessState, deviceName, endPresets, findPeople, lastSignIns, lastSuperadmin, roleAreas, roleOf, ROLES } from './access.js';
import { ADMIN_ROLE_CAPABILITIES } from '../lib/adminCapabilities.js';

const now = Date.parse('2026-12-24T09:00:00+05:30');
const can = role => Object.fromEntries(roleAreas(role).map(area => [area.name, area.can]));

describe('roles', () => {
  it('covers every role the database accepts', () => { expect(ROLES.map(role => role.id).sort()).toEqual(Object.keys(ADMIN_ROLE_CAPABILITIES).sort()); });
  it('reads the table from the real permissions', () => {
    expect(Object.values(can('superadmin')).filter(value => value !== 'change')).toEqual(['view']);
    expect(Object.values(can('monitor'))).not.toContain('change');
    expect(can('schedule_editor')).toMatchObject({ 'Timetable and BidFlow': 'change', 'Admin roles': '', 'App settings': '' });
    expect(can('communications_editor')['Messages and pushes']).toBe('change');
  });
  it('still shows a role it does not know', () => { expect(roleOf('old_role').name).toBe('old role'); });
});

describe('access', () => {
  it('says when access ends', () => {
    expect(accessState(null, now).state).toBe('open');
    expect(['2026-12-24T08:00+05:30', '2026-12-25T09:00+05:30', '2027-02-01T09:00+05:30'].map(at => accessState(at, now).state)).toEqual(['ended', 'soon', 'until']);
  });
  it('protects the only superadmin without an end date', () => {
    const one = { user_id: 'a', role: 'superadmin', expires_at: null };
    expect(lastSuperadmin([one, { user_id: 'b', role: 'superadmin', expires_at: '2027-01-01' }], 'a')).toBe(true);
    expect(lastSuperadmin([one, { ...one, user_id: 'b' }], 'a')).toBe(false);
    expect(lastSuperadmin([one], 'b')).toBe(false);
  });
  it('offers the term end only while it is ahead', () => {
    expect(endPresets(now, '2027-02-10').map(item => item.at)).toEqual(['2026-12-25T23:59', '2026-12-31T23:59', '2027-01-23T23:59', '2027-02-10T23:59']);
    expect(endPresets(now, '2026-12-01')).toHaveLength(3);
  });
  it('finds people by any part of their name or email', () => {
    const users = [{ user_id: '1', name: 'Isha K', email: 'x@y.in' }, { user_id: '2', name: null, email: 'isha.b@y.in' }];
    expect(findPeople(users, 'isha').map(user => user.user_id)).toEqual(['1', '2']);
    expect(findPeople(users, 'k isha')).toHaveLength(1);
    expect(findPeople(users, '  ')).toEqual([]);
  });
  it('keeps the newest sign-in of each admin', () => {
    expect(lastSignIns([{ admin_id: 'a', created_at: '2026-12-01' }, { user_id: 'a', created_at: '2026-12-05' }]).get('a')).toBe('2026-12-05');
  });
  it('turns a browser string into words', () => {
    expect(deviceName('Mozilla/5.0 (Windows NT 10.0) Chrome/130 Safari/537 Edg/130')).toBe('Edge on Windows');
    expect(deviceName('Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile Safari/537')).toBe('Chrome on Android');
    expect(deviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Version/17 Safari/604')).toBe('Safari on iPhone or iPad');
    expect(deviceName('')).toBe('');
  });
});
