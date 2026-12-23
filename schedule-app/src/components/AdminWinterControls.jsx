import { lazy, Suspense, useState } from 'react';
import { Snowflake } from 'lucide-react';
import { validWinterDates, winterDates } from '../lib/winter.js';

const WinterPreview = lazy(() => import('./WinterSettings.jsx').then(module => ({ default: module.AdminWinterPreview })));

export default function AdminWinterControls({ flags, onChange, disabled }) {
  const [preview, setPreview] = useState(false);
  const configured = winterDates(flags);
  const [draft, setDraft] = useState(null);
  const dates = draft ?? configured;
  const unchanged = dates.start === configured.start && dates.end === configured.end;
  return <section className="admin-card admin-g-system system-control-card">
    <h2><Snowflake size={20} /> Winter theme</h2>
    <p className="admin-subtext">Changes are staged. Review and publish the System area to apply them.</p>
    <fieldset className="admin-readonly-group" disabled={disabled}>
      <label className="admin-field"><span>First day (IST)</span><input className="admin-input" type="date" value={dates.start} onChange={event => setDraft({ ...dates, start: event.target.value })} /></label>
      <label className="admin-field"><span>Last day (IST)</span><input className="admin-input" type="date" value={dates.end} onChange={event => setDraft({ ...dates, end: event.target.value })} /></label>
      <button type="button" className="admin-btn" disabled={unchanged || !validWinterDates(dates)} onClick={() => { onChange({ ...flags, winter: { ...(flags.winter || {}), ...dates } }); setDraft(null); }}>Stage winter dates</button>
      <p className="admin-subtext">Configured: {configured.start} to {configured.end}. The last day can&rsquo;t be before the first. Special days inside the dates: Christmas (24–25 Dec), New Year (31 Dec–1 Jan, fireworks 8 PM–2 AM) and Makar Sankranti (14–15 Jan). Republic Day décor replaces winter on 26 January.</p>
      <label className="admin-field"><span><input type="checkbox" checked={flags.features?.winterDecor !== false} onChange={event => onChange({ ...flags, features: { ...(flags.features || {}), winterDecor: event.target.checked } })} /> Winter theme</span></label>
      <p className="admin-subtext">This is the same switch shown under Features. Students can choose Full, Colours only or Off for themselves. No notifications are sent.</p>
    </fieldset>
    <button type="button" className="admin-btn" aria-expanded={preview} onClick={() => setPreview(!preview)}>
      {preview ? 'Close preview' : 'Preview winter scenes'}
    </button>
    {preview && <Suspense fallback={<p>Loading preview…</p>}><WinterPreview motion={flags.greetingPets?.motion !== false} /></Suspense>}
  </section>;
}
