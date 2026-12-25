import { Check, History, RefreshCw, Trash2, TriangleAlert, X } from 'lucide-react';
import { publicationDomain } from '../lib/adminPublication.js';
import { canonicalJson } from '../lib/adminPublicationDomains.js';
import { hasAdminCapability } from '../lib/adminCapabilities.js';
import { changedClasses } from './timetable.js';
import { hrefFor } from './routes.js';
import { Tag } from './ui.jsx';

const AREAS = { communications: 'Messages', system: 'App settings' };

export function PublishBar({ admin, roomClashes }) {
  const { changesCount, openReviewChanges, requestDiscardChanges, saving, originalFlags, preparedFlags, activeAnnouncement, originalAnnouncement } = admin;
  if (!changesCount) return null;
  const classes = changedClasses(preparedFlags.classOverrides, originalFlags.classOverrides);
  const counts = { communications: canonicalJson(activeAnnouncement) === canonicalJson(originalAnnouncement) ? 0 : 1, system: 0 };
  for (const key of new Set([...Object.keys(originalFlags), ...Object.keys(preparedFlags)])) {
    const area = publicationDomain(key);
    if (area && area !== 'schedule' && canonicalJson(originalFlags[key]) !== canonicalJson(preparedFlags[key])) counts[area] += 1;
  }
  const total = classes + counts.communications + counts.system;
  const where = [classes && `Timetable ${classes}`, ...Object.entries(AREAS).map(([area, label]) => counts[area] && `${label} ${counts[area]}`)].filter(Boolean).join(', ');
  return (
    <aside className="as-publish" aria-label="Changes not published">
      <p><i aria-hidden="true" /><strong>{total} change{total === 1 ? '' : 's'} not published</strong><span>{where}</span>
        {roomClashes.length > 0 && <Tag tone="bad"><TriangleAlert size={13} aria-hidden="true" />Room clash</Tag>}</p>
      <button type="button" className="as-btn" onClick={requestDiscardChanges}>Discard</button>
      {/* Always open for review: the window checks the role for each area. */}
      <button type="button" className="as-btn primary" onClick={openReviewChanges} disabled={saving}>Review and publish</button>
    </aside>
  );
}

// What the last publish said, and tidying up old settings.
export function PublishFoot({ admin }) {
  const { configHistory, forceDeployReady, isReadOnlyAdmin, myRole, purgeStaleConfig, saveConfig, saveMsg, setForceDeployReady, setSaveMsg, staleConfigCount } = admin;
  // Expired items are class changes, banners and links, so only someone who publishes those can clear them.
  const canTidy = staleConfigCount > 0 && !isReadOnlyAdmin && ['schedule.publish', 'communications.publish'].some(right => hasAdminCapability(myRole, right));
  if (!saveMsg && !canTidy && !configHistory.length) return null;
  return (
    <footer className="as-foot">
      {saveMsg && <p role="status">{saveMsg}{forceDeployReady && <button type="button" className="as-btn" onClick={() => { setForceDeployReady(false); setSaveMsg(''); saveConfig({ force: true }); }}>Publish anyway</button>}</p>}
      {canTidy && <button type="button" className="as-btn" onClick={purgeStaleConfig}><Trash2 size={15} aria-hidden="true" />Remove {staleConfigCount} expired item{staleConfigCount === 1 ? '' : 's'}</button>}
      {configHistory.length > 0 && <a className="as-btn" href={hrefFor('settings/releases')}><History size={15} aria-hidden="true" />Settings history</a>}
    </footer>
  );
}

const NAMES = { schedule: 'timetable', communications: 'message', system: 'app' };
export function PublishCheck({ check, again, close }) {
  if (!check) return null;
  const name = NAMES[check.domain];
  return (
    <div className={`as-check is-${check.state}`} role="status">
      {check.state === 'checking' && <><RefreshCw size={16} className="spin-icon" aria-hidden="true" /><span>Checking that students get your {name} changes</span></>}
      {check.state === 'live' && <><Check size={16} aria-hidden="true" /><span><strong>Checked.</strong> The student app now gets your {name} changes.</span></>}
      {check.state === 'failed' && <><TriangleAlert size={16} aria-hidden="true" /><span><strong>Published, but not confirmed.</strong> The settings students get don&apos;t match your {name} changes yet. Another admin may have published since.</span><button type="button" className="as-btn" onClick={again}>Check again</button></>}
      {check.state !== 'checking' && <button type="button" className="as-icon" onClick={close} aria-label="Close"><X size={16} aria-hidden="true" /></button>}
    </div>
  );
}
