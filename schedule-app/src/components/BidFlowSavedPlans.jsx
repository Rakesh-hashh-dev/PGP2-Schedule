
import { useState } from 'react';
import { BookmarkPlus, Check, FolderOpen, GitCompare, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import { availablePlan, formatCredits, summarizeBidflowPlan, termDisplayLabel, termKey } from '../lib/bidflowPlan.js';

export default function BidFlowSavedPlans({ saved, plan, courseMap, onSave, onLoad, onRename, onDelete, onUpdate }) {
  const [name, setName] = useState('');
  const [renameId, setRenameId] = useState(null);
  const [left, setLeft] = useState('');
  const [right, setRight] = useState('');
  const selected = [left, right].map(id => saved.find(item => item.id === id));
  const comparable = selected.every(Boolean) && left !== right;
  const limitReached = saved.length >= 5;
  const hasDraft = Boolean(plan.primary.length || plan.backup.length);

  return (
    <section className="bf-saved" aria-label="Saved plans">
      <div className="bf-save-card">
        <div className="bf-save-head">
          <div>
            <h3>{renameId ? 'Rename saved plan' : 'Save current draft'}</h3>
            <p className="bf-review-sub">{renameId ? 'Update the label for this saved plan.' : 'Store up to 5 named snapshots on this device to compare or switch later.'}</p>
          </div>
          <span className="bf-plan-head-count">{saved.length}/5 saved</span>
        </div>
        <form className="bf-save-form" onSubmit={event => {
          event.preventDefault();
          if (!name.trim()) return;
          if (renameId) onRename(renameId, name.trim());
          else if (!limitReached) onSave(name.trim(), plan);
          setName('');
          setRenameId(null);
        }}>
          <label>
            <span className="bf-review-label">{renameId ? 'Rename plan' : 'Plan name'}</span>
            <input maxLength={60} value={name} onChange={event => setName(event.target.value)} placeholder="e.g. Finance focus" />
          </label>
          <div className="bf-save-actions">
            <button className="bf-primary" type="submit" disabled={!name.trim() || (!renameId && (limitReached || !hasDraft))}>
              {renameId ? <><Check size={15} aria-hidden="true" /> Save name</> : <><BookmarkPlus size={15} aria-hidden="true" /> Save current plan</>}
            </button>
            {renameId && <button className="bf-quiet" type="button" onClick={() => { setRenameId(null); setName(''); }}>Cancel</button>}
          </div>
        </form>
        {limitReached && !renameId && <p className="bf-swap-note" data-tone="warn">Five plans are saved. Update or remove a plan to make room for another.</p>}
      </div>

      {saved.length ? <ul className="bf-saved-list">{saved.map(item => {
        const available = availablePlan(item.plan, courseMap);
        const { credits } = summarizeBidflowPlan(available, courseMap);
        const missing = item.plan.primary.length + item.plan.backup.length - available.primary.length - available.backup.length;
        const isRenaming = renameId === item.id;
        return <li key={item.id} data-editing={isRenaming || undefined}>
          <div className="bf-saved-info">
            <div className="bf-saved-title-row">
              <strong>{item.name}</strong>
              {isRenaming && <span className="bf-saved-editing">Renaming</span>}
            </div>
            <div className="bf-saved-meta">
              <span className="bf-saved-pill" data-kind="primary">{available.primary.length} primary</span>
              <span className="bf-saved-pill" data-kind="backup">{available.backup.length} backup</span>
              <span className="bf-saved-pill bf-saved-credits">{formatCredits(credits)} cr</span>
              {missing > 0 && <span className="bf-saved-pill" data-kind="warn">{missing} unavailable</span>}
            </div>
          </div>
          <div className="bf-rank-actions">
            <button className="bf-quiet bf-saved-load" type="button" onClick={() => onLoad(item.plan)}>
              <FolderOpen size={14} aria-hidden="true" /> Load
            </button>
            <button className="bf-quiet" type="button" disabled={!hasDraft} title="Overwrite with your current working draft" onClick={() => onUpdate(item.id, plan)}>
              <RefreshCw size={14} aria-hidden="true" /> Update
            </button>
            <button className="bf-quiet" type="button" onClick={() => { setRenameId(item.id); setName(item.name); }}>
              <Pencil size={14} aria-hidden="true" /> Rename
            </button>
            <button className="bf-quiet bf-remove-pick" type="button" onClick={() => {
              if (!window.confirm('Delete the saved plan “' + item.name + '”?')) return;
              onDelete(item.id);
              if (left === item.id) setLeft('');
              if (right === item.id) setRight('');
              if (renameId === item.id) { setRenameId(null); setName(''); }
            }}>
              <Trash2 size={14} aria-hidden="true" /> Delete
            </button>
          </div>
        </li>;
      })}</ul> : <p className="bf-empty">Save a named copy of your current plan to revisit it later.</p>}

      {saved.length >= 2 && <section className="bf-compare" aria-label="Compare plans">
        <div className="bf-review-head">
          <h3 className="bf-compare-title"><GitCompare size={16} aria-hidden="true" /> Compare plans</h3>
          <p className="bf-review-sub">Pick two saved plans to compare term credits and unique primary electives.</p>
        </div>
        <div className="bf-compare-grid">
          {[['First plan', left, setLeft], ['Second plan', right, setRight]].map(([label, value, select]) =>
            <label key={label}>
              <span className="bf-review-label">{label}</span>
              <select value={value} onChange={event => select(event.target.value)}>
                <option value="">Select a plan</option>
                {saved.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>)}
          {comparable && selected.map((item, index) => {
            const available = availablePlan(item.plan, courseMap);
            const other = availablePlan(selected[1 - index].plan, courseMap);
            const unique = available.primary.filter(id => !other.primary.includes(id));
            const { credits, byTerm } = summarizeBidflowPlan(available, courseMap);
            return <article key={item.id}>
              <div className="bf-compare-card-head">
                <h4>{item.name}</h4>
                <span className="bf-plan-credit">{formatCredits(credits)} cr</span>
              </div>
              <div className="bf-compare-terms">
                {byTerm.length
                  ? byTerm.map(([term, total]) => (
                    <span key={term} className="bf-review-term" data-term={termKey(term)}>
                      {termDisplayLabel(term)} · {formatCredits(total)} cr
                    </span>
                  ))
                  : <span className="bf-review-sub">No primary credits</span>}
              </div>
              <p className="bf-compare-unique-label">{unique.length ? 'Primary choices unique to this plan' : 'Primary choices also appear in the other plan.'}</p>
              {unique.length > 0 && <ul>{unique.map(id => <li key={id}>{courseMap[id].name} · {termDisplayLabel(courseMap[id].term)}</li>)}</ul>}
            </article>;
          })}
        </div>
      </section>}
    </section>
  );
}
