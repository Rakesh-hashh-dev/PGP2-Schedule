import { useState } from 'react';
import { Cloud, CloudDownload, CloudUpload, RefreshCw } from 'lucide-react';
import { supabase } from '../lib/supabase.js';
import { normalizeBidflowWorkspace } from '../lib/bidflowPlan.js';

const formatDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

export default function BidFlowBackup({ accountId, cycle, workspace, onRestore }) {
  const [backup, setBackup] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);
  const [confirm, setConfirm] = useState('');

  async function request(run, success) {
    setBusy(true);
    setMessage('');
    setError(false);
    try {
      const { data, error: failure } = await run();
      if (failure) throw failure;
      setBackup(data);
      setMessage(success);
    } catch (failure) {
      const changedElsewhere = failure.code === 'PT409';
      if (changedElsewhere) setBackup(undefined);
      setError(true);
      setMessage(changedElsewhere ? 'The account backup changed. Check it again before replacing it.'
        : 'The account backup is unavailable. Your plans can still be edited on this device.');
    } finally {
      setBusy(false);
      setConfirm('');
    }
  }

  function check() {
    void request(() => supabase.from('bidflow_backups').select('version,workspace,updated_at')
      .eq('owner_id', accountId).eq('cycle', cycle).maybeSingle().abortSignal(AbortSignal.timeout(12000)), '');
  }

  function save() {
    void request(() => supabase.rpc('save_bidflow_backup', {
      p_account: accountId, p_cycle: cycle, p_version: backup?.version || 0, p_workspace: workspace,
    }).abortSignal(AbortSignal.timeout(12000)), 'Account backup saved.');
  }

  const existsLocally = Boolean(workspace.plan.primary.length || workspace.plan.backup.length || workspace.saved.length);
  return <section className="bf-review-panel bf-backup-panel" aria-label="Private account backup">
    <div className="bf-backup-head">
      <div className="bf-review-head">
        <h3><Cloud size={16} aria-hidden="true" /> Private account backup</h3>
        <p className="bf-review-sub">Back up this term’s draft and saved plans to restore them on another device.</p>
      </div>
      {backup !== undefined && (
        <span className="bf-review-status" data-tone={backup ? 'ok' : 'muted'}>
          {backup ? 'Backup found' : 'Not backed up'}
        </span>
      )}
    </div>
    {backup === null && <p className="bf-backup-meta">No account backup for this term.</p>}
    {backup && <p className="bf-backup-meta">Last backed up {formatDate.format(new Date(backup.updated_at))} IST.</p>}
    {message && <p className="bf-swap-note" data-tone={error ? 'warn' : 'ok'} role={error ? 'alert' : 'status'}>{message}</p>}
    <div className="bf-admin-actions">
      <button type="button" className="bf-quiet bf-backup-btn" disabled={busy} onClick={check}>
        <RefreshCw size={14} className={busy ? 'spin-icon' : undefined} aria-hidden="true" /> {busy ? 'Working…' : 'Check account backup'}
      </button>
      {backup !== undefined && <button type="button" className="bf-quiet bf-backup-btn" disabled={busy || !existsLocally}
        onClick={() => backup ? setConfirm('replace') : save()}>
        <CloudUpload size={14} aria-hidden="true" /> {backup ? 'Replace account backup' : 'Back up this device'}
      </button>}
      {backup && <button type="button" className="bf-quiet bf-backup-btn" disabled={busy} onClick={() => setConfirm('restore')}>
        <CloudDownload size={14} aria-hidden="true" /> Restore account backup
      </button>}
    </div>
    {confirm && <div className="bf-notice bf-backup-confirm">
      <p>{confirm === 'restore' ? 'Restore these plans on this device? You can undo the restore.' : 'Replace the account copy with the plans on this device?'}</p>
      <div className="bf-admin-actions">
        <button type="button" className="bf-primary" disabled={busy} onClick={() => {
          if (confirm === 'replace') save();
          else {
            onRestore(normalizeBidflowWorkspace(backup.workspace));
            setConfirm('');
            setError(false);
            setMessage('Account backup restored to this device.');
          }
        }}>{confirm === 'restore' ? 'Restore plans' : 'Replace backup'}</button>
        <button type="button" className="bf-quiet" disabled={busy} onClick={() => setConfirm('')}>Cancel</button>
      </div>
    </div>}
  </section>;
}
