import { describe, expect, it } from 'vitest';
import { PAGES, hrefFor, itemPath, pathForTab, readRoute, studentPath } from './routes.js';

const paths = PAGES.flatMap(page => page.parts.map(part => (part.id ? `${page.id}/${part.id}` : page.id)));

describe('admin site pages', () => {
  it('gives every page its own link that opens that page', () => {
    expect(new Set(paths).size).toBe(paths.length);
    for (const path of paths) expect(readRoute(hrefFor(path)).path).toBe(path);
  });

  it('opens the nearest real page for an unknown link', () => {
    expect(readRoute('').path).toBe('home');
    expect(readRoute('#/nowhere').path).toBe('home');
    expect(readRoute('#/timetable/nowhere').path).toBe('timetable');
  });

  it('has a page for every old tab, working in that same area', () => {
    for (const tab of ['broadcast', 'schedule', 'users', 'insights', 'moderation', 'database', 'companion', 'system']) {
      const { path, part } = readRoute(hrefFor(pathForTab(tab)));
      expect(path).toBe(pathForTab(tab));
      expect(part.tab).toBe(tab);
    }
    expect(pathForTab('overview')).toBe('home');
  });

  it('opens the exact part a card asks for', () => {
    expect(pathForTab('schedule', 'class')).toBe('timetable');
    expect(pathForTab('schedule', 'menu')).toBe('app/mess');
    expect(pathForTab('users', 'feedback')).toBe('inbox');
    expect(pathForTab('insights', 'delivery')).toBe('messages/delivery');
    expect(pathForTab('system', 'expired-roles')).toBe('settings');
    expect(pathForTab('system', 'maintenance')).toBe('settings/safety');
    expect(pathForTab('system', 'features')).toBe('app');
    expect(pathForTab('overview', 'handoffs')).toBe('home/handoffs');
    expect(pathForTab('system', 'setting:enableFriends')).toBe('app');
    for (const key of ['classOverrides', 'quickLinks', 'feedbackFlashes', 'bannedUsers', 'maintenanceMode', 'greetingPets']) expect(paths).toContain(pathForTab('system', `setting:${key}`));
    expect(pathForTab('system', 'setting:classOverrides')).toBe('timetable/changes');
    expect(pathForTab('system', 'setting:quietHours')).toBe('messages');
    for (const [tab, focus] of [['schedule', 'menu'], ['schedule', 'bidflow'], ['users', 'support'], ['insights', 'health'], ['moderation', 'activity'], ['moderation', 'statuses'], ['broadcast', 'content'], ['system', 'access']]) {
      expect(paths).toContain(pathForTab(tab, focus));
    }
  });

  it('opens one student or one inbox item by its own link', () => {
    expect(readRoute(hrefFor(studentPath('user_1')))).toMatchObject({ item: 'user_1', sub: '', path: studentPath('user_1') });
    expect(readRoute(hrefFor(studentPath('user_1', 'notes')))).toMatchObject({ item: 'user_1', sub: 'notes' });
    expect(readRoute(hrefFor(studentPath('user_1', 'nowhere')))).toMatchObject({ item: 'user_1', sub: '' });
    expect(readRoute(hrefFor(itemPath('inbox', 'f-12')))).toMatchObject({ item: 'f-12' });
    // Reports are decided in the Moderation area, so moderators can act on them.
    expect(readRoute(hrefFor(itemPath('inbox', 'r-12'))).part.tab).toBe('moderation');
    expect(readRoute('#/students/setup').item).toBeFalsy();
  });

  it('keeps the mess menu and BidFlow in their own sections, which decide who can edit', () => {
    expect(readRoute('#/app/mess').part.section).toBe('menu');
    expect(readRoute('#/app/bidflow').part.section).toBe('bidflow');
  });
});
