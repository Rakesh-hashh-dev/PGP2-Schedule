import { Check, Clock3, Moon, Sun, Sprout, BookOpen, Lamp, Armchair } from 'lucide-react';
import { HABITATS, HABITAT_LIGHTS, HABITAT_DECOR, normalizeHabitat, habitatLight, toggleHabitatDecor } from '../lib/petHabitat.js';
import HabitatLandscape from './HabitatLandscape.jsx';
import { PetDiscoveryArt } from './PetMemoryPanel.jsx';
import '../styles/pet-habitat.css';

/** Scenery stays behind the actors; named hotspots handle decoration input. */
export default function PetHabitat({ value, now, motionEnabled = true, children, care, className = '', onInteract, interactive = false, activity = null, discovery = null, routine }) {
  const habitat = normalizeHabitat(value);
  const light = habitatLight(habitat, now);
  return <div className={`pet-identity-art pet-habitat ${className}`} data-scene={habitat.scene} data-light={light} data-habitat-motion={motionEnabled ? 'on' : 'off'} data-care={care || undefined} data-engaged={activity?.target} data-routine={routine}>
    <svg className="pet-habitat-scenery" viewBox="0 0 240 240" aria-hidden="true" focusable="false">
      <HabitatLandscape scene={habitat.scene} light={light} />
      <ellipse className="habitat-ground-shadow" cx="113" cy="208" rx="62" ry="9" />
      {habitat.decor.includes('cushion') && <g className="habitat-cushion"><ellipse cx="120" cy="214" rx="58" ry="12" fill="#793f69"/><ellipse cx="120" cy="210" rx="57" ry="11" fill="#cd7899" stroke="#ffbe9c" strokeWidth="2"/><path d="M72 214Q120 224 168 214" fill="none" stroke="#ffe2be" strokeDasharray="3 3"/></g>}
      {habitat.decor.includes('plant') && <g className="habitat-plant"><path className="habitat-pot" d="m14 187 4 22h17l4-22Z" /><rect x="11" y="183" width="31" height="7" rx="2" fill="#f69766" stroke="#753e3c" strokeWidth="2"/><path d="m18 196 5 4 4-4 4 4 5-4" fill="none" stroke="#ffdaa2" strokeWidth="2"/><path className="habitat-stem" d="M27 183v-23" /><path className="habitat-leaf" d="M27 177q-20 1-16-16 17-1 16 16Zm0-7q-1-19 17-19 1 17-17 19ZM27 183q2-14 16-12-1 12-16 12Zm0-19q-14-4-11-16 13 1 11 16Z" /></g>}
      {habitat.decor.includes('books') && <g className="habitat-books"><rect x="183" y="204" width="39" height="9" rx="2" /><rect x="188" y="194" width="35" height="9" rx="2" /><path d="M195 198h27m-32 10h31"/><polygon points="212,197 212,206 209,203 206,206 206,197" fill="#e79444"/></g>}
      {habitat.decor.includes('lantern') && <g className="habitat-lantern"><path d="M211 0V140" strokeWidth="1.3"/><circle className="habitat-lantern-glow" cx="211" cy="165" r="23" /><path fill="none" d="M205 151v-5a6 6 0 0 1 12 0v5" /><rect x="202" y="152" width="18" height="26" rx="5" /><path className="habitat-lantern-light" d="M211 157v15" /><path d="M199 153l6-6h12l6 6ZM199 179l4-4h16l4 4Z"/></g>}
      {discovery && <PetDiscoveryArt kind={discovery} className="pet-habitat-discovery" x="92" y="28" width="44" height="44"/>}
    </svg>
    {children}
    {onInteract && [...habitat.decor, 'sky'].map(target => <button key={target} type="button" className="pet-habitat-spot" data-target={target} data-active={activity?.target === target ? "" : undefined} disabled={!interactive} onClick={() => onInteract(target)} aria-label={{plant:'Explore little plant',books:'Inspect book stack',lantern:'Visit warm lantern',cushion:'Rest on soft cushion',sky:'Watch the sky'}[target]} title={{plant:'Explore the plant',books:'Inspect the books',lantern:'Visit the lantern',cushion:'Settle on the cushion',sky:'Watch the sky'}[target]} />)}
  </div>;
}

const icons = { auto: Clock3, day: Sun, night: Moon, plant: Sprout, books: BookOpen, lantern: Lamp, cushion: Armchair };

export function PetHabitatControls({ value, onChange, now, children }) {
  const habitat = normalizeHabitat(value);
  const light = habitatLight(habitat, now);
  const place = HABITATS.find(item => item.key === habitat.scene);
  return <div className="pet-habitat-controls">
    <div className="habitat-editor">
      <figure>
        <PetHabitat value={habitat} now={now} motionEnabled={false}>{children}</PetHabitat>
        <figcaption><strong>{place.label}</strong>{place.detail}</figcaption>
      </figure>
      <div className="habitat-settings">
        <fieldset><legend>Choose a place</legend>
          <div className="pet-habitat-options">
            {HABITATS.map(item => <button type="button" key={item.key} aria-pressed={habitat.scene === item.key}
              onClick={() => onChange({ ...habitat, scene: item.key })}>
              <svg viewBox="0 0 240 190" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
                <HabitatLandscape scene={item.key} light={light} />
              </svg>
              {item.key === habitat.scene && <Check size={18} aria-hidden="true"/>}
              <span>{item.label}</span>
            </button>)}
          </div>
        </fieldset>
        <fieldset><legend>Lighting</legend>
          <div className="habitat-light-options">
            {HABITAT_LIGHTS.map(item => {
              const Icon = icons[item.key];
              return <button type="button" key={item.key} aria-pressed={habitat.light === item.key}
                onClick={() => onChange({ ...habitat, light: item.key })}>
                <Icon size={16} aria-hidden="true"/>{item.label}
              </button>;
            })}
          </div>
          {habitat.light === 'auto' && <p>Daylight from 6 am to 6 pm, using your device time.</p>}
        </fieldset>
        <fieldset><legend>Little comforts</legend>
          <div className="habitat-decor-options">
            {HABITAT_DECOR.map(item => {
              const Icon = icons[item.key];
              const active = habitat.decor.includes(item.key);
              return <button type="button" key={item.key} aria-pressed={active}
                onClick={() => onChange(toggleHabitatDecor(habitat, item.key))}>
                <Icon size={17} aria-hidden="true"/>{item.label}
                <span aria-hidden="true">{active && <Check size={13}/>}</span>
              </button>;
            })}
          </div>
        </fieldset>
      </div>
    </div>
    <label className="pet-routine-setting">
      <span><strong>Schedule-based routines</strong>
        Quiet during class, playful between classes and ready for rest at bedtime.
      </span>
      <input type="checkbox" checked={habitat.routines !== false} onChange={event => onChange({...habitat,routines:event.target.checked})}/>
    </label>
  </div>;
}
