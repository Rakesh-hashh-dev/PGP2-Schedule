// Live statuses students can see on each other's cards right now.
import { Search, Trash2 } from 'lucide-react';
import { hasAdminCapability } from '../lib/adminCapabilities.js';
import { useNow } from './hooks.js';
import { Avatar, Empty } from './ui.jsx';
import './inbox.css';

const when = date => new Date(date).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const left = minutes => (minutes <= 0 ? 'Ended' : minutes < 60 ? `${minutes} min left` : minutes < 48 * 60 ? `${Math.round(minutes / 60)} h left` : `${Math.round(minutes / 1440)} days left`);

export default function StatusesPage({ admin }) {
  const {
    activeStatusUsers, clearUserStatus, isReadOnlyAdmin, myRole, moderationBusyId, moderationExpiringSoon, moderationMessage,
    moderationScope, moderationSearch, moderationSort, setModerationScope, setModerationSearch,
    setModerationSort, setSelectedUser, statsLoading, visibleStatusUsers,
  } = admin;
  const now = useNow();
  // The database lets only superadmins change a student's profile, statuses included.
  const canRemove = !isReadOnlyAdmin && hasAdminCapability(myRole, 'system.publish');
  const soon = new Set(moderationExpiringSoon.map(user => user.user_id));
  const latest = activeStatusUsers.length ? Math.max(...activeStatusUsers.map(user => new Date(user.courses._status.until).getTime())) : 0;
  const scopes = [
    ['all', 'All', activeStatusUsers.length],
    ['soon', 'Ending within an hour', moderationExpiringSoon.length],
    ['later', 'Ending later', activeStatusUsers.length - moderationExpiringSoon.length],
  ];
  const failed = moderationMessage.startsWith('Could not');

  return (
    <section className="as-panel ib-statuses" aria-label="Live statuses">
      <div className="ib-bar">
        <div className="as-seg" role="group" aria-label="Show">
          {scopes.map(([id, label, count]) => <button type="button" key={id} aria-pressed={moderationScope === id} onClick={() => setModerationScope(id)}>{label} <i>{count}</i></button>)}
        </div>
        <label className="as-field ib-search"><Search size={15} aria-hidden="true" /><input type="search" aria-label="Search student or status" placeholder="Search student or status" value={moderationSearch} onChange={event => setModerationSearch(event.target.value)} /></label>
        <label className="as-field"><select aria-label="Sort" value={moderationSort} onChange={event => setModerationSort(event.target.value)}><option value="expiry">Ends soonest</option><option value="recent">Ends latest</option><option value="name">Name</option></select></label>
      </div>
      <p className="ib-hint">{visibleStatusUsers.length} shown.{latest > 0 && ` The last one ends ${when(latest)}.`} {canRemove ? 'Removing is immediate and recorded in the admin activity.' : 'Only a superadmin can remove a status.'}</p>
      {moderationMessage && <p className={failed ? 'ib-alert' : 'ib-done'} role={failed ? 'alert' : 'status'}>{moderationMessage}</p>}
      {visibleStatusUsers.length ? (
        <ul className="as-lines">{visibleStatusUsers.map(user => {
          const status = user.courses._status;
          const name = user.name || 'Unnamed student';
          return (
            <li key={user.user_id}>
              <Avatar name={name} />
              <span className="as-grow"><strong>{name}</strong><small>{user.email || user.user_id}</small><span className="ib-status"><span aria-hidden="true">{status.emoji || '💬'}</span> {status.text || 'No status message'}</span></span>
              <span className="ib-ends"><strong className={soon.has(user.user_id) ? 'is-soon' : ''}>{left(Math.ceil((new Date(status.until).getTime() - now) / 60000))}</strong><small>Ends {when(status.until)}</small></span>
              <span className="as-actions">
                <button type="button" className="as-btn" aria-label={`Open student ${name}`} onClick={() => setSelectedUser(user)}>Open student</button>
                <button type="button" className="as-btn danger" aria-label={`Remove status of ${name}`} disabled={!canRemove || moderationBusyId === user.user_id} onClick={() => clearUserStatus(user)}><Trash2 size={15} aria-hidden="true" />{moderationBusyId === user.user_id ? 'Removing' : 'Remove status'}</button>
              </span>
            </li>
          );
        })}</ul>
      ) : activeStatusUsers.length ? (
        <div className="ib-nothing"><Empty>No statuses match.</Empty><button type="button" className="as-btn" onClick={() => { setModerationSearch(''); setModerationScope('all'); }}>Clear filters</button></div>
      ) : <Empty>{statsLoading ? 'Loading' : 'No student has a live status right now.'}</Empty>}
    </section>
  );
}
