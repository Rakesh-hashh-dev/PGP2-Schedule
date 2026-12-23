import { useEffect, useState } from 'react';
import { ArrowLeft, LogOut, Moon, RefreshCw, Sun } from 'lucide-react';
import { refreshControls, useAppControls } from '../lib/appControls.js';
import { bidflowCatalogFreshness, bidflowCatalogNotice, bidflowPlanKey } from '../lib/bidflowPlan.js';
import BidFlowWorkspace from './BidFlowWorkspace.jsx';
import { isPgp1Catalog } from '../lib/studentCohort.js';

const dateTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

function CatalogTime({ label, value }) {
  const date = new Date(value);
  if (!value || !Number.isFinite(date.getTime())) return null;
  return <span>{label} <time dateTime={date.toISOString()}>{dateTime.format(date)} IST</time></span>;
}

const catalogMessages = {
  checking: 'Checking the published catalog…',
  checked: 'Published catalog checked',
  saved: 'The catalog could not be refreshed. Showing the saved publication.',
  unavailable: 'The catalog could not be checked. Try again when connected.',
};

function readStoredTheme() {
  try {
    const value = localStorage.getItem('pgp2.theme');
    return value === 'light' || value === 'dark' || value === 'system' ? value : 'system';
  } catch {
    return 'system';
  }
}

export default function BidFlowPage({ userId, studentName, timetable, onApply, onBack, backLabel = 'Back to Planner', theme: controlledTheme, onThemeChange, standalone = false, accountPreview = false, onSignOut, onSwitchWorkspace }) {
  const controls = useAppControls();
  const config = controls.payload.bidflow;
  const matchesCohort = !standalone || isPgp1Catalog(config.cohort);
  const catalogNotice = matchesCohort ? bidflowCatalogNotice(controls) : 'The PGP1 elective catalog is not available yet.';
  const catalog = bidflowCatalogFreshness(controls);
  const storageKey = config.enabled && matchesCohort && userId
    ? (accountPreview ? 'pgp1-preview:' : '') + bidflowPlanKey(userId, config) : undefined;
  const [fallbackTheme, setFallbackTheme] = useState(readStoredTheme);
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event) => setSystemDark(event.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const theme = controlledTheme ?? fallbackTheme;
  const isDark = theme === 'dark' || (theme === 'system' && systemDark);

  useEffect(() => {
    if (onThemeChange) return;
    if (isDark) document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isDark ? '#101216' : '#15182B');
  }, [isDark, onThemeChange]);

  function toggleTheme() {
    const next = isDark ? 'light' : 'dark';
    if (onThemeChange) {
      onThemeChange(next);
      return;
    }
    setFallbackTheme(next);
    try { localStorage.setItem('pgp2.theme', next); } catch { }
  }

  return <main className="bidflow-page tf-page-stage" tabIndex={-1} aria-label="BidFlow elective planner">
    <nav className="bidflow-page-nav" aria-label="BidFlow navigation">
      {standalone ? <div className="bf-account">
        <strong>{studentName || 'Student'}</strong>
        <span>{accountPreview ? 'PGP1 · Account preview' : 'PGP1 · 2026–28'}</span>
      </div> : <button type="button" className="bf-quiet" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" /> {backLabel}</button>}
      <div className="bf-account-actions">
      <button
        type="button"
        className="bf-quiet bf-theme-toggle"
        onClick={toggleTheme}
        aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
        title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      >
        {isDark ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
        <span>{isDark ? 'Light mode' : 'Dark mode'}</span>
      </button>
      {standalone && onBack && <button type="button" className="bf-quiet" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" /> {backLabel}</button>}
      {accountPreview && onSwitchWorkspace && <button type="button" className="bf-quiet" onClick={onSwitchWorkspace}>Switch workspace</button>}
      {standalone && onSignOut && <button type="button" className="bf-quiet bf-signout" onClick={onSignOut} title="Sign out"><LogOut size={16} aria-hidden="true" /> Sign out</button>}
      </div>
    </nav>
    <section className="bidflow-page-content" aria-label="Elective workspace">
      <BidFlowWorkspace key={storageKey} config={config} storageKey={storageKey} accountId={accountPreview ? undefined : userId} catalogNotice={catalogNotice}
        catalogStatus={<section className="bf-catalog-freshness" aria-label="Catalog freshness" data-status={catalog.status}>
          <div role="status"><strong>{catalogMessages[catalog.status]}</strong>
            <CatalogTime label="Published" value={catalog.publishedAt} />
            <CatalogTime label="Last checked" value={catalog.checkedAt} />
          </div>
          <button className="bf-quiet" type="button" onClick={() => void refreshControls()} disabled={catalog.status === 'checking'} aria-label="Check for updates" title="Check for updates">
            <RefreshCw size={15} aria-hidden="true" /> Check
          </button>
        </section>}
        timetable={timetable} onApply={onApply} onClose={onBack} studentName={studentName} />
    </section>
  </main>;
}
