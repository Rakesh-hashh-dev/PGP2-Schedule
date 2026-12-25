// Pieces that sit around every admin section: toasts, tools, publishing and shared windows.
// `admin` is the shared state and actions from useAdminWorkspace.
import AdminPublishWorkspace from '../AdminPublishWorkspace.jsx';
import { discardWorkspaceDraft, loadWorkspaceDraft } from '../../lib/adminDraftRecovery.js';
import { mergePublishedDomain } from '../../lib/adminPublication.js';
import { ADMIN_DEFAULT_FLAGS } from '../../lib/adminPublicationDomains.js';
import { Save, Trash2, Check, CheckCircle2, RefreshCw, AlertTriangle, FileText, X, Clock3 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import AdminCommandPalette from '../AdminCommandPalette';
import { AdminActionBadge, AdminDraftRecovery, AdminModal, AdminWorkspaceShortcuts } from './adminParts.jsx';

export function DeployToast({ admin }) {
  const { deployToast, setDeployToast } = admin;
  return (
    deployToast && (
      <aside className="admin-deploy-toast" role="status" aria-live="polite">
        <div className="admin-deploy-toast-icon">
          <CheckCircle2 size={20} />
        </div>
        <div className="admin-deploy-toast-content">
          <div className="admin-deploy-toast-head">
            <strong>{deployToast.title}</strong>
            <span className="admin-deploy-toast-live"><i /> Live</span>
            {deployToast.time && <span className="admin-deploy-toast-time">{deployToast.time}</span>}
          </div>
          <p>{deployToast.message}</p>
        </div>
        <button
          type="button"
          className="admin-deploy-toast-close"
          onClick={() => setDeployToast(null)}
          aria-label="Close notification"
        >
          <X size={15} />
        </button>
      </aside>
    )
  );
}

export function UndoToast({ admin }) {
  const { runUndo, undoToast } = admin;
  return (
    undoToast && (
      <div style={{ position: "fixed", left: "50%", bottom: 28, transform: "translateX(-50%)", zIndex: 1000, display: "flex", alignItems: "center", gap: 16, padding: "12px 18px", background: "var(--text)", color: "var(--bg)", borderRadius: 12, boxShadow: "0 8px 30px rgba(0,0,0,0.25)", fontSize: 14, fontWeight: 600, maxWidth: "90vw" }}>
        <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{undoToast.label}</span>
        <button onClick={runUndo} style={{ background: "transparent", border: "none", color: "var(--live-text)", fontWeight: 800, cursor: "pointer", fontSize: 14, padding: "2px 6px", flex: "0 0 auto" }}>Undo</button>
      </div>
    )
  );
}

export function WorkspaceTools({ admin }) {
  const {
    activeAnnouncement, admin_id, applyFlags, draftBases, draftResetKeys, myRole, originalAnnouncement,
    originalFlags, preparedFlags, runAdminCommand, setActiveAnnouncement, setDraftBases, setFeedbackFlashes,
    setReviewOpen, setUpdatePromptDesc, setUpdatePromptHighlights, setUpdatePromptTitle,
  } = admin;
  return (
    <div className="admin-workspace-tools">
    <AdminWorkspaceShortcuts key={`shortcuts:${admin_id}`} userId={admin_id} role={myRole} onCommand={runAdminCommand} />
    {originalFlags && <AdminDraftRecovery key={`drafts:${admin_id}`} role={myRole} flags={preparedFlags} originalFlags={originalFlags} announcement={activeAnnouncement} originalAnnouncement={originalAnnouncement} baseOverrides={draftBases} resetKeys={draftResetKeys}
      onResume={(domain,payload,base) => {
        applyFlags(current=>({...structuredClone(ADMIN_DEFAULT_FLAGS),...mergePublishedDomain(current,domain,payload)}));
        setDraftBases(current=>({...current,[domain]:base}));
        if(domain==='communications') {
          setActiveAnnouncement(payload.announcement);
          setFeedbackFlashes(payload.flags.feedbackFlashes || []);
          setUpdatePromptTitle(payload.flags.updatePrompt?.title || '');
          setUpdatePromptDesc(payload.flags.updatePrompt?.desc || '');
          setUpdatePromptHighlights((payload.flags.updatePrompt?.highlights || []).join('\n'));
        }
        setReviewOpen(true);
      }} />}
    </div>
  );
}

export function ChangeDock({ admin }) {
  const { changesCount, isReadOnlyAdmin, openReviewChanges, requestDiscardChanges, saving } = admin;
  return (
    changesCount > 0 && (
      <aside className="admin-change-dock" aria-label="Staged configuration changes">
        <div className="admin-change-dock-copy">
          <AdminActionBadge mode="staged" />
          <span><strong>{changesCount} pending change{changesCount === 1 ? "" : "s"}</strong><small>Not visible to students until deployed</small></span>
        </div>
        <div className="admin-change-dock-actions">
          <button type="button" className="admin-btn" onClick={requestDiscardChanges}>Discard</button>
          <button type="button" className="admin-btn outline" onClick={openReviewChanges}><FileText size={15} /> Review</button>
          <button type="button" className="admin-btn primary" onClick={openReviewChanges} disabled={saving || isReadOnlyAdmin}><Save size={15} /> Deploy safely</button>
        </div>
      </aside>
    )
  );
}

export function PublishFooter({ admin }) {
  const {
    activeOverrideCount, changesCount, configHistory, forceDeployReady, isReadOnlyAdmin, openReviewChanges,
    originalFlags, purgeStaleConfig, requestDiscardChanges, saveConfig, saveMsg, saving, setActiveTab,
    setForceDeployReady, setSaveMsg, staleConfigCount,
  } = admin;
  return (
    <div className="admin-save-footer" style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
      {changesCount > 0 && (
        <button className="admin-btn" onClick={openReviewChanges} style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <FileText size={16} /> Review {changesCount} change{changesCount > 1 ? "s" : ""}
        </button>
      )}
      <button className="admin-save-btn" onClick={openReviewChanges} disabled={saving || changesCount === 0 || isReadOnlyAdmin} style={{ position: "relative" }}>
        <Save size={18} /> {saving ? "Saving..." : changesCount ? "Review and Deploy" : "Config is up to date"}
        {changesCount > 0 && (
           <div style={{ position: "absolute", top: -8, right: -8, background: "var(--danger)", color: "#fff", fontSize: 10, fontWeight: "bold", padding: "2px 6px", borderRadius: 10 }}>
             {changesCount} changed
           </div>
        )}
      </button>
      {saveMsg && (
        <span className={`admin-save-msg ${saveMsg.includes("Failed") || saveMsg.includes("Error") || saveMsg.includes("⚠") ? "error" : "success"}`}>
          {saveMsg.includes("Successfully") && <Check size={16} />}
          {saveMsg}
          {forceDeployReady && (
            <button
              onClick={() => { setForceDeployReady(false); setSaveMsg(""); saveConfig({ force: true }); }}
              style={{
                marginLeft: 10, padding: "3px 10px", borderRadius: 6, border: "none",
                background: "#fff", color: "#b45309", fontWeight: 700, fontSize: 12,
                cursor: "pointer", whiteSpace: "nowrap"
              }}
            >
              Force Deploy
            </button>
          )}
        </span>
      )}
      {activeOverrideCount > 0 && (
        <span style={{ fontSize: 12, color: "var(--orange)", display: "flex", alignItems: "center", gap: 4 }}>
          <AlertTriangle size={14} /> {activeOverrideCount} active overrides
        </span>
      )}
      {staleConfigCount > 0 && (
        <button className="admin-btn outline" onClick={purgeStaleConfig} title="Remove past-dated class overrides, expired announcements and quick links from the config students download" style={{ padding: "9px 16px" }}>
          <Trash2 size={15} /> Purge expired ({staleConfigCount})
        </button>
      )}
      {originalFlags && (
        <button className="admin-btn outline" onClick={requestDiscardChanges} disabled={changesCount === 0} style={{ padding: "9px 16px" }}>
          <RefreshCw size={15} /> Revert Changes
        </button>
      )}
      {configHistory.length > 0 && <button type="button" className="admin-btn outline" onClick={() => { setActiveTab("system"); requestAnimationFrame(() => document.querySelector(".config-history-card")?.scrollIntoView({ behavior: "smooth", block: "start" })); }} style={{ padding: "9px 16px" }}><Clock3 size={15} /> Review history</button>}
    </div>
  );
}

export function ConfirmWindow({ admin }) {
  const {
    adminConfirm, adminConfirmBusy, adminConfirmValue, runAdminConfirmation, setAdminConfirm,
    setAdminConfirmValue,
  } = admin;
  return (
    adminConfirm && (
      <AdminModal
        title={adminConfirm.title}
        subtitle={adminConfirm.description}
        onClose={() => { if (!adminConfirmBusy) { setAdminConfirm(null); setAdminConfirmValue(""); } }}
        width={500}
      >
        <div className={`admin-confirm-impact is-${adminConfirm.tone || "warning"}`}>
          <AlertTriangle size={18} />
          <span>{adminConfirm.impact}</span>
        </div>
        {adminConfirm.requireText && (
          <label className="admin-confirm-field">
            <span>Type <strong>{adminConfirm.requireText}</strong> to confirm</span>
            <input autoFocus className="admin-input" value={adminConfirmValue} onChange={event => setAdminConfirmValue(event.target.value)} onKeyDown={event => { if (event.key === "Enter") runAdminConfirmation(); }} />
          </label>
        )}
        <div className="admin-confirm-actions">
          <button type="button" className="admin-btn" disabled={adminConfirmBusy} onClick={() => { setAdminConfirm(null); setAdminConfirmValue(""); }}>Cancel</button>
          <button
            type="button"
            className={`admin-btn ${adminConfirm.tone === "danger" ? "danger" : "primary"}`}
            disabled={adminConfirmBusy || (adminConfirm.requireText && adminConfirmValue.trim().toUpperCase() !== adminConfirm.requireText.toUpperCase())}
            onClick={runAdminConfirmation}
          >
            {adminConfirmBusy ? "Working…" : adminConfirm.confirmLabel || "Continue"}
          </button>
        </div>
      </AdminModal>
    )
  );
}

export function PublishWindow({ admin }) {
  const {
    activeAnnouncement, applyFlags, draftBases, myRole, onConfigSaved, originalAnnouncement, originalFlags,
    onPublishedDomain, preparedFlags, publishWarning, reviewOpen, scheduleDeployAt, setActiveAnnouncement, setDraftBases, setDraftResetKeys,
    setFeedbackFlashes, setLoadedUpdatedAt, setOriginalAnnouncement, setOriginalFlags, setReviewOpen, setSaveMsg,
    setUpdatePromptDesc, setUpdatePromptHighlights, setUpdatePromptTitle, stagedDiff, triggerDeployToast,
  } = admin;
  return (
    reviewOpen && (
      <AdminModal
        title="Review & publish"
        subtitle="Inspect staged domain changes, resolve concurrent conflicts, and deploy or schedule releases."
        onClose={() => setReviewOpen(false)}
        width={980}
        className="admin-publish-modal-wrapper"
      >
        <AdminPublishWorkspace
          role={myRole}
          flags={preparedFlags}
          originalFlags={originalFlags}
          stagedDiff={stagedDiff}
          announcement={activeAnnouncement}
          originalAnnouncement={originalAnnouncement}
          scheduleAt={scheduleDeployAt}
          baseOverrides={draftBases}
          scheduleWarning={publishWarning}
          onClose={() => setReviewOpen(false)}
          onScheduled={(domain,payload) => {
            // The change now waits on the server, so the editor goes back to what is live.
            applyFlags(current => ({...structuredClone(ADMIN_DEFAULT_FLAGS),...mergePublishedDomain(current,domain,payload)}));
            setOriginalFlags(current => mergePublishedDomain(current,domain,payload));
            setDraftBases(current => { const next={...current}; delete next[domain]; return next; });
            // The private copy holds the same change, and would come back as unfinished work.
            loadWorkspaceDraft(domain).then(draft => draft && discardWorkspaceDraft(domain,Number(draft.draft_revision))).catch(()=>{})
              .finally(() => setDraftResetKeys(current => ({...current,[domain]:(current[domain]||0)+1})));
            if(domain==='communications') {
              setActiveAnnouncement(payload.announcement); setOriginalAnnouncement(payload.announcement);
              setFeedbackFlashes(payload.flags.feedbackFlashes||[]);
              setUpdatePromptTitle(payload.flags.updatePrompt?.title||'');setUpdatePromptDesc(payload.flags.updatePrompt?.desc||'');setUpdatePromptHighlights((payload.flags.updatePrompt?.highlights||[]).join('\n'));
            }
          }}
          onPublished={async (domain,payload,revision) => {
            onPublishedDomain?.(domain, payload);
            applyFlags(current => ({...structuredClone(ADMIN_DEFAULT_FLAGS),...mergePublishedDomain(current,domain,payload)}));
            setOriginalFlags(current => mergePublishedDomain(current,domain,payload));
            setDraftBases(current => { const next={...current}; delete next[domain]; return next; });
            setDraftResetKeys(current => ({...current,[domain]:(current[domain]||0)+1}));
            if(domain==='communications') {
              setActiveAnnouncement(payload.announcement); setOriginalAnnouncement(payload.announcement);
              setFeedbackFlashes(payload.flags.feedbackFlashes||[]);
              setUpdatePromptTitle(payload.flags.updatePrompt?.title||'');setUpdatePromptDesc(payload.flags.updatePrompt?.desc||'');setUpdatePromptHighlights((payload.flags.updatePrompt?.highlights||[]).join('\n'));
            }
            const domainLabel = domain ? domain.charAt(0).toUpperCase() + domain.slice(1) : "Configuration";
            triggerDeployToast({
              title: `${domainLabel} deployed successfully`,
              message: `${domainLabel}${revision ? ` (Revision #${revision})` : ''} is now live for all students.`,
              time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            });
            setSaveMsg('Published '+domain+'. Other staged areas are preserved.');
            if (onConfigSaved) {
              const { data, error } = await supabase.from('system_config').select('flags,updated_at').eq('id','global').single();
              if (!error) { onConfigSaved(data.flags); setLoadedUpdatedAt(data.updated_at); }
              else setSaveMsg('Published '+domain+'. Live refresh is pending; your edits are preserved.');
            }
          }}
        />
      </AdminModal>
    )
  );
}

export function ShortcutsWindow({ admin }) {
  const { setShowShortcutsHelp, showShortcutsHelp } = admin;
  return (
    showShortcutsHelp && (
      <AdminModal
        title="Keyboard Shortcuts"
        subtitle="Quick navigation and publishing shortcuts for Admin Tools."
        onClose={() => setShowShortcutsHelp(false)}
        width={420}
      >
        <div className="admin-shortcuts-list">
          <div className="admin-shortcut-row"><span>Open operational search</span><kbd>Ctrl / ⌘ + K</kbd></div>
          <div className="admin-shortcut-row"><span>Quick search (outside inputs)</span><kbd>/</kbd></div>
          <div className="admin-shortcut-row"><span>Review &amp; Deploy staged changes</span><kbd>Ctrl / ⌘ + S</kbd></div>
          <div className="admin-shortcut-row"><span>Toggle this shortcuts guide</span><kbd>?</kbd></div>
        </div>
      </AdminModal>
    )
  );
}

export function CommandPalette({ admin }) {
  const {
    allUsers, auditLogs, flags, isCommandPaletteOpen, myRole, runAdminCommand, setActiveTab,
    setIsCommandPaletteOpen, setSaveMsg, setSelectedUser,
  } = admin;
  return (
    <AdminCommandPalette 
       role={myRole} onCommand={runAdminCommand}
       isOpen={isCommandPaletteOpen}
       onClose={() => setIsCommandPaletteOpen(false)}
       allUsers={allUsers}
       flags={flags}
       auditLogs={auditLogs}
       onUserSelect={(u) => {
          setSelectedUser(u);
          setIsCommandPaletteOpen(false);
       }}
       onFlagSelect={(fKey) => {
          setActiveTab('system', `setting:${fKey}`);
          setSaveMsg('Open settings for '+fKey+'. Review any edits before publishing.');
          setIsCommandPaletteOpen(false);
       }}
    />
  );
}
