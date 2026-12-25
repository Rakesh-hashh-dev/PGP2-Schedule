// Who is an admin, what each role can do, recent sign-ins and health alerts.
import { useState } from 'react';
import { Check, Eye, Pencil, Plus, Trash2, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { setAdminRole } from '../lib/adminRoles.js';
import { accessState, deviceName, endPresets, findPeople, lastSignIns, lastSuperadmin, roleAreas, roleOf, ROLES } from './access.js';
import { ago } from './home.js';
import { istMs, istTime } from './messages.js';
import { studentPath } from './routes.js';
import { Avatar, Dialog, Empty, Menu, PageLink, Panel, Tag } from './ui.jsx';
import './access.css';

const dayOf = value => new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const timeOf = value => new Date(value).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

export default function AccessPage({ admin, site }) {
  return <div className="rl-page"><Admins admin={admin} site={site} /><div className="rl-lower"><RoleTable myRole={admin.myRole} /><div><HealthAlerts admin={admin} /><SignIns admin={admin} site={site} /></div></div></div>;
}

function Admins({ admin, site }) {
  const { adminRoster, admin_id, allUsers, canManageRoles, loginAuditLog, requestRevokeAdminRole } = admin;
  const [editing, setEditing] = useState(null), [done, setDone] = useState('');
  const people = new Map(allUsers.map(user => [user.user_id, user])), seen = lastSignIns(loginAuditLog);
  const order = new Map(ROLES.map((role, index) => [role.id, index]));
  const rows = [...adminRoster].sort((a, b) => (order.get(a.role) ?? 9) - (order.get(b.role) ?? 9));
  return <Panel title="Admins" className="rl-admins" action={canManageRoles && <button type="button" className="as-btn primary" onClick={() => { setDone(''); setEditing({}); }}><Plus size={16} aria-hidden="true" />Add admin</button>}>
    <p className="as-quiet-line pad">Roles apply at once, without publishing. {canManageRoles ? 'An open admin page notices within a minute.' : 'Only a superadmin can change them.'}</p>
    {done && <p className="rl-done" role="status"><Check size={15} aria-hidden="true" />{done}</p>}
    {rows.length ? <ul className="as-lines">{rows.map(row => {
      const user = people.get(row.user_id), name = user?.name || user?.email || row.user_id, role = roleOf(row.role), access = accessState(row.expires_at, site.now);
      const last = lastSuperadmin(adminRoster, row.user_id), signIn = seen.get(row.user_id);
      return <li key={row.user_id} className={access.state === 'ended' ? 'is-ended' : ''}>
        <Avatar name={name} />
        <span className="as-grow"><strong>{name}</strong>{row.user_id === admin_id && <Tag>You</Tag>}{user?.email && user.email !== name && <small>{user.email}</small>}</span>
        <span className="rl-role"><Tag tone={role.tone}>{role.name}</Tag></span>
        <span className="rl-until">{access.state === 'open' ? 'No end date' : <span className={`is-${access.state}`}>{access.state === 'ended' ? 'Ended' : 'Until'} {access.state === 'soon' ? timeOf(access.at) : dayOf(access.at)}</span>}<small>{signIn ? `Signed in ${ago(site.now - Date.parse(signIn))}` : 'No recent sign-in'}</small></span>
        {canManageRoles && <Menu label={`Actions for ${name}`} className="as-icon" icon={<span aria-hidden="true">⋯</span>} items={[
          { label: 'Change role or end date', icon: <Pencil aria-hidden="true" />, onSelect: () => { setDone(''); setEditing({ row, user: user || { user_id: row.user_id } }); } },
          user && { label: 'Open student page', icon: <Eye aria-hidden="true" />, onSelect: () => site.showPath(studentPath(row.user_id)) },
          { label: 'Remove access', note: last ? 'The only superadmin without an end date' : '', icon: <Trash2 aria-hidden="true" />, danger: true, disabled: last, onSelect: () => requestRevokeAdminRole(row.user_id) },
        ]} />}
      </li>;
    })}</ul> : <Empty>{admin.statsLoading ? 'Loading' : 'The list of admins is empty or could not be loaded.'}</Empty>}
    {editing && <RoleDialog admin={admin} site={site} row={editing.row} person={editing.user} onClose={() => setEditing(null)} onDone={text => { setEditing(null); setDone(text); }} />}
  </Panel>;
}

function RoleDialog({ admin, site, row, person: known, onClose, onDone }) {
  const { adminRoster, admin_id, allUsers, refreshAdminRoles } = admin;
  const [person, setPerson] = useState(known || null), [search, setSearch] = useState('');
  const [role, setRole] = useState(row?.role || 'monitor'), [end, setEnd] = useState(row?.expires_at ? istTime(Date.parse(row.expires_at)) : '');
  const [limited, setLimited] = useState(!!row?.expires_at), [state, setState] = useState({});
  const current = row || adminRoster.find(item => item.user_id === person?.user_id);
  const typedId = /^user_\w{8,}$/.test(search.trim()) ? search.trim() : '';
  const found = findPeople(allUsers, search), name = person?.name || person?.email || person?.user_id;
  const isLast = !!person && lastSuperadmin(adminRoster, person.user_id), stuck = isLast && (role !== 'superadmin' || limited);
  const pick = user => { setPerson(user); setState({}); const has = adminRoster.find(item => item.user_id === user.user_id); setRole(has?.role || 'monitor'); setLimited(!!has?.expires_at); setEnd(has?.expires_at ? istTime(Date.parse(has.expires_at)) : ''); };
  const save = async event => {
    event.preventDefault();
    if (!person) return setState({ error: 'Choose who gets the role.' });
    if (limited && !(istMs(end) > Date.now())) return setState({ error: 'Choose an end date in the future.' });
    if (stuck) return undefined;
    setState({ busy: true });
    try { await setAdminRole(person.user_id, role, limited ? new Date(istMs(end)).toISOString() : null); }
    catch (failure) { return setState({ error: `Not saved. ${failure.message}` }); }
    await refreshAdminRoles();
    return onDone(`${name} is now ${/^[aeiou]/i.test(roleOf(role).name) ? 'an' : 'a'} ${roleOf(role).name.toLowerCase()}${limited ? ` until ${timeOf(new Date(istMs(end)))}` : ''}.`);
  };
  return <Dialog title={known ? `Access for ${name}` : 'Add admin'} onClose={onClose}><form onSubmit={save} noValidate>
    {!person ? <div className="rl-find">
      <label className="as-field">Who<input data-autofocus value={search} autoComplete="off" onChange={event => { setSearch(event.target.value); setState({}); }} placeholder="Name or email" /></label>
      {found.length > 0 && <ul aria-label="Matching people">{found.map(user => <li key={user.user_id}><button type="button" onClick={() => pick(user)}><Avatar name={user.name || user.email} /><span><strong>{user.name || 'No name'}</strong><small>{user.email || user.user_id}</small></span></button></li>)}</ul>}
      {!found.length && typedId && <button type="button" className="as-btn" onClick={() => pick({ user_id: typedId })}>Use this account ID</button>}
      {search.trim() && !found.length && !typedId && <p className="as-quiet-line">Nobody matches. They need to sign in to TermFlow once first.</p>}
    </div> : <div className="rl-person"><Avatar name={name} /><span className="as-grow"><strong>{name}</strong><small>{person.email || person.user_id}</small></span>{!known && <button type="button" className="as-link" onClick={() => setPerson(null)}>Change</button>}</div>}
    {!known && current && <p className="as-quiet-line">Already {roleOf(current.role).name.toLowerCase()}. Saving replaces that role.</p>}

    <fieldset className="rl-roles"><legend>Role</legend>{ROLES.map(item => (
      <label key={item.id}><input type="radio" name="rl-role" value={item.id} checked={role === item.id} onChange={() => { setRole(item.id); setState({}); }} /><span><strong>{item.name}</strong><small>{item.text}</small></span></label>
    ))}</fieldset>

    <fieldset className="rl-end"><legend>How long</legend>
      <div className="as-seg"><button type="button" aria-pressed={!limited} onClick={() => { setLimited(false); setState({}); }}>No end date</button><button type="button" aria-pressed={limited} onClick={() => setLimited(true)}>Until a date</button></div>
      {limited && <><div className="ms-chips" role="group" aria-label="Quick end dates">{endPresets(site.now, site.term.end).map(({ label, at }) => <button type="button" key={label} aria-pressed={end === at} onClick={() => { setEnd(at); setState({}); }}>{label}</button>)}</div>
        <label className="as-field">Ends (India time)<input type="datetime-local" value={end} min={istTime(site.now)} onChange={event => { setEnd(event.target.value); setState({}); }} /></label></>}
    </fieldset>
    {role === 'superadmin' && current?.role !== 'superadmin' && <p className="as-quiet-line">A superadmin can remove anyone&apos;s access, yours included.</p>}
    {stuck && <p className="as-error" role="alert">This is the only superadmin without an end date. Make someone else a superadmin first.</p>}
    {!stuck && person?.user_id === admin_id && role !== 'superadmin' && row?.role === 'superadmin' && <p className="as-error">This is your own account. You won&apos;t be able to undo it yourself.</p>}
    {state.error && <p className="as-error" role="alert">{state.error}</p>}
    <div className="as-actions"><button type="submit" className="as-btn primary" disabled={state.busy || stuck}>{state.busy ? 'Saving' : known ? 'Save access' : 'Give access'}</button><button type="button" className="as-btn" onClick={onClose}>Cancel</button></div>
  </form></Dialog>;
}

const MARKS = { change: ['Can change', Check], view: ['Can view', Eye], '': ['No access', null] };
function RoleTable({ myRole }) {
  const areas = roleAreas('monitor').map(area => area.name), cells = ROLES.map(role => roleAreas(role.id));
  return <Panel title="What each role can do">
    <div className="rl-scroll" tabIndex={0} role="group" aria-label="What each role can do"><table>
      <thead><tr><th scope="col"><span className="as-hidden">Area</span></th>{ROLES.map(role => <th scope="col" key={role.id} className={role.id === myRole ? 'is-mine' : ''}>{role.name}{role.id === myRole && <small>You</small>}</th>)}</tr></thead>
      <tbody>{areas.map((area, row) => <tr key={area}><th scope="row">{area}</th>{ROLES.map((role, column) => {
        const { can } = cells[column][row], [label, Icon] = MARKS[can];
        return <td key={role.id} className={`${role.id === myRole ? 'is-mine' : ''} is-${can || 'none'}`}>{Icon ? <Icon size={17} aria-hidden="true" /> : <i aria-hidden="true" />}<span className="as-hidden">{label}</span></td>;
      })}</tr>)}</tbody>
    </table></div>
    <p className="rl-key"><span><Check size={15} aria-hidden="true" />Can change</span><span><Eye size={15} aria-hidden="true" />Can view</span></p>
    <p className="as-quiet-line pad">Everyone here can open the admin site. The database checks the role on every save.</p>
  </Panel>;
}

function HealthAlerts({ admin }) {
  const { admin_id, alertRecipients, alertRecipientsState, allUsers, flags, isReadOnlyAdmin, setAlertRecipientsState, setFlags } = admin;
  const [error, setError] = useState('');
  const save = async list => {
    const before = alertRecipients;
    setError(''); setAlertRecipientsState(list);
    const { data, error: failure } = await supabase.rpc('admin_set_alert_recipients', { p_user_ids: list });
    if (failure) { setAlertRecipientsState(before); setError(`Not saved. ${failure.message}`); } else if (Array.isArray(data)) setAlertRecipientsState(data);
  };
  const limits = flags.alertThresholds || {}, limit = key => event => setFlags({ ...flags, alertThresholds: { ...limits, [key]: Number(event.target.value) || { staleCronMin: 20, staleSwPct: 25 }[key] } });
  return <Panel title="Health alerts" className="as-gap"><fieldset disabled={isReadOnlyAdmin} className="ms-form">
    <p className="as-quiet-line">A check every 15 minutes looks for stopped jobs and a timetable sheet that no longer loads. Only admins are told.</p>
    <label className="as-tick"><input type="checkbox" disabled={alertRecipientsState !== 'ready'} checked={alertRecipients.includes(admin_id)} onChange={event => save(event.target.checked ? [...new Set([...alertRecipients, admin_id])] : alertRecipients.filter(id => id !== admin_id))} /><span>Send these alerts to me</span></label>
    {alertRecipientsState !== 'ready' ? <p className={alertRecipientsState === 'failed' ? 'as-error' : 'as-quiet-line'}>{alertRecipientsState === 'failed' ? "The list of people couldn't be loaded, so it can't be changed. Reload the page to try again." : 'Loading who gets them.'}</p> : alertRecipients.length ? <div className="ms-saved" role="group" aria-label="Who gets alerts"><span>Sent to</span>{alertRecipients.map(id => {
      const name = id === admin_id ? 'You' : allUsers.find(user => user.user_id === id)?.name || id.slice(0, 10);
      return <span className="ms-pill" key={id}><b>{name}</b><button type="button" aria-label={`Stop alerts for ${name}`} onClick={() => save(alertRecipients.filter(item => item !== id))}><X size={14} aria-hidden="true" /></button></span>;
    })}</div> : <p className="as-quiet-line">Nobody is chosen, so every admin with a role gets them.</p>}
    {error && <p className="as-error" role="alert">{error}</p>}
    <details className="ms-more"><summary>When to alert</summary><div className="as-two">
      <label className="as-field">Job is late by, minutes<input type="number" min={5} max={240} value={limits.staleCronMin ?? 20} onChange={limit('staleCronMin')} /></label>
      <label className="as-field">Phones on an old version, %<input type="number" min={1} max={100} value={limits.staleSwPct ?? 25} onChange={limit('staleSwPct')} /></label>
    </div><p className="as-quiet-line">These two limits need publishing. Who gets alerts saves at once.</p></details>
  </fieldset></Panel>;
}

function SignIns({ admin, site }) {
  const { allUsers, loginAuditLog } = admin;
  const [shown, setShown] = useState(5);
  return <Panel title="Recent admin sign-ins" action={<PageLink to="reports/activity">Full log</PageLink>}>
    {loginAuditLog.length ? <><ul className="as-lines">{loginAuditLog.slice(0, shown).map((entry, index) => {
      const id = entry.admin_id || entry.user_id, agent = entry.details?.userAgent || entry.metadata?.userAgent;
      return <li key={entry.id || index}><span className="as-grow"><strong>{allUsers.find(user => user.user_id === id)?.name || id || 'Admin'}</strong>{agent && <small title={agent}>{deviceName(agent)}</small>}</span><span className="as-when" title={timeOf(entry.created_at)}>{site.now - Date.parse(entry.created_at) < 86400_000 ? ago(site.now - Date.parse(entry.created_at)) : timeOf(entry.created_at)}</span></li>;
    })}</ul>{loginAuditLog.length > shown && <div className="as-more-rows"><span>{loginAuditLog.length - shown} more</span><button type="button" className="as-btn" onClick={() => setShown(loginAuditLog.length)}>Show all</button></div>}</> : <Empty>No sign-ins recorded yet.</Empty>}
  </Panel>;
}
