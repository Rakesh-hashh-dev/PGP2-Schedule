// What students get in their app: features, notes and links, menu, themes and the panels
// that publish on their own (mess menu, BidFlow, companion, media).
import { useState } from 'react';
import { ArrowDown, ArrowUp, Eye, Pencil, RefreshCw, Search, Trash2, X } from 'lucide-react';
import {
  AdminBidFlowControls, AdminDashboardDefaults, AdminDiwaliControls, AdminMediaManager, AdminMessControls, AdminNavigationControls, AdminWinterControls,
} from '../components/admin/adminParts.jsx';
import { CompanionCard } from '../components/admin/AppCards.jsx';
import { WhatsNewModal, WhatsNewPill } from '../components/WhatsNew.jsx';
import { hasAdminCapability } from '../lib/adminCapabilities.js';
import { putBack } from '../lib/adminLists.js';
import { REGISTRO_ATTENDANCE_URL, REGISTRO_FEEDBACK_URL } from '../lib/registroSync.js';
import { safeUrl } from '../lib/safeUrl.js';
import { clampPercent, experimentKey, linkProblem, moveItem, setSwitch, switchGroups, WRAPPED_FROM, wrappedState } from './appSettings.js';
import { bannerState } from './messages.js';
import { shortDate } from './home.js';
import { Empty, Panel, Tag } from './ui.jsx';
import './app.css';

/* Features */

export function FeaturesPage({ admin, site }) {
  return <><Switches admin={admin} /><div className="ap-two"><Release admin={admin} site={site} /><Experiments admin={admin} /></div></>;
}

function Switches({ admin }) {
  const { flagSearch, flags, isReadOnlyAdmin, originalFlags, setFlagSearch, setFlags } = admin;
  const live = originalFlags || {}, groups = switchGroups(flags, live);
  const all = groups.flatMap(group => group.items), changed = all.filter(item => item.on !== item.was).length;
  const find = flagSearch.trim().toLowerCase();
  const shown = groups.map(group => ({ ...group, items: find ? group.items.filter(item => `${item.label} ${item.id} ${item.hint || ''}`.toLowerCase().includes(find)) : group.items })).filter(group => group.items.length);
  return <Panel title="Features" className="as-gap" action={<span className="as-when">{all.filter(item => item.on).length} of {all.length} on{changed ? `, ${changed} changed` : ''}</span>}>
    <div className="as-toolbar"><label className="as-find"><Search size={15} aria-hidden="true" /><input type="search" aria-label="Search features" placeholder="Search features" value={flagSearch} onChange={event => setFlagSearch(event.target.value)} />{flagSearch && <button type="button" className="as-icon" aria-label="Clear search" onClick={() => setFlagSearch('')}><X size={15} aria-hidden="true" /></button>}</label></div>
    {shown.length ? <fieldset disabled={isReadOnlyAdmin} className="ap-groups">{shown.map(group => (
      <section key={group.id}><h3>{group.title}</h3><p>{group.note}</p>
        {group.items.map(item => <label className="ap-switch" key={item.id}>
          <span><strong>{item.label}</strong>{item.hint && <small>{item.hint}</small>}{item.label !== item.id && <code>{item.id}</code>}{item.on !== item.was && <Tag tone="warn">Not published</Tag>}</span>
          <Toggle checked={item.on} onChange={on => setFlags(setSwitch(flags, live, item, on))} />
        </label>)}
      </section>
    ))}</fieldset> : <div className="as-none"><p>No feature matches.</p><button type="button" className="as-btn" onClick={() => setFlagSearch('')}>Clear search</button></div>}
  </Panel>;
}

const Toggle = ({ checked, onChange, ...rest }) => <span className="ap-toggle"><input type="checkbox" role="switch" checked={checked} onChange={event => onChange(event.target.checked)} {...rest} /><i aria-hidden="true" /></span>;

function Release({ admin, site }) {
  const { flags, isReadOnlyAdmin, setFlags } = admin;
  const date = flags.wrappedReleaseDate || '', wrapped = wrappedState(site.today);
  const setAddress = key => address => { const next = { ...flags }; if (address) next[key] = address; else delete next[key]; setFlags(next); };
  const resetAddresses = () => { const next = { ...flags }; delete next.registroAttendanceUrl; delete next.registroFeedbackUrl; setFlags(next); };
  return <Panel title="Release and look"><fieldset disabled={isReadOnlyAdmin} className="ms-form">
    <div className="ap-row"><strong>TermFlow Wrapped</strong><Tag tone={wrapped === 'live' ? 'good' : 'violet'}>{`${wrapped === 'live' ? 'Out since' : 'Opens'} ${shortDate(WRAPPED_FROM)}`}</Tag></div>
    <div className="ms-inline"><label className="as-field">Release day<input type="date" min={WRAPPED_FROM} value={date} onChange={event => setFlags({ ...flags, wrappedReleaseDate: event.target.value || null })} /></label>
      {(!date || date > site.today) && <button type="button" className="as-btn" onClick={() => setFlags({ ...flags, wrappedReleaseDate: site.today > WRAPPED_FROM ? site.today : WRAPPED_FROM })}>Release today</button>}
      {date && <button type="button" className="as-btn" onClick={() => setFlags({ ...flags, wrappedReleaseDate: null })}>Unschedule</button>}</div>
    <p className="as-quiet-line">The app opened it for everyone in the last week of Term V, so changing the release day no longer hides or delays it.</p>
    <label className="as-field ap-line">Picture behind the greeting<select value={flags.heroBackdrop || 'swap'} onChange={event => setFlags({ ...flags, heroBackdrop: event.target.value })}>
      <option value="swap">Changes every other day</option><option value="v2">Always the first picture</option><option value="v3">Always the second picture</option><option value="none">No picture</option>
    </select></label>
    <div className="ap-row ap-line"><strong>Registro addresses</strong>{(flags.registroAttendanceUrl || flags.registroFeedbackUrl) && <button type="button" className="as-link" onClick={resetAddresses}>Use the usual ones</button>}</div>
    <Address label="Attendance page" value={flags.registroAttendanceUrl} usual={REGISTRO_ATTENDANCE_URL} onChange={setAddress('registroAttendanceUrl')} />
    <Address label="Course feedback page" value={flags.registroFeedbackUrl} usual={REGISTRO_FEEDBACK_URL} onChange={setAddress('registroFeedbackUrl')} />
    <p className="as-quiet-line">Leave these empty to use the usual pages.</p>
  </fieldset></Panel>;
}

// An unusable address stays in the box only. In the settings it would replace the usual page.
function Address({ label, value = '', usual, onChange }) {
  const [typed, setTyped] = useState(null);
  const type = event => { const text = event.target.value, ok = !text.trim() || /^https?:\/\/[^\s/]/i.test(text.trim()); setTyped(ok ? null : text); if (ok) onChange(text.trim()); };
  return <div><label className="as-field">{label}<input type="url" value={typed ?? value} placeholder={usual} onChange={type} aria-invalid={typed !== null} /></label>
    {typed !== null && <p className="as-error">Start it with https://. Until then students get {value ? 'the last working address' : 'the usual page'}.</p>}</div>;
}

function Experiments({ admin }) {
  const { abTestName, abTestRollout, flags, isReadOnlyAdmin, removeWithUndo, setAbTestName, setAbTestRollout, setFlags } = admin;
  const tests = flags.abTests || {}, entries = Object.entries(tests), key = experimentKey(abTestName);
  const put = next => setFlags({ ...flags, abTests: next });
  const add = event => { event.preventDefault(); if (!key || tests[key]) return; put({ ...tests, [key]: { name: abTestName.trim(), rollout: abTestRollout, active: true } }); setAbTestName(''); setAbTestRollout(50); };
  const remove = id => { const next = { ...tests }; delete next[id]; put(next); removeWithUndo('Experiment removed', () => setFlags(current => ({ ...current, abTests: { ...current.abTests, [id]: tests[id] } }))); };
  return <Panel title="Experiments"><fieldset disabled={isReadOnlyAdmin} className="ap-plain">
    <p className="as-quiet-line pad">Turn something on for a share of students. It only does something if the app checks for that name.</p>
    <form className="ms-inline ap-pad" onSubmit={add}>
      <label className="as-field">Name<input value={abTestName} onChange={event => setAbTestName(event.target.value)} placeholder="new_home" /></label>
      <label className="as-field ap-number">Students, %<input type="number" min={0} max={100} value={abTestRollout} onChange={event => setAbTestRollout(clampPercent(event.target.value))} /></label>
      <button type="submit" className="as-btn" disabled={!key || !!tests[key]}>Add</button>
    </form>
    {tests[key] && <p className="as-error ap-pad">There is already an experiment with that name.</p>}
    {entries.length ? <ul className="as-lines">{entries.map(([id, test]) => {
      const share = clampPercent(test.rollout), set = value => put({ ...tests, [id]: { ...test, rollout: clampPercent(value) } });
      return <li key={id} className="ap-test"><span className="as-grow"><strong>{test.name || id}</strong>{test.name !== id && <small>{id}</small>}</span>
        <input type="range" min={0} max={100} step={5} value={share} onChange={event => set(event.target.value)} aria-label={`Share of students for ${test.name || id}`} />
        <label className="as-field ap-number"><input type="number" min={0} max={100} value={share} onChange={event => set(event.target.value)} aria-label={`Percent of students for ${test.name || id}`} /></label>
        <button type="button" className="as-icon" aria-label={`Remove ${test.name || id}`} onClick={() => remove(id)}><Trash2 size={16} aria-hidden="true" /></button></li>;
    })}</ul> : <Empty>No experiments.</Empty>}
  </fieldset></Panel>;
}

/* Content */

export function ContentPage({ admin, site }) {
  return <div className="ap-two"><div><Notes admin={admin} site={site} /></div><div><Links admin={admin} site={site} /><UpdateMessage admin={admin} /></div></div>;
}

const MAX_NOTES = 10;
function Notes({ admin, site }) {
  const { flags, isReadOnlyAdmin, removeWithUndo, setFlags, setWnDesc, setWnEditingId, setWnEmoji, setWnPreviewOpen, setWnTitle, wnDesc, wnEditingId, wnEmoji, wnPreviewOpen, wnTitle } = admin;
  const notes = flags.whatsNew || [];
  const fill = note => { setWnEmoji(note?.emoji || ''); setWnTitle(note?.title || ''); setWnDesc(note?.desc || ''); setWnEditingId(note?.id || null); };
  const text = { emoji: wnEmoji.trim(), title: wnTitle.trim(), desc: wnDesc.trim() }, draft = { ...text, id: 'preview', date: site.today };
  const save = event => {
    event.preventDefault();
    if (!text.title) return;
    setFlags({ ...flags, whatsNew: wnEditingId && notes.some(note => note.id === wnEditingId) ? notes.map(note => (note.id === wnEditingId ? { ...note, ...text } : note)) : [{ ...text, id: Date.now().toString(), date: site.today }, ...notes].slice(0, MAX_NOTES) });
    fill(null);
  };
  const remove = note => { setFlags({ ...flags, whatsNew: notes.filter(item => item.id !== note.id) }); removeWithUndo('Note removed', () => setFlags(current => ({ ...current, whatsNew: putBack(current.whatsNew, notes, [note]) }))); if (wnEditingId === note.id) fill(null); };
  return <Panel title="What's new" action={<span className="as-when">{notes.length} of {MAX_NOTES}</span>}>
    <form onSubmit={save}><fieldset disabled={isReadOnlyAdmin} className="ms-form">
      <div className="ap-emoji"><label className="as-field">Emoji<input value={wnEmoji} maxLength={4} onChange={event => setWnEmoji(event.target.value)} placeholder="🔔" /></label>
        <label className="as-field">Title<input value={wnTitle} maxLength={60} onChange={event => setWnTitle(event.target.value)} placeholder="Class reminders are here" /></label></div>
      <label className="as-field">Description<textarea rows={3} maxLength={200} value={wnDesc} onChange={event => setWnDesc(event.target.value)} /></label>
      {text.title && <div className="ap-preview"><span>Students see this. Press it to open the full note.</span><WhatsNewPill item={draft} count={1} onOpen={() => setWnPreviewOpen(true)} /></div>}
      {!wnEditingId && notes.length >= MAX_NOTES && <p className="as-quiet-line">There are already {MAX_NOTES}. Adding one removes the oldest.</p>}
      <div className="as-actions"><button type="submit" className="as-btn primary" disabled={!text.title}>{wnEditingId ? 'Save note' : 'Add note'}</button>{wnEditingId && <button type="button" className="as-btn" onClick={() => fill(null)}>Cancel</button>}</div>
    </fieldset></form>
    {notes.length ? <ul className="as-lines">{notes.map(note => <li key={note.id} className={note.id === wnEditingId ? 'ap-on' : ''}>
      <span className="ap-glyph" aria-hidden="true">{note.emoji || '✨'}</span><span className="as-grow"><strong>{note.title}</strong><small>{note.desc}</small></span><span className="as-when">{note.date && shortDate(note.date)}</span>
      {!isReadOnlyAdmin && <span className="ap-tools"><button type="button" className="as-icon" aria-label={`Edit ${note.title}`} onClick={() => fill(note)}><Pencil size={16} aria-hidden="true" /></button><button type="button" className="as-icon" aria-label={`Delete ${note.title}`} onClick={() => remove(note)}><Trash2 size={16} aria-hidden="true" /></button></span>}
    </li>)}</ul> : <Empty>No notes yet.</Empty>}
    {wnPreviewOpen && <WhatsNewModal items={[draft]} onClose={() => setWnPreviewOpen(false)} />}
  </Panel>;
}

const LINK_STATES = { live: ['good', 'Live'], upcoming: ['violet', 'Upcoming'], ended: ['', 'Ended'], none: ['warn', 'Never shown'] };
function Links({ admin, site }) {
  const { flags, isReadOnlyAdmin, qlEnd, qlStart, qlTitle, qlUrl, removeWithUndo, setFlags, setQlEnd, setQlStart, setQlTitle, setQlUrl } = admin;
  const [error, setError] = useState('');
  const links = flags.quickLinks || [], put = next => setFlags({ ...flags, quickLinks: next });
  const typed = setter => event => { setError(''); setter(event.target.value); };
  const add = event => {
    event.preventDefault();
    const url = safeUrl(qlUrl), problem = linkProblem({ title: qlTitle, url: qlUrl, start: qlStart, end: qlEnd }, /^(https?:\/\/|mailto:)/i.test(qlUrl.trim()) && url);
    if (problem) return setError(problem);
    put([...links, { id: Date.now().toString(), title: qlTitle.trim(), url, start: qlStart, end: qlEnd }]);
    for (const clear of [setQlTitle, setQlUrl, setQlStart, setQlEnd]) clear('');
    return undefined;
  };
  return <Panel title="Quick links" className="as-gap">
    <form onSubmit={add} noValidate><fieldset disabled={isReadOnlyAdmin} className="ms-form">
      <div className="as-two"><label className="as-field">Title<input value={qlTitle} maxLength={80} onChange={typed(setQlTitle)} placeholder="Exam portal" /></label><label className="as-field">Address<input type="url" value={qlUrl} onChange={typed(setQlUrl)} placeholder="https://" /></label></div>
      <div className="as-two"><label className="as-field">First day<input type="date" value={qlStart} onChange={typed(setQlStart)} /></label><label className="as-field">Last day<input type="date" min={qlStart || undefined} value={qlEnd} onChange={typed(setQlEnd)} /></label></div>
      {error && <p className="as-error" role="alert">{error}</p>}
      <div className="as-actions"><button type="submit" className="as-btn primary">Add link</button></div>
    </fieldset></form>
    {links.length ? <ul className="as-lines">{links.map((link, index) => {
      const [tone, label] = LINK_STATES[link.start && link.end ? bannerState(link, site.today) : 'none'], name = link.title || link.url;
      return <li key={link.id || index}><span className="as-grow"><strong>{name}</strong><small className="ap-cut">{link.url}</small><small>{link.start && link.end ? `${shortDate(link.start)} to ${shortDate(link.end)}` : 'No dates'}</small></span><Tag tone={tone}>{label}</Tag>
        {!isReadOnlyAdmin && <span className="ap-tools">
          <button type="button" className="as-icon" disabled={!index} aria-label={`Move ${name} up`} onClick={() => put(moveItem(links, index, -1))}><ArrowUp size={16} aria-hidden="true" /></button>
          <button type="button" className="as-icon" disabled={index === links.length - 1} aria-label={`Move ${name} down`} onClick={() => put(moveItem(links, index, 1))}><ArrowDown size={16} aria-hidden="true" /></button>
          <button type="button" className="as-icon" aria-label={`Remove ${name}`} onClick={() => { put(links.filter(item => item !== link)); removeWithUndo('Quick link removed', () => setFlags(current => ({ ...current, quickLinks: putBack(current.quickLinks, links, [link]) }))); }}><Trash2 size={16} aria-hidden="true" /></button>
        </span>}</li>;
    })}</ul> : <Empty>No quick links.</Empty>}
  </Panel>;
}

function UpdateMessage({ admin }) {
  const { isReadOnlyAdmin, setUpdatePromptDesc, setUpdatePromptHighlights, setUpdatePromptTitle, updatePromptDesc, updatePromptHighlights, updatePromptTitle } = admin;
  const [toast, setToast] = useState(false);
  // The words the student app falls back to.
  const title = updatePromptTitle.trim() || 'Update ready', desc = updatePromptDesc.trim() || 'A new version is available.';
  return <Panel title="New version message" action={<button type="button" className="as-btn" onClick={() => setToast(true)}><Eye size={15} aria-hidden="true" />Show it</button>}>
    <fieldset disabled={isReadOnlyAdmin} className="ms-form">
      <label className="as-field">Title<input value={updatePromptTitle} onChange={event => setUpdatePromptTitle(event.target.value)} placeholder="Update ready" /></label>
      <label className="as-field">Description<textarea rows={2} value={updatePromptDesc} onChange={event => setUpdatePromptDesc(event.target.value)} placeholder="A new version is available." /></label>
      <label className="as-field">Highlights, one per line<textarea rows={3} value={updatePromptHighlights} onChange={event => setUpdatePromptHighlights(event.target.value)} /></label>
      <p className="as-quiet-line">Students see the title and description when a new version is ready. The app doesn&apos;t show the highlights yet.</p>
    </fieldset>
    {toast && <div className="sw-update-toast" role="status">
      <div className="sw-update-toast-icon"><RefreshCw size={16} color="#fff" strokeWidth={2.5} aria-hidden="true" /></div>
      <div className="sw-update-toast-text"><span className="sw-update-toast-title">{title}<span className="sw-update-toast-tag">NEW</span></span><span className="sw-update-toast-desc">{desc}</span></div>
      <button type="button" className="sw-update-toast-refresh" onClick={() => setToast(false)}><RefreshCw size={13} aria-hidden="true" /><span>Refresh</span></button>
      <button type="button" className="sw-update-toast-dismiss" aria-label="Close the example" onClick={() => setToast(false)}><X size={15} aria-hidden="true" /></button>
    </div>}
  </Panel>;
}

/* Panels shared with the current admin. They keep their own saving. */

const LAYOUTS = [['menu', 'Menu'], ['home', 'Home screen'], ['winter', 'Winter theme'], ['diwali', 'Diwali']];
export function LayoutPage({ admin }) {
  const { flags, isReadOnlyAdmin, myRole, setFlags } = admin;
  const [show, setShow] = useState('menu');
  const readOnly = !hasAdminCapability(myRole, 'system.publish');
  // All stay open behind the choice, so unsaved edits in one aren't lost by looking at another.
  const panels = {
    menu: <AdminNavigationControls readOnly={readOnly} />, home: <AdminDashboardDefaults readOnly={readOnly} />,
    winter: <AdminWinterControls flags={flags} onChange={setFlags} disabled={isReadOnlyAdmin} />, diwali: <AdminDiwaliControls flags={flags} onChange={setFlags} disabled={isReadOnlyAdmin} />,
  };
  return <>
    <div className="ms-kinds"><div className="as-seg" role="group" aria-label="What to change">{LAYOUTS.map(([id, label]) => <button type="button" key={id} aria-pressed={show === id} onClick={() => setShow(id)}>{label}</button>)}</div></div>
    {LAYOUTS.map(([id]) => <div className="ap-shared" key={id} hidden={show !== id}>{panels[id]}</div>)}
  </>;
}
export function MessPage({ admin }) {
  return <div className="ap-shared"><AdminMessControls initialDate={admin.menuTargetDate} readOnly={!hasAdminCapability(admin.myRole, 'system.publish')} /></div>;
}
export function BidFlowPage({ admin }) {
  return <div className="ap-shared"><AdminBidFlowControls role={admin.myRole} onReloadAccess={admin.refreshAdminRoles} /></div>;
}
export function CompanionPage({ admin }) {
  return <div className="ap-shared"><CompanionCard admin={admin} /></div>;
}
export function MediaPage({ admin }) {
  return <div className="ap-shared">{admin.myRole && <AdminMediaManager role={admin.myRole} />}</div>;
}
