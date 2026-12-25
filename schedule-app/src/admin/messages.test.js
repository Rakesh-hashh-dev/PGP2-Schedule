import { describe, expect, it } from 'vitest';
import {
  audienceName, bannerProblem, bannerState, datePresets, flashPresets, flashProblem, flashStages, flashStatus, istMs, istTime, linkOk, percent, plannedItems, pushProblem, pushReasons, queuedPush,
} from './messages.js';

const now = Date.parse('2026-12-24T09:00:00+05:30');
const push = { id: '1', title: ' Hi ', body: ' There ', url: '', image: '', target: 'all', ids: ['a'], at: '2026-12-24T19:00', by: 'me', now };

describe('banners', () => {
  it('knows whether one is live', () => {
    const banner = { start: '2026-12-24', end: '2026-12-26' };
    expect(['2026-12-23', '2026-12-24', '2026-12-26', '2026-12-27'].map(day => bannerState(banner, day))).toEqual(['upcoming', 'live', 'live', 'ended']);
  });
  it('asks for what is missing', () => {
    expect(bannerProblem({ message: ' ', start: 'x', end: 'y' })).toMatch('message');
    expect(bannerProblem({ message: 'a', start: '2026-12-24', end: '' })).toMatch('first and last');
    expect(bannerProblem({ message: 'a', start: '2026-12-24', end: '2026-12-23' })).toMatch('before');
    expect(bannerProblem({ message: 'a', start: '2026-12-24', end: '2026-12-24' })).toBe('');
  });
  it('offers the term end only while the term runs', () => {
    expect(datePresets('2026-12-30', '2027-02-10').at(-1)).toEqual({ label: 'Until term ends', start: '2026-12-30', end: '2027-02-10' });
    expect(datePresets('2026-12-30', '2026-12-01')).toHaveLength(4);
    expect(datePresets('2026-12-30', '')[1].end).toBe('2027-01-02');
  });
});

describe('pushes', () => {
  it('names audiences', () => {
    const saved = [{ id: '7', label: 'Finance people' }];
    expect(['all', 'global', 'section_B', 'subject_SA', 'saved:7', 'saved:8', 'custom'].map(id => audienceName(id, { saved })))
      .toEqual(['Everyone', 'Everyone', 'Section B', 'SA students', 'Finance people', 'A deleted audience', 'Chosen students']);
  });
  it('converts India time both ways', () => { expect(istTime(istMs('2027-01-01T00:15'))).toBe('2027-01-01T00:15'); });
  it('checks the text and the poster', () => {
    expect(pushProblem({ title: 'a', body: '', image: '' })).toMatch('title');
    expect(pushProblem({ title: 'a', body: 'b', image: 'x', imageOk: false })).toMatch('poster');
    expect(pushProblem({ title: 'a', body: 'b', image: ' ', imageOk: false })).toBe('');
  });
  it('only takes links a phone can open', () => {
    expect(['', undefined, ' https://forms.gle/abc ', '/?view=today'].every(linkOk)).toBe(true);
    for (const link of ['forms.gle/abc', '?view=today', 'http://a.in', '//a.in', '/\\a.in', 'https://', 'javascript:alert(1)']) expect(linkOk(link), link).toBe(false);
    expect(pushProblem({ title: 'a', body: 'b', url: 'forms.gle/abc', image: '' })).toMatch('link');
  });
  it('plans a push for everyone', () => {
    expect(queuedPush(push)).toEqual({ queue: 'scheduledPushes', item: { id: '1', title: 'Hi', body: 'There', url: '', image: '', date: '2026-12-24', time: '19:00' } });
  });
  it('lets the server work out a section or course', () => {
    const { queue, item } = queuedPush({ ...push, target: 'section_A' });
    expect(queue).toBe('scheduledBroadcasts');
    expect(item).toMatchObject({ target: 'section_A', section: 'A', recipientIds: null, sendAt: '2026-12-24T13:30:00.000Z' });
    expect(queuedPush({ ...push, target: 'saved:7', savedTarget: 'subject_SA' }).item).toMatchObject({ target: 'subject_SA', recipientIds: null });
  });
  it('fixes the list of students for every other audience', () => {
    for (const target of ['custom', 'inactive']) expect(queuedPush({ ...push, target }).item).toMatchObject({ target: 'custom', recipientIds: ['a'] });
    expect(queuedPush({ ...push, target: 'saved:7', savedTarget: 'custom' }).item).toMatchObject({ target: 'custom', recipientIds: ['a'] });
  });
  it('never queues an audience with nobody in it, because that would reach everyone', () => {
    for (const target of ['custom', 'inactive', 'section_A', 'saved:7']) for (const ids of [[], null, undefined]) {
      expect(queuedPush({ ...push, target, savedTarget: 'custom', ids })).toEqual({ error: 'Nobody matches this audience.' });
    }
  });
  it('refuses a missing or past time', () => {
    expect(queuedPush({ ...push, at: '' }).error).toMatch('Choose');
    expect(queuedPush({ ...push, at: '2026-12-24T09:00' }).error).toMatch('passed');
  });
  it('lists the reasons that happened', () => {
    expect(pushReasons({ no_subscription: '4', expired: 0 })).toEqual([{ key: 'no_subscription', label: 'Push not turned on', count: 4 }]);
    expect(pushReasons(undefined)).toEqual([]);
    expect([percent(1, 3), percent(1, 0)]).toEqual([33, 0]);
  });
});

describe('the plan', () => {
  const flags = {
    scheduledPushes: [{ id: 'p1', title: 'Late', date: '2026-12-24', time: '08:00' }, { id: 'p2', title: 'Tonight', date: '2026-12-24', time: '19:05' }],
    scheduledBroadcasts: [{ id: 'b1', title: 'Few', target: 'custom', recipientIds: ['a', 'b'], sendAt: '2026-12-24T14:00:00.000Z' }],
    scheduledAnnouncements: [{ id: 'a1', message: 'On now', start: '2026-12-20', end: '2026-12-25' }, { id: 'a2', message: 'Over', start: '2026-12-01', end: '2026-12-02' }],
    quickLinks: [{ id: 'l1', title: 'Portal', start: '2027-01-01', end: '2027-01-02' }, { id: 'l2', title: 'No dates' }],
    scheduledConfigDeploys: [{ id: 'd1', at: '2026-12-26T10:00' }],
  };
  const items = plannedItems({ flags, live: { scheduledPushes: [{ id: 'p2' }] }, flashes: [], now });
  it('sorts both push queues, banners, links and publishes together', () => {
    expect(items.map(item => item.id)).toEqual(['a1', 'p1', 'p2', 'b1', 'd1', 'l1']);
  });
  it('marks late, unpublished and crowded pushes', () => {
    const by = Object.fromEntries(items.map(item => [item.id, item]));
    expect([by.p1.late, by.p2.late]).toEqual([true, false]);
    expect([by.p1.draft, by.p2.draft, by.b1.draft]).toEqual([true, false, true]);
    expect([by.p1.clash, by.p2.clash, by.b1.clash]).toEqual([false, true, true]);
    expect([by.b1.count, by.b1.at, by.a1.on, by.l1.on]).toEqual([2, '2026-12-24T19:30', true, false]);
  });
  it('keeps a published push in the list until its removal is published', () => {
    const later = plannedItems({ flags: { scheduledPushes: [] }, live: { scheduledPushes: [flags.scheduledPushes[1]] }, now });
    expect(later).toMatchObject([{ id: 'p2', removed: true, draft: false }]);
  });
  it('copes with no settings at all', () => { expect(plannedItems({ flags: {}, now })).toEqual([]); });
});

describe('feedback reminders', () => {
  const at = ms => new Date(now + ms - new Date(now).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const flash = { id: 'f', enabled: true, subjectCode: 'SA', section: 'A', deadline: at(90 * 60000), announcedAt: new Date(now - 30 * 60000).toISOString() };
  const sections = { SA: ['A', 'B'] };
  it('reads the state', () => {
    expect(flashStatus(flash, now)).toBe('active');
    expect(flashStatus({ ...flash, enabled: false }, now)).toBe('draft');
    expect(flashStatus({ ...flash, section: undefined }, now)).toBe('draft');
    expect(flashStatus({ ...flash, deadline: at(-60000) }, now)).toBe('ended');
    expect(flashStatus({ ...flash, deadline: '' }, now)).toBe('draft');
  });
  it('only stops a reminder that is turned on', () => {
    expect(flashProblem({ enabled: false }, sections, now)).toBe('');
    expect(flashProblem({ ...flash, deadline: '' }, sections, now)).toMatch('deadline');
    expect(flashProblem({ ...flash, deadline: at(-60000) }, sections, now)).toMatch('passed');
    expect(flashProblem({ ...flash, section: 'C' }, sections, now)).toMatch('section');
    expect(flashProblem(flash, sections, now)).toBe('');
  });
  it('follows the three showings', () => {
    expect(flashStages(flash, now).map(stage => stage.state)).toEqual(['showing', 'showing', 'upcoming']);
    expect(flashStages({ ...flash, announcedAt: undefined }, now)[0].state).toBe('waiting');
  });
  it('suggests deadlines that are still to come', () => { for (const [, deadline] of flashPresets(now)) expect(Date.parse(deadline)).toBeGreaterThan(now); });
});
