// Reminders that ask one section to fill in the course feedback before a deadline.
import { useState } from 'react';
import { Copy, Eye, MessageSquare, Pencil, Plus, Trash2 } from 'lucide-react';
import FeedbackFlashToast from '../components/FeedbackFlashToast.jsx';
import { putBack } from '../lib/adminLists.js';
import { canonicalJson } from '../lib/adminPublicationDomains.js';
import { safeUrl } from '../lib/safeUrl.js';
import { flashPresets, flashProblem, flashStages, flashStatus } from './messages.js';
import { Dialog, Empty, Menu, Panel, Tag } from './ui.jsx';
import './messages.css';

const when = value => new Date(value).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const STATES = { active: ['good', 'On'], draft: ['', 'Off'], ended: ['', 'Deadline passed'] };
const FILTERS = [['all', 'All'], ['active', 'On'], ['draft', 'Off'], ['ended', 'Deadline passed']];
const STAGES = { waiting: '', upcoming: 'Coming up', showing: 'Showing now', over: 'Over' };
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

export default function FlashPage({ admin, site }) {
  const { feedbackFlashes: flashes, isReadOnlyAdmin, originalFlags, removeWithUndo, setFeedbackFlashes } = admin;
  const [show, setShow] = useState('all'), [editing, setEditing] = useState(null), [preview, setPreview] = useState(null);
  const { legend, now, taught } = site;
  const live = new Map((originalFlags?.feedbackFlashes || []).map(flash => [flash.id, canonicalJson(flash)]));
  const states = new Map(flashes.map(flash => [flash, flashStatus(flash, now)]));
  const rows = flashes.filter(flash => show === 'all' || states.get(flash) === show);
  const save = next => { setFeedbackFlashes(list => (list.some(flash => flash.id === next.id) ? list.map(flash => (flash.id === next.id ? next : flash)) : [...list, next])); setEditing(null); };
  const remove = flash => { const before = flashes; setFeedbackFlashes(list => list.filter(item => item.id !== flash.id)); removeWithUndo('Reminder removed', () => setFeedbackFlashes(list => putBack(list, before, [flash]))); };
  const start = <button type="button" className="as-btn primary" onClick={() => setEditing({ id: newId(), enabled: true, deadline: '', link: '', subjectCode: '', section: '' })}><Plus size={16} aria-hidden="true" />New reminder</button>;

  return <>
    <Panel title="Feedback reminders" action={!isReadOnlyAdmin && start}>
      <p className="as-quiet-line pad">Students in one course and section see a reminder in the app when you publish it, 2 hours before the deadline and 20 minutes before. Each one shows for an hour.</p>
      {flashes.length > 0 && <div className="as-toolbar"><div className="as-seg" role="group" aria-label="Show">{FILTERS.map(([id, label]) => (
        <button type="button" key={id} aria-pressed={show === id} onClick={() => setShow(id)}>{label} <i>{id === 'all' ? flashes.length : flashes.filter(flash => states.get(flash) === id).length}</i></button>
      ))}</div></div>}
      {rows.length ? <ul className="as-lines">{rows.map(flash => {
        const [tone, label] = STATES[states.get(flash)], name = legend[flash.subjectCode]?.name || flash.subjectCode || 'No course chosen';
        const problem = flashProblem(flash, taught, now);
        return <li className="ms-flash" key={flash.id}>
          <MessageSquare size={17} className="as-lead" aria-hidden="true" />
          <div className="as-grow"><strong>{name}{flash.section && `, section ${flash.section}`}</strong><small>{Number.isFinite(Date.parse(flash.deadline)) ? `Deadline ${when(flash.deadline)}` : 'No deadline'}, {flash.link ? 'opens your form' : "opens the app's feedback"}</small>
            {flash.subjectCode === undefined && <small className="as-error">This older reminder reaches nobody until you choose a course and section.</small>}
            {problem && states.get(flash) !== 'ended' && <small className="as-error">{problem}</small>}
            {states.get(flash) !== 'ended' && Number.isFinite(Date.parse(flash.deadline)) && <ol className="ms-stages">{flashStages(flash, now).map(stage => <li key={stage.label} className={`is-${stage.state}`}><strong>{stage.label}</strong><small>{Number.isFinite(stage.time) ? when(stage.time) : flash.enabled ? 'Starts when you publish' : 'Starts once you turn it on and publish'}</small>{STAGES[stage.state] && <small>{STAGES[stage.state]}</small>}</li>)}</ol>}
          </div>
          <span className="as-tags"><Tag tone={tone}>{label}</Tag>{live.get(flash.id) !== canonicalJson(flash) && <Tag tone="warn">Not published</Tag>}</span>
          <span className="as-actions">
            <button type="button" className="as-btn" aria-label={`Preview ${name}`} onClick={() => setPreview({ ...flash, key: Date.now() })}><Eye size={15} aria-hidden="true" />Preview</button>
            {!isReadOnlyAdmin && <Menu label={`Actions for ${name}`} className="as-icon" icon={<span aria-hidden="true">⋯</span>} items={[
              { label: 'Edit', icon: <Pencil aria-hidden="true" />, onSelect: () => setEditing(flash) },
              { label: 'Duplicate', note: 'The copy starts turned off', icon: <Copy aria-hidden="true" />, onSelect: () => setEditing({ ...flash, id: newId(), enabled: false, announcedAt: undefined }) },
              { label: 'Remove', icon: <Trash2 aria-hidden="true" />, danger: true, onSelect: () => remove(flash) },
            ]} />}
          </span>
        </li>;
      })}</ul> : <Empty>{flashes.length ? 'None here.' : 'No reminders yet.'}</Empty>}
    </Panel>
    {editing && <EditFlash key={editing.id} flash={editing} isNew={!flashes.some(flash => flash.id === editing.id)} legend={legend} taught={taught} now={now} onSave={save} onClose={() => setEditing(null)} />}
    {preview && <FeedbackFlashToast key={preview.key} config={{ deadline: Number.isFinite(Date.parse(preview.deadline)) ? preview.deadline : '', link: preview.link, subjectName: legend[preview.subjectCode]?.name || null }} onClose={() => setPreview(null)} />}
  </>;
}

function EditFlash({ flash, isNew, legend, taught, now, onSave, onClose }) {
  const [value, setValue] = useState(flash), [error, setError] = useState('');
  const set = patch => { setError(''); setValue(current => ({ ...current, ...patch })); };
  const sections = taught[value.subjectCode] || [];
  const save = event => {
    event.preventDefault();
    const problem = flashProblem(value, taught, Date.now()) || (value.link?.trim() && !(/^https?:\/\//i.test(value.link.trim()) && safeUrl(value.link)) ? 'The form link needs to start with https://.' : '');
    if (problem) setError(problem); else onSave({ ...value, link: (value.link || '').trim() });
  };
  return <Dialog title={isNew ? 'New feedback reminder' : 'Edit feedback reminder'} onClose={onClose}><form onSubmit={save} noValidate>
    <div className="as-two">
      <label className="as-field">Course<select data-autofocus value={value.subjectCode || ''} onChange={event => set({ subjectCode: event.target.value, section: taught[event.target.value]?.length === 1 ? taught[event.target.value][0] : '', subjects: undefined })}><option value="">Choose</option>{Object.entries(legend).sort((a, b) => a[1].name.localeCompare(b[1].name)).map(([code, course]) => <option key={code} value={code}>{course.name.replace(/\s+/g, ' ')}, {code}</option>)}</select></label>
      <label className="as-field">Section<select value={value.section || ''} disabled={!value.subjectCode} onChange={event => set({ section: event.target.value })}><option value="">Choose</option>{sections.map(section => <option key={section} value={section}>{section}</option>)}</select></label>
    </div>
    {value.subjectCode && !sections.length && <p className="as-quiet-line">No section of this course is in the timetable yet.</p>}
    <label className="as-field">Deadline<input type="datetime-local" value={value.deadline || ''} onChange={event => set({ deadline: event.target.value })} /></label>
    <div className="ms-chips" role="group" aria-label="Quick deadlines">{flashPresets(now).map(([label, deadline]) => <button type="button" key={label} aria-pressed={value.deadline === deadline} onClick={() => set({ deadline })}>{label}</button>)}</div>
    <label className="as-field">Form link (optional)<input type="url" value={value.link || ''} onChange={event => set({ link: event.target.value })} placeholder="https://forms.gle/" /></label>
    <p className="as-quiet-line">Leave it empty to open the feedback form in the app.</p>
    <label className="as-tick"><input type="checkbox" checked={!!value.enabled} onChange={event => set({ enabled: event.target.checked })} /><span>Turned on. Students can see it as soon as you publish.</span></label>
    {error && <p className="as-error" role="alert">{error}</p>}
    <div className="as-actions"><button type="submit" className="as-btn primary">{isNew ? 'Add reminder' : 'Save reminder'}</button><button type="button" className="as-btn" onClick={onClose}>Cancel</button></div>
  </form></Dialog>;
}
