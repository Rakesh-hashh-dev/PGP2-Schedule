// The frame around every admin page: menu, search, page tabs, publishing and windows.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays, ChartColumn, ChevronRight, Ellipsis, ExternalLink, House, Inbox, LayoutGrid, LogOut, Megaphone,
  MonitorSmartphone, Moon, Plus, RefreshCw, Search, Settings, Sun, Users, Wrench,
} from 'lucide-react';
import TermFlowIcon from '../components/TermFlowIcon.jsx';
import { useAdminWorkspace } from '../components/admin/useAdminWorkspace.js';
import { ActiveUsersWindow, PushSubscribersWindow } from '../components/admin/ReportCards.jsx';
import {
  CommandPalette, ConfirmWindow, DeployToast, PublishWindow, ShortcutsWindow, UndoToast,
  WorkspaceTools,
} from '../components/admin/ShellParts.jsx';
import { mayLeaveAdmin } from '../lib/adminNavigationGuard.js';
import { PUBLICATION_DOMAINS } from '../lib/adminPublication.js';
import AdminPages from './AdminPages.jsx';
import { PAGES, hrefFor, pathForTab, readRoute, studentPath } from './routes.js';
import { useTimetableFeed } from './useTimetableFeed.js';
import { useClashMoves } from './useClashMoves.js';
import { useInbox } from './useInbox.js';
import { useRoster } from './useRoster.js';
import { STUDENT_APP, openStudentApp } from './studentApp.js';
import { useNow } from './hooks.js';
import { usePublishCheck } from './usePublishCheck.js';
import { PublishBar, PublishCheck, PublishFoot } from './PublishBar.jsx';
import { clashRows } from './clashMoves.js';
import { allClashes } from './timetable.js';
import { shortDate } from './home.js';
import { istDate } from '../lib/messControls.js';
import { taughtSectionsByCode } from '../lib/sections.js';
import { nextTheme, saveTheme, savedTheme } from './theme.js';

const ICONS = {
  home: House, timetable: CalendarDays, students: Users, inbox: Inbox, messages: Megaphone, app: LayoutGrid,
  reports: ChartColumn, settings: Settings,
};
const THEMES = { light: ['Light', Sun], dark: ['Dark', Moon], system: ['Match device', MonitorSmartphone] };
const PHONE_PAGES = 4;
const ROLE_NAMES = {
  superadmin: 'Superadmin', schedule_editor: 'Schedule editor', communications_editor: 'Communications editor',
  moderator: 'Moderator', monitor: 'Monitor, view only',
};
// Unpublished changes are held by the frame, so moving between pages keeps them.
const KEPT_BETWEEN_PAGES = PUBLICATION_DOMAINS.map(domain => `${domain} changes`);
const isMore = hash => /^#?\/?more$/.test(hash);

export default function AdminShell({ user, role, onSignOut }) {
  const [route, setRoute] = useState(() => readRoute(window.location.hash));
  const [more, setMore] = useState(() => isMore(window.location.hash));
  const onMore = useRef(more);
  useEffect(() => { onMore.current = more; }, [more]);
  const { changes, syncLogs, schedule } = useTimetableFeed();
  const roster = useClashMoves(schedule.TERM.start);
  const publish = usePublishCheck();
  // Undo steps are for unpublished edits, so publishing the timetable ends them.
  const afterPublish = (domain, payload) => { if (domain === 'schedule') admin.setCmdUndoStack([]); publish.run(domain, payload); };
  // The class open in the timetable editor, or the new one being added.
  const [selected, setSelected] = useState(null);
  const heading = useRef(null);
  const current = useRef(route.path);

  const showPath = path => {
    const next = readRoute(hrefFor(path));
    if (next.path !== current.current && !mayLeaveAdmin(window, KEPT_BETWEEN_PAGES)) {
      admin.showTab(route.part.tab, route.part.section);
      return;
    }
    current.current = next.path;
    setMore(false);
    setRoute(next);
    if (window.location.hash !== hrefFor(next.path)) window.history.pushState(null, '', hrefFor(next.path));
  };
  const admin = useAdminWorkspace({
    user, initialRole: role, syncLogs, allChanges: changes, schedule,
    onOpenTab: (tab, focus) => showPath(pathForTab(tab, focus)),
    onOpenStudent: student => { showPath(studentPath(student.user_id)); window.scrollTo(0, 0); },
    startImpersonation: openStudentApp,
  });
  const { showTab, showStudent } = admin;
  const students = useRoster(schedule.TERM.start);
  const inbox = useInbox(admin);

  // The admin state follows the page, whichever way the page was opened.
  const { tab, section } = route.part;
  useEffect(() => { showTab(tab, section); }, [tab, section]); // eslint-disable-line react-hooks/exhaustive-deps

  // The student whose page is open. Their companion and other details load from this.
  const student = route.page.id === 'students' && route.item ? admin.allUsers.find(user => user.user_id === route.item) || null : null;
  useEffect(() => { showStudent(student); }, [student]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onHash = () => {
      const { hash } = window.location;
      if (isMore(hash)) { setMore(true); window.scrollTo(0, 0); return; }
      const next = readRoute(hash);
      if (next.path !== current.current && !mayLeaveAdmin(window, KEPT_BETWEEN_PAGES)) {
        window.history.pushState(null, '', hrefFor(current.current));
        return;
      }
      // Closing a popup also steps back in history: the page itself stays as it is.
      if (next.path === current.current && !onMore.current) return;
      current.current = next.path;
      setMore(false);
      setRoute(next);
      window.scrollTo(0, 0);
      heading.current?.focus({ preventScroll: true });
    };
    window.addEventListener('hashchange', onHash);
    window.addEventListener('popstate', onHash);
    return () => { window.removeEventListener('hashchange', onHash); window.removeEventListener('popstate', onHash); };
  }, []);

  // On a phone the row of pages scrolls sideways: keep the open one in sight.
  const tabs = useRef(null);
  useEffect(() => {
    const open = tabs.current?.querySelector('[aria-current]');
    if (open) tabs.current.scrollLeft = open.offsetLeft - tabs.current.offsetLeft - (tabs.current.clientWidth - open.offsetWidth) / 2;
  }, [route.path, more]);

  const title = more ? 'More' : route.page.label;
  useEffect(() => { document.title = `${title} | TermFlow Admin`; }, [title]);

  const { allUsers, flags, isReadOnlyAdmin, liveSchedule, originalFlags, setLiveEditorDate } = admin;
  const overrides = flags.classOverrides, published = originalFlags?.classOverrides;
  const now = useNow(), today = istDate(new Date(now));
  const clashes = useMemo(() => allClashes(liveSchedule, overrides, published), [liveSchedule, overrides, published]);
  const moves = useMemo(() => clashRows({ students: roster.students || [], users: allUsers, classes: liveSchedule, overrides: published, term: schedule.TERM.number, today }),
    [roster.students, allUsers, liveSchedule, published, schedule, today]);
  // Clashes the unpublished edits would create, not ones already in the sheet.
  const newRoomClashes = clashes.filter(clash => clash.kind === 'room' && clash.unpublished && clash.date >= today);
  const taught = useMemo(() => taughtSectionsByCode(liveSchedule), [liveSchedule]);
  const publishWarning = useCallback((live, next) => {
    const found = allClashes(liveSchedule, next, live).filter(clash => clash.kind === 'room' && clash.unpublished && clash.date >= today), [worst] = found;
    return worst ? `Room ${worst.room} would have two classes on ${shortDate(worst.date)}: ${worst.a.name} and ${worst.b.name}.${found.length > 1 ? ` ${found.length - 1} more like this.` : ''}` : '';
  }, [liveSchedule, today]);
  const site = {
    clashes, moves, roster, students, inbox, student, route, today, now, taught, term: schedule.TERM, legend: schedule.LEGEND, showPath, heading, feed: syncLogs[0], selected, setSelected,
    openDay: date => { setSelected(null); setLiveEditorDate(date); showPath('timetable'); window.scrollTo(0, 0); },
  };
  const counts = {
    'timetable/changes': Object.entries(overrides || {}).reduce((sum, [date, day]) => sum + (date >= today ? Object.keys(day).length : 0), 0),
    'timetable/moves': moves.filter(row => row.status === 'open').length,
    'timetable/checks': clashes.filter(clash => clash.date >= today).length,
    ...inbox.counts,
  };

  const waiting = { inbox: inbox.counts.inbox };
  const link = (page, phone) => {
    const Icon = ICONS[page.id];
    const count = waiting[page.id];
    return (
      <a href={hrefFor(page.id)} aria-current={!more && route.page === page ? 'page' : undefined} key={page.id}>
        <Icon size={phone ? 20 : 18} aria-hidden="true" /><span>{page.label}</span>
        {count > 0 && <b className="as-count" aria-label={`${count} waiting`}>{count}</b>}
      </a>
    );
  };
  const openSearch = () => admin.setIsCommandPaletteOpen(true);
  const account = (
    <AccountTools user={user} role={admin.myRole} onSignOut={onSignOut} refresh={admin.fetchDashboardData} refreshing={admin.statsLoading} />
  );

  return (
    <div className="as-shell">
      <a className="as-skip" href="#as-main" onClick={event => { event.preventDefault(); heading.current?.focus(); }}>Skip to the page</a>
      <aside className="as-side">
        <div className="as-brand"><TermFlowIcon alt="" width="32" height="32" /><span>TermFlow<small>Admin</small></span></div>
        <button type="button" className="as-search" onClick={openSearch}><Search size={16} aria-hidden="true" />Search<kbd>Ctrl K</kbd></button>
        <nav className="as-nav" aria-label="Admin pages">
          <div>{PAGES.slice(0, 5).map(page => link(page))}</div>
          <div>{PAGES.slice(5).map(page => link(page))}</div>
        </nav>
        {account}
      </aside>
      <header className="as-top">
        <TermFlowIcon alt="" width="28" height="28" /><strong>TermFlow Admin</strong>
        <button type="button" onClick={openSearch} aria-label="Search"><Search size={19} aria-hidden="true" /></button>
      </header>

      <main className="as-main" id="as-main">
        {more ? (
          <div className="as-more">
            <h1 ref={heading} tabIndex={-1}>More</h1>
            <nav aria-label="More pages">{PAGES.slice(PHONE_PAGES).map(page => {
              const Icon = ICONS[page.id];
              return <a href={hrefFor(page.id)} key={page.id}><Icon size={19} aria-hidden="true" /><span>{page.label}</span><ChevronRight size={17} aria-hidden="true" /></a>;
            })}</nav>
            {account}
          </div>
        ) : null}
        {/* Stays mounted behind "More": closing it would stop private drafts from saving. */}
        <div className={`admin-page as-page ${admin.isModernUi ? 'modern-ui' : ''} ${admin.changesCount > 0 ? 'has-pending-changes' : ''}`} hidden={more}>
          <DeployToast admin={admin} />
          <UndoToast admin={admin} />
          {route.path !== 'home' && !(route.page.id === 'students' && route.item) && (
            <div className={`as-head ${route.item ? 'has-item' : ''}`}>
              <div className="as-title"><h1 ref={more ? undefined : heading} tabIndex={-1}>{route.page.label}</h1>
                {route.page.id === 'timetable' && <>
                  <a className="as-btn" href={hrefFor('timetable/tools')} aria-current={route.path === 'timetable/tools' ? 'page' : undefined}><Wrench size={16} aria-hidden="true" />Bulk tools</a>
                  {!isReadOnlyAdmin && <button type="button" className="as-btn primary" onClick={() => { showPath('timetable'); setSelected({ isNew: true }); }}><Plus size={16} aria-hidden="true" />Add class</button>}
                </>}
              </div>
              {route.page.parts.length > 1 && (
                <nav className="as-tabs" ref={tabs} aria-label={`${route.page.label} pages`}>
                  {route.page.parts.filter(part => !part.button).map(part => (
                    <a href={hrefFor(part.id ? `${route.page.id}/${part.id}` : route.page.id)} aria-current={part === (route.item ? inbox.part : route.part) ? 'page' : undefined} key={part.id}>{part.label}{counts[`${route.page.id}/${part.id}`] > 0 && <i>{counts[`${route.page.id}/${part.id}`]}</i>}</a>
                  ))}
                </nav>
              )}
            </div>
          )}
          {route.page.id !== 'home' && admin.isReadOnlyAdmin && admin.originalFlags && !admin.isBidflowWorkspace && (
            <p className="as-note" role="status">View only. Your role can&apos;t change this page.</p>
          )}
          {admin.workflowMessage && <div className="aw-error" role="alert">{admin.workflowMessage}</div>}
          <AdminPages admin={admin} site={site} path={route.item ? `${route.page.id}/:item` : route.path} />
          <WorkspaceTools admin={admin} />
          <PublishFoot admin={admin} />
          <div className="as-dock">
            <PublishCheck {...publish} />
            <PublishBar admin={admin} roomClashes={newRoomClashes} />
          </div>
          <ConfirmWindow admin={admin} />
          <PublishWindow admin={{ ...admin, publishWarning, onPublishedDomain: afterPublish }} />
          <ActiveUsersWindow admin={admin} />
          <PushSubscribersWindow admin={admin} />
          <ShortcutsWindow admin={admin} />
          <CommandPalette admin={admin} />
        </div>
      </main>

      <nav className="as-bottom" aria-label="Admin pages">
        {PAGES.slice(0, PHONE_PAGES).map(page => link(page, true))}
        <a href="#/more" aria-current={more || PAGES.indexOf(route.page) >= PHONE_PAGES ? 'page' : undefined}><Ellipsis size={20} aria-hidden="true" /><span>More</span></a>
      </nav>
    </div>
  );
}

function AccountTools({ user, role, onSignOut, refresh, refreshing }) {
  const [theme, setTheme] = useState(savedTheme);
  const [label, ThemeIcon] = THEMES[theme];
  const changeTheme = () => { const next = nextTheme(theme); saveTheme(next); setTheme(next); };
  const signOut = () => { if (mayLeaveAdmin()) onSignOut(); };
  return (
    <div className="as-account">
      <button type="button" onClick={refresh} disabled={refreshing}><RefreshCw size={16} className={refreshing ? 'spin-icon' : ''} aria-hidden="true" />{refreshing ? 'Refreshing' : 'Refresh data'}</button>
      <a href={STUDENT_APP} target="_blank" rel="noreferrer"><ExternalLink size={16} aria-hidden="true" />Open student app</a>
      <button type="button" onClick={changeTheme} aria-label={`Theme: ${label}. Change theme`}><ThemeIcon size={16} aria-hidden="true" />{label}</button>
      <button type="button" onClick={signOut}><LogOut size={16} aria-hidden="true" />Sign out</button>
      <p><strong>{user.fullName || user.firstName || 'Admin'}</strong><small>{ROLE_NAMES[role] || 'Admin'}</small></p>
    </div>
  );
}
