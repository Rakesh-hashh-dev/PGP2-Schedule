// Windows opened from the directory and a student's page: send a push, change sections.
import { useState } from 'react';
import { logAdminAction } from '../lib/adminAudit.js';
import { moveStudentSection, setStudentSections } from '../lib/adminProfiles.js';
import { sectionLabel } from './students.js';
import { Dialog } from './ui.jsx';

const people = count => `${count} student${count === 1 ? '' : 's'}`;

export function PushDialog({ admin, users, onClose }) {
  const [title, setTitle] = useState('Message from Admin');
  const [body, setBody] = useState('');
  const [state, setState] = useState({});
  const one = users.length === 1 ? users[0] : null;
  const reachable = users.filter(user => admin.pushSubscriberIds.has(user.user_id)).length;
  const send = async event => {
    event.preventDefault();
    if (!title.trim() || !body.trim()) return setState({ error: 'Write a title and a message.' });
    setState({ busy: true });
    const res = await admin.pushToUserIds(users.map(user => user.user_id), { title: title.trim(), body: body.trim() }).catch(failure => ({ data: { error: failure.message } }));
    if (!res?.ok) return setState({ error: `Not sent. ${res?.data?.error || 'Try again.'}` });
    await logAdminAction(admin.admin_id, one ? 'direct_push' : 'bulk_push', one ? { target_user: one.user_id } : { count: users.length });
    return setState({ done: `Sent for delivery to ${people(res.data?.queued ?? users.length)}. Delivery checks show who received it.` });
  };
  return <Dialog title={one ? `Send a push to ${one.name || 'this student'}` : `Send a push to ${people(users.length)}`} onClose={onClose}>
    {state.done ? <><p role="status">{state.done}</p><div className="as-actions"><button type="button" className="as-btn primary" onClick={onClose}>Done</button></div></>
      : <form onSubmit={send}>
        <label className="as-field">Title<input value={title} maxLength={80} onChange={event => setTitle(event.target.value)} /></label>
        <label className="as-field">Message<textarea rows={4} maxLength={300} value={body} onChange={event => setBody(event.target.value)} data-autofocus /></label>
        <p className="as-quiet-line">{one ? (reachable ? 'Their notifications are on.' : 'Their notifications are off, so this may not reach them.') : `${reachable} of ${users.length} have notifications on.`}</p>
        {state.error && <p className="as-error" role="alert">{state.error}</p>}
        <div className="as-actions"><button type="submit" className="as-btn primary" disabled={state.busy}>{state.busy ? 'Sending' : 'Send push'}</button><button type="button" className="as-btn" onClick={onClose}>Cancel</button></div>
      </form>}
  </Dialog>;
}

// Many students at once: every course that has the section, or just one course.
export function MoveSectionDialog({ admin, users, taught, legend, onClose }) {
  const [target, setTarget] = useState(''), [course, setCourse] = useState('');
  const [state, setState] = useState({});
  const codes = Object.keys(taught).filter(code => taught[code].includes('A') && taught[code].includes('B')).sort();
  const save = async event => {
    event.preventDefault();
    if (!target) return setState({ error: 'Choose a section.' });
    setState({ busy: true });
    const { saved, unchanged, failed, firstError } = await admin.editStudentProfiles(users.map(user => user.user_id), moveStudentSection(target, course ? { [course]: taught[course] } : taught));
    if (saved.size) await logAdminAction(admin.admin_id, 'bulk_section_assign', { target, count: saved.size, failed: failed.length, target_users: [...saved.keys()].slice(0, 50), ...(course ? { course } : {}) });
    admin.setSelectedUserIds(new Set(failed));
    return setState({ done: `Moved ${people(saved.size)} to section ${target}${course ? ` in ${course}` : ''}.${unchanged.length ? ` ${unchanged.length} had nothing to move.` : ''}`, error: failed.length ? `${people(failed.length)} couldn't be saved and ${failed.length === 1 ? 'is' : 'are'} still selected. ${firstError}` : '' });
  };
  return <Dialog title={`Move ${people(users.length)}`} onClose={onClose}>
    {state.done ? <><p role="status">{state.done}</p>{state.error && <p className="as-error" role="alert">{state.error}</p>}<div className="as-actions"><button type="button" className="as-btn primary" onClick={onClose}>Done</button></div></>
      : <form onSubmit={save}>
        <div className="as-two">
          <label className="as-field">Move to<select value={target} onChange={event => setTarget(event.target.value)} data-autofocus><option value="">Choose</option><option value="A">Section A</option><option value="B">Section B</option></select></label>
          <label className="as-field">Courses<select value={course} onChange={event => setCourse(event.target.value)}><option value="">All their courses</option>{codes.map(code => <option key={code} value={code}>{legend[code]?.name ? `${code}, ${legend[code].name}` : code}</option>)}</select></label>
        </div>
        <p className="as-quiet-line">Courses without two sections stay as they are. This saves at once. It doesn&apos;t change the timetable sheet, and the student&apos;s app keeps your choice over the sheet.</p>
        {state.error && <p className="as-error" role="alert">{state.error}</p>}
        <div className="as-actions"><button type="submit" className="as-btn primary" disabled={state.busy}>{state.busy ? 'Saving' : 'Move'}</button><button type="button" className="as-btn" onClick={onClose}>Cancel</button></div>
      </form>}
  </Dialog>;
}

// One student, course by course.
export function SectionsDialog({ admin, user, rows, taught, onClose }) {
  const courses = rows.filter(row => row.section !== undefined);
  const [picks, setPicks] = useState(() => Object.fromEntries(courses.map(row => [row.code, row.section])));
  const [state, setState] = useState({});
  const choices = row => row.taught.filter(value => value === 'A' || value === 'B');
  const all = value => setPicks(current => Object.fromEntries(courses.map(row => [row.code, choices(row).includes(value) ? value : current[row.code]])));
  const changed = courses.filter(row => picks[row.code] !== row.section);
  const fromRoster = courses.filter(row => row.roster && choices(row).includes(row.roster) && picks[row.code] !== row.roster);
  const save = async event => {
    event.preventDefault();
    setState({ busy: true });
    const next = Object.fromEntries(changed.map(row => [row.code, picks[row.code]]));
    const { saved, failed, firstError } = await admin.editStudentProfiles([user.user_id], setStudentSections(next, taught, Object.fromEntries(courses.map(row => [row.code, row.roster]))));
    if (failed.length) return setState({ error: `Not saved. ${firstError}` });
    if (saved.size) await logAdminAction(admin.admin_id, 'set_student_sections', { target_user: user.user_id, sections: next });
    return onClose();
  };
  return <Dialog title={`Sections for ${user.name || 'this student'}`} onClose={onClose}>
    <form onSubmit={save}>
      <ul className="as-lines as-section-list">{courses.map(row => <li key={row.code}>
        <span className="as-grow"><strong>{row.name}</strong>{row.roster && <small>Roster: {sectionLabel(row.roster)}</small>}</span>
        {choices(row).length > 1 ? <select aria-label={`Section for ${row.name}`} value={picks[row.code]} onChange={event => setPicks(current => ({ ...current, [row.code]: event.target.value }))}>
          {!choices(row).includes(picks[row.code]) && <option value={picks[row.code]}>Not set</option>}{choices(row).map(value => <option key={value} value={value}>Section {value}</option>)}
        </select> : <span className="as-when">One section</span>}
      </li>)}</ul>
      <div className="as-actions"><button type="button" className="as-link" onClick={() => all('A')}>All to A</button><button type="button" className="as-link" onClick={() => all('B')}>All to B</button>
        {fromRoster.length > 0 && <button type="button" className="as-link" onClick={() => setPicks(current => ({ ...current, ...Object.fromEntries(fromRoster.map(row => [row.code, row.roster])) }))}>Use the roster</button>}</div>
      <p className="as-quiet-line">Saves at once. A section that differs from the roster stays as you set it.</p>
      {state.error && <p className="as-error" role="alert">{state.error}</p>}
      <div className="as-actions"><button type="submit" className="as-btn primary" disabled={state.busy || !changed.length}>{state.busy ? 'Saving' : 'Save sections'}</button><button type="button" className="as-btn" onClick={onClose}>Cancel</button></div>
    </form>
  </Dialog>;
}
