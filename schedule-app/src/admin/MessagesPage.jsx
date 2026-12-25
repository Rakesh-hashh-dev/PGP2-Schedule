// Write a message to students: a banner in the app, a push to their devices, or a
// short live message for whoever has the app open.
import { useEffect, useState } from 'react';
import { BellRing, Copy, Megaphone, Moon, Pencil, Search, Send, Sparkles, Sun, Trash2, TriangleAlert, X } from 'lucide-react';
import { BANNER_ICON_CHOICES } from '../components/admin/adminShared.js';
import PushPreview from '../components/PushPreview.jsx';
import SocialFlashToast from '../components/SocialFlashToast.jsx';
import { hasAdminCapability } from '../lib/adminCapabilities.js';
import { putBack } from '../lib/adminLists.js';
import { pushImage } from '../../supabase/functions/_shared/pushPresentation.ts';
import { audienceName, BANNER_LOOKS, bannerProblem, bannerState, datePresets, LINK_HELP, linkOk, pushProblem, queuedPush } from './messages.js';
import { clock, shortDate } from './home.js';
import { hrefFor } from './routes.js';
import { Dialog, Empty, Menu, Panel, Tag } from './ui.jsx';
import './messages.css';

const KINDS = [
  ['announcements', 'Banner', Megaphone, 'A notice inside the app, on the days you choose.'],
  ['push', 'Push', BellRing, 'An alert on the devices that turned notifications on. It also goes in the app\'s announcements.'],
  ['social', 'Live message', Sparkles, 'A short message for students who have the app open right now.'],
];
const LOOK_TONES = { info: 'violet', warning: 'warn', urgent: 'bad', celebration: 'good', exam: 'blue' };
const students = count => `${count} student${count === 1 ? '' : 's'}`;

export default function MessagesPage({ admin, site }) {
  const { openBcast, selectBroadcastChannel } = admin;
  const [kind, , , note] = KINDS.find(([id]) => openBcast[id]) || KINDS[0];
  return <>
    <div className="ms-kinds">
      <div className="as-seg" role="group" aria-label="Kind of message">{KINDS.map(([id, label, Icon]) => (
        <button type="button" key={id} aria-pressed={kind === id} onClick={() => selectBroadcastChannel(id)}><Icon size={15} aria-hidden="true" />{label}</button>
      ))}</div>
      <p>{note}</p>
    </div>
    {kind === 'announcements' ? <Banners admin={admin} site={site} /> : kind === 'push' ? <Push admin={admin} site={site} /> : <LiveMessage admin={admin} />}
  </>;
}

function CourseOptions({ legend }) {
  return <optgroup label="One course">{Object.entries(legend).map(([code, course]) => <option key={code} value={`subject_${code}`}>{code}, {course.name}</option>)}</optgroup>;
}

/* Banner */

function BannerFields({ value, onChange, site }) {
  const set = key => event => onChange({ [key]: event.target.value });
  return <>
    <label className="as-field">Message<textarea rows={3} value={value.message} onChange={set('message')} placeholder="Exam registration closes tomorrow at 5 pm" /></label>
    <div className="ms-icons" role="group" aria-label="Add an icon to the message">{BANNER_ICON_CHOICES.map(({ emoji, Icon, label }) => (
      <button type="button" className="as-icon framed" key={emoji} aria-label={`Add ${label.toLowerCase()} icon`} title={label} onClick={() => onChange({ message: `${emoji} ${value.message}` })}><Icon size={17} aria-hidden="true" /></button>
    ))}</div>
    <div className="as-two">
      <label className="as-field">First day<input type="date" value={value.start} onChange={set('start')} /></label>
      <label className="as-field">Last day<input type="date" min={value.start || undefined} value={value.end} onChange={set('end')} /></label>
    </div>
    <div className="ms-chips" role="group" aria-label="Quick dates">{datePresets(site.today, site.term.end).map(({ label, start, end }) => (
      <button type="button" key={label} aria-pressed={value.start === start && value.end === end} onClick={() => onChange({ start, end })}>{label}</button>
    ))}</div>
    <div className="as-two">
      <label className="as-field">Who sees it<select value={value.target} onChange={set('target')}>
        <option value="global">Everyone</option><option value="section_A">Section A</option><option value="section_B">Section B</option><option value="has_friends">Students with friends added</option>
        <CourseOptions legend={site.legend} />
      </select></label>
      <label className="as-field">Colour<select value={value.severity} onChange={set('severity')}>{BANNER_LOOKS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
    </div>
  </>;
}

function BannerPreview({ message, severity, theme }) {
  return <div className={`ms-stage is-${theme}`}>
    <div className={`announcement-banner ${severity || 'warning'}`}><Megaphone size={18} aria-hidden="true" /><span>{message || 'Your message shows here.'}</span><X size={16} aria-hidden="true" /></div>
  </div>;
}

const FILTERS = [['all', 'All'], ['live', 'Live'], ['upcoming', 'Upcoming'], ['ended', 'Ended']];
const STATE_TAGS = { live: ['good', 'Live'], upcoming: ['violet', 'Upcoming'], ended: ['', 'Ended'] };
const OLD_FILTERS = { active: 'live', expired: 'ended' };

function Banners({ admin, site }) {
  const {
    annFilter, annSearch, announcement, announcementEnd, announcementOverlaps, announcementSeverity, announcementStart, announcementTarget,
    applyAnnouncementTemplate, audienceCount, flags, isReadOnlyAdmin, myRole, originalFlags, previewTheme, removeAnnouncementTemplate, removeWithUndo,
    saveAnnouncementTemplate, setAnnFilter, setAnnSearch, setAnnouncement, setAnnouncementEnd, setAnnouncementSeverity, setAnnouncementStart,
    setAnnouncementTarget, setFlags, setPreviewTheme, setTplLabel, tplLabel,
  } = admin;
  const [error, setError] = useState(''), [editing, setEditing] = useState(null);
  const { today } = site;
  const value = { message: announcement, start: announcementStart, end: announcementEnd, target: announcementTarget, severity: announcementSeverity };
  const setters = { message: setAnnouncement, start: setAnnouncementStart, end: setAnnouncementEnd, target: setAnnouncementTarget, severity: setAnnouncementSeverity };
  const change = patch => { setError(''); for (const [key, next] of Object.entries(patch)) setters[key](next); };
  const reach = audienceCount(announcementTarget);
  const templates = flags.announcementTemplates || [], canKeep = hasAdminCapability(myRole, 'system.publish');

  const banners = flags.scheduledAnnouncements || [], published = new Set((originalFlags?.scheduledAnnouncements || []).map(item => item.id));
  const states = new Map(banners.map(item => [item, bannerState(item, today)]));
  const count = id => (id === 'all' ? banners.length : banners.filter(item => states.get(item) === id).length);
  const show = OLD_FILTERS[annFilter] || annFilter, find = annSearch.trim().toLowerCase();
  const rows = banners.filter(item => (show === 'all' || states.get(item) === show) && (!find || `${item.message} ${item.target} ${audienceName(item.target)}`.toLowerCase().includes(find)));

  const put = (next, undoLabel) => {
    setFlags({ ...flags, scheduledAnnouncements: next });
    if (undoLabel) removeWithUndo(undoLabel, () => setFlags(current => ({ ...current, scheduledAnnouncements: putBack(current.scheduledAnnouncements, banners, banners.filter(item => !next.includes(item))) })));
  };
  const add = event => {
    event.preventDefault();
    const problem = bannerProblem(value);
    if (problem) return setError(problem);
    put([...banners, { ...value, id: Date.now().toString(), message: value.message.trim() }]);
    return change({ message: '', start: '', end: '', severity: 'info' });
  };

  return <>
    <div className="ms-write">
      <section className="as-panel" aria-label="New banner"><form onSubmit={add} noValidate><fieldset disabled={isReadOnlyAdmin} className="ms-form">
        {templates.length > 0 && <Saved label="Templates" items={templates} name={item => item.label} canDelete={canKeep} onUse={applyAnnouncementTemplate} onDelete={item => removeAnnouncementTemplate(item.id)} />}
        <BannerFields value={value} onChange={change} site={site} />
        {error && <p className="as-error" role="alert">{error}</p>}
        <div className="as-actions"><button type="submit" className="as-btn primary">Add banner</button></div>
        <p className="as-quiet-line">Students see it after you review and publish.</p>
        {canKeep && <details className="ms-more"><summary>Save as a template</summary>
          <div className="ms-inline"><label className="as-field">Template name<input value={tplLabel} onChange={event => setTplLabel(event.target.value)} placeholder="Exam" /></label>
            <button type="button" className="as-btn" disabled={!announcement.trim() || !tplLabel.trim()} onClick={saveAnnouncementTemplate}>Save template</button></div>
        </details>}
      </fieldset></form></section>
      <aside className="ms-side">
        <Panel title="How it looks" action={<button type="button" className="as-btn" onClick={() => setPreviewTheme(previewTheme === 'dark' ? 'light' : 'dark')}>{previewTheme === 'dark' ? <Moon size={15} aria-hidden="true" /> : <Sun size={15} aria-hidden="true" />}{previewTheme === 'dark' ? 'Dark' : 'Light'}</button>}>
          <BannerPreview message={announcement} severity={announcementSeverity} theme={previewTheme === 'dark' ? 'dark' : 'light'} />
          <p className="as-quiet-line pad">{reach === null ? 'Who sees it depends on each student.' : `About ${students(reach)} will see it.`} They can close it.</p>
        </Panel>
      </aside>
    </div>

    <Panel title="Banners" className="ms-list" action={count('ended') > 0 && !isReadOnlyAdmin && <button type="button" className="as-link" onClick={() => put(banners.filter(item => states.get(item) !== 'ended'), 'Ended banners removed')}>Remove {count('ended')} ended</button>}>
      {announcementOverlaps.length > 0 && <div className="as-warn ms-warn"><TriangleAlert size={16} aria-hidden="true" /><div>{announcementOverlaps.slice(0, 3).map(({ a, b }) => <div key={`${a.id}-${b.id}`}>“{(a.message || '').slice(0, 40)}” and “{(b.message || '').slice(0, 40)}” show to some of the same students on the same days.</div>)}{announcementOverlaps.length > 3 && <div>And {announcementOverlaps.length - 3} more like this.</div>}</div></div>}
      {banners.length > 0 && <div className="as-toolbar">
        <div className="as-seg" role="group" aria-label="Show">{FILTERS.map(([id, label]) => <button type="button" key={id} aria-pressed={show === id} onClick={() => setAnnFilter(id)}>{label} <i>{count(id)}</i></button>)}</div>
        <label className="as-find"><Search size={15} aria-hidden="true" /><input type="search" aria-label="Search banners" placeholder="Search banners" value={annSearch} onChange={event => setAnnSearch(event.target.value)} /></label>
      </div>}
      {rows.length ? <ul className="as-lines">{rows.map(item => {
        const [tone, label] = STATE_TAGS[states.get(item)];
        const look = BANNER_LOOKS.find(([id]) => id === (item.severity || 'warning'))?.[1] || item.severity;
        return <li key={item.id}>
          <span className="as-grow"><strong>{item.message}</strong><small>{audienceName(item.target)}, {item.start === item.end ? shortDate(item.start) : `${shortDate(item.start)} to ${shortDate(item.end)}`}</small></span>
          <span className="as-tags"><Tag tone={tone}>{label}</Tag><Tag tone={LOOK_TONES[item.severity || 'warning']}>{look?.split(',')[0]}</Tag>{!published.has(item.id) && <Tag>Not published</Tag>}</span>
          {!isReadOnlyAdmin && <Menu label={`Actions for ${item.message}`} className="as-icon" icon={<span aria-hidden="true">⋯</span>} items={[
            { label: 'Edit', icon: <Pencil aria-hidden="true" />, onSelect: () => setEditing(item) },
            { label: 'Duplicate', icon: <Copy aria-hidden="true" />, onSelect: () => put([...banners, { ...item, id: Date.now().toString(), message: `(Copy) ${item.message}` }]) },
            { label: 'Delete', icon: <Trash2 aria-hidden="true" />, danger: true, onSelect: () => put(banners.filter(other => other !== item), 'Banner removed') },
          ]} />}
        </li>;
      })}</ul> : <Empty>{banners.length ? 'No banners match.' : 'No banners yet.'}</Empty>}
    </Panel>
    {editing && <EditBanner banner={editing} site={site} theme={previewTheme} onClose={() => setEditing(null)} onSave={next => { put(banners.map(item => (item.id === next.id ? next : item))); setEditing(null); }} />}
  </>;
}

function EditBanner({ banner, site, theme, onClose, onSave }) {
  const [value, setValue] = useState({ message: banner.message || '', start: banner.start || '', end: banner.end || '', target: banner.target || 'global', severity: banner.severity || 'info' });
  const [error, setError] = useState('');
  const save = event => { event.preventDefault(); const problem = bannerProblem(value); if (problem) setError(problem); else onSave({ ...banner, ...value, message: value.message.trim() }); };
  return <Dialog title="Edit banner" onClose={onClose}><form onSubmit={save} noValidate>
    <BannerFields value={value} site={site} onChange={patch => { setError(''); setValue(current => ({ ...current, ...patch })); }} />
    <BannerPreview message={value.message} severity={value.severity} theme={theme === 'dark' ? 'dark' : 'light'} />
    {error && <p className="as-error" role="alert">{error}</p>}
    <div className="as-actions"><button type="submit" className="as-btn primary">Save banner</button><button type="button" className="as-btn" onClick={onClose}>Cancel</button></div>
  </form></Dialog>;
}

function Saved({ label, items, name, onUse, onDelete, canDelete }) {
  return <div className="ms-saved" role="group" aria-label={label}><span>{label}</span>{items.map(item => (
    <span className="ms-pill" key={item.id}><button type="button" onClick={() => onUse(item)}>{name(item)}</button>
      {canDelete && <button type="button" aria-label={`Delete ${name(item)}`} onClick={() => onDelete(item)}><X size={14} aria-hidden="true" /></button>}</span>
  ))}</div>;
}

/* Push */

function Push({ admin, site }) {
  const {
    admin_id, allUsers, audienceFilter, audienceIds, audiencePreview, flags, flashNow, inQuietHours, inactiveDays, isReadOnlyAdmin, myRole, pushBody,
    pushMode, pushPoster, pushResult, pushScheduleDate, pushScheduleTime, pushSending, pushSubscriberIds, pushTarget, pushTitle, pushUrl, quietHours,
    removeWithUndo, sendPushBroadcast, sendPushToAudience, sendTestPushToMe, setAudienceFilter, setFlags, setInactiveDays, setPushBody, setPushMode,
    setPushPoster, setPushResult, setPushScheduleDate, setPushScheduleTime, setPushTarget, setPushTitle, setPushUrl, stagedAudienceChanges,
  } = admin;
  const [error, setError] = useState(''), [naming, setNaming] = useState('');
  const later = pushMode === 'schedule', everyone = pushTarget === 'all';
  // Templates, saved audiences, quiet hours and planned pushes for some students are published with App settings.
  const canKeep = hasAdminCapability(myRole, 'system.publish');
  const templates = flags.pushTemplates || [], saved = flags.savedAudiences || [];
  const picked = pushTarget.startsWith('saved:') ? saved.find(item => item.id === pushTarget.slice(6)) : null;
  const ids = everyone ? allUsers.map(user => user.user_id) : audienceIds(pushTarget) || [];
  const reachable = ids.filter(id => pushSubscriberIds.has(id)).length;
  const chosen = new Set(ids), sample = everyone ? [] : allUsers.filter(user => chosen.has(user.user_id)).slice(0, 5).map(user => user.name || 'No name');
  const image = pushImage(pushPoster), problem = pushProblem({ title: pushTitle, body: pushBody, url: pushUrl, image: pushPoster, imageOk: !!image });
  const blocked = later && !everyone && !canKeep;
  const at = pushScheduleDate && pushScheduleTime ? `${pushScheduleDate}T${pushScheduleTime}` : '';
  const quietNow = quietHours.enabled && inQuietHours(later && at ? Date.parse(`${at}:00+05:30`) : flashNow);
  const typed = setter => event => { setError(''); if (pushResult) setPushResult(''); setter(event.target.value); };

  const submit = event => {
    event.preventDefault();
    setError('');
    if (problem) return setError(problem);
    if (!everyone && !ids.length) return setError('Nobody matches this audience.');
    if (!later) return everyone ? sendPushBroadcast() : sendPushToAudience();
    if (blocked) return setError('Your role can plan a push for everyone only.');
    const planned = queuedPush({ title: pushTitle, body: pushBody, url: pushUrl, image, target: pushTarget, savedTarget: picked?.filter ? 'custom' : picked?.target, ids, at, by: admin_id });
    if (planned.error) return setError(planned.error);
    setFlags(current => ({ ...current, [planned.queue]: [...(current[planned.queue] || []), planned.item] }));
    for (const clear of [setPushTitle, setPushBody, setPushUrl, setPushPoster, setPushScheduleDate, setPushScheduleTime]) clear('');
    return setPushResult('Added to the plan. It will only be sent if you review and publish before then.');
  };
  const test = () => { if (problem) setError(problem); else { setError(''); sendTestPushToMe(); } };
  const keepAudience = () => {
    const audience = { id: Date.now().toString(), label: naming.trim(), target: pushTarget, ...(pushTarget === 'custom' ? { filter: { ...audienceFilter } } : {}) };
    setFlags({ ...flags, savedAudiences: [...saved, audience] });
    setNaming('');
    setPushTarget(`saved:${audience.id}`);
  };
  const drop = (key, list, item, label) => {
    setFlags({ ...flags, [key]: list.filter(other => other !== item) });
    removeWithUndo(label, () => setFlags(current => ({ ...current, [key]: putBack(current[key], list, [item]) })));
  };
  const failed = !/^(Queued|Test queued|Added)/.test(pushResult);

  return <>
    <div className="ms-write">
      <section className="as-panel" aria-label="New push"><form onSubmit={submit} noValidate><fieldset disabled={isReadOnlyAdmin} className="ms-form">
        {templates.length > 0 && <Saved label="Templates" items={templates} name={item => item.title || 'No title'} canDelete={canKeep}
          onUse={item => { setError(''); setPushTitle(item.title || ''); setPushBody(item.body || ''); setPushUrl(item.url || ''); setPushPoster(item.image || ''); }}
          onDelete={item => drop('pushTemplates', templates, item, 'Template removed')} />}
        <label className="as-field">Title<input value={pushTitle} maxLength={80} onChange={typed(setPushTitle)} placeholder="Room change: Finance today" /></label>
        <label className="as-field">Message<textarea rows={3} maxLength={200} value={pushBody} onChange={typed(setPushBody)} placeholder="The 11:30 class moved to C-104." /></label>
        <div className="as-two">
          <label className="as-field">Opens (optional)<input value={pushUrl} onChange={typed(setPushUrl)} placeholder="/?view=today" aria-invalid={!linkOk(pushUrl)} /></label>
          <label className="as-field">Poster image (optional)<input value={pushPoster} onChange={typed(setPushPoster)} placeholder="https://" aria-invalid={!!pushPoster.trim() && !image} /></label>
        </div>

        <label className="as-field">Who gets it<select value={pushTarget} onChange={typed(setPushTarget)}>
          <option value="all">Everyone</option><option value="section_A">Section A</option><option value="section_B">Section B</option>
          <option value="inactive">Not seen for {inactiveDays} days or more</option><option value="custom">Choose by section, course and activity</option>
          {pushTarget.startsWith('saved:') && !picked && <option value={pushTarget}>A deleted audience</option>}
          {saved.length > 0 && <optgroup label="Saved">{saved.map(item => <option key={item.id} value={`saved:${item.id}`}>{item.label}</option>)}</optgroup>}
          <CourseOptions legend={site.legend} />
        </select></label>
        {pushTarget === 'inactive' && <label className="as-field ms-short">Days without opening the app<input type="number" min={1} max={120} value={inactiveDays} onChange={event => setInactiveDays(Math.min(120, Math.max(1, Number(event.target.value) || 1)))} /></label>}
        {pushTarget === 'custom' && <AudienceFields filter={audienceFilter} onChange={setAudienceFilter} legend={site.legend} changesAvailable={stagedAudienceChanges.length > 0} />}
        <p className="as-quiet-line" aria-live="polite">{students(ids.length)}, {reachable} with notifications on. {everyone ? '' : pushTarget === 'custom' && audiencePreview.ids.length === 0 ? 'Change the choices above.' : sample.length ? `For example ${sample.join(', ')}.` : 'Nobody matches this audience.'}</p>
        {canKeep && picked && <button type="button" className="as-link ms-start" onClick={() => { drop('savedAudiences', saved, picked, 'Audience removed'); setPushTarget('all'); }}>Delete this saved audience</button>}
        {canKeep && !everyone && !picked && <details className="ms-more"><summary>Save this audience</summary>
          <div className="ms-inline"><label className="as-field">Audience name<input value={naming} onChange={event => setNaming(event.target.value)} /></label>
            <button type="button" className="as-btn" disabled={!naming.trim()} onClick={keepAudience}>Save audience</button></div>
        </details>}

        <div className="ms-when"><span id="ms-when">When</span><div className="as-seg" role="group" aria-labelledby="ms-when">
          <button type="button" aria-pressed={!later} onClick={() => setPushMode('now')}>Now</button><button type="button" aria-pressed={later} onClick={() => setPushMode('schedule')}>Later</button>
        </div></div>
        {later && <div className="as-two">
          <label className="as-field">Day<input type="date" min={site.today} value={pushScheduleDate} onChange={typed(setPushScheduleDate)} /></label>
          <label className="as-field">Time (India)<input type="time" value={pushScheduleTime} onChange={typed(setPushScheduleTime)} /></label>
        </div>}
        {quietNow && <div className="as-warn"><Moon size={16} aria-hidden="true" /><span>{later && at ? 'That time is' : 'It is'} inside quiet hours, {clock(quietHours.start)} to {clock(quietHours.end)}. {later ? 'It will still be sent.' : "You'll be asked again before it goes."}</span></div>}
        {blocked && <p className="as-error">Your role can plan a push for everyone only. Choose Everyone, or send it now.</p>}
        {error && <p className="as-error" role="alert">{error}</p>}
        <div className="as-actions">
          <button type="submit" className="as-btn primary" disabled={pushSending || blocked}><Send size={15} aria-hidden="true" />{pushSending ? 'Sending' : later ? 'Add to the plan' : everyone ? 'Send to everyone' : `Send to ${students(ids.length)}`}</button>
          <button type="button" className="as-btn" disabled={pushSending} onClick={test}>Send a test to me</button>
        </div>
        {pushResult && <p className={failed ? 'as-error' : 'ms-done'} role={failed ? 'alert' : 'status'}>{pushResult}</p>}
        {canKeep && <button type="button" className="as-link ms-start" disabled={!!problem} onClick={() => setFlags({ ...flags, pushTemplates: [...templates, { id: Date.now().toString(), title: pushTitle.trim(), body: pushBody.trim(), url: pushUrl.trim(), image }] })}>Save as a template</button>}
      </fieldset></form></section>
      <aside className="ms-side">
        <Panel title="How it looks"><div className="ms-phone"><PushPreview title={pushTitle} body={pushBody} url={pushUrl} image={pushPoster} when={later && at ? `${shortDate(pushScheduleDate)}, ${clock(pushScheduleTime)}` : 'now'} /></div></Panel>
        <QuietHours admin={admin} canEdit={canKeep && !isReadOnlyAdmin} />
      </aside>
    </div>
    <p className="ms-next"><a className="as-link" href={hrefFor('messages/planned')}>See what is planned and what was sent</a></p>
  </>;
}

function AudienceFields({ filter, onChange, legend, changesAvailable }) {
  const set = key => event => onChange({ ...filter, [key]: event.target.value });
  return <div className="ms-builder">
    <label className="as-field">Section<select value={filter.section} onChange={set('section')}><option value="">Any</option><option value="A">Section A</option><option value="B">Section B</option></select></label>
    <label className="as-field">Course<select value={filter.course} onChange={set('course')}><option value="">Any</option>{Object.entries(legend).map(([code, course]) => <option key={code} value={code}>{code}, {course.name}</option>)}</select></label>
    <label className="as-field">Activity<select value={filter.activity} onChange={set('activity')}><option value="all">Any</option><option value="inactive">Not seen for 14 days</option><option value="incomplete">Setup not finished</option></select></label>
    <label className="as-tick"><input type="checkbox" checked={filter.affected} disabled={!changesAvailable && !filter.affected} onChange={event => onChange({ ...filter, affected: event.target.checked })} /><span>Only students affected by the unpublished timetable changes{changesAvailable ? '' : ' (there are none)'}</span></label>
  </div>;
}

function QuietHours({ admin, canEdit }) {
  const { flags, flashNow, inQuietHours, quietHours, setFlags } = admin;
  const set = patch => setFlags({ ...flags, quietHours: { ...quietHours, ...patch } });
  const now = inQuietHours(flashNow);
  return <Panel title="Quiet hours" action={quietHours.enabled && <Tag tone={now ? 'warn' : 'good'}>{now ? 'Quiet now' : 'Not quiet now'}</Tag>}>
    <fieldset disabled={!canEdit} className="ms-form ms-quiet">
      <label className="as-tick"><input type="checkbox" checked={!!quietHours.enabled} onChange={event => set({ enabled: event.target.checked })} /><span>Warn before sending a push at night</span></label>
      {quietHours.enabled && <div className="as-two">
        <label className="as-field">From<input type="time" value={quietHours.start || '23:00'} onChange={event => set({ start: event.target.value })} /></label>
        <label className="as-field">Until<input type="time" value={quietHours.end || '07:00'} onChange={event => set({ end: event.target.value })} /></label>
      </div>}
      {!canEdit && <p className="as-quiet-line">Only a superadmin can change this.</p>}
    </fieldset>
  </Panel>;
}

/* Live message */

const FLASH_LOOKS = [['social', 'People, purple'], ['alert', 'Alert, amber'], ['announcement', 'Announcement, blue'], ['sparkles', 'Sparkles, pink'], ['success', 'Done, green']];

function LiveMessage({ admin }) {
  const {
    isReadOnlyAdmin, setSocialFlashDuration, setSocialFlashIcon, setSocialFlashMsg, setSocialFlashTitle, setSocialFlashUrl, socialFlashDuration,
    socialFlashIcon, socialFlashMsg, socialFlashSending, socialFlashStatus, socialFlashTitle, socialFlashUrl, testSocialFlashLocal, triggerSocialFlashBroadcast,
  } = admin;
  const [toast, setToast] = useState(null);
  // The shared code shows its toast through this event, which the student app listens to as well.
  useEffect(() => {
    const show = event => setToast(event.detail);
    window.addEventListener('social-flash-trigger', show);
    return () => window.removeEventListener('social-flash-trigger', show);
  }, []);
  const badLink = !linkOk(socialFlashUrl), empty = !socialFlashTitle.trim() || !socialFlashMsg.trim();
  const failed = socialFlashStatus.startsWith('Failed');
  return <>
    <section className="as-panel ms-live" aria-label="New live message"><form onSubmit={event => { event.preventDefault(); triggerSocialFlashBroadcast(); }}><div className="ms-form"><fieldset disabled={isReadOnlyAdmin} className="ms-fields">
      <label className="as-field">Title<input value={socialFlashTitle} onChange={event => setSocialFlashTitle(event.target.value)} /></label>
      <label className="as-field">Message<textarea rows={2} value={socialFlashMsg} onChange={event => setSocialFlashMsg(event.target.value)} /></label>
      <div className="as-two">
        <label className="as-field">Icon<select value={socialFlashIcon} onChange={event => setSocialFlashIcon(event.target.value)}>{FLASH_LOOKS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        <label className="as-field">Stays for<select value={socialFlashDuration} onChange={event => setSocialFlashDuration(Number(event.target.value))}>{[5, 6, 7].map(seconds => <option key={seconds} value={seconds * 1000}>{seconds} seconds</option>)}</select></label>
      </div>
      <label className="as-field">Link (optional)<input value={socialFlashUrl} onChange={event => setSocialFlashUrl(event.target.value)} placeholder="https:// or /?view=friends" aria-invalid={badLink} /></label>
      {badLink && <p className="as-error">{LINK_HELP}</p>}
      </fieldset>
      <div className="as-actions">
        <button type="submit" className="as-btn primary" disabled={isReadOnlyAdmin || socialFlashSending || badLink || empty}><Send size={15} aria-hidden="true" />{socialFlashSending ? 'Sending' : 'Send now'}</button>
        <button type="button" className="as-btn" onClick={testSocialFlashLocal}><Sparkles size={15} aria-hidden="true" />Show it to me first</button>
      </div>
      {socialFlashStatus && <p className={failed ? 'as-error' : 'ms-done'} role={failed ? 'alert' : 'status'}>{socialFlashStatus}</p>}
      <p className="as-quiet-line">It can&apos;t be taken back, and students who don&apos;t have the app open never see it.</p>
    </div></form></section>
    {toast && <SocialFlashToast key={toast.timestamp} config={toast} onClose={() => setToast(null)} />}
  </>;
}
