import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { RotateCcw, X } from 'lucide-react';
import { useBackClose } from '../lib/backClose.js';
import { useWinterDevice } from '../hooks/useWinter.js';
import { winterAttributes, winterCampaign, winterChoices, winterDefaults, winterEffects, winterPresets, winterPhaseAt, winterSky } from '../lib/winter.js';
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
const times = { now: 'Now', 7: 'Morning', 13: 'Afternoon', 17: 'Sunset', 19: 'Evening', 0: 'Midnight' };
const presets = { minimal: 'Minimal', balanced: 'Balanced', immersive: 'Immersive', saver: 'Battery saver', off: 'Off' };
const switches = { fog: 'Fog', stars: 'Stars', aurora: 'Aurora', cards: 'Snow on cards', sidebar: 'Sidebar decorations', outfits: 'Automatic winter outfits', motion: 'Ambient motion' };

function Scene({ campaign, prefs, device, title }) {
  const full = prefs.level === 'full';
  const effects = full ? winterEffects(campaign, prefs, device) : null;
  return <div className="winter-sample" data-level={prefs.level} {...winterAttributes({ campaign, effects })}>
    {full && <WinterAmbience phase={campaign.phase} occasion={campaign.occasion} effects={effects} />}
    {full && campaign.occasion === 'christmas' && <WinterLights />}
    <SnowCard snow={full && prefs.cards} on="hero">
      <div className="winter-sample-card hero-upnext">
        <strong>{title}</strong>
        <span>{full && effects.motion && campaign.fireworks ? 'Fireworks window' : 'Today · Up next'}</span>
      </div>
    </SnowCard>
    {full && effects.motion && campaign.fireworks && <div className="winter-sample-bursts" aria-hidden="true"><i /><i /></div>}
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
  const [time, setTime] = useState('now');
  const hour = Number(time);
  const preview = time === 'now' ? campaign : {
    ...campaign, sky: winterSky(hour),
    phase: winterPhaseAt(hour),
    fireworks: campaign.occasion === 'newyear' && (campaign.today.endsWith('12-31') ? hour >= 20 : hour < 2),
  };
  const preset = Object.keys(presets).find(id => id === 'off' ? draft.level === 'off' :
    Object.entries(winterPresets[id]).every(([field, value]) => draft[field] === value));
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  const snow = winterEffects(preview, draft, device).snow;
  const full = draft.level === 'full';
  return createPortal(
    <dialog ref={dialog} className="winter-settings" aria-labelledby="winter-title" onCancel={winter.closeSettings}>
      <header><h2 id="winter-title">Winter experience</h2>
        <button type="button" aria-label="Close winter settings" onClick={winter.closeSettings}><X size={18} /></button>
      </header>
      <div className="winter-settings-body">
        <label>Preset<select aria-label="Preset" value={preset || ''} onChange={e => setDraft(winterPresets[e.target.value])}>
          <option disabled value="">Custom</option>
          {Object.entries(presets).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
        <Scene campaign={preview} device={device} prefs={draft} title="Your schedule" />
        {full && <label>Preview time (IST)<select aria-label="Preview time (IST)" value={time} onChange={e => setTime(e.target.value)}>
          {['now','7','13','17','19','0'].map(id => <option key={id} value={id}>{times[id]}</option>)}
        </select></label>}
        <WinterMenu winter={{ campaign, prefs: draft, setLevel: level => change({ level }) }} />
        {full && <>
          <p className="winter-help">Automatic follows campus time, adds snow after dusk and on Christmas, and reduces effects on limited devices. Preview time is temporary.</p>
          {Object.entries(controls).map(([key, label]) => <label key={key}><span>{label}
            {key === 'snowfall' && <span className="winter-density" aria-hidden="true">{Array.from({ length: 6 }, (_, i) =>
              <i key={i} data-active={i < Math.ceil(snow / 5)}>❄</i>)}</span>}</span>
            <select aria-label={label} value={draft[key]} onChange={e => change({ [key]: e.target.value })}>
              {winterChoices[key].map(value => <option key={value} value={value}>{labels[value] || value.charAt(0).toUpperCase() + value.slice(1)}</option>)}
            </select>
          </label>)}

          {Object.entries(switches).map(([key, label]) => <label key={key}>{label}
            <input type="checkbox" disabled={key === 'motion' && (device.reduced || !device.allowed)} checked={draft[key]} onChange={e => change({ [key]: e.target.checked })} />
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
