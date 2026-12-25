// The other Timetable pages: next 7 days, clash moves, data checks and bulk tools.
import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ClassEditorCard, BulkOverrideTools, DataQualityCard, HolidayTool, RoomRelocationTool, TimeShiftTool } from '../components/admin/TimetableCards.jsx';
import { logAdminAction } from '../lib/adminAudit.js';
import { buildScheduleImpact } from '../lib/adminWorkflow.js';
import { istDate } from '../lib/messControls.js';
import { hasAdminCapability } from '../lib/adminCapabilities.js';
import { LEGEND } from '../data/schedule.js';
import CancellationVisibilitySelect from '../components/CancellationVisibilitySelect.jsx';
import { clashTotals } from './clashMoves.js';
import { clock, shortDate } from './home.js';
import { addDays, dayCounts, dayRows } from './timetable.js';
import { Empty, PageLink, Panel, Tag } from './ui.jsx';
import { useNow } from './hooks.js';

const many = (count, one, more = `${one}s`) => `${count} ${count === 1 ? one : more}`;

export function WeekPage({ admin, site }) {
  const { flags, liveSchedule, originalFlags } = admin;
  const today = istDate(new Date(useNow()));
  const [start, setStart] = useState(today);
  const { days } = buildScheduleImpact(liveSchedule, flags.classOverrides, flags.scheduledAnnouncements || [], start);
  const last = days.at(-1).date;
  return <>
    <div className="as-day-bar">
      <button type="button" className="as-icon framed" onClick={() => setStart(addDays(start, -7))} aria-label="Previous 7 days"><ChevronLeft size={18} aria-hidden="true" /></button>
      <strong>{shortDate(start)} to {shortDate(last)}</strong>
      <button type="button" className="as-icon framed" onClick={() => setStart(addDays(start, 7))} aria-label="Next 7 days"><ChevronRight size={18} aria-hidden="true" /></button>
      {start !== today && <button type="button" className="as-link" onClick={() => setStart(today)}>From today</button>}
    </div>
    <section className="as-panel" aria-label="Seven days"><ul className="as-lines">{days.map(day => {
      const counts = dayCounts(dayRows(liveSchedule, flags.classOverrides, originalFlags?.classOverrides, day.date));
      const rooms = site.clashes.filter(clash => clash.date === day.date && clash.kind === 'room').length;
      return <li key={day.date}><button type="button" className="as-week-day" onClick={() => site.openDay(day.date)}>
        <strong>{shortDate(day.date)}{day.date === today && <small>Today</small>}</strong>
        <span>{counts.classes ? many(counts.classes, 'class', 'classes') : 'No classes'}</span>
        <span className="as-tags">
          {counts.cancelled > 0 && <Tag tone="bad">{counts.cancelled} cancelled</Tag>}
          {counts.added > 0 && <Tag tone="good">{counts.added} added</Tag>}
          {counts.rooms > 0 && <Tag tone="blue">{many(counts.rooms, 'room change')}</Tag>}
          {counts.times > 0 && <Tag tone="blue">{many(counts.times, 'time change')}</Tag>}
          {rooms > 0 && <Tag tone="bad">{many(rooms, 'room clash', 'room clashes')}</Tag>}
          {day.announcements > 0 && <Tag>{many(day.announcements, 'banner')}</Tag>}
        </span><ChevronRight size={17} aria-hidden="true" />
      </button></li>;
    })}</ul></section>
  </>;
}

const ANSWERS = { open: ['Not done', 'warn'], moved: ['Moved', 'good'], kept: ['Kept own section', ''] };
export function ClashMovesPage({ admin, site }) {
  const { admin_id, isReadOnlyAdmin, myRole, pushToUserIds, setSelectedUser } = admin;
  const { moves, roster } = site;
  const [show, setShow] = useState('open');
  const [sent, setSent] = useState({});
  const canSend = !isReadOnlyAdmin && hasAdminCapability(myRole, 'communications.send');
  const totals = clashTotals(moves);
  const list = moves.filter(row => (show === 'open') === (row.status === 'open'));
  const unmatched = roster.students ? roster.listed - roster.students.length : 0;

  const remind = async row => {
    setSent(current => ({ ...current, [row.id]: 'sending' }));
    const { name, code, session, from, to, target } = row;
    const res = await pushToUserIds([row.user.user_id], {
      title: `Class clash in ${code}`,
      body: target ? `${name}, session ${session}: attend with section ${to} on ${shortDate(target.date)} at ${clock(target.start)}, or keep section ${from}. Choose in the app.` : `${name}, session ${session} clashes with another class you take. Open the app to see it.`,
    });
    if (res?.ok) await logAdminAction(admin_id, 'clash_reminder', { target_user: row.user.user_id, class: code });
    setSent(current => ({ ...current, [row.id]: res?.ok ? 'sent' : 'failed' }));
  };

  if (roster.error === 'missing') return <section className="as-panel as-none"><strong>This list isn&apos;t switched on yet</strong><p>It needs one small database update. Until then, students still see their own clash cards in the app.</p></section>;
  if (roster.error) return <section className="as-panel as-none"><strong>The list couldn&apos;t load</strong><p>{roster.error}</p><button type="button" className="as-btn" onClick={roster.reload}>Try again</button></section>;
  if (roster.loading) return <Empty>Loading the list</Empty>;
  if (!roster.students) return <section className="as-panel as-none"><strong>{many(roster.listed, 'student is', 'students are')} listed with a clash</strong><p>Your role can&apos;t see who they are.</p></section>;
  return <Panel title="Students asked to attend with the other section" action={<span className="as-seg" role="group" aria-label="Show">{[['open', `Not done ${moves.filter(row => row.status === 'open').length}`], ['done', `Answered ${moves.filter(row => row.status !== 'open').length}`]].map(([id, label]) => <button type="button" key={id} aria-pressed={show === id} onClick={() => setShow(id)}>{label}</button>)}</span>}>
    <p className="as-quiet-line pad">{totals.asked ? `${many(totals.asked, 'student')} asked for upcoming classes, ${totals.asked - totals.open} done.` : 'Nobody has an upcoming clash.'}{unmatched > 0 && ` ${many(unmatched, 'more student')} in the sheet ${unmatched === 1 ? "hasn't" : "haven't"} been matched to an account.`}</p>
    {list.length ? <ul className="as-lines">{list.map(row => {
      const [label, tone] = ANSWERS[row.status], state = sent[row.id];
      return <li key={row.id}><span className="as-grow"><button type="button" className="as-name" onClick={() => setSelectedUser(row.user)}>{row.user.name || row.user.email || 'Student'}</button>
        <small>{row.name}, session {row.session}: section {row.from} to {row.to}. {shortDate(row.flagged.date)}, {clock(row.flagged.start)}{row.with.length ? `, clashes with ${row.with.join(' and ')}` : ''}.{!row.target && ' The other section has no such session.'}</small></span>
        <Tag tone={tone}>{label}</Tag>
        {row.status === 'open' && canSend && <button type="button" className="as-btn" disabled={state === 'sending' || state === 'sent'} onClick={() => remind(row)}>{{ sending: 'Sending', sent: 'Reminder queued', failed: 'Try again' }[state] || 'Remind'}</button>}</li>;
    })}</ul> : <Empty>{show === 'open' ? 'Everyone has answered.' : 'Nobody has answered yet.'}</Empty>}
  </Panel>;
}

export function ChecksPage({ admin, site }) {
  const today = istDate(new Date(useNow()));
  const label = row => `${row.name}${row.section === 'All' ? '' : ` (${row.section})`}`;
  const WHAT = { room: clash => `Room ${clash.room}`, section: clash => `Section ${clash.section}`, exam: () => 'Exam' };
  const all = site.clashes.map(clash => ({ date: clash.date, start: clash.start, what: WHAT[clash.kind](clash), who: `${label(clash.a)} and ${label(clash.b)}`, unpublished: clash.unpublished }))
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  const list = rows => <ul className="as-lines">{rows.map((row, index) => <li key={index}><span className="as-grow"><strong>{row.what}, {shortDate(row.date)}, {clock(row.start)}</strong><small>{row.who}</small></span>{row.unpublished && <Tag>Not published</Tag>}<button type="button" className="as-link" onClick={() => site.openDay(row.date)}>Open day</button></li>)}</ul>;
  const ahead = all.filter(row => row.date >= today), past = all.filter(row => row.date < today);
  return <>
    <Panel title="Clashes" className="as-gap">
      {ahead.length ? list(ahead) : <Empty>No room, section or exam clashes from today on.</Empty>}
      {past.length > 0 && <details className="as-past"><summary>Earlier clashes ({past.length})</summary>{list(past)}</details>}
    </Panel>
    <div className="admin-masonry" data-active-tab="schedule" data-schedule-section="class"><DataQualityCard admin={admin} /></div>
  </>;
}

function Tool({ title, hint, children }) {
  return <details className="as-tool" name="as-tool"><summary><span><strong>{title}</strong><small>{hint}</small></span><ChevronRight size={18} aria-hidden="true" /></summary><div className="admin-masonry" data-active-tab="schedule" data-schedule-section="class">{children}</div></details>;
}

export function ToolsPage({ admin }) {
  const { lastBulkOverrideBackup, undoLastBulkOverrides, isReadOnlyAdmin } = admin;
  return <>
    {lastBulkOverrideBackup && !isReadOnlyAdmin && <div className="as-undo" role="status"><span>Last bulk change: {lastBulkOverrideBackup.label}</span><button type="button" className="as-btn" onClick={undoLastBulkOverrides}>Undo it</button></div>}
    <div className="as-tools">
      <Tool title="Day off or holiday" hint="One day, a range of days, or a list of dates"><HolidayTool admin={admin} /></Tool>
      <Tool title="Move a room" hint="When a room can't be used. You can paste the notice"><RoomRelocationTool admin={admin} /></Tool>
      <Tool title="Shift a course" hint="Move every class of one course earlier or later"><TimeShiftTool admin={admin} /></Tool>
      <Tool title="Copy a day or import a list" hint="Copy one day's changes to another day, or paste CSV rows"><BulkOverrideTools admin={admin} /></Tool>
      <Tool title="Change or cancel by course code" hint="For a class you can't find on the Day page"><ClassEditorCard admin={admin} /><CancelByCode admin={admin} /></Tool>
      <Tool title="Compare with the live sheet" hint="See what changed in the sheet since this page loaded"><FeedCompare admin={admin} /></Tool>
    </div>
    <p className="as-tool-links">Also: <PageLink to="timetable">cancel or restore a whole day</PageLink><PageLink to="settings/term">start a new term</PageLink><PageLink to="settings/releases">rebuild the backup timetable</PageLink></p>
  </>;
}

function CancelByCode({ admin }) {
  const { cancelVisibility, handleAddOverride, isReadOnlyAdmin, overrideClass, overrideSection, setCancelVisibility, setOverrideClass, setOverrideSection } = admin;
  return <section className="admin-card admin-span-all admin-g-schedule schedule-action-card">
    <h2>Cancel today&apos;s class by code</h2>
    <div className="as-two">
      <label className="as-field">Course code<input list="as-cancel-codes" value={overrideClass} onChange={event => setOverrideClass(event.target.value)} placeholder="Example: SM" /><datalist id="as-cancel-codes">{Object.entries(LEGEND).map(([code, info]) => <option key={code} value={code}>{info.name}</option>)}</datalist></label>
      <label className="as-field">Section<select value={overrideSection} onChange={event => setOverrideSection(event.target.value)}><option value="All">Both sections</option><option value="A">Section A</option><option value="B">Section B</option></select></label>
    </div>
    <CancellationVisibilitySelect value={cancelVisibility} onChange={setCancelVisibility} label="When cancelled, students" />
    <button type="button" className="as-btn danger" disabled={isReadOnlyAdmin} onClick={handleAddOverride}>Cancel class</button>
  </section>;
}

function FeedCompare({ admin }) {
  const { feedDiffError, feedDiffLoading, feedDiffPreview, liveSchedule, runFeedDiffPreview, setFeedDiffPreview, scheduleOverrideCount, scheduleToday, upcomingOverrideCount } = admin;
  const lines = feedDiffPreview && [
    ...feedDiffPreview.added.map(c => ['Added', 'good', c, c.room]),
    ...feedDiffPreview.modified.map(m => ['Changed', 'blue', m.incoming, m.changes.join(', ')]),
    ...feedDiffPreview.removed.map(c => ['Removed', 'bad', c, '']),
  ];
  return <section className="admin-card admin-span-all admin-g-schedule schedule-action-card">
    <p className="as-quiet-line">{many(liveSchedule.filter(c => c.date >= scheduleToday && c.type !== 'break').length, 'class', 'classes')} left this term. {many(scheduleOverrideCount, 'admin change')} stored, {upcomingOverrideCount} from today on.</p>
    <button type="button" className="as-btn" onClick={runFeedDiffPreview} disabled={feedDiffLoading}>{feedDiffLoading ? 'Checking the sheet' : 'Check the sheet now'}</button>
    {feedDiffPreview && <> <button type="button" className="as-link" onClick={() => setFeedDiffPreview(null)}>Dismiss</button></>}
    {feedDiffError && <p className="as-error" role="alert">{feedDiffError}</p>}
    {lines && (lines.length ? <ul className="as-lines">{lines.slice(0, 40).map(([word, tone, c, detail], index) => <li key={index}><Tag tone={tone}>{word}</Tag><span className="as-grow"><strong>{c.code || c.name} {c.section && c.section !== 'Single' ? `(${c.section})` : ''}</strong><small>{shortDate(c.date)}, {clock(c.startTime || c.start)}{detail ? `. ${detail}` : ''}</small></span></li>)}{lines.length > 40 && <li><span className="as-grow">and {lines.length - 40} more</span></li>}</ul> : <Empty>The sheet matches what you see here.</Empty>)}
  </section>;
}
