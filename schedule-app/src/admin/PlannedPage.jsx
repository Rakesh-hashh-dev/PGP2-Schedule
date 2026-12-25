// What is going out, what was sent and how it went, and the timetable announcements.
import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarClock, ChevronDown, Link2, Megaphone, MessageSquare, RefreshCw, Send, Trash2 } from 'lucide-react';
import { putBack } from '../lib/adminLists.js';
import { hasAdminCapability } from '../lib/adminCapabilities.js';
import { supabase } from '../lib/supabase';
import { audienceName, istTime, percent, plannedItems, pushReasons } from './messages.js';
import { clock, shortDate } from './home.js';
import { PageLink, Panel, Tag, Empty } from './ui.jsx';
import './messages.css';

const ICONS = { push: Send, banner: Megaphone, flash: MessageSquare, link: Link2, publish: CalendarClock };
const when = value => new Date(value).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

export default function PlannedPage({ admin, site }) {
  return <div className="ms-stack"><Planned admin={admin} site={site} /><Sent admin={admin} /><Announcements admin={admin} site={site} /></div>;
}

function Planned({ admin, site }) {
  const { feedbackFlashes, flags, inactiveDays, isReadOnlyAdmin, myRole, originalFlags, removeWithUndo, setFlags, syncPushQueues } = admin;
  const items = plannedItems({ flags, live: originalFlags || {}, flashes: feedbackFlashes, now: site.now });
  const names = { saved: flags.savedAudiences, inactiveDays };
  const cancel = item => {
    const before = flags[item.queue], removed = before.filter(push => push.id === item.id);
    setFlags({ ...flags, [item.queue]: before.filter(push => push.id !== item.id) });
    removeWithUndo(item.draft ? 'Planned push removed' : 'Publish to cancel this push', () => setFlags(current => ({ ...current, [item.queue]: putBack(current[item.queue], before, removed) })));
  };
  const keep = item => setFlags({ ...flags, [item.queue]: putBack(flags[item.queue], originalFlags[item.queue], originalFlags[item.queue].filter(push => push.id === item.id)) });
  // Pushes for chosen students are published with App settings.
  const mayCancel = item => item.queue && !isReadOnlyAdmin && (item.queue === 'scheduledPushes' || hasAdminCapability(myRole, 'system.publish'));

  // Once a push is due, check each minute whether the server has sent it.
  const sync = useRef(syncPushQueues);
  useEffect(() => { sync.current = syncPushQueues; });
  const nowIst = istTime(site.now), due = items.some(item => item.queue && !item.draft && item.at && item.at <= nowIst) ? nowIst : '';
  useEffect(() => { sync.current().catch(() => {}); }, [due]);
  return <Panel title="Planned" action={<PageLink to="messages">Write a message</PageLink>}>
    {items.length ? <ul className="as-lines">{items.map((item, index) => {
      const Icon = ICONS[item.kind], day = item.on ? 'now' : item.at.slice(0, 10), before = items[index - 1];
      const heading = !before || (before.on ? 'now' : before.at.slice(0, 10)) !== day;
      return [heading && <li className="ms-day" key={`${item.key}-day`}><h3>{day === 'now' ? 'Showing now' : day === site.today ? 'Today' : day ? shortDate(day) : 'No date'}</h3></li>,
        <li key={item.key}>
          <Icon size={17} className="as-lead" aria-hidden="true" />
          <span className="as-grow"><strong>{item.title}</strong><small>{[
            item.name, item.at.length > 10 && `${item.deadline ? 'due ' : ''}${clock(item.at.slice(11))}`, item.end && `until ${shortDate(item.end)}`,
            item.who && item.kind !== 'link' && (item.count ? `${item.count} chosen students` : audienceName(item.who, names)),
          ].filter(Boolean).join(', ')}</small></span>
          <span className="as-tags">{item.removed && <Tag tone="warn">Cancelled when you publish</Tag>}{item.draft && <Tag tone="warn">Not published</Tag>}{item.late && <Tag tone="bad">Past its time</Tag>}{item.clash && <Tag tone="warn">Two in the same hour</Tag>}</span>
          {mayCancel(item) && (item.removed ? <button type="button" className="as-btn" aria-label={`Keep ${item.title}`} onClick={() => keep(item)}>Keep it</button>
            : <button type="button" className="as-btn danger" aria-label={`Cancel ${item.title}`} onClick={() => cancel(item)}><Trash2 size={15} aria-hidden="true" />Cancel</button>)}
        </li>];
    })}</ul> : <Empty>Nothing is planned.</Empty>}
  </Panel>;
}

function Sent({ admin }) {
  const { fetchDashboardData, pushStats, statsLoading } = admin;
  const [reasons, setReasons] = useState({ rows: null, error: false }), [shown, setShown] = useState(6);
  const load = useCallback(() => supabase.rpc('get_push_delivery_diagnostics').then(({ data, error }) => setReasons({ rows: new Map((data || []).map(row => [row.dedup_key, row])), error: !!error })), []);
  useEffect(() => { load(); }, [load]);
  return <Panel title="Sent pushes" action={<button type="button" className="as-link" disabled={statsLoading} onClick={() => { load(); fetchDashboardData(); }}><RefreshCw size={14} className={statsLoading ? 'spin-icon' : ''} aria-hidden="true" />&nbsp;Refresh</button>}>
    {pushStats === null ? <Empty>{statsLoading ? 'Loading' : 'The results could not be loaded. Refresh to try again.'}</Empty> : !pushStats.length ? <Empty>No push has been sent yet.</Empty> : <>
      <ul className="as-lines">{pushStats.slice(0, shown).map(push => {
        const got = percent(push.delivered, push.total), opened = percent(push.opened, push.total);
        const row = reasons.rows?.get(push.dedup_key), why = pushReasons(row), missed = row ? Number(row.total) - Number(row.delivered) : 0;
        return <li className="ms-sent" key={push.dedup_key}>
          <div className="as-grow"><strong>{push.title || 'No title'}</strong><small>{when(push.sent_at)}, sent to {push.total}</small></div>
          <div className="ms-result"><span><b>{got}%</b> delivered</span><span><b>{opened}%</b> opened</span><i aria-hidden="true" style={{ '--got': `${got}%`, '--opened': `${opened}%` }} /><small>{push.delivered} delivered, {push.opened} opened</small></div>
          {missed > 0 && <details><summary>Why {missed} didn&apos;t get it<ChevronDown size={14} aria-hidden="true" /></summary>{why.length ? <dl>{why.map(reason => <div key={reason.key}><dt>{reason.label}</dt><dd>{reason.count}</dd></div>)}</dl> : <p className="as-quiet-line">No reason was recorded.</p>}</details>}
        </li>;
      })}</ul>
      {pushStats.length > shown && <div className="as-more-rows"><span>{pushStats.length - shown} older</span><button type="button" className="as-btn" onClick={() => setShown(shown + 10)}>Show more</button></div>}
      <p className="as-quiet-line pad ms-foot">{reasons.error ? "The reasons couldn't be loaded. " : ''}Delivered means the push service took it, not that the phone showed it. Everyone also has it in the app.</p>
    </>}
  </Panel>;
}

// The same words students see on their updates page.
const CHANGE_NAMES = { added: 'Added', removed: 'Cancelled', moved: 'Shifted', course: 'Course', update: 'Updated' };
function Announcements({ admin, site }) {
  const { allChanges } = admin;
  const [shown, setShown] = useState(5);
  return <Panel title="Timetable announcements" action={allChanges.length > 0 && <span className="as-when">{allChanges.length}</span>}>
    {allChanges.length ? <>
      <ul className="as-lines">{allChanges.slice(0, shown).map(change => <li key={change.id}>
        <span className="as-grow"><strong>{change.text}</strong><small>{[when(change.ts), change.code && `${change.code}${site.legend[change.code]?.name ? `, ${site.legend[change.code].name}` : ''}`].filter(Boolean).join(', ')}</small></span>
        <span className="as-tags">{change.admin_only && <Tag tone="warn">Admins only</Tag>}{change.kind && <Tag>{CHANGE_NAMES[change.kind] || String(change.kind).replaceAll('_', ' ')}</Tag>}</span>
      </li>)}</ul>
      {allChanges.length > shown && <div className="as-more-rows"><span>{allChanges.length - shown} more</span><button type="button" className="as-btn" onClick={() => setShown(allChanges.length)}>Show all</button></div>}
    </> : <Empty>No timetable announcements yet.</Empty>}
  </Panel>;
}
