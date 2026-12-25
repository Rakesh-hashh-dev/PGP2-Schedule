import { ArrowLeftRight, BellRing, CalendarDays, DatabaseBackup, Inbox, Megaphone, MessageCircle, Radio, Search, ShieldAlert, SlidersHorizontal, TriangleAlert, UserMinus, Utensils } from 'lucide-react';
import { ControlCenterBanner, HandoffNotesCard, IncidentCard } from '../components/admin/HomeCards.jsx';
import snapshotMeta from '../data/snapshot-meta.json';
import { DATED_MESS_MENU } from '../data/datedMessMenu.js';
import { useAppControls } from '../lib/appControls.js';
import { feedbackState } from '../lib/adminWorkflow.js';
import { istDate } from '../lib/messControls.js';
import { activityText, ago, attentionItems, clock, freshness, menuStatus, shortDate } from './home.js';
import { clashTotals } from './clashMoves.js';
import { dayCounts, dayRows } from './timetable.js';
import { RowTags } from './TimetableDay.jsx';
import { Empty, PageLink, Panel, Tag } from './ui.jsx';
import { useNow } from './hooks.js';
import { useHomeData } from './useHomeData.js';
import { hasAdminCapability } from '../lib/adminCapabilities.js';
import { hrefFor } from './routes.js';

const ICONS = {
  clash: TriangleAlert, feed: Radio, jobs: BellRing, push: BellRing, snapshot: DatabaseBackup, roles: ShieldAlert, menu: Utensils,
  moves: ArrowLeftRight, statuses: MessageCircle, inbox: Inbox, inactive: UserMinus,
};
const AGENDA = { Push: 'Push', Announcement: 'Banner', 'Config deploy': 'Settings update', 'Quick link': 'Link' };
const when = text => { const [date, time] = String(text).split(' '); return `${/^\d{4}-/.test(date) ? shortDate(date) : date}${time ? `, ${clock(time)}` : ''}`; };

export default function HomePage({ admin, site }) {
  const {
    adminRoster, allUsers, broadcastAgenda, closeHandoffNote, feedbackList, feedbackTriage, flags, ghostUsers, handoffBusy,
    handoffNotes, handoffUnavailable, isReadOnlyAdmin, liveSchedule, moderationExpiringSoon, originalFlags, pushFailureAt, pushResult,
    myRole, scheduleView, setInactiveDays, setIsCommandPaletteOpen, statsLoading,
  } = admin;
  const { activity, cronAt, cronHealth } = useHomeData(statsLoading);
  const canSeeJobs = hasAdminCapability(myRole, 'diagnostics.read');
  const now = useNow();
  const today = istDate(new Date(now));
  const { payload } = useAppControls();
  const menu = menuStatus([...Object.keys(DATED_MESS_MENU), ...Object.keys(payload.mess.dates || {})], today);
  const rows = dayRows(liveSchedule, flags.classOverrides, originalFlags?.classOverrides, today);
  const changed = rows.filter(row => row.change || row.unpublished);
  const items = attentionItems({
    clashes: site.clashes, clashTotal: clashTotals(site.moves), menu, now, today, cronHealth, cronAt, snapshot: snapshotMeta,
    feedback: feedbackList.filter(item => !['resolved', 'duplicate'].includes(feedbackState(item, feedbackTriage).status)),
    expiredRoles: adminRoster.filter(row => row.expires_at && Date.parse(row.expires_at) < now).length,
    expiringStatuses: moderationExpiringSoon.length, inactive: ghostUsers.length, neverSeen: allUsers.filter(person => !person.last_seen_at).length,
    feedError: site.feed?.status === 'error' ? site.feed.message : '', pushFailure: pushFailureAt ? pushResult : '',
  });
  const { TERM } = scheduleView;
  const week = TERM && today >= TERM.start && today <= TERM.end ? `Term ${TERM.number}, week ${Math.floor((Date.parse(today) - Date.parse(TERM.start)) / (7 * 86400000)) + 1}, ` : '';
  const count = dayCounts(rows).classes;
  const tagline = `${new Date(now).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' })}. ${week}${count} class${count === 1 ? '' : 'es'} today.`;
  const notes = handoffNotes.filter(note => note.status === 'open');
  const agenda = broadcastAgenda.filter(item => (item.end || item.sort) >= today);
  // The list behind this link starts at 14 days, so it is set to match the count here.
  const follow = item => event => { if (item.id === 'inactive') setInactiveDays(7); open(item.path)(event); };
  const open = path => event => { const date = path.split('?')[1]; if (date) { event.preventDefault(); site.openDay(date); } };

  return <>
    <ControlCenterBanner admin={admin} tagline={tagline.replace(/^./, c => c.toUpperCase())} />
    <div className="as-home">
      <div>
        <Panel title="Needs attention">
          {items.length ? <ul className="as-lines">{items.map(item => {
            const Icon = ICONS[item.id];
            return <li key={item.id}><Icon size={18} className={`as-lead is-${item.tone}`} aria-hidden="true" /><span className="as-grow"><strong>{item.title}</strong><small>{item.detail}</small></span><PageLink to={item.path} onClick={follow(item)}>{item.action}</PageLink></li>;
          })}</ul> : <Empty>Nothing needs you right now.</Empty>}
        </Panel>
        <Panel title="Today's changes" action={<a className="as-link" href={hrefFor('timetable')} onClick={open(`timetable?${today}`)}>See all classes</a>}>
          {changed.length ? <ul className="as-lines">{changed.map(row => (
            <li className="as-change" key={row.key}><span className="as-when">{clock(row.start)}</span><span className="as-sec">{row.section === 'All' ? 'All' : row.section}</span><span className={`as-grow ${row.cancelled ? 'is-off' : ''}`}>{row.name}</span><RowTags row={row} /></li>
          ))}</ul> : <Empty>{count ? 'No admin changes today.' : 'No classes today.'}</Empty>}
        </Panel>
        <Panel title="Recent admin activity" action={<PageLink to="reports/activity">Full log</PageLink>}>
          {activity?.length ? <ul className="as-lines">{activity.map(log => <li key={log.id || `${log.created_at}-${log.action}`}><span className="as-grow">{activityText(log)}</span><span className="as-when">{ago(now - Date.parse(log.created_at))}</span></li>)}</ul> : <Empty>{!canSeeJobs ? "Your role can't see this." : activity ? 'No recent activity to show.' : 'Loading'}</Empty>}
        </Panel>
      </div>
      <div>
        <Panel title="Is everything up to date?">
          <ul className="as-lines">{freshness({ feed: site.feed, roster: site.roster, menu, cronHealth, cronAt, canSeeJobs, snapshot: snapshotMeta, now }).map(row => (
            <li key={row.id}><a className="as-grow as-row-link" href={hrefFor(row.path)}>{row.label}</a><span className="as-when">{row.when}</span>{row.tag && <Tag tone={row.tag[1]}>{row.tag[0]}</Tag>}</li>
          ))}</ul>
        </Panel>
        <Panel title="Coming up" action={<PageLink to="messages">Add</PageLink>}>
          {agenda.length ? <ul className="as-lines">{agenda.slice(0, 5).map((item, index) => <li key={`${item.kind}-${item.sort}-${index}`}><span className="as-grow">{AGENDA[item.kind] || item.kind}: {item.label}</span><span className="as-when">{when(item.when)}</span></li>)}</ul> : <Empty>Nothing is scheduled.</Empty>}
        </Panel>
        <Panel title="Handoff notes" action={<PageLink to="home/handoffs">{isReadOnlyAdmin ? 'Open' : 'Add'}</PageLink>}>
          {handoffUnavailable ? <Empty>Notes can&apos;t be loaded right now.</Empty> : notes.length ? <ul className="as-lines">{notes.slice(0, 5).map(note => (
            <li key={note.id}><input type="checkbox" checked={false} disabled={isReadOnlyAdmin || handoffBusy} onChange={() => closeHandoffNote(note)} aria-label={`Mark done: ${note.title}`} /><span className="as-grow"><strong>{note.title}</strong><small>{note.next_action}</small></span></li>
          ))}</ul> : <Empty>No open notes.</Empty>}
        </Panel>
        <Panel title="Shortcuts">
          <div className="as-shortcuts">
            <button type="button" className="as-btn" onClick={() => setIsCommandPaletteOpen(true)}><Search size={16} aria-hidden="true" />Find a student</button>
            <a className="as-btn" href={hrefFor('timetable')}><CalendarDays size={16} aria-hidden="true" />Change a class</a>
            <a className="as-btn" href={hrefFor('messages')}><Megaphone size={16} aria-hidden="true" />Send a message</a>
            <a className="as-btn" href={hrefFor('app')}><SlidersHorizontal size={16} aria-hidden="true" />App features</a>
          </div>
        </Panel>
      </div>
    </div>
  </>;
}

export function HandoffsPage({ admin }) {
  return <div className="admin-masonry" data-active-tab="overview" data-schedule-section="class"><IncidentCard admin={admin} /><HandoffNotesCard admin={admin} /></div>;
}
