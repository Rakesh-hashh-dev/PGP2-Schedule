// One day of the timetable: Section A beside Section B, with the class editor.
import { useState } from 'react';
import { ChevronLeft, ChevronRight, Undo2 } from 'lucide-react';
import CancellationVisibilitySelect from '../components/CancellationVisibilitySelect.jsx';
import { logAdminAction } from '../lib/adminAudit.js';
import { istDate } from '../lib/messControls.js';
import ClassEditor from './ClassEditor.jsx';
import { ago, clock, shortDate } from './home.js';
import { addDays, breaksOn, cancelRows, dayCounts, dayRows, daySlots, examClashes, restoreRow, roomClashes, sectionClashes, swapTimes, weekOf } from './timetable.js';
import { Tag } from './ui.jsx';
import { useMedia, useNow } from './hooks.js';

const KINDS = { exam: 'Exam', event: 'Event', placement: 'Placement', holiday: 'Holiday' };
const span = item => `${clock(item.start)} to ${clock(item.end)}`;

export function RowTags({ row, clash }) {
  return <span className="as-tags">
    {row.cancelled && <Tag tone="bad">{row.hidden ? 'Cancelled, hidden' : 'Cancelled'}</Tag>}
    {!row.cancelled && row.movedRoom && <Tag tone="blue">{row.cls.room} to {row.room}</Tag>}
    {!row.cancelled && row.movedTime && <Tag tone="blue">Was {clock(row.cls.start)}</Tag>}
    {!row.cancelled && !row.added && row.change && !row.movedRoom && !row.movedTime && !KINDS[row.kind] && <Tag tone="blue">Changed</Tag>}
    {row.added && !row.cancelled && <Tag tone="good">Added</Tag>}
    {KINDS[row.kind] && <Tag tone="violet">{KINDS[row.kind]}</Tag>}
    {clash && <Tag tone="bad">{clash}</Tag>}
    {row.unpublished && <Tag>Not published</Tag>}
  </span>;
}

export default function TimetableDay({ admin, site }) {
  const {
    admin_id, cancelVisibility, cmdSection, cmdUndoStack, flags, isReadOnlyAdmin, liveEditorDate: date, liveSchedule, originalFlags,
    requestAdminConfirmation, setCancelVisibility, setCmdSection, setCmdUndoStack, setFlags, setLiveEditorDate,
  } = admin;
  const [dragged, setDragged] = useState(null);
  const [target, setTarget] = useState(null);
  const phone = useMedia('(max-width: 860px)');
  const now = useNow();
  const today = istDate(new Date(now));
  const published = originalFlags?.classOverrides;
  const rows = dayRows(liveSchedule, flags.classOverrides, published, date);
  const slots = daySlots(cmdSection === 'All' ? rows : rows.filter(row => row.section === cmdSection || row.section === 'All'), breaksOn(liveSchedule, date));
  const clashOf = new Map();
  sectionClashes(rows).forEach(({ a, b }) => [a, b].forEach(row => clashOf.set(row.key, 'Same time')));
  examClashes(rows).forEach(({ a, b }) => [a, b].forEach(row => clashOf.set(row.key, 'Same time as an exam')));
  roomClashes(rows).forEach(({ a, b }) => [a, b].forEach(row => clashOf.set(row.key, 'Room clash')));

  const { selected, setSelected } = site;
  const row = selected?.isNew ? null : rows.find(item => item.key === selected?.key);
  const locked = isReadOnlyAdmin || !originalFlags;
  const stamp = () => ({ modifiedAt: new Date().toISOString(), modifiedBy: admin_id });

  // Every edit on this page goes through here, so every edit can be undone.
  const stage = (label, next, action, details) => {
    setCmdUndoStack(stack => [{ label, prevOverrides: flags.classOverrides, next }, ...stack.slice(0, 9)]);
    setFlags({ ...flags, classOverrides: next });
    logAdminAction(admin_id, action, { date, ...details });
  };
  const swap = (a, b) => stage(`Swapped ${a.name} and ${b.name}`, swapTimes(flags.classOverrides, published, rows, a, b, stamp()), 'swap_time_slots', { src: a.key, dst: b.key });
  const drop = item => { const from = rows.find(other => other.key === dragged); setDragged(null); setTarget(null); if (from && item && from.key !== item.key && !item.cancelled) swap(from, item); };
  const openRows = rows.filter(item => !item.cancelled);
  const cancelDay = () => requestAdminConfirmation({
    title: `Cancel every class on ${shortDate(date)}?`, description: `${openRows.length} class${openRows.length === 1 ? '' : 'es'} will be marked as cancelled${cancelVisibility === 'hide' ? ' and hidden from the schedule' : ''}.`,
    impact: 'Students see this only after you publish. You can undo it before then.', confirmLabel: 'Cancel the day', tone: 'danger',
    onConfirm: () => stage(`Cancelled every class on ${shortDate(date)}`, cancelRows(flags.classOverrides, published, rows, openRows, cancelVisibility, stamp()), 'cancel_day', { count: openRows.length }),
  });
  const restoreDay = () => stage(`Restored every class on ${shortDate(date)}`, rows.filter(item => item.cancelled).reduce((next, item) => restoreRow(next, published, rows, item), flags.classOverrides), 'restore_day', { count: rows.length - openRows.length });

  const tile = item => {
    const can = !locked && !item.cancelled;
    return <button type="button" key={item.key} data-key={item.key} aria-pressed={row?.key === item.key} draggable={can && !phone}
      className={`as-class ${item.cancelled ? 'is-off' : ''} ${item.unpublished ? 'is-draft' : ''} ${target === item.key ? 'is-target' : ''}`}
      onClick={() => setSelected({ key: item.key })} onDragStart={event => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', item.key); setDragged(item.key); }} onDragEnd={() => { setDragged(null); setTarget(null); }}
      onDragOver={event => { if (dragged && dragged !== item.key && !item.cancelled) { event.preventDefault(); setTarget(item.key); } }} onDragLeave={() => setTarget(null)} onDrop={event => { event.preventDefault(); drop(item); }}>
      <strong>{item.name}</strong>
      <span className="as-meta">{item.section === 'All' ? 'Both sections' : <span className="as-meta-sec">Section {item.section}</span>}{!item.movedRoom && <span>{item.room || 'No room'}</span>}{item.end !== slots.find(slot => slot.start === item.start)?.end && <span>until {clock(item.end)}</span>}<RowTags row={item} clash={clashOf.get(item.key)} /></span>
    </button>;
  };
  const cell = (slot, section) => <div className={`as-cell is-${section}`} key={section}>{slot[section].length ? slot[section].map(tile)
    : locked || slot.all.length ? null : <button type="button" className="as-free" onClick={() => setSelected({ isNew: true, section, start: slot.start, end: slot.end })} aria-label={`Add a class for section ${section} at ${clock(slot.start)}`}>Free</button>}</div>;
  const go = next => { setSelected(null); setLiveEditorDate(next); };
  // Undo puts back an earlier copy of every change, so it is only offered while
  // nothing else has been edited since.
  const last = cmdUndoStack[0]?.next === flags.classOverrides ? cmdUndoStack[0] : null;
  const counts = dayCounts(rows);
  const live = admin.scheduleView._source === 'live', { buildTs } = admin.scheduleView;
  // The sheet is served from a copy rebuilt every few minutes; this is that copy's time.
  const sheetAt = buildTs > 1e12 ? Number(buildTs) : admin.scheduleView._verifiedAt;

  return <>
    <div className="as-day-bar">
      <button type="button" className="as-icon framed" onClick={() => go(addDays(date, -1))} aria-label="Previous day"><ChevronLeft size={18} aria-hidden="true" /></button>
      <label className="as-date"><span>{shortDate(date)}</span><input type="date" value={date} onChange={event => event.target.value && go(event.target.value)} aria-label="Choose a day" /></label>
      <button type="button" className="as-icon framed" onClick={() => go(addDays(date, 1))} aria-label="Next day"><ChevronRight size={18} aria-hidden="true" /></button>
      {date !== today && <button type="button" className="as-link" onClick={() => go(today)}>Today</button>}
      <span className="as-seg" role="group" aria-label="Section">{[['All', 'Both'], ['A', 'Section A'], ['B', 'Section B']].map(([id, label]) => <button type="button" key={id} aria-pressed={cmdSection === id} onClick={() => setCmdSection(id)}>{label}</button>)}</span>
    </div>
    <div className="as-week" role="group" aria-label="Choose a day of this week">{weekOf(date).map(day => {
      const count = dayCounts(dayRows(liveSchedule, flags.classOverrides, published, day)).classes, changed = Object.keys(flags.classOverrides?.[day] || {}).length;
      const [weekday, rest] = shortDate(day).split(', ');
      return <button type="button" key={day} aria-pressed={day === date} aria-label={`${shortDate(day)}, ${count} classes${changed ? `, ${changed} changed` : ''}`} className={day === today ? 'is-today' : ''} onClick={() => go(day)}>
        <small>{weekday}</small><strong>{rest.split(' ')[0]}</strong><span>{count || 'None'}{changed > 0 && <i aria-hidden="true" />}</span></button>;
    })}</div>
    {last && !locked && <div className="as-undo" role="status"><span>{last.label}{cmdUndoStack.length > 1 && ` (+${cmdUndoStack.length - 1} more)`}</span><button type="button" className="as-btn" onClick={() => { setFlags(current => ({ ...current, classOverrides: last.prevOverrides })); setCmdUndoStack(stack => stack.slice(1)); }}><Undo2 size={15} aria-hidden="true" />Undo</button><button type="button" className="as-link" onClick={() => setCmdUndoStack([])}>Keep all</button></div>}
    <div className={`as-day ${selected && (row || selected.isNew) ? 'has-editor' : ''}`}>
      <div>
        {slots.length ? <section className={`as-panel as-grid only-${cmdSection}`} aria-label={`Classes on ${shortDate(date)}`}>
          <div className="as-grid-head"><span>Time</span><span className="is-A">Section A</span><span className="is-B">Section B</span></div>
          {slots.map(slot => <div className="as-slot" key={slot.start}>
            <div className="as-time">{clock(slot.start)}<small>to {clock(slot.end)}</small></div>
            <div className="as-cells">
              {slot.breaks.map(item => <p className="as-break" key={`${item.start}${item.name}`}>{String(item.name || 'Break').replace(/\s+/g, ' ')}</p>)}
              {(slot.A.length > 0 || slot.B.length > 0) && <div className="as-pair">{cell(slot, 'A')}{cell(slot, 'B')}</div>}
              {slot.all.length > 0 && <div className="as-cell">{slot.all.map(tile)}</div>}
            </div>
          </div>)}
        </section> : <section className="as-panel as-none"><strong>No classes on {shortDate(date)}</strong><p>{cmdSection === 'All' ? 'Choose another day, or add a class.' : `Nothing is listed for section ${cmdSection}.`}</p></section>}
        <div className="as-day-foot">
          <p>{counts.classes} class{counts.classes === 1 ? '' : 'es'}{counts.cancelled ? `, ${counts.cancelled} cancelled` : ''}{counts.changed ? `, ${counts.changed} changed by admins` : ''}. {live ? `Timetable sheet read ${ago(now - sheetAt)}.` : "Showing the saved timetable. The live sheet hasn't loaded yet."}{!phone && !locked && rows.length > 1 ? ' Drag a class onto another to swap their times.' : ''}</p>
          {!locked && rows.length > 0 && <details className="as-more-day"><summary>Whole day</summary><div>
            <CancellationVisibilitySelect value={cancelVisibility} onChange={setCancelVisibility} label="When cancelled, students" />
            <button type="button" className="as-btn danger" onClick={cancelDay} disabled={!openRows.length}>Cancel every class</button>
            {openRows.length < rows.length && <button type="button" className="as-btn" onClick={restoreDay}>Restore cancelled classes</button>}
          </div></details>}
        </div>
      </div>
      {(row || selected?.isNew) && <ClassEditor key={row ? `${row.key}:${JSON.stringify(row.change)}` : `new:${selected.section}:${selected.start}:${date}`}
        admin={admin} row={row} preset={selected} rows={rows} date={date} locked={locked} stamp={stamp} stage={stage} swap={swap} onClose={() => setSelected(null)} onSelect={key => setSelected({ key })} timeSpan={span} />}
    </div>
  </>;
}
