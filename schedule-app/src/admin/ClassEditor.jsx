// Edits one class, or adds one. A side panel on a laptop, a sheet on smaller screens.
import { useState } from 'react';
import { TriangleAlert, X } from 'lucide-react';
import CancellationVisibilitySelect from '../components/CancellationVisibilitySelect.jsx';
import { LEGEND } from '../data/schedule.js';
import { dialogProps, useDialog } from '../hooks/useDialog.js';
import { previewScheduleChange } from '../lib/adminWorkflow.js';
import { cancellationVisibility } from '../lib/overrides.js';
import { clock, shortDate } from './home.js';
import { addClass, cancelRows, checkEdit, clearRow, editRow, freeRooms, knownRooms, restoreRow, roomTaken, sectionBusy, twinEdits, twinOf, undoRow } from './timetable.js';
import { useMedia } from './hooks.js';

const TYPES = [['class', 'Class'], ['exam', 'Exam'], ['event', 'Event'], ['placement', 'Placement']];

export default function ClassEditor(props) {
  const sheet = useMedia('(max-width: 1179px)');
  const dialog = useDialog(sheet, props.onClose);
  const title = props.row ? props.row.name : 'Add a class';
  const body = <EditorBody {...props} title={title} />;
  return sheet
    ? <div className="as-sheet-back" onClick={props.onClose}><div className="as-editor is-sheet" ref={dialog} {...dialogProps(title)} onClick={event => event.stopPropagation()}>{body}</div></div>
    : <section className="as-panel as-editor" aria-label={title}>{body}</section>;
}

function EditorBody({ admin, row, preset, rows, date, locked, stamp, stage, swap, onClose, onSelect, timeSpan, title }) {
  const { allUsers, cancelVisibility, flags, liveSchedule, originalFlags } = admin;
  const overrides = flags.classOverrides, published = originalFlags?.classOverrides;
  const isNew = !row;
  // What the form opened with. The sheet can refresh while it is open, and a value
  // the admin didn't touch must not be saved as their change.
  const [opened] = useState(() => (row
    ? { name: row.name, room: row.room, start: row.start, end: row.end, type: row.kind, section: row.section }
    : { code: '', name: '', room: '', start: preset.start || '', end: preset.end || '', type: 'class', section: preset.section || 'All' }));
  const [values, setValues] = useState(opened);
  const [both, setBoth] = useState(false);
  const [visibility, setVisibility] = useState(row?.cancelled ? cancellationVisibility(row.change) : cancelVisibility);
  const [error, setError] = useState('');
  const set = (field, value) => { setError(''); setValues(current => ({ ...current, [field]: value })); };

  const twin = row && twinOf(rows, row);
  const rooms = knownRooms(liveSchedule);
  const timed = values.start && values.end > values.start;
  const taken = timed && !row?.cancelled ? roomTaken(rows, row, values) : null;
  const free = taken ? freeRooms(rows, row, values, rooms) : [];
  // Only what was changed here is applied to the other section too.
  const edits = row ? Object.fromEntries(Object.entries(values).filter(([field, value]) => value !== opened[field])) : {};
  const busy = timed && !row?.cancelled ? sectionBusy(rows, row, values) : null;
  const dirty = isNew || Object.keys(edits).length > 0;
  const code = isNew ? values.code.trim() : row.cls.code || row.cls.name;
  const affected = code ? previewScheduleChange({ classes: liveSchedule, users: allUsers, date, code, section: isNew ? values.section : row.section, original: row?.cls, proposed: values }).affected : 0;
  const types = TYPES.some(([id]) => id === values.type) ? TYPES : [[values.type, values.type.replace(/^./, c => c.toUpperCase())], ...TYPES];
  const others = row ? rows.filter(item => item.key !== row.key && !item.cancelled) : [];

  const save = event => {
    event.preventDefault();
    const problem = checkEdit(values, { isNew, added: isNew || row.added });
    if (problem) return setError(problem);
    try {
      if (isNew) {
        const added = addClass(overrides, published, rows, date, values, stamp());
        stage(`Added ${values.name.trim()}`, added.overrides, 'add_class', { class: added.key, room: values.room, start: values.start, end: values.end, name: values.name });
        return onSelect(added.key);
      }
      let next = editRow(overrides, published, rows, row, edits, stamp());
      if (both && twin) next = editRow(next, published, rows, twin, twinEdits(row, twin, edits), stamp());
      stage(`Changed ${row.name}`, next, 'edit_class', { class: row.key, ...edits, ...(both && twin ? { also: twin.key } : {}) });
      if (row.added && edits.section) onClose();
    } catch (failure) { setError(failure.message); }
    return undefined;
  };
  const cancel = () => stage(`Cancelled ${row.name}`, cancelRows(overrides, published, rows, both && twin ? [row, twin] : [row], visibility, stamp()), 'cancel_class', { class: row.key, ...(both && twin ? { also: twin.key } : {}) });

  return <form onSubmit={save}>
    <header><h2>{title}</h2><button type="button" className="as-icon" onClick={onClose} aria-label="Close"><X size={18} aria-hidden="true" /></button></header>
    <p className="as-quiet-line">{isNew ? shortDate(date) : `${row.section === 'All' ? 'Both sections' : `Section ${row.section}`}, ${shortDate(date)}, ${timeSpan(row)}`}</p>
    {row && !row.added && (row.movedRoom || row.movedTime || row.name !== String(row.cls.name || row.cls.code || '').replace(/\s+/g, ' ').trim()) && <p className="as-quiet-line">The sheet says {String(row.cls.name || row.cls.code).replace(/\s+/g, ' ')}, {row.cls.room || 'no room'}, {timeSpan(row.cls)}.</p>}

    <fieldset disabled={locked || row?.cancelled}>
      {isNew && <label className="as-field">Course code<input value={values.code} list="as-codes" onChange={event => { set('code', event.target.value); const known = LEGEND[event.target.value.trim()]; if (known && !values.name) set('name', known.name); }} placeholder="Example: SM" data-autofocus /><datalist id="as-codes">{Object.entries(LEGEND).map(([id, info]) => <option key={id} value={id}>{info.name}</option>)}</datalist></label>}
      <label className="as-field">Title<input value={values.name} onChange={event => set('name', event.target.value)} /></label>
      <label className="as-field">Room<input value={values.room} list="as-rooms" onChange={event => set('room', event.target.value)} placeholder={row?.cls.room || 'Example: A01'} /><datalist id="as-rooms">{rooms.map(room => <option key={room} value={room} />)}</datalist></label>
      {taken && <div className="as-warn" role="alert"><TriangleAlert size={16} aria-hidden="true" /><span><strong>{values.room.trim()} is taken at this time</strong> by {taken.name}{taken.section === 'All' ? '' : `, section ${taken.section}`}. {free.length ? <>Free rooms: {free.map(room => <button type="button" className="as-link" key={room} onClick={() => set('room', room)}>{room}</button>)}</> : 'No other known room is free.'}</span></div>}
      <div className="as-two"><label className="as-field">Starts<input type="time" value={values.start} onChange={event => set('start', event.target.value)} /></label><label className="as-field">Ends<input type="time" value={values.end} onChange={event => set('end', event.target.value)} /></label></div>
      <label className="as-field">Type<select value={values.type} onChange={event => set('type', event.target.value)}>{types.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      {values.type === 'exam' && <p className="as-quiet-line">Exams don&apos;t count toward attendance or sessions left.</p>}
      {(isNew || row.added) && <label className="as-field">Section<select value={values.section} disabled={!isNew && !!published?.[date]?.[row.key]} onChange={event => set('section', event.target.value)}><option value="All">Both sections</option><option value="A">Section A</option><option value="B">Section B</option></select></label>}
      {row?.added && !locked && published?.[date]?.[row.key] && <p className="as-quiet-line">Students already see this class. To change its section, delete it and add it again.</p>}
    </fieldset>
    {twin && !locked && !row.cancelled && <label className="as-tick"><input type="checkbox" checked={both} onChange={event => setBoth(event.target.checked)} />Do the same for section {twin.section} ({clock(twin.start)}, {twin.room || 'no room'})</label>}
    {both && twin && (edits.start || edits.end) && !checkEdit(values) && <p className="as-quiet-line">Section {twin.section} moves by the same amount.</p>}
    {row && dirty && <dl className="as-preview" aria-label="Change preview"><div><dt>Now</dt><dd>{[row.name, timeSpan(row), row.room || 'No room'].join(', ')}</dd></div><div><dt>After</dt><dd>{[values.name.trim() || row.cls.name, timed ? timeSpan(values) : timeSpan(row.cls), values.room.trim() || row.cls.room || 'No room'].join(', ')}</dd></div></dl>}
    {busy && (dirty || isNew) && <p className="as-quiet-line">Section {busy.section === 'All' ? values.section : busy.section} also has {busy.name} at this time.</p>}
    {error && <p className="as-error" role="alert">{error}</p>}

    {!locked && <div className="as-actions">
      {!row?.cancelled && <button type="submit" className="as-btn primary" disabled={!dirty}>{isNew ? 'Add class' : 'Save change'}</button>}
      {row?.cancelled && <button type="button" className="as-btn primary" onClick={() => stage(`Restored ${row.name}`, restoreRow(overrides, published, rows, row), 'restore_class', { class: row.key })}>Restore class</button>}
      {row?.unpublished && <button type="button" className="as-btn" onClick={() => { stage(`Undid changes to ${row.name}`, undoRow(overrides, published, rows, row), 'undo_class_change', { class: row.key }); if (row.added) onClose(); }}>Undo change</button>}
      {row?.change && <button type="button" className={`as-btn ${row.added ? 'danger' : ''}`} onClick={() => { stage(row.added ? `Deleted ${row.name}` : `Put ${row.name} back to the sheet`, clearRow(overrides, published, rows, row), 'clear_override', { class: row.key }); if (row.added) onClose(); }}>{row.added ? 'Delete class' : 'Back to the sheet'}</button>}
    </div>}
    {row && !locked && <div className="as-extra">
      {!row.cancelled && others.length > 0 && <label className="as-field">Swap time with<select value="" onChange={event => { const other = others.find(item => item.key === event.target.value); if (other) swap(row, other); }}><option value="">Choose a class</option>{others.map(item => <option key={item.key} value={item.key}>{clock(item.start)}, {item.name}{item.section === 'All' ? '' : `, section ${item.section}`}</option>)}</select></label>}
      <CancellationVisibilitySelect value={visibility} label="When cancelled, students" onChange={value => { setVisibility(value); if (row.cancelled) stage(`${value === 'hide' ? 'Hid' : 'Showed'} cancelled ${row.name}`, cancelRows(overrides, published, rows, [row], value, stamp()), 'cancel_visibility', { class: row.key, visibility: value }); }} />
      {!row.cancelled && <button type="button" className="as-btn danger" onClick={cancel}>Cancel class</button>}
    </div>}
    <p className="as-quiet-line">{affected ? `About ${affected} student${affected === 1 ? ' has' : 's have'} this class. ` : ''}{!locked && 'Students see changes only after you publish.'}</p>
  </form>;
}
