// Feedback and reports as one list, with the open item beside it.
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ImageIcon, RefreshCw, Search } from 'lucide-react';
import { FeedbackThread } from '../components/FeedbackThread.jsx';
import { sendFeedbackReply } from '../components/admin/feedbackReply.js';
import { relativeUserActivity, userSection } from '../components/admin/adminShared.js';
import { useAdminNavigationGuard } from '../hooks/useAdminNavigationGuard.js';
import { supabase } from '../lib/supabase';
import { moderateContent } from '../lib/adminModeration.js';
import { hasAdminCapability } from '../lib/adminCapabilities.js';
import { feedbackState } from '../lib/adminWorkflow.js';
import { feedbackResponseState, feedbackResponseSummary, RESPONSE_TARGET_OPTIONS } from '../lib/feedbackResponse.js';
import { filterItems, NO_FILTERS, STATUSES, STATUS_NAMES, TAG_NAMES, targetName, TYPES } from './inbox.js';
import { hrefFor, itemPath, studentPath } from './routes.js';
import { ago } from './home.js';
import { useMedia, useNow } from './hooks.js';
import { Avatar, Empty, Tag } from './ui.jsx';
import './inbox.css';

const TYPE_TONES = { Bug: 'bad', Idea: 'violet', Timetable: 'blue', Thanks: 'good', Report: 'warn' };
const REPORT_STATUS = { open: 'Open', resolved: 'Resolved', dismissed: 'Dismissed', all: 'All reports' };
const ACTIONS = {
  hide: ['Hide it for everyone', 'Students will no longer see this.'],
  restore: ['Show it again', 'Students will see this again.'],
  dismiss: ['Dismiss report', 'The report is closed and the content stays as it is.'],
  resolve: ['Mark resolved', 'The report is closed as dealt with.'],
  assign: ['Assign', 'The chosen moderator becomes the owner.'],
};
const EMPTY = {
  '': 'Nothing is open. New messages and reports show up here.',
  waiting: 'Nobody is waiting for a reply.',
  reports: 'No reports with this status.',
  closed: 'Nothing is closed yet.',
  all: 'No messages or reports yet.',
};
const when = date => new Date(date).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const hours = count => (count < 48 ? `${count} hours` : `${count / 24} days`);
const adminName = (admin, id) => {
  if (id === admin.admin_id) return 'You';
  const row = admin.adminRoster.find(item => item.user_id === id);
  return row?.name || row?.email || admin.allUsers.find(user => user.user_id === id)?.name || id;
};
const personName = item => (item.kind === 'report' ? `Reported ${targetName(item.raw.target_type)}` : item.person?.name || item.raw.user_name || 'Student');

export default function InboxPage({ admin, site }) {
  const { inbox, route } = site;
  const open = route.item;
  const listId = open ? inbox.part.id : route.part.id;
  const phone = useMedia('(max-width: 860px)');
  const now = useNow();
  const [filters, setFilters] = useState(NO_FILTERS);
  // The message shown beside the list when none is picked. It stays put while you work on it.
  const [held, setHeld] = useState({ list: null, key: '' });
  const dirty = useRef(false);
  const { visit } = inbox;
  useEffect(() => { visit(open ? null : route.part.id, open); }, [visit, open, route.part.id]);

  const all = inbox.lists[listId] || [];
  const rows = filterItems(all, listId === 'reports' ? { ...NO_FILTERS, search: filters.search, owner: filters.owner } : filters, admin.admin_id);
  const keep = held.list === listId && inbox.items.has(held.key) && (listId !== 'reports' || rows.some(item => item.key === held.key));
  const shownKey = open || (phone ? '' : keep ? held.key : rows[0]?.key || '');
  // Not until both kinds have arrived, or the first one to load would be kept.
  const settled = !inbox.reports.loading && (!admin.statsLoading || admin.feedbackList.length > 0);
  if (!open && settled && shownKey && (held.list !== listId || held.key !== shownKey)) setHeld({ list: listId, key: shownKey });
  const shown = inbox.items.get(shownKey) || null;
  const filter = patch => { setHeld({ list: null, key: '' }); setFilters(value => ({ ...value, ...patch })); };
  const back = listId ? `inbox/${listId}` : 'inbox';

  // A report opened from a link may be decided already, so it is looked up in all reports.
  const asked = useRef('');
  const { reload, ready } = inbox.reports;
  const missing = open.startsWith('r-') && ready && !inbox.items.has(open);
  useEffect(() => {
    if (!missing || asked.current === open) return;
    asked.current = open;
    reload({ all: true });
  }, [missing, open, reload]);

  // On a phone the page title is hidden, so focus goes to the message's own title.
  const heading = useRef(null);
  const found = !!shown;
  useEffect(() => { if (phone && open && found) heading.current?.focus({ preventScroll: true }); }, [phone, open, found]);

  const list = !(phone && open) && (
    <section className="ib-list" aria-label="Messages">
      <Filters admin={admin} inbox={inbox} listId={listId} filters={filters} filter={filter} />
      <ListNotes admin={admin} inbox={inbox} listId={listId} now={now} />
      {rows.length ? (
        <ul>{rows.map(item => (
          <li key={item.key}>
            <a href={hrefFor(itemPath('inbox', item.key))} aria-current={item.key === shownKey ? 'true' : undefined}
              onClick={event => { if (!phone && !open && item.key === shownKey && dirty.current) event.preventDefault(); }}>
              <span className="ib-row"><strong>{personName(item)}</strong><small>{ago(now - Date.parse(item.at))}</small></span>
              <span className="ib-cut">{item.title}</span>
              <span className="as-tags">
                <Tag tone={TYPE_TONES[item.type]}>{item.type}</Tag>
                {item.kind === 'report' ? item.status !== 'open' && <Tag>{REPORT_STATUS[item.status] || item.status}</Tag> : item.status !== 'pending' && <Tag>{STATUS_NAMES[item.status]}</Tag>}
                {item.awaitingReply && <Tag tone="violet">Student replied</Tag>}
                {item.overdue && <Tag tone="bad">Past target</Tag>}
                {item.severity === 'high' && <Tag tone="warn">High</Tag>}
                {item.hasImage && <Tag><ImageIcon size={12} aria-hidden="true" />Screenshot</Tag>}
              </span>
            </a>
          </li>
        ))}</ul>
      ) : <NoRows admin={admin} inbox={inbox} listId={listId} filtered={all.length > 0} clear={() => filter(NO_FILTERS)} />}
      {listId === 'reports' && inbox.reports.canSee && (inbox.reports.hasLess || inbox.reports.hasMore) && (
        <div className="ib-pages">
          <button type="button" className="as-btn" disabled={!inbox.reports.hasLess} onClick={inbox.reports.less}>Newer</button>
          <button type="button" className="as-btn" disabled={!inbox.reports.hasMore} onClick={inbox.reports.more}>Older</button>
        </div>
      )}
    </section>
  );

  let body = null;
  if (!phone || open) {
    const backLink = open && <a className="as-link ib-back" href={hrefFor(back)}><ChevronLeft size={16} aria-hidden="true" />Back to inbox</a>;
    if (!shown) body = (
      <div className="ib-conv ib-blank">{backLink}<Empty>{!open ? 'Pick a message.' : admin.statsLoading || inbox.reports.loading ? 'Loading' : "This message isn't in the inbox."}</Empty></div>
    );
    else if (shown.kind === 'report') body = <ReportView key={shown.key} admin={admin} inbox={inbox} item={shown} back={backLink} heading={heading} />;
    else body = <FeedbackView key={shown.key} admin={admin} inbox={inbox} item={shown} back={backLink} heading={heading} now={now} dirtyRef={dirty} />;
  }

  return <div className="ib">{list}{body}</div>;
}

function Filters({ admin, inbox, listId, filters, filter }) {
  const reports = listId === 'reports';
  const select = (label, value, onChange, options) => (
    <label className="as-field"><select aria-label={label} value={value} onChange={event => onChange(event.target.value)}>
      {options.map(([id, name]) => <option value={id} key={id}>{name}</option>)}
    </select></label>
  );
  return (
    <div className="ib-filters">
      <label className="as-field ib-search"><Search size={15} aria-hidden="true" /><input type="search" aria-label="Search student or text" placeholder="Search student or text" value={filters.search} onChange={event => filter({ search: event.target.value })} /></label>
      {reports
        ? inbox.reports.canSee && select('Report status', inbox.reports.status, inbox.reports.setStatus, Object.entries(REPORT_STATUS))
        : <>
          {select('Type', filters.type, type => filter({ type }), [['', 'Any type'], ...TYPES.map(type => [type, type])])}
          {select('Status', filters.status, status => filter({ status }), [['', 'Any status'], ...STATUSES.map(status => [status, STATUS_NAMES[status]])])}
        </>}
      {select('Owner', filters.owner, owner => filter({ owner }), [['', 'Any owner'], ['me', 'Mine'], ['nobody', 'No owner'], ...admin.adminRoster.map(row => [row.user_id, adminName(admin, row.user_id)])])}
      {!reports && select('Tag', filters.tag, tag => filter({ tag }), [['', 'Any tag'], ...Object.entries(TAG_NAMES)])}
      {reports && inbox.reports.canSee && <button type="button" className="as-btn" onClick={() => inbox.reports.reload()}><RefreshCw size={15} aria-hidden="true" />Refresh</button>}
    </div>
  );
}

function ListNotes({ admin, inbox, listId, now }) {
  const { reports } = inbox;
  const messages = listId !== 'reports';
  const summary = listId === 'waiting' && feedbackResponseSummary(admin.feedbackList, admin.feedbackTriage, now);
  return <>
    {reports.error && listId !== 'closed' && listId !== 'waiting' && (
      <p className="ib-alert" role="alert">Reports couldn&apos;t be loaded. {reports.error} <button type="button" className="as-btn" onClick={() => reports.reload()}>Try again</button></p>
    )}
    {messages && (admin.triageUnavailable || admin.responseTrackingUnavailable) && (
      <p className="ib-alert" role="alert">{admin.triageUnavailable ? "Status, severity and owner can't be saved." : "Reply times and targets can't be saved."} The database needs an update. <button type="button" className="as-btn" onClick={admin.fetchDashboardData} disabled={admin.statsLoading}>Try again</button></p>
    )}
    {summary && !admin.triageUnavailable && !admin.responseTrackingUnavailable && (
      <div className="ib-summary">
        <p><strong>{summary.openAwaiting}</strong> without a first reply, <strong className={summary.overdue ? 'is-late' : ''}>{summary.overdue}</strong> past target. First replies sent: {summary.queued}. Closed with no reply recorded: {summary.closedWithoutRecordedReply}.</p>
        <details><summary>How this is counted</summary><p>Reply time runs from when a message arrived to when the first reply was sent. Sent does not mean the student has read it. Older replies count only if their time was recorded. The usual target is 48 hours.</p></details>
      </div>
    )}
    {listId === 'reports' && reports.canSee && <p className="ib-hint">50 reports a page. Reporter names are private.</p>}
  </>;
}

function NoRows({ admin, inbox, listId, filtered, clear }) {
  if (listId === 'reports' && !inbox.reports.canSee) return <Empty>Your role can&apos;t see reports.</Empty>;
  if (listId === 'reports' && inbox.reports.loading) return <p className="as-quiet" role="status">Loading reports</p>;
  if (listId === 'reports' && inbox.reports.error) return null;
  if (filtered) return <div className="ib-nothing"><Empty>Nothing matches.</Empty><button type="button" className="as-btn" onClick={clear}>Clear filters</button></div>;
  if (admin.statsLoading) return <p className="as-quiet" role="status">Loading</p>;
  return <Empty>{EMPTY[listId]}</Empty>;
}

function FeedbackView({ admin, inbox, item, back, heading, now, dirtyRef }) {
  const row = item.raw;
  const person = item.person;
  const readOnly = admin.isReadOnlyAdmin;
  const busy = admin.triageBusyId === row.id;
  const locked = readOnly || admin.triageUnavailable || busy;
  const state = feedbackState(row, admin.feedbackTriage);
  const response = feedbackResponseState(row, admin.feedbackTriage, now);
  const save = patch => admin.saveFeedbackTriage(row, { ...state, ...patch });
  const toggleTag = tag => {
    const current = admin.flags.feedbackTags?.[row.id] || [];
    const next = current.includes(tag) ? current.filter(value => value !== tag) : [...current, tag];
    admin.setFlags({ ...admin.flags, feedbackTags: { ...(admin.flags.feedbackTags || {}), [row.id]: next } });
  };
  const whatsNew = () => { admin.setWnTitle(row.message.slice(0, 58)); admin.setWnDesc(row.message); admin.setWnEmoji('✨'); admin.setActiveTab('broadcast', 'content'); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const others = row.user_id ? inbox.lists.all.filter(other => other.kind === 'feedback' && other.raw.user_id === row.user_id && other.key !== item.key) : [];
  const name = personName(item);
  const section = person && userSection(person);
  const sectionText = !person ? '' : section === '—' ? 'No section yet' : `Section ${section}`;
  const seen = !person ? '' : person.last_seen_at ? `Last seen ${relativeUserActivity(person.last_seen_at).replace('Just now', 'just now')}` : 'No visit recorded';
  const studentLink = person ? <a className="as-link" href={hrefFor(studentPath(person.user_id))}>{name}</a> : <strong>{name}</strong>;

  return <>
    <article className="ib-conv" aria-labelledby="ib-title">
      <header>
        {back}
        <h2 id="ib-title" ref={heading} tabIndex={-1}>{item.title}</h2>
        <p className="ib-meta"><Tag tone={TYPE_TONES[item.type]}>{item.type}</Tag><span>From {name}, {when(row.created_at)}</span></p>
      </header>
      <p className="ib-who">{studentLink}<span>{person ? [sectionText, seen, others.length && `${others.length} other message${others.length === 1 ? '' : 's'}`].filter(Boolean).join(', ') : 'No student record'}</span></p>
      <div className="ib-controls">
        <label className="as-field">Status<select value={state.status} disabled={locked} onChange={event => save({ status: event.target.value })}>{STATUSES.map(value => <option key={value} value={value}>{STATUS_NAMES[value]}</option>)}</select></label>
        <label className="as-field">Severity<select value={state.severity} disabled={locked} onChange={event => save({ severity: event.target.value })}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></select></label>
        <label className="as-field">Owner<select value={state.ownerId} disabled={locked} onChange={event => save({ ownerId: event.target.value })}><option value="">No owner</option>{admin.adminRoster.map(member => <option key={member.user_id} value={member.user_id}>{adminName(admin, member.user_id)}</option>)}</select></label>
        <label className="as-field">Reply within<select value={response.targetHours} disabled={locked || admin.responseTrackingUnavailable} onChange={event => admin.setFeedbackResponseTarget(row, Number(event.target.value))}>{RESPONSE_TARGET_OPTIONS.map(value => <option key={value} value={value}>{hours(value)}</option>)}</select></label>
      </div>
      <p className="ib-age">
        <span>{response.ageHours === null ? 'Time sent not known' : `Sent ${ago(now - Date.parse(row.created_at))}`}{response.firstQueuedAt ? `. First reply sent ${when(response.firstQueuedAt)}` : !response.closed && response.dueAt ? `. Reply by ${when(response.dueAt)}` : ''}</span>
        {response.overdue && <Tag tone="bad">Past target</Tag>}
      </p>
      <div className="ib-tags" role="group" aria-label="Tags">
        {Object.entries(TAG_NAMES).map(([tag, label]) => <button type="button" key={tag} aria-pressed={item.tags.includes(tag)} disabled={readOnly} onClick={() => toggleTag(tag)}>{label}</button>)}
        <small>Tags are saved when you publish.</small>
      </div>
      <div className="ib-body">
        <p className="ib-message">{row.message}</p>
        <FeedbackThread key={row.id} client={supabase} id={row.id} admin refresh={admin.replyVersion} />
      </div>
      <Reply admin={admin} row={row} whatsNew={whatsNew} dirtyRef={dirtyRef} />
    </article>
    <aside className="ib-side" aria-label="Student details">
      <div className="ib-person"><Avatar name={name} /><span>{studentLink}<small>{person?.email || 'No student record'}</small></span></div>
      {person && <dl>
        <div><dt>Section</dt><dd>{section === '—' ? 'Not chosen' : section}</dd></div>
        <div><dt>Last seen</dt><dd>{person.last_seen_at ? relativeUserActivity(person.last_seen_at) : 'No visit recorded'}</dd></div>
        <div><dt>Other messages</dt><dd>{others.length}</dd></div>
      </dl>}
      {others.length > 0 && <>
        <h3>Their other messages</h3>
        <ul>{others.map(other => <li key={other.key}><a href={hrefFor(itemPath('inbox', other.key))}><span className="ib-cut">{other.title}</span><small>{STATUS_NAMES[other.status]}, {ago(now - Date.parse(other.at))}</small></a></li>)}</ul>
      </>}
    </aside>
  </>;
}

function Reply({ admin, row, whatsNew, dirtyRef }) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null);
  const latest = useRef(admin);
  useEffect(() => { latest.current = admin; });
  const dirty = !!draft.trim();
  useAdminNavigationGuard(dirty, 'reply');
  useEffect(() => { dirtyRef.current = dirty; return () => { dirtyRef.current = false; }; }, [dirty, dirtyRef]);
  const readOnly = admin.isReadOnlyAdmin;

  const send = async close => {
    const message = draft.trim();
    if (!message || sending || readOnly) return;
    setSending(true); setResult(null);
    try {
      const sent = await sendFeedbackReply(latest.current, row, message);
      if (sent.ok) {
        setDraft('');
        if (close) await latest.current.saveFeedbackTriage(row, { ...feedbackState(row, latest.current.feedbackTriage), status: 'resolved' });
      }
      setResult({ ok: sent.ok, text: sent.plain });
    } catch {
      setResult({ ok: false, text: 'Something went wrong. Check the messages above before sending again.' });
    } finally {
      setSending(false);
    }
  };

  return (
    <form className="ib-reply" onSubmit={event => { event.preventDefault(); send(false); }}>
      {row.user_id ? <>
        <label className="as-field">Reply
          <textarea rows={3} maxLength={2000} value={draft} disabled={readOnly || sending} onChange={event => { setDraft(event.target.value); setResult(null); }} placeholder={readOnly ? 'Your role can only read messages' : 'The student gets a notification'} />
        </label>
        <small className="ib-count">{draft.length} of 2,000</small>
      </> : <p className="ib-hint">This message has no account, so you can&apos;t reply.</p>}
      {result && <p className={result.ok ? 'ib-done' : 'as-error'} role={result.ok ? 'status' : 'alert'}>{result.text}</p>}
      <div className="as-actions">
        {row.user_id && <>
          <button type="submit" className="as-btn primary" disabled={readOnly || sending || !dirty}>{sending ? 'Sending' : 'Send reply'}</button>
          <button type="button" className="as-btn" disabled={readOnly || sending || !dirty || admin.triageUnavailable} onClick={() => send(true)}>Send and close</button>
        </>}
        {hasAdminCapability(admin.myRole, 'communications.publish') && <button type="button" className="as-btn ib-new" onClick={whatsNew}>Add to What&apos;s New</button>}
      </div>
    </form>
  );
}

function ReportView({ admin, inbox, item, back, heading }) {
  const row = item.raw;
  const [reason, setReason] = useState('');
  const [owner, setOwner] = useState(row.owner_id || '');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  useAdminNavigationGuard(!!reason.trim(), 'decision reason');
  const canModerate = hasAdminCapability(admin.myRole, 'moderation.write');
  const what = targetName(row.target_type);
  const moderators = admin.adminRoster.filter(member => ['moderator', 'superadmin'].includes(member.role));

  const act = action => {
    const why = reason.trim();
    if (!why) { setResult({ ok: false, text: 'Write a reason first.' }); return; }
    const [label, impact] = ACTIONS[action];
    admin.requestAdminConfirmation({
      title: `${label}?`, description: `Reported ${what}. Reason given: ${row.reason}`, impact, confirmLabel: label,
      tone: action === 'hide' ? 'danger' : 'warning',
      onConfirm: async () => {
        setBusy(true); setResult(null);
        try {
          await moderateContent(row.id, action, why, owner || null);
          setReason('');
          setResult({ ok: true, text: 'Saved.' });
          await inbox.reports.reload({ all: true });
        } catch (error) {
          setResult({ ok: false, text: error.message });
        } finally {
          setBusy(false);
        }
      },
    });
  };

  return (
    <article className="ib-conv is-report" aria-labelledby="ib-title">
      <header>
        {back}
        <h2 id="ib-title" ref={heading} tabIndex={-1}>Reported {what}</h2>
        <p className="ib-meta"><Tag tone="warn">Report</Tag><span>{when(row.created_at)}</span></p>
      </header>
      <dl className="ib-facts">
        <div><dt>Reason</dt><dd>{row.reason}</dd></div>
        <div><dt>Status</dt><dd>{REPORT_STATUS[row.status] || row.status}</dd></div>
        <div><dt>Owner</dt><dd>{row.owner_id ? adminName(admin, row.owner_id) : 'No owner'}</dd></div>
      </dl>
      <div className="ib-body">
        <h3>The text as it was when reported</h3>
        <blockquote>{row.evidence?.text || 'No text was kept.'}</blockquote>
        {row.detail && <><h3>What the reporter added</h3><p className="ib-message">{row.detail}</p></>}
        <p className="ib-hint">Reporter names are private.</p>
        <details open={row.history?.length > 0 && row.history.length < 4}>
          <summary>Latest decisions ({row.history?.length || 0})</summary>
          {row.history?.length ? <ul>{row.history.map((entry, index) => <li key={index}><strong>{ACTIONS[entry.action]?.[0] || entry.action}</strong><span>{entry.reason}</span><small>{adminName(admin, entry.actor)}, {when(entry.at)}</small></li>)}</ul> : <p className="ib-hint">No decisions yet. The last 20 show here.</p>}
        </details>
      </div>
      {canModerate ? (
        <fieldset className="ib-reply" disabled={busy}>
          <legend>Your decision</legend>
          <label className="as-field">Reason (required)<textarea rows={2} maxLength={500} value={reason} onChange={event => { setReason(event.target.value); setResult(null); }} /></label>
          <div className="as-actions">
            {['hide', 'restore', 'dismiss', 'resolve'].map(action => <button type="button" key={action} className={`as-btn ${action === 'hide' ? 'danger' : ''}`} onClick={() => act(action)}>{ACTIONS[action][0]}</button>)}
          </div>
          <div className="ib-assign">
            <label className="as-field">Moderator<select value={owner} onChange={event => setOwner(event.target.value)}><option value="">No owner</option>{moderators.map(member => <option key={member.user_id} value={member.user_id}>{adminName(admin, member.user_id)}</option>)}</select></label>
            <button type="button" className="as-btn" onClick={() => act('assign')}>Assign</button>
          </div>
          {result && <p className={result.ok ? 'ib-done' : 'as-error'} role={result.ok ? 'status' : 'alert'}>{result.text}</p>}
        </fieldset>
      ) : <p className="ib-reply ib-hint">Your role can read reports but not decide them.</p>}
    </article>
  );
}
