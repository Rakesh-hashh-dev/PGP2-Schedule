import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildLists, filterItems, inboxCounts, NO_FILTERS, pickList, readMessage, reportItem } from './inbox.js';
import { formatReport } from '../lib/feedbackInbox.js';
import { sendFeedbackReply } from '../components/admin/feedbackReply.js';

const db = vi.hoisted(() => ({ calls: [], rpcError: null, saveError: null }));
vi.mock('../lib/supabase', () => ({
  supabase: {
    rpc: async name => { db.calls.push(name); return { error: db.rpcError }; },
    from: table => ({ upsert: row => ({ select: () => ({ single: async () => { db.calls.push(`upsert ${table}`); return { data: row, error: db.saveError }; } }) }) }),
  },
}));
vi.mock('../lib/adminAudit.js', () => ({ logAdminAction: async () => { db.calls.push('log'); } }));

const now = Date.parse('2026-12-24T09:00:00+05:30');
const ago = hours => new Date(now - hours * 3600000).toISOString();
const feedback = (id, extra = {}) => ({ id, user_id: `u${id}`, message: `Message ${id}`, status: 'pending', created_at: ago(id), ...extra });
const report = (id, status = 'open', extra = {}) => ({ id, status, target_type: 'board_post', reason: 'spam', evidence: { text: `Post ${id}` }, created_at: ago(2), ...extra });
const keys = items => items.map(item => item.key);

describe('reading a stored message', () => {
  it('takes the type and title from the student app format', () => {
    expect(readMessage(formatReport({ category: 'bug', rating: 2, message: 'Count is wrong\nsince Monday', context: 'Attendance' }))).toEqual({ type: 'Bug', title: 'Count is wrong' });
    expect(readMessage(formatReport({ category: 'schedule', message: 'Room moved', Subject: 'SA' })).type).toBe('Timetable');
    expect(readMessage(formatReport({ category: 'thanks', message: 'Nice' })).type).toBe('Thanks');
    expect(readMessage(formatReport({ category: 'idea', message: 'Widgets' })).type).toBe('Idea');
  });
  it('does not use a field line as the title', () => {
    expect(readMessage('Suggest a feature\nHow would it help? · less typing')).toEqual({ type: 'Idea', title: 'Suggest a feature' });
  });
  it('falls back to the saved type and the first line', () => {
    expect(readMessage('The app is slow\nvery', 'bug')).toEqual({ type: 'Bug', title: 'The app is slow' });
    expect(readMessage('hello', 'something')).toEqual({ type: 'Other', title: 'hello' });
  });
});

describe('lists and counts', () => {
  const rows = [
    feedback(1), // open, no reply yet
    feedback(100), // open, past target
    feedback(3, { status: 'resolved' }), // closed
    feedback(4, { status: 'resolved', activity: { awaiting_reply: true, last_activity: ago(0.5) } }), // student wrote back
    feedback(5), // duplicate
    feedback(6), // replied, still open
  ];
  const triage = { 5: { status: 'duplicate' }, 6: { status: 'planned', first_reply_queued_at: ago(1), owner_id: 'me' } };
  const lists = buildLists({ feedback: rows, openReports: [report('a')], shownReports: [report('b', 'resolved')], users: [{ user_id: 'u1', name: 'Isha' }], triage, tags: { 1: ['bug'] }, now });

  it('puts unfinished messages and open reports in Open', () => {
    expect(keys(lists[''])).toEqual(['f-4', 'f-1', 'r-a', 'f-6', 'f-100']);
  });
  it('lists who is waiting, overdue first', () => {
    expect(keys(lists.waiting)).toEqual(['f-100', 'f-4', 'f-1']);
    expect(lists.waiting[0].overdue).toBe(true);
  });
  it('keeps finished messages in Closed and everything in All', () => {
    expect(keys(lists.closed)).toEqual(['f-3', 'f-5']);
    expect(lists.all).toHaveLength(7);
    expect(keys(lists.reports)).toEqual(['r-b']);
  });
  it('counts for the menu and tabs', () => {
    expect(inboxCounts(lists, 1, 4)).toEqual({ inbox: 5, 'inbox/waiting': 3, 'inbox/reports': 1, 'inbox/statuses': 4 });
  });
  it('filters by student, type, status, owner and tag', () => {
    const find = patch => keys(filterItems(lists[''], { ...NO_FILTERS, ...patch }, 'me'));
    expect(find({ search: 'isha' })).toEqual(['f-1']);
    expect(find({ type: 'Report' })).toEqual(['r-a']);
    expect(find({ status: 'planned' })).toEqual(['f-6']);
    expect(find({ owner: 'me' })).toEqual(['f-6']);
    expect(find({ owner: 'nobody' })).toEqual(['f-4', 'f-1', 'r-a', 'f-100']);
    expect(find({ tag: 'bug' })).toEqual(['f-1']);
  });
  it('keeps the list opened last, else the first one that has the item', () => {
    expect(pickList(lists, 'all', 'f-1')).toBe('all');
    expect(pickList(lists, null, 'f-1')).toBe('');
    expect(pickList(lists, '', 'f-3')).toBe('closed');
    expect(pickList(lists, null, 'r-b')).toBe('reports');
    expect(pickList(lists, null, 'f-999')).toBe('all');
  });
  it('titles a report from its evidence', () => {
    expect(reportItem(report('c', 'open', { evidence: {} })).title).toBe('Reported board post');
  });
});

describe('sending a reply', () => {
  const setup = (extra = {}) => ({
    admin_id: 'me', feedbackTriage: {}, responseTrackingUnavailable: false, triageUnavailable: false,
    pushToUserIds: async () => { db.calls.push('push'); return { ok: true }; },
    setFeedbackList: () => db.calls.push('list'), setFeedbackTriage: () => db.calls.push('triage'),
    setReplyVersion: () => db.calls.push('version'), setWorkflowMessage: () => db.calls.push('notice'), ...extra,
  });
  beforeEach(() => { db.calls = []; db.rpcError = null; db.saveError = null; });

  it('saves, notifies, logs and records the first reply time, in that order', async () => {
    const result = await sendFeedbackReply(setup(), feedback(1), 'Hi');
    expect(result).toMatchObject({ ok: true, text: 'Reply push queued and response time recorded.' });
    expect(db.calls).toEqual(['add_feedback_message', 'version', 'list', 'push', 'log', 'upsert admin_feedback_triage', 'triage']);
  });
  it('sends nothing when the reply cannot be saved', async () => {
    db.rpcError = { code: 'XX000' };
    expect(await sendFeedbackReply(setup(), feedback(1), 'Hi')).toMatchObject({ ok: false, text: 'Reply could not be saved. No notification sent.' });
    expect(db.calls).toEqual(['add_feedback_message']);
  });
  it('still sends the push where replies are not stored yet', async () => {
    db.rpcError = { code: 'PGRST202' };
    const failing = setup({ pushToUserIds: async () => ({ ok: false }) });
    expect(await sendFeedbackReply(failing, feedback(1), 'Hi')).toMatchObject({ ok: false, text: 'Reply push failed.' });
    expect(await sendFeedbackReply(setup(), feedback(1), 'Hi')).toMatchObject({ ok: true });
  });
  it('keeps a saved reply when the push fails', async () => {
    const result = await sendFeedbackReply(setup({ pushToUserIds: async () => ({ ok: false }) }), feedback(1), 'Hi');
    expect(result).toMatchObject({ ok: true, text: 'Reply saved to My feedback. Push notification failed.' });
  });
  it('does not record the reply time twice', async () => {
    const result = await sendFeedbackReply(setup({ feedbackTriage: { 1: { first_reply_queued_at: ago(1) } } }), feedback(1), 'Hi');
    expect(result.text).toBe('Reply push queued.');
    expect(db.calls).not.toContain('upsert admin_feedback_triage');
  });
});
