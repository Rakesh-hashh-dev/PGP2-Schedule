// The Students pages: the directory, who needs attention, and how setup is going.
import { useState } from 'react';
import { Ban, BellRing, Bookmark, Download, Ellipsis, Eye, Search, Trash2, X } from 'lucide-react';
import { logAdminAction } from '../lib/adminAudit.js';
import { withoutCourseKey } from '../lib/adminProfiles.js';
import { LOAD_NOW, LOAD_TODAY_START, USERS_PER_PAGE, relativeUserActivity, userCourseCount, userSection } from '../components/admin/adminShared.js';
import { MoveSectionDialog, PushDialog } from './StudentDialogs.jsx';
import { hrefFor, studentPath } from './routes.js';
import { openStudentApp } from './studentApp.js';
import { Avatar, Dialog, Empty, Menu, Panel, Table, Tag } from './ui.jsx';
import { useStudentFlags } from './useStudentFlags.js';
import './students.css';

const nameOf = user => user.name || user.email || 'Student';
const exact = value => `${new Date(value).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })} IST`;

function Flags({ list }) {
  return <span className="as-tags">{list.map(flag => (flag.to ? <a href={hrefFor(flag.to)} key={flag.id}><Tag tone={flag.tone}>{flag.text}</Tag></a> : <Tag tone={flag.tone} key={flag.id}>{flag.text}</Tag>))}</span>;
}

const viewsKey = id => `tf.admin.student-views:${id}`;
const readViews = id => { try { const list = JSON.parse(localStorage.getItem(viewsKey(id))); return Array.isArray(list) ? list.filter(view => view?.name) : []; } catch { return []; } };

export function StudentsPage({ admin, site }) {
  const {
    admin_id, allUsers, bulkAssigning, exportCsv, exportUsersCSV, filteredUsers, flags, isReadOnlyAdmin, loadingUsers, pushSubscriberIds,
    removeWithUndo, requestAdminConfirmation, resetRegistroForUsers, searchQuery, selectedUserIds, setFlags, setSearchQuery, setSelectedUserIds,
    setUserCourseFilter, setUserPage, setUserSectionFilter, setUserSort, setUserStatusFilter, userCourseFilter, userLimit, userOpsStats, userPageKey,
    userSectionFilter, userSort, userStatusFilter,
  } = admin;
  const { legend, taught, students: { view, setView } } = site;
  const [dialog, setDialog] = useState(null), [message, setMessage] = useState('');
  const [views, setViews] = useState(() => readViews(admin_id)), [viewName, setViewName] = useState('');
  const flagsById = useStudentFlags(admin, site, 7);
  const has = (user, id) => flagsById.get(user.user_id)?.some(flag => flag.id === id);
  const banned = flags.bannedUsers || [];

  // These lists aren't part of the shared filters, so they are applied on top of them.
  const own = { inbox: 'Open messages', clash: 'Clash to resolve', roster: 'Differs from the roster' };
  const shows = [
    ['all', 'All', userOpsStats.total], ...Object.entries(own).map(([id, label]) => [id, label, allUsers.filter(user => has(user, id)).length]),
    ['inactive7', 'Away 7 days or more', Math.max(0, userOpsStats.atRisk - userOpsStats.neverSeen)], ['setup', 'No courses yet', userOpsStats.needsSetup],
    ['today', 'Opened the app today', allUsers.filter(user => user.last_seen_at && Date.parse(user.last_seen_at) >= LOAD_TODAY_START).length], ['active7', 'Opened it this week', userOpsStats.activeWeek], ['never', 'Never opened it', userOpsStats.neverSeen],
    ['attention', 'Away or never opened it', userOpsStats.atRisk], ['push', 'Notifications on', allUsers.filter(user => pushSubscriberIds.has(user.user_id)).length], ['banned', 'Banned', userOpsStats.banned],
  ];
  const show = view || userStatusFilter;
  // Another list starts a new selection, so an action never reaches students who aren't on screen.
  const choose = id => { setSelectedUserIds(new Set()); setView(own[id] ? id : ''); setUserStatusFilter(own[id] ? 'all' : id); };
  const found = view ? filteredUsers.filter(user => has(user, view)) : filteredUsers;
  const rows = found.slice(0, userLimit);
  const picked = allUsers.filter(user => selectedUserIds.has(user.user_id));
  const filtered = searchQuery || userSectionFilter !== 'All' || userCourseFilter || show !== 'all';
  const clear = () => { setSearchQuery(''); setUserSectionFilter('All'); setUserCourseFilter(''); choose('all'); };
  const codes = [...new Set([...Object.keys(legend || {}), ...Object.keys(taught)])].sort();

  const saveViews = next => { setViews(next); try { localStorage.setItem(viewsKey(admin_id), JSON.stringify(next)); } catch { /* blocked storage */ } };
  const openView = saved => { setSearchQuery(saved.search || ''); setUserSectionFilter(saved.section || 'All'); setUserCourseFilter(saved.course || ''); setUserSort(saved.sort || 'recent'); choose(saved.show || 'all'); };
  const saveView = event => {
    event.preventDefault();
    const name = viewName.trim();
    if (!name) return;
    saveViews([...views.filter(saved => saved.name !== name), { name, search: searchQuery, section: userSectionFilter, course: userCourseFilter, sort: userSort, show }]);
    setViewName(''); setDialog(null);
  };

  const exportShown = () => exportCsv('termflow-users-filtered.csv', ['User ID', 'Name', 'Email', 'Section', 'Courses', 'Last active', 'Push', 'Banned'],
    found.map(u => [u.user_id, u.name || '', u.email || '', userSection(u), Object.keys(u.courses || {}).filter(c => !c.startsWith('_')).join(';'), u.last_seen_at || '', pushSubscriberIds.has(u.user_id) ? 'Yes' : 'No', banned.includes(u.user_id) ? 'Yes' : 'No']));
  const setBan = (users, on) => {
    const before = flags.bannedUsers || [], ids = users.map(user => user.user_id);
    setFlags(current => { const now = current.bannedUsers || []; return { ...current, bannedUsers: on ? [...new Set([...now, ...ids])] : now.filter(id => !ids.includes(id)) }; });
    for (const id of ids) if (before.includes(id) !== on) logAdminAction(admin_id, on ? 'ban_user' : 'unban_user', { target_user: id });
    setSelectedUserIds(new Set());
    removeWithUndo(`${on ? 'Banned' : 'Removed the ban for'} ${users.length === 1 ? nameOf(users[0]) : `${users.length} students`}. Publish to apply it.`, () => setFlags(f => ({ ...f, bannedUsers: before })));
  };
  const askBan = users => requestAdminConfirmation({
    title: users.length === 1 ? `Ban ${nameOf(users[0])}?` : `Ban ${users.length} students?`, description: 'They won\'t be able to open the app.', impact: 'This takes effect after you publish. You can remove the ban at any time.',
    tone: 'danger', confirmLabel: 'Ban', onConfirm: () => setBan(users, true),
  });
  const withStatus = picked.filter(user => user.courses?._status && Date.parse(user.courses._status.until) > LOAD_NOW);
  const askClearStatus = () => requestAdminConfirmation({
    title: `Clear ${withStatus.length} status${withStatus.length === 1 ? '' : 'es'}?`, description: 'Their status line disappears for everyone.', impact: 'This happens at once. They can write a new one.', tone: 'warning', confirmLabel: 'Clear',
    onConfirm: async () => {
      const { saved, failed, firstError } = await admin.editStudentProfiles(withStatus.map(user => user.user_id), withoutCourseKey('_status'));
      for (const id of saved.keys()) logAdminAction(admin_id, 'clear_user_status', { target_user: id });
      setMessage(`Cleared ${saved.size} status${saved.size === 1 ? '' : 'es'}.${failed.length ? ` ${failed.length} couldn't be saved: ${firstError}` : ''}`);
    },
  });

  return <>
    <div className="st-views">
      <div className="as-seg" role="group" aria-label="Quick lists">{shows.slice(0, 6).map(([id, label, count]) => <button type="button" key={id} aria-pressed={show === id} onClick={() => choose(id)}>{label} <i>{loadingUsers ? '' : count}</i></button>)}</div>
      <Menu label={<><Bookmark size={16} aria-hidden="true" />Saved lists</>} items={[...views.map(saved => ({ label: saved.name, onSelect: () => openView(saved) })), { label: 'Save this list', disabled: !filtered && userSort === 'recent', onSelect: () => setDialog({ kind: 'view' }) }, views.length > 0 && { label: 'Remove saved lists', icon: <Trash2 aria-hidden="true" />, onSelect: () => setDialog({ kind: 'views' }) }]} />
      <Menu label={<><Download size={16} aria-hidden="true" />Export CSV</>} items={[{ label: `This list (${found.length})`, disabled: !found.length, onSelect: exportShown }, { label: `Everyone (${allUsers.length})`, disabled: !allUsers.length, onSelect: () => exportUsersCSV(allUsers) }]} />
    </div>
    <section className="as-panel" id="admin-user-directory" aria-label="Students">
      {picked.length > 0 ? <div className="as-toolbar is-picked">
        <strong role="status">{picked.length} selected</strong>
        {!isReadOnlyAdmin && <>
          <button type="button" className="as-btn" onClick={() => setDialog({ kind: 'push', users: picked })}>Send push</button>
          <button type="button" className="as-btn" onClick={() => setDialog({ kind: 'move', users: picked })}>Move section</button>
          <button type="button" className="as-btn" disabled={!withStatus.length} onClick={askClearStatus}>Clear status</button>
          <button type="button" className="as-btn" disabled={bulkAssigning} onClick={() => resetRegistroForUsers(picked.map(user => user.user_id))}>Reset Registro</button>
          {picked.some(user => !banned.includes(user.user_id)) && <button type="button" className="as-btn danger" onClick={() => askBan(picked)}>Ban</button>}
          {picked.some(user => banned.includes(user.user_id)) && <button type="button" className="as-btn" onClick={() => setBan(picked, false)}>Remove ban</button>}
        </>}
        <button type="button" className="as-link" onClick={() => setSelectedUserIds(new Set())}>Clear selection</button>
      </div> : <div className="as-toolbar">
        <label className="as-find"><Search size={16} aria-hidden="true" /><input type="search" value={searchQuery} onChange={event => setSearchQuery(event.target.value)} placeholder="Search by name, email or ID" aria-label="Search students" />{searchQuery && <button type="button" className="as-icon" onClick={() => setSearchQuery('')} aria-label="Clear search"><X size={16} aria-hidden="true" /></button>}</label>
        <label className="as-choice"><span>Show</span><select value={show} onChange={event => choose(event.target.value)}>{shows.map(([id, label, count]) => <option key={id} value={id}>{label} ({count})</option>)}</select></label>
        <label className="as-choice"><span>Section</span><select value={userSectionFilter} onChange={event => setUserSectionFilter(event.target.value)}><option value="All">All</option><option value="A">A</option><option value="B">B</option></select></label>
        <label className="as-choice"><span>Course</span><select value={userCourseFilter} onChange={event => setUserCourseFilter(event.target.value)}><option value="">All</option>{codes.map(code => <option key={code} value={code}>{code}</option>)}</select></label>
        <label className="as-choice"><span>Sort</span><select value={userSort} onChange={event => setUserSort(event.target.value)}><option value="recent">Seen most recently</option><option value="oldest">Seen longest ago</option><option value="name">Name</option><option value="courses">Most courses</option></select></label>
      </div>}
      {(message || admin.saveMsg) && <p className="st-message" role="status">{message || admin.saveMsg}</p>}
      {loadingUsers && !allUsers.length ? <div className="as-none" role="status">Loading students</div> : <Table
        label="Students" rows={rows} allRows={found} rowKey={user => user.user_id} nameOf={nameOf} selected={selectedUserIds} onSelect={setSelectedUserIds}
        empty={<><strong>No students here</strong><p>{filtered ? 'Nobody matches these choices.' : 'Students appear after they first open the app.'}</p>{filtered && <button type="button" className="as-btn" onClick={clear}>Show everyone</button>}</>}
        columns={[
          { key: 'name', label: 'Name', className: 'st-name', cell: user => <a href={hrefFor(studentPath(user.user_id))}><Avatar name={user.name} /><span><strong>{nameOf(user)}</strong><small>{user.email || 'No email saved'}</small><small className="st-phone">{userSection(user) === '—' ? 'No section' : `Section ${userSection(user)}`}, {relativeUserActivity(user.last_seen_at).toLowerCase()}</small></span></a> },
          { key: 'section', label: 'Section', className: 'wide', cell: user => (userSection(user) === '—' ? 'None' : userSection(user).replace('/', ' and ')) },
          { key: 'courses', label: 'Courses', className: 'wide as-num', cell: user => userCourseCount(user) },
          { key: 'seen', label: 'Last seen', className: 'wide', cell: user => <span title={user.last_seen_at ? exact(user.last_seen_at) : undefined}>{relativeUserActivity(user.last_seen_at)}</span> },
          { key: 'push', label: 'Notifications', className: 'wide', cell: user => (pushSubscriberIds.has(user.user_id) ? 'On' : <span className="as-when">Off</span>) },
          { key: 'flags', label: 'Needs attention', className: 'st-flags', cell: user => <>{banned.includes(user.user_id) && <Tag tone="bad">Banned</Tag>} <Flags list={flagsById.get(user.user_id) || []} /></> },
          { key: 'more', label: <span className="as-hidden">Actions</span>, className: 'as-end', cell: user => <Menu label={`Actions for ${nameOf(user)}`} icon={<Ellipsis size={18} aria-hidden="true" />} className="as-icon" items={[
            { label: 'View as student', note: 'Opens the student app', icon: <Eye aria-hidden="true" />, onSelect: () => openStudentApp(user) },
            !isReadOnlyAdmin && { label: 'Send push', icon: <BellRing aria-hidden="true" />, onSelect: () => setDialog({ kind: 'push', users: [user] }) },
            !isReadOnlyAdmin && (banned.includes(user.user_id) ? { label: 'Remove ban', icon: <Ban aria-hidden="true" />, onSelect: () => setBan([user], false) } : { label: 'Ban', danger: true, icon: <Ban aria-hidden="true" />, onSelect: () => askBan([user]) }),
          ]} /> },
        ]} />}
      {found.length > 0 && <footer className="as-more-rows"><span role="status">Showing {rows.length} of {found.length}</span>{rows.length < found.length && <>
        <button type="button" className="as-btn" onClick={() => setUserPage({ key: userPageKey, limit: userLimit + USERS_PER_PAGE })}>Show {Math.min(USERS_PER_PAGE, found.length - rows.length)} more</button>
        <button type="button" className="as-btn" onClick={() => setUserPage({ key: userPageKey, limit: filteredUsers.length })}>Show all</button></>}</footer>}
    </section>
    {site.students.error === 'missing' && <p className="as-quiet-line st-foot">Comparing with the roster needs a database update, so &quot;Differs from the roster&quot; is empty for now.</p>}
    {dialog?.kind === 'push' && <PushDialog admin={admin} users={dialog.users} onClose={() => setDialog(null)} />}
    {dialog?.kind === 'move' && <MoveSectionDialog admin={admin} users={dialog.users} taught={taught} legend={legend} onClose={() => setDialog(null)} />}
    {dialog?.kind === 'view' && <Dialog title="Save this list" onClose={() => setDialog(null)}><form onSubmit={saveView}><label className="as-field">Name<input value={viewName} maxLength={40} onChange={event => setViewName(event.target.value)} placeholder="Example: Section B, not seen lately" data-autofocus /></label><p className="as-quiet-line">Saves the search, filters and sorting on this device.</p><div className="as-actions"><button type="submit" className="as-btn primary" disabled={!viewName.trim()}>Save list</button></div></form></Dialog>}
    {dialog?.kind === 'views' && <Dialog title="Saved lists" onClose={() => setDialog(null)}><ul className="as-lines as-section-list">{views.map(saved => <li key={saved.name}><span className="as-grow">{saved.name}</span><button type="button" className="as-link" onClick={() => saveViews(views.filter(item => item !== saved))}>Remove</button></li>)}</ul></Dialog>}
  </>;
}

export function AttentionPage({ admin, site }) {
  const { allUsers, friendPingsCount, inactiveDays, inactiveUsers, isReadOnlyAdmin, reEngageMsg, reEngaging, sendReEngagement, setInactiveDays, shareCodes } = admin;
  const [query, setQuery] = useState(''), [days, setDays] = useState(14), [all, setAll] = useState(false), [away, setAway] = useState(false);
  const flagsById = useStudentFlags(admin, site, days);
  const weight = list => list.reduce((sum, flag) => sum + ({ clash: 100, inbox: 60, roster: 20, setup: 10 }[flag.id] || 1), 0);
  const rows = allUsers.map(user => ({ user, flags: flagsById.get(user.user_id) || [] })).filter(row => row.flags.length)
    .filter(({ user, flags }) => `${user.name} ${user.email} ${flags.map(flag => flag.text).join(' ')}`.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => weight(b.flags) - weight(a.flags) || nameOf(a.user).localeCompare(nameOf(b.user)));
  const shown = all ? rows : rows.slice(0, 25);
  const names = new Map(allUsers.map(user => [user.user_id, user.name]));
  const codes = [...shareCodes].sort((a, b) => (names.get(a.user_id) ? 0 : 1) - (names.get(b.user_id) ? 0 : 1));
  return <div className="as-home">
    <div>
      <Panel title={`Needs attention (${rows.length})`} aria-label="Students who need attention">
        <div className="as-toolbar"><label className="as-find"><Search size={16} aria-hidden="true" /><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search by student or reason" aria-label="Search this list" /></label>
          <label className="as-choice"><span>Away for</span><select value={days} onChange={event => setDays(Number(event.target.value))}>{[7, 14, 30].map(value => <option key={value} value={value}>{value} days</option>)}</select></label></div>
        {shown.length ? <ul className="as-lines">{shown.map(({ user, flags }) => <li key={user.user_id}><Avatar name={user.name} /><span className="as-grow"><a className="as-row-link" href={hrefFor(studentPath(user.user_id))}><strong>{nameOf(user)}</strong></a><small>{user.email || user.user_id}</small></span><Flags list={flags} /></li>)}</ul> : <Empty>{query ? 'Nobody matches that search.' : 'Nobody needs attention right now.'}</Empty>}
        {rows.length > shown.length && <footer className="as-more-rows"><span>Showing {shown.length} of {rows.length}</span><button type="button" className="as-btn" onClick={() => setAll(true)}>Show all</button></footer>}
      </Panel>
    </div>
    <div>
      <Panel title="Nudge students who are away"><div className="st-pad">
        <label className="as-field">Not seen for at least (days)<input type="number" min={1} max={120} value={inactiveDays} onChange={event => setInactiveDays(Math.max(1, Number(event.target.value) || 1))} /></label>
        <p className="as-quiet-line">{inactiveUsers.length} of {allUsers.length} students. They get one friendly push asking them to come back, if their notifications are on.</p>
        {inactiveUsers.length > 0 && <details open={away} onToggle={event => setAway(event.currentTarget.open)}><summary>See who</summary>{away && <ul className="st-names">{inactiveUsers.slice(0, 200).map(user => <li key={user.user_id}><a className="as-row-link" href={hrefFor(studentPath(user.user_id))}>{nameOf(user)}</a><span className="as-when">{relativeUserActivity(user.last_seen_at)}</span></li>)}</ul>}{away && inactiveUsers.length > 200 && <p className="as-quiet-line">And {inactiveUsers.length - 200} more. The directory lists everyone.</p>}</details>}
        {reEngageMsg && <p className={reEngageMsg.startsWith('Queued') ? 'as-quiet-line' : 'as-error'} role="status">{reEngageMsg}</p>}
        {!isReadOnlyAdmin && <button type="button" className="as-btn" disabled={reEngaging || !inactiveUsers.length} onClick={sendReEngagement}><BellRing size={16} aria-hidden="true" />{reEngaging ? 'Sending' : `Nudge ${inactiveUsers.length}`}</button>}
      </div></Panel>
      <Panel title="Share codes"><div className="st-pad"><p className="as-quiet-line">{friendPingsCount} friend request{friendPingsCount === 1 ? '' : 's'} and pings waiting. {shareCodes.length} active code{shareCodes.length === 1 ? '' : 's'}.</p>
        {codes.length > 0 && <details><summary>See codes</summary><ul className="st-names">{codes.map(code => <li key={code.code}><code>{code.code}</code>{names.has(code.user_id) ? <a className="as-row-link" href={hrefFor(studentPath(code.user_id))}>{names.get(code.user_id) || 'Student'}</a> : <span className="as-when">Unknown account</span>}</li>)}</ul></details>}
      </div></Panel>
    </div>
  </div>;
}

export function SetupPage({ admin, site }) {
  const { funnel, popularCourses } = admin;
  const [all, setAll] = useState(false);
  const share = (value, max) => Math.min(100, Math.round((value / Math.max(1, max)) * 100));
  // Counts students, not devices: one person can have several.
  const steps = [['Opened the app', funnel.signedUp], ['Chose their courses', funnel.pickedSection], ['Turned on notifications', admin.pushSubscriberIds.size], ['Opened it this week', funnel.activeWeek]];
  const lost = index => { const before = steps[index - 1]?.[1] || 0; return before ? Math.round(((before - steps[index][1]) / before) * 100) : 0; };
  const bar = (key, label, value, max, note) => <li key={key} className="st-bar"><span className="as-grow"><strong>{label}</strong></span><span className="as-when">{value}{note ? `, ${note}` : ''}</span><i style={{ '--share': `${share(value, max)}%` }} /></li>;
  const top = popularCourses[0]?.[1] || 1;
  return <div className="as-home">
    <div><Panel title="From first visit to regular use">
      <ul className="as-lines">{steps.map(([label, value], index) => bar(label, label, value, funnel.signedUp, `${share(value, funnel.signedUp)}%${lost(index) > 0 ? `, down ${lost(index)}% from the step above` : ''}`))}</ul>
      <p className="as-quiet">Notifications are on for {funnel.pushDevices} devices. One student can have several.</p>
    </Panel></div>
    <div><Panel title="Students per course">
      {popularCourses.length ? <ul className="as-lines">{popularCourses.slice(0, all ? undefined : 5).map(([code, count]) => bar(code, site.legend[code]?.name || code, count, top))}</ul> : <Empty>Nobody has chosen courses yet.</Empty>}
      {popularCourses.length > 5 && <footer className="as-more-rows"><button type="button" className="as-btn" onClick={() => setAll(value => !value)}>{all ? 'Show the top 5' : `Show all ${popularCourses.length}`}</button></footer>}
    </Panel></div>
  </div>;
}
