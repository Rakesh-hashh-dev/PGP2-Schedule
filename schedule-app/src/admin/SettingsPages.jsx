// Settings: maintenance, the switches that reach every phone, backups, history and a new term.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Clock, Download, RefreshCw, RotateCcw, Upload } from 'lucide-react';
import snapshotMeta from '../data/snapshot-meta.json';
import { AdminTermRollover } from '../components/admin/adminParts.jsx';
import { nextOccurrence, presetDateTime } from '../components/admin/adminShared.js';
import { hasAdminCapability } from '../lib/adminCapabilities.js';
import { cancelPublication, listScheduledPublications, loadScheduledPayload, mergePublishedDomain } from '../lib/adminPublication.js';
import { ADMIN_DEFAULT_FLAGS } from '../lib/adminPublicationDomains.js';
import { getConfigHistoryDiff, stageConfigSnapshot, withoutPastPushes } from '../lib/configHistory.js';
import { ago, shortDate } from './home.js';
import { openStudentAppAt } from './studentApp.js';
import { dateTime, maintenanceState, mayStop, PUBLISH_AREAS, PUBLISH_FILTERS, PUBLISH_STATES, stuck, versionShare, windowProblem, withoutWindow, withWindow } from './settings.js';
import { Dialog, Empty, Panel, Tag } from './ui.jsx';
import './messages.css';
import './app.css';
import './settings.css';

const plural = (count, word, many = `${word}s`) => `${count} ${count === 1 ? word : many}`;
const Toggle = props => <span className="ap-toggle"><input type="checkbox" role="switch" {...props} /><i aria-hidden="true" /></span>;

/* Maintenance */

export function MaintenancePage({ admin, site }) {
  return <div className="st-two"><div><Maintenance admin={admin} site={site} /><TimeMachine admin={admin} /></div><div><Phones admin={admin} /><Versions admin={admin} /></div></div>;
}

function Maintenance({ admin, site }) {
  const { flags, isReadOnlyAdmin, maintScheduleEnd: end, maintScheduleStart: start, originalFlags, setFlags, setMaintScheduleEnd, setMaintScheduleStart } = admin;
  const [error, setError] = useState('');
  const { on, status: [tone, text], staged, switched, times, timesChanged } = maintenanceState(flags, originalFlags, site.now);
  const plan = event => {
    event.preventDefault();
    const problem = windowProblem(start, end, Date.now());
    setError(problem);
    if (problem) return;
    setFlags(current => withWindow(current, start, end));
    setMaintScheduleStart(''); setMaintScheduleEnd('');
  };
  return <Panel title="Maintenance" className="as-gap"><fieldset disabled={isReadOnlyAdmin} className="ms-form">
    <p className={`st-status is-${tone}`} role="status"><i aria-hidden="true" />{text}</p>
    <label className="ap-switch"><span><strong>Lock students out now</strong><small>They see an &quot;Under maintenance&quot; screen the next time they open or reload the app. An app that is already open doesn&apos;t notice. Admins can still use the app.</small>{switched && <Tag tone="warn">Not published</Tag>}</span><Toggle checked={on} onChange={event => { const { checked } = event.target; setFlags(current => ({ ...current, maintenanceMode: checked })); }} /></label>
    {staged && <p className="as-quiet-line">{staged}</p>}
    <form className="st-plan" onSubmit={plan} noValidate>
      <h3>Lock it later</h3>
      <div className="as-two"><label className="as-field">Starts (India)<input type="datetime-local" value={start} onChange={event => { setMaintScheduleStart(event.target.value); setError(''); }} /></label>
        <label className="as-field">Ends (optional)<input type="datetime-local" min={start || undefined} value={end} onChange={event => { setMaintScheduleEnd(event.target.value); setError(''); }} /></label></div>
      {error && <p className="as-error" role="alert">{error}</p>}
      <button type="submit" className="as-btn">Plan it</button>
    </form>
    {(times || timesChanged) && <div className="ap-row ap-line"><span className="as-grow"><strong>{!times ? 'Planned lock removed' : times.end && times.end <= site.now ? 'Last planned lock' : 'Planned lock'}</strong>{times && <small>{dateTime(times.start)}{times.end ? ` to ${dateTime(times.end)}` : ', with no end time'}</small>}</span>{timesChanged && <Tag tone="warn">Not published</Tag>}
      {times && <button type="button" className="as-btn danger" onClick={() => setFlags(withoutWindow)}>{times.end && times.end <= site.now ? 'Clear it' : 'Cancel it'}</button>}</div>}
  </fieldset></Panel>;
}

const PRESETS = [
  ['Tomorrow, 9 am', () => presetDateTime(1, 9)], ['Next Monday, 9 am', () => presetDateTime(((8 - new Date().getDay()) % 7) || 7, 9)],
  ['Republic Day', () => nextOccurrence(1, 26)], ['Independence Day', () => nextOccurrence(8, 15)],
];
function TimeMachine({ admin }) {
  const [at, setAt] = useState('');
  if (!admin.myRole) return null;
  return <Panel title="Time Machine"><form className="ms-form" onSubmit={event => { event.preventDefault(); if (at) openStudentAppAt(at); }}>
    <p className="as-quiet-line">See the student app as it will look at another date and time. It opens in a new tab as yourself, and changes nothing for students. Anything you save in that tab is real.</p>
    <div className="ms-chips">{PRESETS.map(([label, time]) => <button type="button" key={label} aria-pressed={!!at && at === time()} onClick={() => setAt(time())}>{label}</button>)}</div>
    <div className="ms-inline"><label className="as-field">Date and time<input type="datetime-local" value={at} onChange={event => setAt(event.target.value)} /></label>
      <button type="submit" className="as-btn primary" disabled={!at}><Clock size={15} aria-hidden="true" />Open the app then</button></div>
  </form></Panel>;
}

function Phones({ admin }) {
  const { cacheBusting, cacheBustReason, flags, isReadOnlyAdmin, originalFlags, requestEmergencyCacheBust, requestForceRefresh, setCacheBustReason, setFlags } = admin;
  const on = flags.dispatchEnabled !== false, changed = on !== (originalFlags?.dispatchEnabled !== false);
  return <Panel title="Every student's app" className="as-gap"><fieldset disabled={isReadOnlyAdmin} className="ms-form">
    <label className="ap-switch st-first"><span><strong>Send push notifications</strong><small>Off pauses every push within a minute of publishing. Messages still reach the inbox in the app, and waiting pushes go out when you turn it back on. If pushes misbehave, turn this off and publish. To go back to the old way of sending, the older push functions then have to be deployed again.</small>{changed && <Tag tone="warn">Not published</Tag>}</span><Toggle checked={on} onChange={event => { const { checked } = event.target; setFlags(current => ({ ...current, dispatchEnabled: checked })); }} /></label>
    <div className="st-row"><span className="as-grow"><strong>Refresh the settings</strong><small>Marks the published settings as new, without publishing. Apps read them the next time they are opened or reloaded.</small></span><button type="button" className="as-btn" onClick={requestForceRefresh}><RefreshCw size={15} aria-hidden="true" />Refresh</button></div>
    <div className="st-row is-stack"><span className="as-grow"><strong>Fix blank screens</strong><small>The next time a student opens the app, their phone deletes its saved copy and downloads the newest one. Use it when students see a white or broken screen. You don&apos;t have to publish. An App settings publish that is waiting then needs a new review.</small>{flags.cacheBustAt && <small>Last used {dateTime(flags.cacheBustAt)}.</small>}</span>
      <div className="ms-inline"><label className="as-field">Reason students see (optional)<input value={cacheBustReason} maxLength={80} disabled={cacheBusting} onChange={event => setCacheBustReason(event.target.value)} /></label><button type="button" className="as-btn danger" disabled={cacheBusting} onClick={requestEmergencyCacheBust}>{cacheBusting ? 'Working' : 'Clear and update'}</button></div></div>
  </fieldset></Panel>;
}

function Versions({ admin }) {
  const { swVersions: rows } = admin, share = rows ? versionShare(rows) : null;
  return <Panel title="App versions" action={share?.total > 0 && <span className="as-when">{plural(share.total, 'student')}</span>}>
    {rows === null ? <Empty>Loading</Empty> : rows === false ? <Empty>The versions couldn&apos;t be loaded.</Empty> : !rows.length ? <Empty>No version has been reported yet. Phones report theirs when the app next opens.</Empty> : <>
      <div className="st-share"><p><strong>{share.percent}%</strong> have the latest version{share.name && <> (<code>{share.name}</code>)</>}, {share.updated} of {share.total}</p><i style={{ '--share': `${share.percent}%` }} aria-hidden="true" /></div>
      <ul className="as-lines">{rows.map((row, index) => <li key={`${row.sw_version}:${index}`}><span className="as-grow"><code>{row.sw_version || 'Not known'}</code></span><span className="as-when">{plural(row.count, 'student')}</span><Tag tone={row.is_latest ? 'good' : ''}>{row.is_latest ? 'Latest' : 'Older'}</Tag></li>)}</ul></>}
  </Panel>;
}

/* Backups and history */

export function ReleasesPage({ admin, site }) {
  return <><Now admin={admin} site={site} /><div className="st-two"><div><Scheduled admin={admin} /><Backup admin={admin} /></div><div><History admin={admin} /><BuiltIn admin={admin} site={site} /></div></div></>;
}

function Now({ admin, site }) {
  const { changesCount, checkApiHealth, configDrift, healthChecking, healthStatus, openReviewChanges, originalFlags, presentAdmins, systemOverview, flags } = admin;
  const down = Object.values(healthStatus).filter(value => value === 'error' || value === 'timeout').length, checked = Object.values(healthStatus).some(Boolean);
  const [tone, text] = maintenanceState(flags, originalFlags, site.now).status, old = (flags.scheduledConfigDeploys || []).length;
  return <Panel title="Right now" className="as-gap" action={<span className="st-tools"><button type="button" className="as-btn" disabled={healthChecking} onClick={checkApiHealth}><RefreshCw size={15} className={healthChecking ? 'spin-icon' : ''} aria-hidden="true" />{healthChecking ? 'Checking' : 'Check services'}</button><button type="button" className="as-btn" disabled={!changesCount} onClick={openReviewChanges}>Review changes</button></span>}>
    <dl className="st-now">
      <div><dt>Students</dt><dd><Tag tone={tone}>{tone === 'bad' ? 'Locked out' : tone === 'warn' ? 'Lock planned' : 'Can use the app'}</Tag></dd><small>{text}</small></div>
      <div><dt>Scheduled jobs</dt><dd><Tag tone={systemOverview.staleJobs ? 'bad' : admin.cronHealth ? 'good' : ''}>{systemOverview.staleJobs ? plural(systemOverview.staleJobs, 'problem') : admin.cronHealth ? 'Working' : admin.statsLoading ? 'Loading' : 'Not known'}</Tag></dd></div>
      <div><dt>Services</dt><dd><Tag tone={!checked ? '' : down ? 'bad' : 'good'}>{!checked ? 'Not checked' : down ? plural(down, 'problem') : 'Working'}</Tag></dd>{checked && <small><a className="as-link" href="#/reports/health">See each one</a></small>}</div>
      <div><dt>Not published</dt><dd><strong>{changesCount}</strong></dd></div>
      <div><dt>On top of the timetable</dt><dd><strong>{configDrift.total}</strong></dd></div>
      <div><dt>Admins here</dt><dd><strong>{presentAdmins.length || 1}</strong></dd></div>
    </dl>
    {old > 0 && <p className="as-quiet-line pad">{plural(old, 'publish', 'publishes')} from the older schedule list {old === 1 ? 'is' : 'are'} still saved.</p>}
    {systemOverview.items.length > 0 && <ul className="as-lines">{systemOverview.items.map(item => <li key={item.id}><span className="as-grow"><strong>{item.title}</strong><small>{item.id === 'jobs' ? 'The Health report shows which one, and why.' : item.detail}</small></span><button type="button" className="as-btn" onClick={item.onClick}>{item.action}<ArrowRight size={15} aria-hidden="true" /></button></li>)}</ul>}
  </Panel>;
}

function Scheduled({ admin }) {
  const { applyFlags, changesCount, myRole, reviewOpen, setActiveAnnouncement, setFeedbackFlashes, setUpdatePromptDesc, setUpdatePromptHighlights, setUpdatePromptTitle } = admin;
  const [rows, setRows] = useState(null), [readAt, setReadAt] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(''), [done, setDone] = useState('');
  const [filter, setFilter] = useState('all'), [shown, setShown] = useState(5), [asking, setAsking] = useState(null), [loading, setLoading] = useState(null);
  const latest = useRef(0);
  const load = useCallback(async () => {
    const id = ++latest.current;
    try { const data = await listScheduledPublications(); if (id === latest.current) { setRows(data); setReadAt(Date.now()); setError(''); } return data; }
    catch (cause) { if (id === latest.current) setError(cause.message); }
  }, []);
  // Reads the list again when the publish window closes, since that is where publishes are scheduled.
  useEffect(() => { if (!reviewOpen) load(); }, [reviewOpen, load]);
  const area = row => PUBLISH_AREAS[row.domain] || row.domain;
  const refresh = async () => { setBusy('refresh'); setDone(''); await load(); setBusy(''); };
  const cancel = async row => {
    setAsking(null); setBusy(row.id); setDone('');
    try {
      await cancelPublication(row.id);
      // The server ignores a cancel that comes too late, so the list decides what happened.
      const now = (await load())?.find(item => item.id === row.id)?.status;
      setDone(now === 'published' ? 'Too late to cancel. It had already gone out.' : now === 'cancelled' ? `${area(row)} publish cancelled.` : 'Cancel sent. Refresh the list to check it.');
    } catch (cause) { setError(cause.message); }
    setBusy('');
  };
  // Puts a saved change back into the editor, as unpublished edits.
  const restage = async row => {
    setLoading(null); setBusy(row.id); setDone(''); setError('');
    try {
      const saved = await loadScheduledPayload(row.id), payload = { ...saved, flags: withoutPastPushes(saved.flags) };
      applyFlags(current => ({ ...structuredClone(ADMIN_DEFAULT_FLAGS), ...mergePublishedDomain(current, row.domain, payload) }));
      if (row.domain === 'communications') {
        setActiveAnnouncement(payload.announcement ?? null);
        setFeedbackFlashes(payload.flags.feedbackFlashes || []);
        setUpdatePromptTitle(payload.flags.updatePrompt?.title || '');
        setUpdatePromptDesc(payload.flags.updatePrompt?.desc || '');
        setUpdatePromptHighlights((payload.flags.updatePrompt?.highlights || []).join('\n'));
      }
      setDone(`${area(row)} change loaded. Check it in "Review and publish".`);
    } catch (cause) { setError(cause.message); }
    setBusy('');
  };
  const all = rows || [], keep = PUBLISH_FILTERS.find(([id]) => id === filter)[2], found = all.filter(keep), waiting = all.filter(stuck).length;
  return <Panel title="Scheduled publishes" className="as-gap" action={<button type="button" className="as-link" disabled={!!busy} onClick={refresh}><RefreshCw size={14} className={busy === 'refresh' ? 'spin-icon' : ''} aria-hidden="true" />&nbsp;Refresh</button>}>
    {error && <p className="as-error st-pad" role="alert">{rows ? 'The list may be out of date' : "The list couldn't be loaded"}: {error}</p>}
    {done && <p className="as-quiet-line st-pad" role="status">{done}</p>}
    {!rows ? !error && <Empty>Loading</Empty> : !all.length ? <Empty>Nothing is scheduled. In &quot;Review and publish&quot;, choose a later time to add one.</Empty> : <>
      <div className="st-filter"><div className="as-seg" role="group" aria-label="Show">{PUBLISH_FILTERS.map(([id, label, test]) => <button type="button" key={id} aria-pressed={filter === id} onClick={() => { setFilter(id); setShown(5); }}>{label} {all.filter(test).length}</button>)}</div></div>
      {waiting > 0 && filter !== 'past' && <p className="as-warn st-warn">{plural(waiting, 'publish', 'publishes')} did not go out. Load the change, check it in &quot;Review and publish&quot; and publish it again.</p>}
      {found.length ? <ul className="as-lines">{found.slice(0, shown).map(row => { const [tone, label] = PUBLISH_STATES[row.status] || ['', row.status]; return <li key={row.id}>
        <span className="as-grow"><strong>{area(row)}</strong><small>{dateTime(row.scheduled_at)}{row.published_at && `, went out ${dateTime(row.published_at)}`}</small>
          {row.notify_students && <small>{row.actual_recipients != null ? `Told ${plural(row.actual_recipients, 'student')}` : row.estimated_recipients != null ? `Will tell about ${plural(row.estimated_recipients, 'student')}` : 'Will tell students'}</small>}{row.error && <small className="st-bad">{row.error}</small>}</span>
        <Tag tone={tone}>{label}</Tag>
        {mayStop(row) && !hasAdminCapability(myRole, `${row.domain}.publish`) && <span className="as-when">View only</span>}
        {mayStop(row) && hasAdminCapability(myRole, `${row.domain}.publish`) && <button type="button" className="as-btn danger" disabled={!!busy} aria-label={`Cancel the ${area(row)} publish on ${dateTime(row.scheduled_at)}`} onClick={() => setAsking(row)}>{busy === row.id ? 'Working' : 'Cancel'}</button>}
        {(stuck(row) || row.status === 'cancelled') && hasAdminCapability(myRole, `${row.domain}.publish`) && <button type="button" className="as-btn" disabled={!!busy} aria-label={`Load the ${area(row)} change of ${dateTime(row.scheduled_at)}`} onClick={() => setLoading(row)}>Load</button>}</li>; })}</ul> : <Empty>None.</Empty>}
      {found.length > shown && <div className="as-more-rows"><span>{found.length - shown} more</span><button type="button" className="as-btn" onClick={() => setShown(shown + 10)}>Show more</button></div>}</>}
    {readAt && <p className="as-quiet-line st-read">Read at {new Date(readAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}{all.length >= 50 && '. Only the latest 50 are listed'}. A scheduled publish goes out only if nothing else is published in the same area first.</p>}
    {loading && <Dialog title="Load this change again?" onClose={() => setLoading(null)}><p>{area(loading)}, {dateTime(loading.scheduled_at)}. {changesCount > 0 && 'It replaces your unpublished edits in that area. '}Students see it only after you review and publish. If someone published in this area since then, the review shows what would be undone.</p>
      <div className="as-actions"><button type="button" className="as-btn primary" onClick={() => restage(loading)}>Load the change</button><button type="button" className="as-btn" onClick={() => setLoading(null)}>Cancel</button></div></Dialog>}
    {asking && <Dialog title="Cancel this publish?" onClose={() => setAsking(null)}><p>{area(asking)}, {dateTime(asking.scheduled_at)}. The change won&apos;t reach students. This works at once.</p>
      <div className="as-actions"><button type="button" className="as-btn danger" onClick={() => cancel(asking)}>Cancel the publish</button><button type="button" className="as-btn" onClick={() => setAsking(null)}>Keep it</button></div></Dialog>}
  </Panel>;
}

function History({ admin }) {
  const { allUsers, changesCount, configHistory, flags, isReadOnlyAdmin, myRole, openAdminRecordSearch, originalFlags, setFeedbackFlashes, setFlags, setUpdatePromptDesc, setUpdatePromptHighlights, setUpdatePromptTitle } = admin;
  const [index, setIndex] = useState(0), [asking, setAsking] = useState(false), [word, setWord] = useState(''), [error, setError] = useState(''), [done, setDone] = useState(false);
  const entries = configHistory.filter(entry => entry?.flags && typeof entry.flags === 'object' && !Array.isArray(entry.flags));
  const entry = entries[index] || entries[0], changes = entry ? getConfigHistoryDiff(originalFlags, entry.flags) : [];
  const name = item => `${item.timestamp && Number.isFinite(Date.parse(item.timestamp)) ? dateTime(item.timestamp) : 'Time not recorded'}, by ${allUsers.find(user => user.user_id === item.author)?.name || (/^user_/.test(item.author || '') ? 'an admin' : item.author || 'an admin')}`;
  const restore = event => {
    event.preventDefault();
    try {
      const next = stageConfigSnapshot(entry.flags, originalFlags || flags);
      setFlags(next);
      setFeedbackFlashes(next.feedbackFlashes || []);
      setUpdatePromptTitle(next.updatePrompt?.title || '');
      setUpdatePromptDesc(next.updatePrompt?.desc || '');
      setUpdatePromptHighlights((next.updatePrompt?.highlights || []).join('\n'));
      setDone(true); close();
    } catch (cause) { setError(cause.message); }
  };
  const close = () => { setAsking(false); setWord(''); setError(''); };
  return <Panel title="Earlier settings" className="as-gap">{!entries.length ? <Empty>No earlier version has been saved yet.</Empty> : <div className="ms-form">
    <label className="as-field">Saved version<select value={Math.min(index, entries.length - 1)} onChange={event => { setIndex(Number(event.target.value)); setDone(false); }}>{entries.map((item, at) => <option value={at} key={`${item.timestamp}:${at}`}>{name(item)}</option>)}</select></label>
    {hasAdminCapability(myRole, 'admin.read') && <p className="as-quiet-line">Newer publishes aren&apos;t in this list. <button type="button" className="as-link" onClick={() => openAdminRecordSearch('versions')}>See them in Records</button></p>}
    <p className="as-quiet-line">{changes.length ? `${plural(changes.length, 'setting')} would change from what is live now.` : 'This is the same as what is live now.'}</p>
    {changes.length > 0 && <ul className="st-changes">{changes.map(change => <li key={change.key}><strong>{change.label}</strong><dl><div><dt>Now</dt><dd>{change.before}</dd></div><div><dt>Then</dt><dd>{change.after}</dd></div></dl>{change.details && <small>{change.details}</small>}
      <details><summary>Exact values</summary><div><pre>{change.beforeRaw}</pre><pre>{change.afterRaw}</pre></div></details></li>)}</ul>}
    {changes.length > 0 && <button type="button" className="as-btn ms-start" disabled={isReadOnlyAdmin} onClick={() => setAsking(true)}><RotateCcw size={15} aria-hidden="true" />Go back to this version</button>}
    {done && <p className="as-quiet-line" role="status">Loaded. Nothing changes for students until you publish.</p>}
  </div>}
    {asking && <Dialog title="Go back to this version?" onClose={close}><form onSubmit={restore}><p className="as-quiet-line">{name(entry)}. {changesCount > 0 && 'Your unpublished changes are replaced. '}Students see it only after you review and publish. A scheduled publish in the same area then needs a new review.</p>
      <label className="as-field">Type RESTORE to continue<input value={word} autoComplete="off" onChange={event => setWord(event.target.value)} /></label>{error && <p className="as-error" role="alert">{error}</p>}
      <div className="as-actions"><button type="submit" className="as-btn primary" disabled={word.trim().toUpperCase() !== 'RESTORE'}>Load this version</button><button type="button" className="as-btn" onClick={close}>Cancel</button></div></form></Dialog>}
  </Panel>;
}

function Backup({ admin }) {
  const { _exportConfigJSON, allUsers, auditLogs, configFileRef, exportCsv, feedbackList, handleImportConfig, isReadOnlyAdmin } = admin;
  const files = [
    ['Students', allUsers, () => exportCsv('users.csv', ['user_id', 'name', 'last_seen_at', 'courses'], allUsers.map(user => [user.user_id, user.name, user.last_seen_at || '', Object.keys(user.courses || {}).filter(code => !code.startsWith('_')).join(';')]))],
    ['Inbox messages', feedbackList, () => exportCsv('feedback.csv', ['created_at', 'status', 'user_id', 'message'], feedbackList.map(item => [item.created_at, item.status, item.user_id || '', item.message]))],
    ['Audit trail', auditLogs, () => exportCsv('audit_logs.csv', ['created_at', 'action', 'admin_id', 'details'], auditLogs.map(log => [log.created_at, log.action, log.admin_id, JSON.stringify(log.details || {})]))],
  ];
  return <Panel title="Backups"><ul className="as-lines">
    <li><span className="as-grow"><strong>Settings</strong><small>One JSON file. It includes changes you haven&apos;t published.</small></span><button type="button" className="as-btn" onClick={_exportConfigJSON}><Download size={15} aria-hidden="true" />Download</button></li>
    <li><span className="as-grow"><strong>Load a settings file</strong><small>It replaces your unpublished changes. Students see it only after you publish.</small></span><button type="button" className="as-btn" disabled={isReadOnlyAdmin} onClick={() => configFileRef.current?.click()}><Upload size={15} aria-hidden="true" />Choose file</button><input ref={configFileRef} type="file" accept="application/json,.json" onChange={handleImportConfig} hidden /></li>
    {files.map(([label, rows, save]) => <li key={label}><span className="as-grow"><strong>{label}</strong><small>{plural(rows.length, 'row')}, as a spreadsheet file</small></span><button type="button" className="as-btn" disabled={!rows.length} aria-label={`Download ${label.toLowerCase()}`} onClick={save}><Download size={15} aria-hidden="true" />Download</button></li>)}
  </ul></Panel>;
}

function BuiltIn({ admin, site }) {
  const { configDrift, isReadOnlyAdmin, rebuildMsg, rebuilding, triggerSnapshotRebuild } = admin, good = snapshotMeta.status === 'success';
  const last = good ? snapshotMeta.ts : snapshotMeta.lastSuccessTs;
  return <Panel title="Built-in timetable" action={<Tag tone={good ? 'good' : 'bad'}>{good ? 'OK' : 'Failed'}</Tag>}>
    <p className="as-quiet-line pad">A copy of the sheet inside the app, for phones that can&apos;t reach the live one. Each release makes a new copy.</p>
    <ul className="as-lines">
      <li><span className="as-grow"><strong>{last ? `Made ${ago(site.now - Date.parse(last))}` : 'Made in an older release'}</strong><small>{good ? `${dateTime(last)}, ${snapshotMeta.classes} classes, ${snapshotMeta.courses} courses, ${shortDate(snapshotMeta.termStart)} to ${shortDate(snapshotMeta.termEnd)}` : `The last try failed: ${snapshotMeta.error || "the sheet couldn't be reached"}`}</small></span><button type="button" className="as-btn" disabled={rebuilding || isReadOnlyAdmin} onClick={triggerSnapshotRebuild}><RefreshCw size={15} className={rebuilding ? 'spin-icon' : ''} aria-hidden="true" />Make a new copy</button></li>
      <li><span className="as-grow"><strong>{configDrift.total ? `${plural(configDrift.total, 'item')} added on top` : 'Nothing added on top'}</strong><small>{plural(configDrift.overrideClasses, 'class change')} on {plural(configDrift.overrideDays, 'day')}, {plural(configDrift.announcements, 'banner')}, {plural(configDrift.quickLinks, 'quick link')}. Every phone downloads these each time it reads the settings. If the list grows long, put the changes in the sheet and make a new copy.</small></span></li>
    </ul>
    {rebuildMsg && <p className={`st-pad ${rebuildMsg.startsWith('Failed') ? 'as-error' : 'as-quiet-line'}`} role="status">{rebuildMsg}</p>}
  </Panel>;
}

/* New term */

export function TermPage({ admin }) {
  return hasAdminCapability(admin.myRole, 'system.publish') ? <div className="st-shared"><AdminTermRollover /></div> : <Panel title="New term"><Empty>Only a superadmin can start a new term.</Empty></Panel>;
}
