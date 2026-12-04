import { useMemo, useState } from 'react';
import '../styles/admin-term-rollover.css';
import { CalendarSync, Copy, Check, Play, AlertTriangle, XCircle, CheckCircle2 } from 'lucide-react';
import { TERM, LEGEND } from '../data/schedule.js';
import { AREA } from '../data/areas.js';
import { ARCHIVED_TERMS } from '../data/archive/index.js';
import { FEED_URL } from '../lib/sheet.js';
import { SINGLE_SECTION_CODES, END_TERM_WINDOW } from '../../supabase/functions/_shared/scheduleNormalize.js';
import {
  ROLLOVER_STEPS, nextTermNumber, preflightFeed, preflightFindings, archiveInstructions, snapshotCommands,
  RESET_SQL, RESET_APPS_SCRIPT, loadProgress, saveProgress, itemKey, stepProgress,
} from '../lib/termRollover.js';

function CodeBlock({ text, label }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard blocked */ }
  };
  return (
    <div className="trw-code">
      <div className="trw-code-head"><span>{label}</span>
        <button type="button" className="admin-btn outline" onClick={copy}>{copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy'}</button>
      </div>
      <pre>{text}</pre>
    </div>
  );
}

const ICON = { error: XCircle, warn: AlertTriangle, ok: CheckCircle2 };

export default function AdminTermRollover() {
  const nextNumber = nextTermNumber(TERM?.number) || '?';
  const [progress, setProgress] = useState(() => loadProgress(nextNumber));
  const [open, setOpen] = useState('preflight');
  const [feedState, setFeedState] = useState({ status: 'idle' });
  const [verify, setVerify] = useState(null);

  const toggle = (stepId, index) => setProgress(prev => {
    const key = itemKey(stepId, index);
    const next = { ...prev, [key]: !prev[key] };
    saveProgress(nextNumber, next);
    return next;
  });
  const resetProgress = () => { if (window.confirm('Clear all checked rollover steps?')) { setProgress({}); saveProgress(nextNumber, {}); } };

  const archive = useMemo(() => archiveInstructions({ term: TERM, legend: LEGEND }), []);

  const runPreflight = async () => {
    setFeedState({ status: 'loading' });
    try {
      const res = await fetch(FEED_URL, { redirect: 'follow' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const feed = await res.json();
      if (feed?.error) throw new Error(feed.error);
      const report = preflightFeed(feed, { areaMap: AREA, singleCodes: SINGLE_SECTION_CODES, endTermWindow: END_TERM_WINDOW });
      setFeedState({ status: 'done', report, findings: preflightFindings(report), sameTerm: feed.TERM?.start === TERM?.start });
    } catch (e) {
      setFeedState({ status: 'error', message: e.message || String(e) });
    }
  };

  const runVerify = async () => {
    const last = ARCHIVED_TERMS[ARCHIVED_TERMS.length - 1];
    const result = { guard: null, archive: null };
    // The guard (App.jsx) resets a profile whose stored _enrolledTerm differs
    // from the bundled TERM.number. After rollover that number must be new.
    result.guard = !last
      ? { ok: false, text: 'No archived term found. Archive the current term first.' }
      : TERM?.number === last.number
        ? { ok: false, text: `Bundled TERM.number is still "${TERM.number}", same as the latest archive. Students enrolled in it would NOT be sent to re-onboarding.` }
        : { ok: true, text: `Students stored as term "${last.number}" will be re-onboarded: bundled TERM.number is "${TERM?.number}".` };
    try {
      const classes = last ? await last.loadClasses() : [];
      result.archive = classes.length > 0
        ? { ok: true, text: `Archive "${last.number}" loads ${classes.length} classes.` }
        : { ok: false, text: 'Latest archive loaded but has no classes.' };
    } catch (e) {
      result.archive = { ok: false, text: `Archive failed to load: ${e.message || e}` };
    }
    setVerify(result);
  };

  return (
    <section className="admin-card admin-span-all admin-g-system trw" aria-label="Term rollover wizard">
      <h2><CalendarSync size={20} /> Term rollover wizard: Term {TERM?.number} to Term {nextNumber}</h2>
      <p className="admin-subtext">
        A checklist for swapping in the next term&apos;s timetable. Code changes (archive, snapshot) are generated for you to run; this panel never edits files or the database.
        Progress is saved in this browser for Term {nextNumber}.
      </p>
      <ol className="trw-steps">
        {ROLLOVER_STEPS.map((step, index) => {
          const p = stepProgress(step, progress);
          const isOpen = open === step.id;
          return (
            <li key={step.id} className={`trw-step${p.complete ? ' is-done' : ''}`}>
              <button type="button" className="trw-step-head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : step.id)}>
                <span className="trw-num">{p.complete ? <Check size={14} /> : index + 1}</span>
                <span className="trw-title">{step.title}</span>
                <span className="trw-count">{p.done}/{p.total}</span>
              </button>
              {isOpen && (
                <div className="trw-body">
                  <ul className="trw-checks">
                    {step.items.map((label, i) => (
                      <li key={i}><label><input type="checkbox" checked={!!progress[itemKey(step.id, i)]} onChange={() => toggle(step.id, i)} /> {label}</label></li>
                    ))}
                  </ul>

                  {step.id === 'preflight' && (
                    <>
                      <button type="button" className="admin-btn" onClick={runPreflight} disabled={feedState.status === 'loading'}>
                        <Play size={14} /> {feedState.status === 'loading' ? 'Loading feed...' : 'Load live feed and check'}
                      </button>
                      {feedState.status === 'error' && <p className="trw-finding is-error"><XCircle size={14} /> Could not load the feed: {feedState.message}</p>}
                      {feedState.status === 'done' && (
                        <div>
                          <p className="admin-subtext">
                            Feed term {feedState.report.term?.number || '(none)'}: {feedState.report.term?.start} to {feedState.report.term?.end}. {feedState.report.classCount} classes, {feedState.report.legendCount} courses, {feedState.report.studentCount} students.
                            {feedState.sameTerm && ' The feed still holds the current term; run this again after the new sheet is live.'}
                          </p>
                          <ul className="trw-findings">
                            {feedState.findings.map((f, i) => { const Icon = ICON[f.level]; return <li key={i} className={`trw-finding is-${f.level}`}><Icon size={14} /> {f.text}</li>; })}
                          </ul>
                          <p className="admin-subtext">Section values seen: {Object.entries(feedState.report.sectionCounts).map(([k, v]) => `${k} (${v})`).join(', ') || 'none'}</p>
                        </div>
                      )}
                    </>
                  )}

                  {step.id === 'archive' && (
                    <>
                      <CodeBlock label="Shell, from the repo root" text={archive.commands} />
                      <p className="admin-subtext">{archive.indexNote}</p>
                      <CodeBlock label={`src/data/archive/index.js (entry for Term ${TERM?.number})`} text={archive.entry} />
                    </>
                  )}

                  {step.id === 'feed' && <CodeBlock label="Shell" text={snapshotCommands(nextNumber)} />}

                  {step.id === 'hacks' && (
                    <p className="admin-subtext">
                      Current values: SINGLE_SECTION_CODES = {[...SINGLE_SECTION_CODES].join(', ')}; END_TERM_WINDOW = {END_TERM_WINDOW.from} to {END_TERM_WINDOW.to}; {Object.keys(AREA).length} codes in areas.js.
                      The pre-flight above flags stale entries. Sections are hard-coded A/B in override keys, onboarding and allocation; if the new term differs, plan code changes first.
                    </p>
                  )}

                  {step.id === 'reset' && (
                    <>
                      <p className="admin-subtext">No admin RPC exists for this, so it is manual on purpose (destructive, prod). schedule-diff already ignores log entries older than 3 hours and skips runs with more than 12 changes, but reset anyway.</p>
                      <CodeBlock label="Apps Script" text={RESET_APPS_SCRIPT + '\nresetChangeTracking();'} />
                      <CodeBlock label="Supabase SQL editor" text={RESET_SQL} />
                    </>
                  )}

                  {step.id === 'verify' && (
                    <>
                      <button type="button" className="admin-btn" onClick={runVerify}><Play size={14} /> Run checks</button>
                      {verify && (
                        <ul className="trw-findings">
                          {[verify.guard, verify.archive].map((r, i) => (
                            <li key={i} className={`trw-finding is-${r.ok ? 'ok' : 'error'}`}>{r.ok ? <CheckCircle2 size={14} /> : <XCircle size={14} />} {r.text}</li>
                          ))}
                        </ul>
                      )}
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <button type="button" className="admin-btn outline" onClick={resetProgress}>Clear progress</button>
    </section>
  );
}
