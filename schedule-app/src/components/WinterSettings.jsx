import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { RotateCcw, X } from 'lucide-react';
import { useBackClose } from '../lib/backClose.js';
import { useWinterDevice } from '../hooks/useWinter.js';
import { winterAttributes, winterCampaign, winterChoices, winterDefaults, winterEffects } from '../lib/winter.js';
import { SnowCard, WinterLights, WinterMenu } from './WinterTouches.jsx';
import WinterAmbience from './WinterAmbience.jsx';
import '../styles/winter-settings.css';

const events = [
  ['2026-12-23', 'Winter'], ['2026-12-25', 'Christmas'],
  ['2026-12-31', 'New Year’s Eve'], ['2027-01-01', 'New Year’s Day'],
  ['2027-01-14', 'Makar Sankranti'],
];
const labels = { auto: 'Automatic', saver: 'Battery saver', full: 'Full detail' };
const controls = { snowfall: 'Snowfall', background: 'Sky', performance: 'Performance' };
const switches = { cards: 'Snow on cards', sidebar: 'Sidebar decorations', outfits: 'Automatic winter outfits', motion: 'Ambient motion' };

function Scene({ campaign, prefs, device, title }) {
  const full = prefs.level === 'full';
  const effects = full ? winterEffects(campaign, prefs, device) : null;
  return <div className="winter-sample" data-level={prefs.level} {...winterAttributes({ campaign, effects })}>
    {full && <WinterAmbience phase={campaign.phase} occasion={campaign.occasion} effects={effects} />}
    {full && campaign.occasion === 'christmas' && <WinterLights />}
    <SnowCard snow={full && prefs.cards} on="hero">
      <div className="winter-sample-card hero-upnext">
        <strong>{title}</strong>
        <span>{full && campaign.fireworks ? 'Fireworks window' : 'Today · Up next'}</span>
      </div>
    </SnowCard>
    {full && campaign.fireworks && <div className="winter-sample-bursts" aria-hidden="true"><i /><i /></div>}
  </div>;
}

export function AdminWinterPreview({ motion }) {
  const [date, setDate] = useState(events[1][0]);
  const [time, setTime] = useState('19:00');
  const device = useWinterDevice();
  const now = new Date(date + 'T' + time + '+05:30');
  const campaign = Number.isFinite(now.getTime()) ? winterCampaign(now) : null;
  const title = events.find(([id]) => id === date)[1];
  return <div className="winter-admin-preview">
    <div className="winter-preview-inputs">
      <label>Preview event<select value={date} onChange={e => setDate(e.target.value)}>
        {events.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <label>Time (IST)<input type="time" value={time} onChange={e => setTime(e.target.value)} /></label>
    </div>
    {campaign && <Scene title={title} campaign={campaign} device={{ ...device, allowed: motion }} prefs={{ ...winterDefaults, level: 'full' }} />}
  </div>;
}

export default function WinterSettings({ winter }) {
  const dialog = useRef(null);
  useBackClose(winter.closeSettings);
  const [draft, setDraft] = useState(winter.prefs);
  const change = patch => setDraft(prev => ({ ...prev, ...patch }));
  const { device, campaign } = winter;
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  const full = draft.level === 'full';
  return createPortal(
    <dialog ref={dialog} className="winter-settings" aria-labelledby="winter-title" onCancel={winter.closeSettings}>
      <header><h2 id="winter-title">Winter experience</h2>
        <button type="button" aria-label="Close winter settings" onClick={winter.closeSettings}><X size={18} /></button>
      </header>
      <div className="winter-settings-body">
        <Scene campaign={campaign} device={device} prefs={draft} title="Your schedule" />
        <WinterMenu winter={{ campaign, prefs: draft, setLevel: level => change({ level }) }} />
        {full && <>
          {Object.entries(controls).map(([key, label]) => <label key={key}>{label}
            <select value={draft[key]} onChange={e => change({ [key]: e.target.value })}>
              {winterChoices[key].map(value => <option key={value} value={value}>{labels[value] || value.charAt(0).toUpperCase() + value.slice(1)}</option>)}
            </select>
          </label>)}
          {Object.entries(switches).map(([key, label]) => <label key={key}>{label}
            <input type="checkbox" checked={draft[key]} onChange={e => change({ [key]: e.target.checked })} />
          </label>)}
          {(device.reduced || !device.allowed) && <p>Motion is disabled by your device or workspace settings.</p>}
        </>}
      </div>
      <footer>
        <button type="button" onClick={() => setDraft({ ...winterDefaults, level: 'full' })}><RotateCcw size={14} /> Reset</button>
        <button type="button" className="winter-save" onClick={() => winter.saveSettings(draft)}>Save changes</button>
      </footer>
    </dialog>, document.body);
}
