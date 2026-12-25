// Small pieces shared by the admin site's own pages.
import { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { dialogProps, useDialog } from '../hooks/useDialog.js';
import { hrefFor } from './routes.js';

export function Panel({ title, action, children, className = '', ...rest }) {
  return <section className={`as-panel ${className}`} {...rest}><header><h2>{title}</h2>{action}</header>{children}</section>;
}
export const Tag = ({ tone = '', children }) => <span className={`as-tag ${tone}`}>{children}</span>;
export const PageLink = ({ to, children, ...rest }) => <a className="as-link" href={hrefFor(to)} {...rest}>{children}</a>;
export const Empty = ({ children }) => <p className="as-quiet">{children}</p>;

export const Avatar = ({ name }) => <span className="as-avatar" aria-hidden="true">{String(name || '?').trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()}</span>;

// A button that opens a short list of actions. Items: { label, note, icon, danger, disabled, onSelect }.
export function Menu({ label, icon, items, className = 'as-btn' }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    box.current.querySelector('[role="menuitem"]:not(:disabled)')?.focus();
    const away = event => { if (!box.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  const onKeyDown = event => {
    if (!open) return;
    if (event.key === 'Escape') { event.stopPropagation(); setOpen(false); box.current.querySelector('button').focus(); return; }
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const all = [...box.current.querySelectorAll('[role="menuitem"]:not(:disabled)')];
    all[(all.indexOf(document.activeElement) + step + all.length) % all.length]?.focus();
  };
  const leave = event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false); };
  return (
    <span className="as-menu" ref={box} onKeyDown={onKeyDown} onBlur={leave}>
      <button type="button" className={className} aria-haspopup="menu" aria-expanded={open} aria-label={icon ? label : undefined} onClick={() => setOpen(value => !value)}>{icon || label}</button>
      {open && <span className="as-menu-list" role="menu" aria-label={label}>{items.filter(Boolean).map(item => (
        <button type="button" role="menuitem" key={item.label} className={item.danger ? 'is-danger' : ''} disabled={item.disabled} onClick={() => { box.current.querySelector('button').focus(); setOpen(false); item.onSelect(); }}>
          {item.icon}<span>{item.label}{item.note && <small>{item.note}</small>}</span>
        </button>
      ))}</span>}
    </span>
  );
}

// A small window over the page. Escape, the X and a click outside close it.
export function Dialog({ title, onClose, children }) {
  const id = useId();
  const ref = useDialog(true, onClose);
  return (
    <div className="as-dialog-back" onClick={onClose}>
      <div className="as-dialog" ref={ref} {...dialogProps(null, { labelledBy: id })} onClick={event => event.stopPropagation()}>
        <header><h2 id={id}>{title}</h2><button type="button" className="as-icon" onClick={onClose} aria-label="Close"><X size={18} aria-hidden="true" /></button></header>
        {children}
      </div>
    </div>
  );
}

// The one table used for lists of people and records. Columns: { key, label, cell, className }.
// Columns marked "wide" are left out on phones, where a row becomes a short block.
export function Table({ label, columns, rows, rowKey, selected, onSelect, allRows = rows, empty, nameOf }) {
  const all = allRows.length > 0 && allRows.every(row => selected?.has(rowKey(row)));
  const some = !all && allRows.some(row => selected?.has(rowKey(row)));
  const toggle = (list, on) => { const next = new Set(selected); for (const row of list) if (on) next.add(rowKey(row)); else next.delete(rowKey(row)); onSelect(next); };
  if (!rows.length) return <div className="as-none">{empty}</div>;
  return (
    <table className="as-table" aria-label={label}>
      <thead><tr>
        {onSelect && <th className="as-pick"><label><input type="checkbox" aria-label={`Select all ${allRows.length}`} checked={all} ref={node => { if (node) node.indeterminate = some; }} onChange={event => toggle(allRows, event.target.checked)} /><span>Select all {allRows.length}</span></label></th>}
        {columns.map(column => <th key={column.key} className={column.className}>{column.label}</th>)}
      </tr></thead>
      <tbody>{rows.map(row => {
        const key = rowKey(row), on = !!selected?.has(key);
        return <tr key={key} className={on ? 'is-on' : ''}>
          {onSelect && <td className="as-pick"><label><input type="checkbox" aria-label={`Select ${nameOf(row)}`} checked={on} onChange={event => toggle([row], event.target.checked)} /></label></td>}
          {columns.map(column => <td key={column.key} className={column.className}>{column.cell(row)}</td>)}
        </tr>;
      })}</tbody>
    </table>
  );
}
