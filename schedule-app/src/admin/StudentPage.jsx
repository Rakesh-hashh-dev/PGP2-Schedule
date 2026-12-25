// One student: what they see, their history, private notes and companion.
import { useMemo, useState } from 'react';
import {
  Ban, Bell, BellRing, ChevronLeft, ChevronRight, Ellipsis, Eraser, Eye, MessageSquare, Pencil, RefreshCw, RotateCcw, Send, Shield, Stethoscope,
} from 'lucide-react';
import { AdminStudentNotes } from '../components/admin/adminParts.jsx';
import { FEATURE_FLAGS, LOAD_NOW, relativeUserActivity, userSection } from '../components/admin/adminShared.js';
import { logAdminAction } from '../lib/adminAudit.js';
import { hasAdminCapability } from '../lib/adminCapabilities.js';
import { resetSetup, withoutCourseKey } from '../lib/adminProfiles.js';
import { removeAdminRole, setAdminRole } from '../lib/adminRoles.js';
import { ago, clock, shortDate } from './home.js';
import { STATUS_NAMES, readMessage } from './inbox.js';
import { hrefFor, studentPath } from './routes.js';
import { openStudentApp } from './studentApp.js';
import StudentCompanion from './StudentCompanion.jsx';
import { PushDialog, SectionsDialog } from './StudentDialogs.jsx';
import { ROSTER_NOTES, rosterRows, rosterSummary, sectionLabel, setupChecks, studentDay, studentHistory, studentTimetable, upcomingExams } from './students.js';
import { addDays } from './timetable.js';
import { Avatar, Empty, Menu, Panel, Tag } from './ui.jsx';
import { useStudentRecord } from './useStudentRecord.js';
import './students.css';

const ROLES = [['user', 'None'], ['monitor', 'Monitor, view only'], ['schedule_editor', 'Schedule editor'], ['communications_editor', 'Communications editor'], ['moderator', 'Moderator'], ['superadmin', 'Superadmin']];
const exact = value => `${new Date(value).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })} IST`;
const KINDS = { exam: 'Exam', event: 'Event', placement: 'Placement', holiday: 'Holiday' };
const ICONS = { message: MessageSquare, admin: Shield, push: Bell };

export default function StudentPage({ admin, site }) {
  const { item: userId, sub } = site.route;
  if (!site.student) {
    return <><Back />{admin.loadingUsers || !admin.allUsers.length
      ? <p className="as-empty" role="status">Loading this student</p>
      : <p className="as-empty">No student has this link. They may not have opened the app yet.</p>}</>;
  }
  return <Student admin={admin} site={site} user={site.student} sub={sub} key={userId} />;
}

const Back = () => <a className="as-link st-back" href={hrefFor('students')}><ChevronLeft size={16} aria-hidden="true" />Students</a>;

function Student({ admin, site, user, sub }) {
  const { adminRoster, admin_id, flags, isReadOnlyAdmin, myRole, openNotificationDiagnostics, originalFlags, pushSubscriberIds, requestAdminConfirmation } = admin;
  const { legend, taught } = site;
  const can = capability => hasAdminCapability(myRole, capability);
  const [dialog, setDialog] = useState(''), [message, setMessage] = useState(null);
  const record = useStudentRecord(user.user_id, { support: can('support.read'), notifications: sub === 'history' && can('diagnostics.read') });
  const name = user.name || 'Student', first = name.split(' ')[0];
  const banned = (flags.bannedUsers || []).includes(user.user_id), isBannedLive = (originalFlags?.bannedUsers || []).includes(user.user_id);
  const status = user.courses?._status && Date.parse(user.courses._status.until) > LOAD_NOW ? user.courses._status : null;
  const roster = site.students.byId.get(user.user_id) || null;
  const courses = useMemo(() => rosterRows(user, roster, taught, legend), [user, roster, taught, legend]);
  const history = useMemo(() => studentHistory({
    userId: user.user_id, feedback: [...admin.feedbackList, ...(record.support?.feedback || []).filter(row => !admin.feedbackList.some(item => String(item.id) === String(row.id))).map(row => ({ ...row, user_id: user.user_id }))],
    triage: admin.feedbackTriage, interventions: record.support?.interventions || [], logs: [...admin.auditLogs, ...(record.logs || [])], notifications: record.pushes || [], feedbackTitle: row => readMessage(row.message).title,
  }), [user.user_id, admin.feedbackList, admin.feedbackTriage, admin.auditLogs, record.support, record.logs, record.pushes]);
  const say = (text, bad) => setMessage({ text, bad });

  // Every action on this page saves to this student only, so one place reports the result.
  const edit = async (change, action, done) => {
    const { failed, firstError } = await admin.editStudentProfiles([user.user_id], change);
    if (failed.length) return say(`Not saved. ${firstError}`, true);
    await logAdminAction(admin_id, action, { target_user: user.user_id });
    say(done); record.reload();
    return undefined;
  };
  const testPush = async () => {
    const res = await admin.pushToUserIds([user.user_id], { title: 'TermFlow Push Check', body: 'Your device push token is active and healthy.' });
    if (!res?.ok) return say('The test push wasn\'t sent. Check that notifications are on for this student.', true);
    await logAdminAction(admin_id, 'test_push_user', { target_user: user.user_id });
    return say('Test push queued. Notification checks show if it arrived.');
  };
  const toggleBan = () => {
    const apply = () => {
      admin.setFlags(current => { const now = (current.bannedUsers || []).filter(id => id !== user.user_id); return { ...current, bannedUsers: banned ? now : [...now, user.user_id] }; });
      logAdminAction(admin_id, banned ? 'unban_user' : 'ban_user', { target_user: user.user_id });
      say(`${banned ? 'Ban removed' : 'Banned'}. Publish to apply it.`);
    };
    if (banned) return apply();
    return requestAdminConfirmation({ title: `Ban ${name}?`, description: "They won't be able to open the app.", impact: 'This takes effect after you publish. You can remove the ban at any time.', tone: 'danger', confirmLabel: 'Ban', onConfirm: apply });
  };
  const actions = [
    !isReadOnlyAdmin && { label: 'Send a test push', icon: <BellRing aria-hidden="true" />, onSelect: testPush },
    can('diagnostics.read') && { label: 'Notification checks', note: 'What was sent and if it arrived', icon: <Stethoscope aria-hidden="true" />, onSelect: () => openNotificationDiagnostics(user.user_id) },
    !isReadOnlyAdmin && { label: 'Change sections', icon: <Pencil aria-hidden="true" />, disabled: !courses.some(row => row.section), onSelect: () => setDialog('sections') },
    !isReadOnlyAdmin && { label: 'Reset Registro', note: 'They sync again on their next visit', icon: <RefreshCw aria-hidden="true" />, disabled: admin.bulkAssigning, onSelect: () => admin.resetRegistroForUsers([user.user_id]) },
    !isReadOnlyAdmin && status && { label: 'Clear status', note: `${status.emoji || ''} ${status.text || ''}`.trim(), icon: <Eraser aria-hidden="true" />, onSelect: () => requestAdminConfirmation({ title: `Clear ${first}'s status?`, description: 'It disappears for everyone.', impact: 'This happens at once. They can write a new one.', tone: 'warning', confirmLabel: 'Clear', onConfirm: () => edit(withoutCourseKey('_status'), 'clear_user_status', 'Status cleared.') }) },
    !isReadOnlyAdmin && { label: 'Reset setup', note: 'They choose courses again. Past terms are kept.', danger: true, icon: <RotateCcw aria-hidden="true" />, onSelect: () => requestAdminConfirmation({ title: `Reset ${first}'s setup?`, description: 'Their courses, Registro data and status are cleared. Past terms are kept.', impact: 'They must set up the app again. This happens at once and can\'t be undone.', tone: 'danger', confirmLabel: 'Reset setup', requireText: 'RESET', onConfirm: () => edit(resetSetup, 'reset_user_setup', 'Setup cleared. They choose their courses again on their next visit.') }) },
    !isReadOnlyAdmin && { label: banned ? 'Remove ban' : 'Ban student', note: banned ? '' : "They can't open the app", danger: !banned, icon: <Ban aria-hidden="true" />, onSelect: toggleBan },
  ];
  const tabs = [['', 'Overview'], ['history', 'History'], can('notes.read') && ['notes', 'Notes'], ['companion', 'Companion']].filter(Boolean);
  const open = tabs.some(([id]) => id === sub) ? sub : '';

  return <>
    <Back />
    <div className="as-head st-head">
      <div className="as-title">
        <Avatar name={name} />
        <div className="st-who"><h1 tabIndex={-1} ref={site.heading}>{name}</h1><p>{userSection(user) === '—' ? 'No section' : `Section ${userSection(user).replace('/', ' and ')}`}, last seen {relativeUserActivity(user.last_seen_at).toLowerCase()} {banned && <Tag tone="bad">{isBannedLive ? 'Banned' : 'Banned when you publish'}</Tag>}{!banned && isBannedLive && <Tag tone="warn">Banned until you publish</Tag>}</p></div>
        <button type="button" className="as-btn" onClick={() => openStudentApp(user)}><Eye size={16} aria-hidden="true" />View as student</button>
        {!isReadOnlyAdmin && <button type="button" className="as-btn primary" onClick={() => setDialog('push')}><Send size={16} aria-hidden="true" />Send push</button>}
        {actions.some(Boolean) && <Menu label="More actions" icon={<Ellipsis size={18} aria-hidden="true" />} className="as-icon framed" items={actions} />}
      </div>
      <nav className="as-tabs" aria-label={`Pages about ${name}`}>{tabs.map(([id, label]) => <a href={hrefFor(studentPath(user.user_id, id))} aria-current={open === id ? 'page' : undefined} key={id}>{label}</a>)}</nav>
    </div>
    {(message || admin.saveMsg) && <p className={`as-note ${message?.bad ? 'is-bad' : ''}`} role={message?.bad ? 'alert' : 'status'}>{message?.text || admin.saveMsg}</p>}
    {open === '' && <div className="as-home">
      <div>
        <Courses site={site} user={user} rows={courses} roster={roster} onEdit={isReadOnlyAdmin ? null : () => setDialog('sections')} />
        <TheirDay admin={admin} site={site} user={user} first={first} />
      </div>
      <div>
        <Details admin={admin} user={user} record={record} hasPush={pushSubscriberIds.has(user.user_id)} roster={adminRoster} canSupport={can('support.read')} />
        <Panel title="Latest" action={<a className="as-link" href={hrefFor(studentPath(user.user_id, 'history'))}>All history</a>}><History items={history.slice(0, 3)} admin={admin} empty="Nothing recorded yet." /></Panel>
      </div>
    </div>}
    {open === 'history' && <Panel title="Everything, newest first" action={<button type="button" className="as-link" onClick={record.reload}>Refresh</button>}>
      {(record.supportError || record.pushError) && <p className="as-error st-pad" role="alert">Some history couldn&apos;t load. {record.supportError || record.pushError}</p>}
      <History items={history} admin={admin} empty="Nothing recorded yet." />
      <p className="as-quiet">{can('diagnostics.read') ? `Notifications go back 30 days${record.morePushes ? ', newest 50 shown' : ''}. ` : 'Your role can\'t see notifications. '}Reports about posts are in the Inbox, because reporters stay private.</p>
    </Panel>}
    {open === 'notes' && <section className="as-panel st-notes"><AdminStudentNotes userId={user.user_id} readOnly={!can('notes.write')} /></section>}
    {open === 'companion' && <StudentCompanion admin={admin} user={user} canEdit={can('system.publish')} />}
    {dialog === 'push' && <PushDialog admin={admin} users={[user]} onClose={() => setDialog('')} />}
    {dialog === 'sections' && <SectionsDialog admin={admin} user={user} rows={courses} taught={taught} onClose={() => { setDialog(''); record.reload(); }} />}
  </>;
}

function Courses({ site, user, rows, roster, onEdit }) {
  const { students } = site;
  const checked = !students.error && !students.loading;
  const sum = checked && roster ? rosterSummary(rows) : null;
  const dropped = (user.courses?._droppedCodes || []).filter(code => !rows.some(row => row.code === code));
  return <Panel title="Courses" action={<span className="st-head-end">{sum && <Tag tone={sum.tone}>{sum.text}</Tag>}{onEdit && rows.some(row => row.section) && <button type="button" className="as-link" onClick={onEdit}>Edit sections</button>}</span>}>
    {rows.length ? <ul className="as-lines">{rows.map(row => <li key={row.code}>
      <span className="as-grow"><strong className={row.section === undefined ? 'st-gone' : ''}>{row.name}</strong>{checked && ROSTER_NOTES[row.state] && <small>{ROSTER_NOTES[row.state]}</small>}</span>
      {row.section !== undefined && <span className="as-when">{sectionLabel(row.section)}</span>}
      {row.roster && row.state !== 'same' && <Tag tone={row.state === 'pending' ? 'blue' : 'warn'}>{row.section === undefined ? 'On the roster' : `Roster: ${row.roster === 'Single' ? 'one section' : row.roster}`}</Tag>}
    </li>)}</ul> : <Empty>They haven&apos;t chosen any courses yet.</Empty>}
    {dropped.length > 0 && <p className="as-quiet">Removed by the student: {dropped.join(', ')}.</p>}
    {students.error === 'missing' && <p className="as-quiet">Comparing with the roster needs a database update.</p>}
    {checked && !roster && <p className="as-quiet">Their email isn&apos;t on the section roster in the timetable sheet.</p>}
    {checked && roster && students.updatedAt && <p className="as-quiet">Roster read {ago(site.now - students.updatedAt)}.</p>}
  </Panel>;
}

// Exactly what the student app shows them, using the same rules.
function TheirDay({ admin, site, user, first }) {
  const { flags, liveSchedule, originalFlags } = admin;
  const { legend, taught, term, today } = site;
  const [picked, setPicked] = useState(''), [withDraft, setWithDraft] = useState(false);
  const published = originalFlags?.classOverrides, draft = flags.classOverrides;
  const hasDraft = useMemo(() => !!originalFlags && JSON.stringify(draft || {}) !== JSON.stringify(published || {}), [draft, published, originalFlags]);
  const overrides = hasDraft && withDraft ? draft : published;
  const date = picked || today;
  const rows = useMemo(() => studentTimetable(user, { classes: liveSchedule, overrides, legend, taught, term: term.number }), [user, liveSchedule, overrides, legend, taught, term]);
  const day = studentDay(rows, date), exams = upcomingExams(rows, today, addDays(today, 30)).slice(0, 6);
  const clashes = day.filter(row => row.clash).length;
  return <>
    <Panel title={`What ${first} sees`} action={<span className="st-day-nav">
      <button type="button" className="as-icon" aria-label="Previous day" onClick={() => setPicked(addDays(date, -1))}><ChevronLeft size={18} aria-hidden="true" /></button>
      <label className="as-date">{date === today ? 'Today' : shortDate(date)}<input type="date" value={date} aria-label="Choose a day" onChange={event => event.target.value && setPicked(event.target.value)} /></label>
      <button type="button" className="as-icon" aria-label="Next day" onClick={() => setPicked(addDays(date, 1))}><ChevronRight size={18} aria-hidden="true" /></button>
      {date !== today && <button type="button" className="as-link" onClick={() => setPicked('')}>Today</button>}
    </span>}>
      {hasDraft && <div className="st-pad"><div className="as-seg" role="group" aria-label="Which timetable">{[[false, 'Now'], [true, 'With your unpublished changes']].map(([value, label]) => <button type="button" aria-pressed={withDraft === value} onClick={() => setWithDraft(value)} key={label}>{label}</button>)}</div></div>}
      {day.length ? <ul className="as-lines st-day">{day.map(row => <li key={row.key} className={row.cancelled ? 'is-off' : ''}>
        <span className="as-when">{row.start ? clock(row.start) : 'All day'}</span>
        <span className="as-grow"><strong>{row.name}</strong><small>{[row.room || 'No room', row.end && `until ${clock(row.end)}`, (row.section === 'A' || row.section === 'B') && `section ${row.section}`].filter(Boolean).join(', ')}</small></span>
        <span className="as-tags">{row.cancelled && <Tag tone="bad">Cancelled</Tag>}{KINDS[row.kind] && <Tag tone="violet">{KINDS[row.kind]}</Tag>}{row.moved && <Tag tone="blue">Goes with section {row.section}</Tag>}{row.clash && <Tag tone="bad">Clash</Tag>}</span>
      </li>)}</ul> : <Empty>Nothing on {date === today ? 'today' : shortDate(date)} for {first}.</Empty>}
      {clashes > 0 && <p className="as-quiet">Two of their classes overlap. If the sheet asks them to attend with the other section, it&apos;s listed under Timetable, <a className="as-link" href={hrefFor('timetable/moves')}>Clash moves</a>.</p>}
    </Panel>
    {exams.length > 0 && <Panel title="Exams in the next 30 days"><ul className="as-lines">{exams.map((row, index) => <li key={index}><span className="as-grow"><strong>{row.name || row.code}</strong></span><span className="as-when">{shortDate(row.date)}{row.start ? `, ${clock(row.start)}` : ''}</span></li>)}</ul></Panel>}
  </>;
}

function Details({ admin, user, record, hasPush, roster, canSupport }) {
  const [copied, setCopied] = useState(false), [error, setError] = useState('');
  const { support, supportError } = record;
  const synced = user.courses?._registro?.syncedAt, role = roster.find(row => row.user_id === user.user_id)?.role || 'user';
  const share = admin.shareCodes.find(code => code.user_id === user.user_id);
  const copy = () => navigator.clipboard?.writeText(user.user_id).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800); }, () => setCopied(false));
  const changeRole = next => admin.requestAdminConfirmation({
    title: next === 'user' ? `Remove ${user.name || 'this student'}'s admin role?` : `Give ${user.name || 'this student'} the role ${ROLES.find(([id]) => id === next)[1].split(',')[0].toLowerCase()}?`,
    description: 'Admin roles apply at once.', impact: next === 'superadmin' ? 'A superadmin can change everything, including who else is an admin.' : 'You can change this again at any time. Expiry dates are under Settings.',
    tone: next === 'superadmin' ? 'danger' : 'warning', confirmLabel: next === 'user' ? 'Remove role' : 'Change role',
    onConfirm: async () => {
      setError('');
      try { await (next === 'user' ? removeAdminRole(user.user_id) : setAdminRole(user.user_id, next)); await admin.refreshAdminRoles(); } catch (failure) { setError(`The role wasn't changed. ${failure.message}`); }
    },
  });
  const devices = support?.available ? support.push_devices : null;
  const lines = [
    ['Email', user.email || 'None saved'],
    ['Last seen', user.last_seen_at ? exact(user.last_seen_at) : 'Never opened the app'],
    ['Notifications', `${hasPush ? 'On' : 'Off'}${devices ? `, ${devices} device${devices === 1 ? '' : 's'}` : ''}${support?.push_preferences?.cancellation_alerts === false ? '. Cancellation alerts are off' : ''}`],
    ['Registro', synced && Number.isFinite(new Date(synced).getTime()) ? `Synced ${relativeUserActivity(synced).toLowerCase()}` : 'Not synced'],
    ['Profile saved', user.updated_at ? exact(user.updated_at) : 'Unknown'],
    share && ['Share code', <code key="code">{share.code}</code>],
    ['Student ID', <button type="button" className="as-link" onClick={copy} key="id">{copied ? 'Copied' : 'Copy ID'}</button>],
  ].filter(Boolean);
  return <Panel title="Details">
    <dl className="as-facts">{lines.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      <div><dt><label htmlFor="st-role">Admin role</label></dt><dd>{admin.canManageRoles ? <select id="st-role" value={role} onChange={event => changeRole(event.target.value)}>{ROLES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select> : ROLES.find(([id]) => id === role)?.[1] || role}</dd></div>
    </dl>
    {error && <p className="as-error st-pad" role="alert">{error}</p>}
    {canSupport && supportError && <p className="as-quiet">Device details couldn&apos;t load. <button type="button" className="as-link" onClick={record.reload}>Try again</button></p>}
    <div className="st-pad"><span className="as-tags">{setupChecks(user, hasPush).map(item => <Tag tone={item.ok ? 'good' : ''} key={item.label}>{item.ok ? item.label : ({ 'Courses chosen': 'No courses yet', 'Name set': 'No name yet', 'Photo added': 'No photo', 'Notifications on': 'Notifications off' })[item.label]}</Tag>)}</span></div>
    <details className="st-pad st-features"><summary>Features they can see</summary><span className="as-tags">{FEATURE_FLAGS.map(feature => { const on = admin.originalFlags?.[feature.key] !== false; return <Tag tone={on ? 'good' : ''} key={feature.key}>{feature.label}{on ? '' : ', off'}</Tag>; })}</span></details>
  </Panel>;
}

function History({ items, admin, empty }) {
  const who = id => admin.adminRoster.find(row => row.user_id === id)?.name || admin.allUsers.find(row => row.user_id === id)?.name;
  const [limit, setLimit] = useState(30);
  if (!items.length) return <Empty>{empty}</Empty>;
  return <><ul className="as-lines">{items.slice(0, limit).map(item => {
    const Icon = ICONS[item.kind];
    const by = item.admin && who(item.admin);
    return <li key={item.id}><Icon size={17} className="as-lead" aria-hidden="true" /><span className="as-grow">{item.to ? <a className="as-row-link" href={hrefFor(item.to)}><strong>{item.title}</strong></a> : <strong>{item.title}</strong>}{(item.detail || by) && <small>{item.detail || `By ${by}`}</small>}</span>{item.status && <Tag tone={['resolved', 'duplicate'].includes(item.status) ? '' : 'violet'}>{STATUS_NAMES[item.status] || item.status}</Tag>}<span className="as-when" title={exact(item.at)}>{relativeUserActivity(item.at)}</span></li>;
  })}</ul>{items.length > limit && <footer className="as-more-rows"><button type="button" className="as-btn" onClick={() => setLimit(limit + 30)}>Show more</button></footer>}</>;
}
