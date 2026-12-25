// What the Inbox lists: feedback and reports as one kind of item. No React here.
import { categories, statusLabels } from '../lib/feedbackInbox.js';
import { feedbackState } from '../lib/adminWorkflow.js';
import { feedbackResponseState } from '../lib/feedbackResponse.js';

export const TYPES = ['Bug', 'Idea', 'Timetable', 'Thanks', 'Other', 'Report'];
export const STATUSES = ['pending', 'investigating', 'planned', 'resolved', 'duplicate'];
export const STATUS_NAMES = { ...statusLabels, pending: 'New' };
export const TAG_NAMES = { bug: 'Bug', idea: 'Idea', dup: 'Duplicate', wontfix: "Won't fix" };
const TYPE_BY_CATEGORY = { bug: 'Bug', idea: 'Idea', schedule: 'Timetable', thanks: 'Thanks', other: 'Other' };
const FIELDS = Object.values(categories).flatMap(category => category.fields || []);
const isField = line => line.startsWith('From ') || FIELDS.some(name => line.startsWith(`${name} · `));

// The student app saves the category, the message, then "Field · value" lines (see formatReport).
export function readMessage(message, savedType) {
  const lines = String(message || '').split('\n').map(line => line.trim()).filter(Boolean);
  const head = (lines[0] || '').replace(/ · [1-5]\/5$/, '');
  const found = Object.keys(categories).find(key => categories[key].label === head);
  if (found) {
    const title = lines.slice(1).find(line => !isField(line));
    return { type: TYPE_BY_CATEGORY[found], title: title || head };
  }
  return { type: TYPE_BY_CATEGORY[savedType] || 'Other', title: lines[0] || 'Empty message' };
}

export function feedbackItem(row, { users = new Map(), triage = {}, tags = {}, now = Date.now() } = {}) {
  const state = feedbackState(row, triage);
  const response = feedbackResponseState(row, triage, now);
  const awaitingReply = !!row.activity?.awaiting_reply;
  return {
    key: `f-${row.id}`, kind: 'feedback', ...readMessage(row.message, row.type), text: String(row.message || ''),
    at: row.activity?.last_activity || row.created_at, status: state.status, severity: state.severity, ownerId: state.ownerId,
    tags: tags[row.id] || [], awaitingReply, hasImage: !!row.activity?.has_image, overdue: response.overdue,
    closed: response.closed && !awaitingReply,
    waiting: awaitingReply || (!response.closed && !response.hasReply),
    dueAt: response.dueAt?.getTime() ?? Infinity,
    person: users.get(row.user_id) || null, raw: row,
  };
}

export const targetName = type => String(type || 'item').replaceAll('_', ' ');

export function reportItem(row) {
  const evidence = String(row.evidence?.text || '');
  return {
    key: `r-${row.id}`, kind: 'report', type: 'Report',
    title: evidence.split('\n').find(line => line.trim()) || `Reported ${targetName(row.target_type)}`,
    text: [evidence, row.reason, row.detail].filter(Boolean).join('\n'),
    at: row.created_at, status: row.status, severity: '', ownerId: row.owner_id || '', tags: [], awaitingReply: false,
    hasImage: false, overdue: false, closed: row.status !== 'open', waiting: false, dueAt: Infinity, person: null, raw: row,
  };
}

const newest = (a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0);

// The lists, keyed by the part of the address. `openReports` are the unanswered
// reports; `shownReports` follow the status picked on the Reports tab.
export function buildLists({ feedback = [], openReports = [], shownReports = [], users = [], triage = {}, tags = {}, now = Date.now() }) {
  const context = { users: new Map(users.map(user => [user.user_id, user])), triage, tags, now };
  const messages = feedback.map(row => feedbackItem(row, context));
  const reports = openReports.filter(row => row.status === 'open').map(reportItem);
  return {
    '': [...messages.filter(item => !item.closed), ...reports].sort(newest),
    // Past the reply target first, the longest overdue at the top.
    waiting: messages.filter(item => item.waiting).sort((a, b) => Number(b.overdue) - Number(a.overdue) || a.dueAt - b.dueAt || newest(a, b)),
    reports: shownReports.map(reportItem),
    closed: messages.filter(item => item.closed).sort(newest),
    all: [...messages, ...reports].sort(newest),
  };
}

export function inboxCounts(lists, openReports = 0, statuses = 0) {
  return { inbox: lists[''].length, 'inbox/waiting': lists.waiting.length, 'inbox/reports': openReports, 'inbox/statuses': statuses };
}

// Which list stays highlighted while an item is open.
export function pickList(lists, chosen, key) {
  const has = id => lists[id]?.some(item => item.key === key);
  if (chosen !== null && has(chosen)) return chosen;
  return ['', 'waiting', 'reports', 'closed', 'all'].find(has) ?? (key.startsWith('r-') ? 'reports' : 'all');
}

export const NO_FILTERS = { search: '', type: '', status: '', owner: '', tag: '' };

export function filterItems(items, filters, me) {
  const search = filters.search.trim().toLowerCase();
  return items.filter(item => (!filters.type || item.type === filters.type)
    && (!filters.status || (item.kind === 'feedback' && item.status === filters.status))
    && (!filters.tag || item.tags.includes(filters.tag))
    && (!filters.owner || (filters.owner === 'me' ? item.ownerId === me : filters.owner === 'nobody' ? !item.ownerId : item.ownerId === filters.owner))
    && (!search || `${item.person?.name || ''} ${item.person?.email || ''} ${item.text}`.toLowerCase().includes(search)));
}
