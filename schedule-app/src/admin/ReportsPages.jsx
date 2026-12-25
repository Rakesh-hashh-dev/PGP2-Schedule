// Reports: who uses the app, what they use, attendance marks, service health and the audit trail.
import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, CircleCheck, CircleX, Download, ExternalLink, Minus, Play, RefreshCw, Search, X } from 'lucide-react';
import { AdminHistoryExplorer } from '../components/admin/adminParts.jsx';
import { hasAdminCapability } from '../lib/adminCapabilities.js';
import { buildAdoptionTrend, buildChangeTimeline } from '../lib/adminWorkflow.js';
import { pushCronIssues } from '../lib/pushCronHealth.js';
import { supabase } from '../lib/supabase';
import {
  actionName, busiestAdmins, busiestHours, coverageRows, dayUsers, featureUse, findLogs, hourName, inSection, isOwnUse, jobState, joinLogs,
  PRESENCE_COLUMNS, presenceRows, sectionCounts, serviceRows, shade, switchUse, WEEKDAYS,
} from './reports.js';
import { ago, shortDate } from './home.js';
import { percent } from './messages.js';
import { hrefFor, pathForTab, studentPath } from './routes.js';
import { Avatar, Empty, PageLink, Panel, Tag } from './ui.jsx';
import './reports.css';

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const when = value => new Date(value).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const time = value => new Date(value).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

const Figure = ({ label, value, children }) => <div><dt>{label}</dt><dd><strong>{value}</strong><small>{children}</small></dd></div>;

/* Usage */

export function UsagePage({ admin }) {
  return <div className="rp-page"><Week admin={admin} /><div className="rp-two"><Attention admin={admin} /><Absences admin={admin} /></div><Hours admin={admin} /></div>;
}

function Week({ admin }) {
  const {
    activeTiers, exportCsv, fetchDashboardData, flags, ghostUsers, peakHour, presenceActivityDays, presenceHistoryAvailable, presencePeakDay, presenceSeenThisWeek,
    setActiveUsersListModalOpen, setWeeklyPresenceDay, setWeeklyPresenceHourFilter, statsLoading, totalUsers, weeklyPresence, weeklyPresenceDay,
  } = admin;
  const total = typeof totalUsers === 'number' ? totalUsers : 0, most = Math.max(1, ...weeklyPresence.map(day => day.users.length));
  const open = index => { setWeeklyPresenceDay(index === weeklyPresenceDay ? null : index); setWeeklyPresenceHourFilter(null); };
  return <Panel title="Who used the app" action={<span className="rp-tools">
    <button type="button" className="as-link" disabled={statsLoading || !presenceActivityDays} onClick={() => exportCsv(`weekly-presence-${weeklyPresence[6].isoDate}.csv`, PRESENCE_COLUMNS, presenceRows(weeklyPresence))}><Download size={14} aria-hidden="true" />Export week</button>
    <button type="button" className="as-link" disabled={statsLoading} onClick={fetchDashboardData}><RefreshCw size={14} className={statsLoading ? 'spin-icon' : ''} aria-hidden="true" />Refresh</button></span>}>
    {statsLoading ? <Empty>Loading</Empty> : <>
      <dl className="rp-figures">
        <Figure label="Today" value={activeTiers.dau}><button type="button" className="as-link" onClick={() => setActiveUsersListModalOpen(true)}>See who</button></Figure>
        <Figure label="Last 7 days" value={presenceSeenThisWeek}>{total ? `${percent(presenceSeenThisWeek, total)}% of ${total} students` : 'students'}</Figure>
        <Figure label="Last 30 days" value={activeTiers.mau}>{total ? `${percent(activeTiers.mau, total)}% of ${total} students` : 'students'}</Figure>
        <Figure label="Come back daily" value={`${percent(activeTiers.dau, activeTiers.mau)}%`}>of the month&apos;s students were here today</Figure>
        <Figure label="Busiest hour" value={peakHour === null ? 'Not known' : hourName(peakHour)}>{presencePeakDay?.users.length ? `Busiest day ${presencePeakDay.label}, ${presencePeakDay.date}` : ''}</Figure>
        <Figure label="Not seen for 7 days" value={ghostUsers.length}>{ghostUsers.length ? <>{ghostUsers.slice(0, 3).map(user => user.name).join(', ')}{ghostUsers.length > 3 && ` and ${ghostUsers.length - 3} more`} <PageLink to="students/support">Review them</PageLink></> : 'Nobody'}</Figure>
      </dl>
      <div className="rp-week" role="group" aria-label="Students seen each day">{weeklyPresence.map((day, index) => {
        const count = day.users.length, [lead] = sectionCounts(day.users), changes = Object.keys(flags.classOverrides?.[day.isoDate] || {}).length;
        return <button type="button" key={day.isoDate} aria-pressed={index === weeklyPresenceDay} aria-label={`${index === 6 ? 'Today' : day.label}, ${day.date}: ${plural(count, 'student')}${lead ? `, most ${inSection(lead[0])}` : ''}${changes ? `, ${plural(changes, 'class change')}` : ''}`} onClick={() => open(index)}>
          <span className="rp-column"><b>{count}</b><i style={{ '--tall': count / most }} /></span>
          <strong>{index === 6 ? 'Today' : day.label}{changes > 0 && <em aria-hidden="true" />}</strong><small>{day.date}</small>{lead && <small className="rp-most">Most in {lead[0].replaceAll('/', ' and ')}</small>}
        </button>;
      })}</div>
      {weeklyPresenceDay === null
        ? <p className="as-quiet-line rp-foot"><span>Choose a day to see who was there. {plural(presenceActivityDays, 'visit')} in all, counting each student once a day.</span><span className="rp-key"><em aria-hidden="true" />Day with class changes</span></p>
        : <Day admin={admin} day={weeklyPresence[weeklyPresenceDay]} key={weeklyPresenceDay} />}
      {!presenceHistoryAvailable && <p className="as-quiet-line rp-foot">The daily history couldn&apos;t be loaded, so this uses each student&apos;s last visit only. Earlier days are too low.</p>}
    </>}
  </Panel>;
}

function Day({ admin, day }) {
  const { setWeeklyPresenceDay, setWeeklyPresenceHourFilter, setWeeklyPresenceSort, weeklyPresenceHourFilter: hour, weeklyPresenceSort: sort } = admin;
  const [shown, setShown] = useState(20);
  const users = dayUsers(day, { hour, sort }), most = Math.max(1, ...day.hourBuckets), sections = sectionCounts(day.users);
  const pick = value => { setWeeklyPresenceHourFilter(value); setShown(20); };
  return <section className="rp-day" aria-label={`${day.label}, ${day.date}`}>
    <header><h3>{day.label}, {day.date}</h3><span>{[plural(day.users.length, 'student'), ...sections.map(([section, count]) => `${count} ${inSection(section)}`)].join(', ')}</span>
      <button type="button" className="as-icon" aria-label="Close the day" onClick={() => { setWeeklyPresenceDay(null); setWeeklyPresenceHourFilter(null); }}><X size={17} aria-hidden="true" /></button></header>
    {day.users.length > 0 && <>
      {/* The list beside it does the same for keyboards and small screens. */}
      <div className="rp-hours" aria-hidden="true">{day.hourBuckets.map((count, slot) => <button type="button" tabIndex={-1} key={slot} disabled={!count} className={slot === hour ? 'is-on' : ''} title={`${hourName(slot)}: ${plural(count, 'student')}`} onClick={() => pick(slot === hour ? null : slot)}><i style={{ height: `${(count / most) * 100}%` }} />{slot % 6 === 0 && <span>{hourName(slot)}</span>}</button>)}</div>
      <div className="rp-pick">
        <label className="as-field">Hour<select value={hour ?? ''} onChange={event => pick(event.target.value === '' ? null : Number(event.target.value))}><option value="">Whole day</option>{day.hourBuckets.map((count, slot) => count > 0 && <option value={slot} key={slot}>{hourName(slot)}, {plural(count, 'student')}</option>)}</select></label>
        <div className="as-seg" role="group" aria-label="Sort by">{[['time', 'Latest first'], ['name', 'Name']].map(([id, label]) => <button type="button" key={id} aria-pressed={sort === id} onClick={() => setWeeklyPresenceSort(id)}>{label}</button>)}</div>
      </div></>}
    {users.length ? <ul className="as-lines">{users.slice(0, shown).map(user => <li key={user.userId}>
      <Avatar name={user.name} /><span className="as-grow"><a className="as-row-link" href={hrefFor(studentPath(user.userId))}><strong>{user.name}</strong></a><small>{[user.section !== '—' && `Section ${user.section}`, `first seen ${time(user.firstSeenTs)}`, plural(user.heartbeatCount, 'check-in')].filter(Boolean).join(', ')}</small></span>
      {user.isNew && <Tag tone="violet">New</Tag>}<span className="as-when">{time(user.seenTs)}</span></li>)}</ul> : <Empty>Nobody opened the app that day.</Empty>}
    {users.length > shown && <div className="as-more-rows"><span>{users.length - shown} more</span><button type="button" className="as-btn" onClick={() => setShown(shown + 40)}>Show more</button></div>}
  </section>;
}

function Attention({ admin }) {
  const { insightIssues, setActiveTab, statsLoading } = admin;
  return <Panel title="Needs attention">{statsLoading ? <Empty>Loading</Empty> : insightIssues.length ? <ul className="as-lines">{insightIssues.map(issue => <li key={issue.id}>
    <span className="as-grow"><strong>{issue.title}</strong><small>{issue.detail}</small></span>
    <button type="button" className="as-btn" onClick={() => { setActiveTab(issue.tab, issue.id); window.scrollTo(0, 0); }}>{issue.action}</button></li>)}</ul> : <Empty>Nothing right now.</Empty>}</Panel>;
}

function Absences({ admin }) {
  const { insightsAbsences, skipStats, statsLoading } = admin, most = Number(skipStats[0]?.[1]) || 1;
  return <Panel title="Most absences" action={skipStats.length > 0 && <span className="as-when">{insightsAbsences} in these courses</span>}>
    {skipStats.length ? <><ul className="rp-bars">{skipStats.map(([code, count]) => <li key={code}><span>{code}</span><i style={{ '--share': `${(Number(count) / most) * 100}%` }} aria-hidden="true" /><b>{count}</b></li>)}</ul>
      <p className="as-quiet-line rp-foot">Classes students marked as missed in the app. This isn&apos;t the official attendance.</p></> : <Empty>{statsLoading ? 'Loading' : 'No absences marked yet.'}</Empty>}
  </Panel>;
}

function Hours({ admin }) {
  const { peakHeatmap: grid, peakHeatmapData } = admin;
  const [slot, setSlot] = useState(null);
  const most = grid ? Math.max(...grid.flat()) : 0, best = busiestHours(grid);
  const name = ({ day, hour, value }) => `${WEEKDAYS[day]} ${hourName(hour)}, ${plural(value, 'check-in')}`;
  const point = event => { const { day, hour } = event.target.dataset; if (hour) setSlot({ day: Number(day), hour: Number(hour), value: grid[day][hour] }); };
  return <Panel title="Busiest times" action={<span className="as-when">Last 30 days, India time</span>}>
    {grid && most > 0 ? <>
      <div className="rp-heat" role="img" aria-label={`Check-ins by weekday and hour. Busiest: ${best.map(name).join('; ')}.`} onPointerOver={point} onClick={point} onPointerLeave={() => setSlot(null)}>
        {grid.map((row, day) => [<span key={`d${day}`}>{WEEKDAYS[day].slice(0, 3)}</span>, ...row.map((value, hour) => <i key={`${day}-${hour}`} data-day={day} data-hour={hour} data-shade={shade(value, most)} />)])}
        <span />{grid[0].map((_, hour) => <small key={hour}>{hour % 3 === 0 ? hourName(hour) : ''}</small>)}
      </div>
      <div className="rp-heat-foot"><p>{slot ? name(slot) : `Busiest: ${best.map(name).join('; ')}`}</p><span aria-hidden="true">Fewer{[1, 2, 3, 4, 5].map(step => <i key={step} data-shade={step} />)}More</span></div>
    </> : <Empty>{peakHeatmapData === null ? 'Loading' : peakHeatmapData === false ? "The hours couldn't be loaded. Refresh to try again." : 'Nobody has used the app in the last 30 days.'}</Empty>}
  </Panel>;
}

/* Adoption */

export function AdoptionPage({ admin, site }) {
  const { allUsers, featureUsageTrend, featureUsageUnavailable, presenceHistory, presenceHistoryAvailable, statsLoading } = admin;
  const trend = useMemo(() => {
    const seen = presenceHistoryAvailable ? presenceHistory : allUsers.filter(user => user.last_seen_at).map(user => ({ user_id: user.user_id, activity_date: new Date(new Date(user.last_seen_at).getTime() + 330 * 60000).toISOString().slice(0, 10) }));
    return buildAdoptionTrend(seen, allUsers, site.now);
  }, [allUsers, presenceHistory, presenceHistoryAvailable, site.now]);
  const most = Math.max(1, ...trend.daily.map(day => day.active)), change = trend.current - trend.previous;
  return <div className="rp-page">
    <Panel title="Students each day" action={<span className="as-when">Last 14 days</span>}>{statsLoading ? <Empty>Loading</Empty> : <>
      <div className="rp-fortnight">{[[trend.daily.slice(0, 7), 'Week before', trend.previous], [trend.daily.slice(7), 'This week', trend.current]].map(([days, label, count], week) => <figure key={label} className={week ? '' : 'is-past'}>
        <div role="img" aria-label={`${label}: ${days.map(day => `${shortDate(day.date)} ${day.active}`).join(', ')}`}>{days.map(day => <span className="rp-column" key={day.date} title={`${shortDate(day.date)}: ${plural(day.active, 'student')}`}><b>{day.active}</b><i style={{ '--tall': day.active / most }} /><small>{Number(day.date.slice(8))}</small></span>)}</div>
        <figcaption><strong>{label}</strong> {plural(count, 'student')}{week > 0 && change !== 0 && `, ${Math.abs(change)} ${change > 0 ? 'more' : 'fewer'}`}</figcaption></figure>)}</div>
      {!presenceHistoryAvailable && <p className="as-quiet-line rp-foot">The daily history couldn&apos;t be loaded, so this uses each student&apos;s last visit only. Earlier days are too low.</p>}
    </>}</Panel>
    <div className="rp-two">
      <Setup admin={admin} trend={trend} />
      <Panel title="What students did">{featureUsageUnavailable ? <Empty>The use of each feature couldn&apos;t be loaded.</Empty> : <>
        <table className="rp-table"><thead><tr><th>Feature</th><th>This week</th><th>Week before</th></tr></thead><tbody>{featureUse(featureUsageTrend, trend.daily).map(item => <tr key={item.feature}><td>{item.label}</td><td><b>{item.now}</b></td><td>{item.before}</td></tr>)}</tbody></table>
        <p className="as-quiet-line rp-foot">A student counts once a day for each feature, so three days count as three.</p></>}</Panel>
    </div>
    <Switches admin={admin} />
  </div>;
}

function Setup({ admin, trend }) {
  const { allUsers, effectiveRegistroCount, friendPingsCount, pushSubCount, pushSubscribersList, shareCodes, statsLoading } = admin;
  const total = allUsers.length, people = pushSubscribersList.length;
  const rows = [['Chose their courses', trend.completed, 'students/setup', 'Setup'], ['Get push notifications', people, 'messages/delivery', 'Delivery', `on ${plural(Number(pushSubCount) || 0, 'device')}`], ['Synced Registro', effectiveRegistroCount ?? 0]];
  return <Panel title="Set up">{statsLoading ? <Empty>Loading</Empty> : <>
    <ul className="rp-meters">{rows.map(([label, count, to, page, note]) => <li key={label}><span><strong>{label}</strong>{to && <PageLink to={to}>{page}</PageLink>}</span><i style={{ '--share': `${percent(count, total)}%` }} aria-hidden="true" /><small>{percent(count, total)}%, {count} of {total} students{note && ` ${note}`}</small></li>)}</ul>
    <dl className="rp-pair"><div><dt>Share codes in use</dt><dd>{shareCodes.length}</dd></div><div><dt>Friend pings waiting</dt><dd>{friendPingsCount}</dd></div></dl></>}</Panel>;
}

function Switches({ admin }) {
  const { featureUsageTrend, flagAdoptionRows } = admin;
  return <Panel title="Features" action={<span className="rp-tools"><span className="as-when">{flagAdoptionRows.filter(row => row.enabled).length} of {flagAdoptionRows.length} on</span><PageLink to="app">Change</PageLink></span>}>
    <table className="rp-table rp-switches"><thead><tr><th>Feature</th><th>Now</th><th>Uses in 28 days</th></tr></thead><tbody>{flagAdoptionRows.map(row => {
      const uses = switchUse(row, featureUsageTrend);
      return <tr key={row.key}><td>{row.label}<code>{row.key}</code></td><td><Tag tone={row.enabled ? 'good' : ''}>{row.enabled ? 'On' : 'Off'}</Tag></td><td>{uses === null ? <span className="rp-none">Not recorded</span> : <><b>{uses}</b>{row.enabled && uses === 0 && <Tag tone="warn">Unused</Tag>}</>}</td></tr>;
    })}</tbody></table>
    <p className="as-quiet-line rp-foot">The app records use of only some features.</p>
  </Panel>;
}

// What admins did. The shared list holds the latest 200 entries, and most of those can be
// admins' own app use, so this adds the latest 200 of each kind of real work.
function useAdminWork({ adminRoster, admin_id, auditLogs, myRole }) {
  const allowed = hasAdminCapability(myRole, 'diagnostics.read');
  const [work, setWork] = useState({ rows: [], state: 'loading' });
  const people = [...new Set([admin_id, ...adminRoster.map(row => row.user_id)])].filter(Boolean).map(id => `"${id}"`).join(',');
  useEffect(() => {
    if (!allowed) return;
    let alive = true;
    const latest = () => supabase.from('admin_audit_logs').select('*').order('created_at', { ascending: false }).limit(200);
    Promise.all([latest().neq('action', 'admin_table_mutation'), latest().eq('action', 'admin_table_mutation').or(`details->>user_id.is.null,details->>user_id.not.in.(${people})`)])
      .then(results => { if (alive) setWork({ rows: results.flatMap(result => result.data || []), state: results.some(result => result.error) ? 'failed' : 'ready' }); }, () => { if (alive) setWork({ rows: [], state: 'failed' }); });
    return () => { alive = false; };
  }, [allowed, auditLogs, people]);
  const logs = useMemo(() => joinLogs(auditLogs, work.rows), [auditLogs, work.rows]);
  return { logs, state: allowed ? work.state : 'hidden' };
}
const NO_LOGS = { loading: 'Loading', hidden: "Your role can't see what admins did.", failed: "The list couldn't be loaded. Refresh to try again." };

/* Attendance and changes */

export function AttendancePage({ admin, site }) {
  return <div className="rp-page"><Coverage admin={admin} site={site} /><Timeline admin={admin} /></div>;
}

function Coverage({ admin, site }) {
  const { attendanceCoverage, attendanceCoverageUnavailable, attendanceRisk, attendanceRiskUnavailable, setSearchQuery, setUserCourseFilter, setUserSectionFilter, setUserStatusFilter } = admin;
  const students = row => { setSearchQuery(''); setUserStatusFilter('all'); setUserCourseFilter(row.code); setUserSectionFilter(['A', 'B'].includes(row.section) ? row.section : 'All'); site.showPath('students'); window.scrollTo(0, 0); };
  const link = row => <button type="button" className="as-link" aria-label={`See the students in ${row.code}${row.section ? `, section ${row.section}` : ''}`} onClick={() => students(row)}>See students</button>;
  const place = row => <><strong>{row.code}</strong><small>{[site.legend[row.code]?.name, ['A', 'B'].includes(row.section) && `section ${row.section}`].filter(Boolean).join(', ')}</small></>;
  const loading = attendanceCoverage === null && !attendanceCoverageUnavailable;
  return <Panel title="Attendance marks" className="rp-coverage">
    <p className="as-quiet-line pad">What students mark in the app, not the official attendance. &quot;Below 80%&quot; counts students with at least three marks.</p>
    {loading ? <Empty>Loading</Empty> : Array.isArray(attendanceCoverage) ? attendanceCoverage.length ? <table className="rp-table">
      <thead><tr><th>Course</th><th>Students who mark</th><th>Below 80%</th><th>Last marked class</th><th><span className="rp-hide">Students</span></th></tr></thead>
      <tbody>{coverageRows(attendanceCoverage).map(row => <tr key={row.key}><td>{place(row)}</td>
        <td><span className="rp-share"><i style={{ '--share': `${row.share}%` }} aria-hidden="true" /><b>{row.share}%</b></span><small>{row.marked} of {row.enrolled}, {row.missing} never</small></td>
        <td data-label="Below 80%">{row.low > 0 ? <Tag tone="warn">{row.low} of {row.eligible}</Tag> : <span className="rp-none">{row.eligible ? `None of ${row.eligible}` : 'Too few marks'}</span>}</td>
        <td data-label="Last marked">{row.latest ? shortDate(row.latest.slice(0, 10)) : <span className="rp-none">Never</span>}</td><td>{link(row)}</td></tr>)}</tbody>
    </table> : <Empty>No course has students yet.</Empty> : <>
      <p className="as-quiet-line pad" role="status">The full numbers couldn&apos;t be loaded.</p>
      {attendanceRiskUnavailable ? <Empty>Refresh to try again.</Empty> : attendanceRisk.length ? <ul className="as-lines">{attendanceRisk.map(row => <li key={`${row.code}:${row.section}`}><span className="as-grow">{place(row)}</span><Tag tone="warn">{row.at_risk} of {row.recorded_users} below 80%</Tag>{link(row)}</li>)}</ul> : <Empty>No course has students below 80%.</Empty>}</>}
  </Panel>;
}

function Timeline({ admin }) {
  const { admin_id, allUsers, setLiveEditorDate } = admin, { logs: every, state } = useAdminWork(admin);
  const [shown, setShown] = useState(12);
  const logs = every.filter(log => !isOwnUse(log)), byId = new Map(logs.map(log => [log.id, log]));
  const items = buildChangeTimeline(logs), names = new Map([...allUsers.map(user => [user.user_id, user.name]), [admin_id, 'You']]);
  const isDate = text => /^\d{4}-\d{2}-\d{2}$/.test(text);
  return <Panel title="Recent changes by admins" action={<PageLink to="reports/activity">Full audit trail</PageLink>}>
    {items.length ? <><ul className="as-lines">{items.slice(0, shown).map(item => <li key={item.id}>
      <span className="as-grow"><strong>{actionName(byId.get(item.id) || { action: item.action.replaceAll(' ', '_') })}</strong><small>{[isDate(item.object) ? shortDate(item.object) : names.get(item.object) || (item.object.length < 40 && item.object), names.get(item.actor) || item.actor, item.at && when(item.at)].filter(Boolean).join(', ')}</small></span>
      <a className="as-link" href={hrefFor(pathForTab(item.area))} aria-label={`Open the page for ${item.action}`} onClick={() => { if (item.area === 'schedule' && isDate(item.object)) setLiveEditorDate(item.object); }}>Open</a></li>)}</ul>
      {items.length > shown && <div className="as-more-rows"><span>{items.length - shown} older</span><button type="button" className="as-btn" onClick={() => setShown(shown + 20)}>Show more</button></div>}</> : <Empty>{NO_LOGS[state] || 'No changes yet.'}</Empty>}
  </Panel>;
}

/* Health */

const SENTRY = 'https://sentry.io/organizations/flames-corp/issues/?project=termflow';
export function HealthPage({ admin, site }) {
  return <div className="rp-page"><div className="rp-two"><Services admin={admin} site={site} /><div className="rp-page"><Jobs admin={admin} site={site} />
    <Panel title="App errors" action={<a className="as-link" href={SENTRY} target="_blank" rel="noopener noreferrer">Open Sentry<ExternalLink size={14} aria-hidden="true" /></a>}><Empty>Crashes on students&apos; phones and in the server functions are collected in Sentry.</Empty></Panel></div></div><Loads admin={admin} /></div>;
}

const STATE_ICONS = { ok: [CircleCheck, 'Working'], bad: [CircleX, 'Problem'], '': [Minus, 'Not checked'] };
function Services({ admin, site }) {
  const { checkApiHealth, healthChecking, healthStatus, runSelfTest, selfTest, selfTesting } = admin;
  const busy = healthChecking || selfTesting, rows = serviceRows(selfTest, healthStatus), checked = rows.filter(row => row.state), bad = rows.filter(row => row.state === 'bad').length;
  return <Panel title="Services" action={<button type="button" className="as-btn" disabled={busy} onClick={() => { runSelfTest(); checkApiHealth(); }}>{busy ? <RefreshCw size={15} className="spin-icon" aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}{busy ? 'Checking' : checked.length ? 'Check again' : 'Check now'}</button>}>
    <p className="as-quiet-line pad" role="status">{busy ? 'This can take up to 15 seconds.' : !checked.length ? 'No notification is sent by these checks.' : `${bad ? plural(bad, 'problem') : 'Everything answered'}${selfTest ? `, checked ${ago(site.now - Date.parse(selfTest.at))}` : ''}.`}</p>
    <ul className="as-lines">{rows.map(row => { const [Icon, name] = STATE_ICONS[row.state]; return <li key={row.label} className={`rp-check is-${row.state || 'none'}`}><Icon size={17} aria-label={name} role="img" /><span className="as-grow"><strong>{row.label}</strong></span><small>{row.detail || 'Not checked'}</small></li>; })}</ul>
  </Panel>;
}

function Jobs({ admin, site }) {
  const { cronHealth, statsLoading } = admin, issues = cronHealth ? pushCronIssues(cronHealth, site.now) : [];
  return <Panel title="Scheduled jobs" action={cronHealth?.length > 0 && <span className="as-when">{cronHealth.length}</span>}>
    {issues.length > 0 && <p className="as-warn rp-alert" role="alert">{issues.join('; ')}. Pushes may not go out until this job runs again.</p>}
    {cronHealth === null ? <Empty>{statsLoading ? 'Loading' : "The jobs couldn't be loaded. Refresh to try again."}</Empty> : !cronHealth.length ? <Empty>No jobs were reported.</Empty> : <>
      <ul className="as-lines">{cronHealth.map(job => { const [tone, label] = jobState(job, site.now); return <li key={job.jobname}><span className="as-grow"><strong>{job.jobname}</strong><small>{job.last_run ? `Last ran ${ago(site.now - Date.parse(job.last_run))}` : 'No run recorded'}, <code>{job.schedule}</code></small>{tone === 'bad' && job.message && <small>{String(job.message).slice(0, 160)}</small>}</span><Tag tone={tone}>{label}</Tag></li>; })}</ul>
      <p className="as-quiet-line rp-foot">&quot;Working&quot; means the job sent its request, not that the request was accepted. Check that pushes arrived under <PageLink to="messages/planned">Sent pushes</PageLink>. If they didn&apos;t, look for 401 errors in Supabase, table <code>net._http_response</code>.</p></>}
  </Panel>;
}

function Loads({ admin }) {
  const { displayedLogs, setShowAllLogs, showAllLogs, syncLogs } = admin;
  return <Panel title="Timetable loads" action={syncLogs.length > 5 && <button type="button" className="as-link" onClick={() => setShowAllLogs(!showAllLogs)}>{showAllLogs ? 'Show fewer' : `Show all ${syncLogs.length}`}</button>}>
    <p className="as-quiet-line pad">Each time this admin page read the timetable sheet since you opened it. Not what students&apos; phones did.</p>
    {displayedLogs.length ? <ul className="as-lines">{displayedLogs.map((log, index) => <li key={`${log.ts}:${index}`}><span className="as-grow"><strong>{log.message}</strong><small>{[log.source || 'Source not recorded', log.trigger || 'refresh', log.step].filter(Boolean).join(', ')}</small></span>{log.status === 'error' && <Tag tone="bad">Failed</Tag>}<span className="as-when">{time(log.ts)}</span></li>)}</ul> : <Empty>No loads yet.</Empty>}
  </Panel>;
}

/* Admin activity */

export function ActivityPage({ admin, site }) {
  const { logs, state } = useAdminWork(admin);
  return <div className="rp-page rp-activity">{state === 'failed' && logs.length > 0 && <p className="as-warn rp-wide" role="status">Some entries couldn&apos;t be loaded. Refresh to try again.</p>}<Audit admin={admin} logs={logs} state={state} /><Team admin={admin} logs={logs} state={state} site={site} /></div>;
}

const nameFrom = admin => id => (id === admin.admin_id ? 'You' : admin.allUsers.find(user => user.user_id === id)?.name || (String(id).startsWith('service:') ? 'Automatic' : String(id || 'Unknown')));
function Audit({ admin, logs, state }) {
  const { auditActionFilter: action, auditExpandedId, auditSearch: search, exportCsv, openAdminRecordSearch, setAuditActionFilter, setAuditExpandedId, setAuditSearch } = admin;
  const [own, setOwn] = useState(false), [shown, setShown] = useState(40);
  const nameOf = nameFrom(admin), open = own ? logs : logs.filter(log => !isOwnUse(log)), found = findLogs(logs, { action, search, own, nameOf });
  const actions = [...new Set(open.map(log => log.action))].sort(), hidden = logs.length - logs.filter(log => !isOwnUse(log)).length;
  const clear = () => { setAuditSearch(''); setAuditActionFilter('all'); };
  return <Panel title="Audit trail" action={<button type="button" className="as-link" disabled={!found.length} onClick={() => exportCsv('admin_audit_logs.csv', ['created_at', 'action', 'admin_id', 'details'], found.map(log => [log.created_at, log.action, log.admin_id, JSON.stringify(log.details || {})]))}><Download size={14} aria-hidden="true" />Export these {found.length}</button>}>
    <div className="as-toolbar">
      <label className="as-find"><Search size={15} aria-hidden="true" /><input type="search" value={search} onChange={event => setAuditSearch(event.target.value)} placeholder="Search action, admin or details" aria-label="Search the audit trail" />{search && <button type="button" className="as-icon" aria-label="Clear search" onClick={() => setAuditSearch('')}><X size={15} aria-hidden="true" /></button>}</label>
      <label className="as-choice"><select aria-label="Action" value={action} onChange={event => setAuditActionFilter(event.target.value)}><option value="all">Every action</option>{!actions.includes(action) && action !== 'all' && <option value={action}>{actionName({ action })}</option>}{actions.map(id => <option key={id} value={id}>{id === 'admin_table_mutation' ? 'Direct changes' : actionName({ action: id })}</option>)}</select></label>
      <label className="as-tick"><input type="checkbox" checked={own} onChange={event => setOwn(event.target.checked)} />Show admins&apos; own app use{hidden > 0 && ` (${hidden})`}</label>
    </div>
    <p className="as-quiet-line rp-count">{open.length} {open.length === 1 ? 'entry' : 'entries'} by {plural(new Set(open.map(log => log.admin_id)).size, 'admin')}, {actions.length} kinds of action{found.length !== open.length ? `. ${found.length} match` : ''}</p>
    {found.length ? <ul className="as-lines">{found.slice(0, shown).map(log => {
      const expanded = auditExpandedId === log.id;
      return <li key={log.id} className="rp-log"><span className="as-grow"><strong>{actionName(log)}</strong><small>{nameOf(log.admin_id)}</small></span><span className="as-when">{when(log.created_at)}</span>
        <button type="button" className="as-icon" aria-expanded={expanded} aria-label={`Details of ${actionName(log)}, ${when(log.created_at)}`} onClick={() => setAuditExpandedId(expanded ? null : log.id)}><ChevronDown size={17} aria-hidden="true" /></button>
        {expanded && <pre>{`Admin ID: ${log.admin_id || 'not recorded'}\n${JSON.stringify(log.details || {}, null, 2)}`}</pre>}</li>;
    })}</ul> : <div className="as-none"><p>{(!logs.length && NO_LOGS[state]) || 'Nothing matches.'}</p>{logs.length > 0 && (search || action !== 'all') && <button type="button" className="as-btn" onClick={clear}>Clear filters</button>}</div>}
    {found.length > shown && <div className="as-more-rows"><span>{found.length - shown} older</span><button type="button" className="as-btn" onClick={() => setShown(shown + 60)}>Show more</button></div>}
    {hasAdminCapability(admin.myRole, 'diagnostics.read') && <p className="as-quiet-line rp-foot"><span>These are the latest entries.</span><button type="button" className="as-link" onClick={() => openAdminRecordSearch('audit')}>Search older ones</button></p>}
  </Panel>;
}

function Team({ admin, logs, state, site }) {
  const nameOf = nameFrom(admin), people = busiestAdmins(logs.filter(log => !isOwnUse(log)), site.now), total = people.reduce((sum, person) => sum + person.count, 0);
  return <Panel title="Most active admins" action={<span className="as-when">{plural(total, 'action')} in 7 days</span>}>
    {people.length ? <ul className="as-lines">{people.map(person => <li key={person.id}><span className="as-grow"><strong>{nameOf(person.id)}</strong><small>{person.top.map(([name, count]) => `${name} ${count}`).join(', ')}</small><small>Last {when(person.last)}</small></span><b className="rp-total">{person.count}</b></li>)}</ul> : <Empty>{NO_LOGS[state] || 'No admin did anything in the last 7 days.'}</Empty>}
  </Panel>;
}

/* Records */

export function RecordsPage({ admin }) {
  const { admin_id, allUsers, myRole, recordSearchDataset, recordSearchKey, setSelectedUser } = admin;
  if (!myRole) return null;
  return <div className="rp-shared"><AdminHistoryExplorer workspace="database" key={recordSearchKey} requestedDataset={recordSearchDataset} userId={admin_id} role={myRole}
    initialDataset={hasAdminCapability(myRole, 'support.read') ? 'students' : 'versions'}
    onInspect={id => { const student = allUsers.find(row => row.user_id === id); if (student) setSelectedUser(student); }} /></div>;
}
