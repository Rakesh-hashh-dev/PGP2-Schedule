import { useMemo, useState } from "react";
import "../styles/placements.css";
import { Briefcase, Plus, Trash2, Pencil, ExternalLink, CalendarClock, Cloud, X } from "lucide-react";
import { EmptyState } from "./ui.jsx";
import { usePlacementBackup } from "../hooks/usePlacementBackup.js";
import {
  STAGES, normalizeApplication, upcomingDeadlines,
  stageCounts, isOpen, daysBetween, newId,
} from "../lib/placements.js";

const pad = n => String(n).padStart(2, "0");
const todayLocalISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

function dueLabel(days) {
  if (days < 0) return `${-days}d overdue`;
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return `In ${days} days`;
}

const BLANK = { company: "", role: "", stage: "Applied", deadline: "", deadlineNote: "", notes: "", linkUrl: "" };

function Editor({ initial, onSave, onCancel }) {
  const [draft, setDraft] = useState(() => initial
    ? { ...BLANK, ...initial, linkUrl: initial.links?.[0]?.url || "" }
    : BLANK);
  const set = key => event => setDraft(d => ({ ...d, [key]: event.target.value }));
  const submit = event => {
    event.preventDefault();
    const { linkUrl, ...rest } = draft;
    const rest2 = { ...rest, links: linkUrl.trim() ? [{ label: "Link", url: linkUrl }, ...(initial?.links || []).slice(1)] : (initial?.links || []).slice(1) };
    const app = normalizeApplication({ ...initial, ...rest2, id: initial?.id || newId(), updatedAt: new Date().toISOString() });
    if (app) onSave(app);
  };
  return (
    <form className="pl-editor" onSubmit={submit}>
      <div className="pl-editor-head">
        <strong>{initial ? "Edit application" : "Add application"}</strong>
        <button type="button" className="pl-icon-btn" onClick={onCancel} aria-label="Close"><X size={16} /></button>
      </div>
      <div className="pl-grid">
        <label>Company<input value={draft.company} onChange={set("company")} maxLength={80} required autoFocus /></label>
        <label>Role<input value={draft.role} onChange={set("role")} maxLength={80} /></label>
        <label>Stage
          <select value={draft.stage} onChange={set("stage")}>{STAGES.map(s => <option key={s}>{s}</option>)}</select>
        </label>
        <label>Next deadline<input type="date" value={draft.deadline} onChange={set("deadline")} /></label>
        <label>Deadline is for<input value={draft.deadlineNote} onChange={set("deadlineNote")} maxLength={80} placeholder="e.g. Online test" /></label>
        <label>Link<input type="url" value={draft.linkUrl} onChange={set("linkUrl")} placeholder="https://" /></label>
      </div>
      <label>Notes<textarea rows={3} value={draft.notes} onChange={set("notes")} maxLength={2000} /></label>
      <div className="pl-actions">
        <button type="button" className="pl-btn" onClick={onCancel}>Cancel</button>
        <button type="submit" className="pl-btn pl-btn-primary">Save</button>
      </div>
    </form>
  );
}

function BackupVersion({ label, item }) {
  return <details>
    <summary>{label}{item ? ` · ${item.stage}` : ' · Removed'}</summary>
    {item && <div className="pl-backup-version">
      <strong>{item.company}{item.role ? ` · ${item.role}` : ''}</strong>
      {item.deadline && <span>{item.deadlineNote || 'Deadline'} · {item.deadline}</span>}
      {item.notes && <p>{item.notes}</p>}
      {item.links?.map(({ label: name, url }, index) => <span key={`${url}-${index}`}>{name ? `${name} · ` : ''}{url}</span>)}
    </div>}
  </details>;
}

function BackupPanel({ backup, userId }) {
  const { store, status, storageError, enable, resolve, retry } = backup;
  const pendingCount = Object.keys(store.pending).length;
  const conflicts = Object.values(store.conflicts);
  const message = !store.enabled ? "Keep applications on this device or back them up to your signed-in account."
    : status === "offline" ? "Offline. Saved changes will back up when you reconnect."
    : status === "error" ? "Backup couldn’t reach your account. Try syncing again."
    : status === "syncing" ? "Backing up applications…"
    : conflicts.length ? "Review competing changes to complete your backup."
    : pendingCount ? "Changes are waiting to back up."
    : status === "saved" ? "Applications are backed up to your account."
    : "Private backup is enabled on this device.";
  return <section className="pl-backup pl-card" aria-label="Private backup">
    <div className="pl-backup-header">
      <div>
        <h2><Cloud size={16} aria-hidden="true" /> Private backup</h2>
        <p role="status">{message}</p>
        {storageError && <p role="alert">Browser storage is unavailable. Keep this page open until your changes are backed up.</p>}
      </div>
      {userId && (store.enabled
        ? <button className="pl-btn" type="button" onClick={() => void retry()} disabled={status === "syncing"}>Sync now</button>
        : <button className="pl-btn" type="button" onClick={() => void enable()}>Enable private backup</button>)}
    </div>
    {!store.enabled && userId && <p>Enable on each device where you want to sync. Your notes and links are included.</p>}
    {conflicts.length > 0 && <ul className="pl-backup-conflicts">
      {conflicts.map(remote => {
        const local = Object.hasOwn(store.pending, remote.id) ? store.pending[remote.id].item : null;
        return <li key={remote.id}>
          <strong>{local?.company || remote.item?.company || "Application"}</strong>
          <BackupVersion label="On this device" item={local} />
          <BackupVersion label="In your backup" item={remote.item} />
          <div className="pl-actions">
            <button type="button" className="pl-btn" onClick={() => void resolve(remote.id, false)}>Use backed-up version</button>
            <button type="button" className="pl-btn pl-btn-primary" onClick={() => void resolve(remote.id, true)}>Keep my change</button>
          </div>
        </li>;
      })}
    </ul>}
  </section>;
}

export default function PlacementsPage({ userId }) {
  const backup = usePlacementBackup(userId);
  const { items, versions } = backup.store;
  const [filter, setFilter] = useState("All");
  const [editing, setEditing] = useState(null);
  const today = todayLocalISO();

  const counts = useMemo(() => stageCounts(items), [items]);
  const upcoming = useMemo(() => upcomingDeadlines(items, today, 14), [items, today]);
  const shown = useMemo(() => items
    .filter(a => filter === "All" || a.stage === filter)
    .sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || (a.deadline || "9999").localeCompare(b.deadline || "9999") || a.company.localeCompare(b.company)),
  [items, filter]);

  const savedVersion = id => Object.hasOwn(versions, id) ? versions[id] : 0;
  const save = async app => {
    await backup.update(app.id, app, editing?.version);
    setEditing(null);
  };
  const setStage = (id, stage) => backup.update(id, current => current && { ...current, stage, updatedAt: new Date().toISOString() });
  const remove = app => { if (window.confirm(`Remove ${app.company}?`)) void backup.update(app.id, null, savedVersion(app.id)); };

  return (
    <div className="pl-page">
      <header className="pl-head">
        <h1><Briefcase size={20} /> Placements</h1>
        <button type="button" className="pl-btn pl-btn-primary" onClick={() => setEditing({ app: null })}><Plus size={14} /> Add</button>
      </header>
      <p className="pl-sub">Track applications, stages and deadlines.</p>

      {editing && <Editor initial={editing.app} onSave={save} onCancel={() => setEditing(null)} />}
      <BackupPanel backup={backup} userId={userId} />

      {upcoming.length > 0 && (
        <section className="pl-card" aria-label="Upcoming deadlines">
          <h2><CalendarClock size={15} /> Upcoming deadlines</h2>
          <ul className="pl-deadlines">
            {upcoming.map(({ app, days, overdue }) => (
              <li key={app.id} className={overdue ? "is-overdue" : days <= 2 ? "is-soon" : ""}>
                <span><strong>{app.company}</strong>{app.deadlineNote ? ` · ${app.deadlineNote}` : ""}</span>
                <span className="pl-due">{dueLabel(days)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {items.length > 0 && (
        <div className="pl-chips" role="tablist" aria-label="Filter by stage">
          {["All", ...STAGES].map(s => (
            <button key={s} type="button" role="tab" aria-selected={filter === s} className={`pl-chip${filter === s ? " on" : ""}`} onClick={() => setFilter(s)}>
              {s}<span>{s === "All" ? items.length : counts[s]}</span>
            </button>
          ))}
        </div>
      )}

      {items.length === 0 && !editing && (
        <EmptyState icon={Briefcase} title="No applications yet" sub="Add companies you are applying to and track each stage here." action={<button type="button" className="pl-btn pl-btn-primary" onClick={() => setEditing({ app: null })}>Add application</button>} />
      )}

      <ul className="pl-list">
        {shown.map(app => {
          const days = app.deadline ? daysBetween(today, app.deadline) : null;
          return (
            <li key={app.id} className={`pl-item stage-${app.stage.toLowerCase()}${isOpen(app) ? "" : " is-closed"}`}>
              <div className="pl-item-main">
                <div>
                  <strong>{app.company}</strong>
                  {app.role && <span className="pl-role"> · {app.role}</span>}
                </div>
                {app.deadline && isOpen(app) && <div className={`pl-meta${days < 0 ? " is-overdue" : ""}`}>{app.deadlineNote || "Deadline"}: {dueLabel(days)} ({app.deadline})</div>}
                {app.notes && <p className="pl-notes">{app.notes}</p>}
                {app.links.length > 0 && (
                  <div className="pl-links">
                    {app.links.map((l, i) => <a key={i} href={l.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={12} /> {l.label || "Link"}</a>)}
                  </div>
                )}
              </div>
              <div className="pl-item-side">
                <select aria-label={`Stage for ${app.company}`} value={app.stage} onChange={e => setStage(app.id, e.target.value)}>{STAGES.map(s => <option key={s}>{s}</option>)}</select>
                <button type="button" className="pl-icon-btn" onClick={() => setEditing({ app, version: savedVersion(app.id) })} aria-label={`Edit ${app.company}`}><Pencil size={15} /></button>
                <button type="button" className="pl-icon-btn" onClick={() => remove(app)} aria-label={`Remove ${app.company}`}><Trash2 size={15} /></button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
