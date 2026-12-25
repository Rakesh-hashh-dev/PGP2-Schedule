// The Inbox's data. It lives in the frame so the menu can show how much is waiting.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadReportQueue } from '../lib/adminModeration.js';
import { loadAdminWorkspacePrefs, saveAdminWorkspacePrefs } from '../lib/adminWorkspacePrefs.js';
import { PAGES } from './routes.js';
import { buildLists, inboxCounts, pickList } from './inbox.js';
import { useNow } from './hooks.js';

const REPORT_ROLES = ['superadmin', 'monitor', 'moderator'];
const EVERY = 5 * 60000;
const PAGE_SIZE = 50;

export function useInbox(admin) {
  const { admin_id, myRole, replyVersion, statsLoading, feedbackList, feedbackTriage, allUsers, flags, activeStatusUsers } = admin;
  const canSee = REPORT_ROLES.includes(myRole);
  const [status, setStatusState] = useState(() => loadAdminWorkspacePrefs(admin_id).filters.reportStatus || 'open');
  const [cursors, setCursors] = useState([null]);
  const cursor = cursors.at(-1);
  const wanted = `${status}|${cursor?.id || ''}`;
  const [data, setData] = useState({ open: [], shown: [], key: '', error: '' });
  // Every report seen so far, so an open one stays on screen after it is decided.
  const [known, setKnown] = useState(() => new Map());
  const [tick, setTick] = useState(0);
  const run = useRef(0);

  const load = useCallback(async ({ all = false } = {}) => {
    if (!canSee) return;
    const mine = ++run.current;
    const first = status === 'open' && !cursor;
    try {
      const [open, shown, every] = await Promise.all([
        loadReportQueue('open'), first ? null : loadReportQueue(status, cursor), all ? loadReportQueue('all') : null,
      ]);
      // Kept even if a newer load has started, or a decided report opened by link is never found.
      if (every?.length) setKnown(current => new Map([...every.map(row => [row.id, row]), ...current]));
      if (mine !== run.current) return;
      setData({ open: open || [], shown: (first ? open : shown) || [], key: wanted, error: '' });
      setKnown(current => new Map([...current, ...[...(every || []), ...(shown || []), ...(open || [])].map(row => [row.id, row])]));
    } catch (error) {
      if (mine === run.current) setData(current => ({ ...current, key: wanted, error: error.message || 'Unknown error' }));
    }
  }, [canSee, status, cursor, wanted]);

  // Again after a reply and after "Refresh data".
  useEffect(() => { load(); }, [load, replyVersion, statsLoading, tick]);
  useEffect(() => {
    if (!canSee) return undefined;
    const again = () => { if (document.visibilityState === 'visible') setTick(value => value + 1); };
    const timer = setInterval(again, EVERY);
    return () => clearInterval(timer);
  }, [canSee]);

  const setStatus = next => {
    setStatusState(next);
    setCursors([null]);
    const prefs = loadAdminWorkspacePrefs(admin_id);
    saveAdminWorkspacePrefs(admin_id, { ...prefs, filters: { ...prefs.filters, reportStatus: next } });
  };
  const current = data.key === wanted;
  const rows = useMemo(() => (current ? data.shown : []), [current, data.shown]);

  const now = useNow();
  const tags = flags.feedbackTags;
  const lists = useMemo(() => buildLists({ feedback: feedbackList, openReports: data.open, shownReports: rows, users: allUsers, triage: feedbackTriage, tags, now }),
    [feedbackList, data.open, rows, allUsers, feedbackTriage, tags, now]);
  // Decided reports are only in `known`, so they are added for looking one up.
  const items = useMemo(() => {
    const extra = buildLists({ shownReports: [...known.values()] }).reports;
    return new Map([...extra, ...lists.all, ...lists[''], ...lists.reports].map(item => [item.key, item]));
  }, [known, lists]);

  // The list opened last stays highlighted while one of its items is open.
  const [view, setView] = useState({ list: null, item: '', pinned: null });
  const visit = useCallback((list, item) => setView(before => (item
    ? before.item === item ? before : { ...before, item, pinned: null }
    : { list, item: '', pinned: null })), []);
  if (view.item && view.pinned === null && !statsLoading && items.has(view.item)) setView({ ...view, pinned: pickList(lists, view.list, view.item) });
  const listId = view.item ? view.pinned ?? view.list ?? '' : view.list ?? '';
  const parts = PAGES.find(page => page.id === 'inbox').parts;

  return {
    lists, items, visit,
    part: parts.find(part => part.id === listId) || parts[0],
    counts: inboxCounts(lists, data.open.length, activeStatusUsers.length),
    reports: {
      canSee, rows, status, setStatus, reload: load,
      error: current || data.error ? data.error : '',
      loading: canSee && !current,
      ready: canSee && data.key !== '',
      more: () => setCursors(list => [...list, rows.at(-1)]),
      hasMore: rows.length === PAGE_SIZE,
      less: () => setCursors(list => list.slice(0, -1)),
      hasLess: cursors.length > 1,
    },
  };
}
