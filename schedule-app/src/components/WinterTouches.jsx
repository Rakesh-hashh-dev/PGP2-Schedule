import { Suspense, lazy } from 'react';
import { useWinterVisibility } from '../hooks/useWinter.js';
import { Check, Snowflake } from 'lucide-react';

const WinterHeroSnow = lazy(() => import('./WinterHeroSnow.jsx').catch(() => ({ default: () => null })));

const WinterSettings = lazy(() => import('./WinterSettings.jsx'));

export function WinterPreferences({ winter }) {
  if (!winter?.editing) return null;
  return <Suspense fallback={null}><WinterSettings winter={winter} /></Suspense>;
}

const LEVELS = [['full', 'Full'], ['colours', 'Colours only'], ['off', 'Off']];

/** Lets snow settle on a card. `on` names the card so its corners and tones match. */
export function SnowCard({ snow, on, children }) {
  const ref = useWinterVisibility(snow);
  if (!snow) return children;
  return <div ref={ref} className={`whs-wrap whs-${on}`}>{children}<Suspense fallback={null}><WinterHeroSnow /></Suspense></div>;
}

/** Student's own choice; lives beside Appearance in the profile and "more" menus. */
export function WinterMenu({ winter, variant, onCustomise = winter.openSettings }) {
  if (!winter.campaign) return null;
  const customise = onCustomise && <button type="button" className="winter-customise" aria-haspopup="dialog" onClick={onCustomise}>Customise</button>;
  // The sidebar popover is always dark, so it borrows that menu's own controls.
  if (variant === 'sidebar') return <div className="winter-pop">
    <div className="winter-menu-title"><span className="sb-pop-style-label">Winter theme</span>{customise}</div>
    <div className="sb-pop-seg" role="group" aria-label="Winter theme">
      {LEVELS.map(([id, label]) => <button type="button" key={id} className={winter.prefs.level === id ? 'on' : ''} aria-pressed={winter.prefs.level === id} onClick={() => winter.setLevel(id)}>{label}</button>)}
    </div>
  </div>;
  return <div className="winter-menu">
    <div className="winter-menu-title"><span className="winter-menu-label"><Snowflake size={14} aria-hidden="true" /> Winter theme</span>{customise}</div>
    <div className="winter-options" role="group" aria-label="Winter theme">
      {LEVELS.map(([id, label]) => <button type="button" key={id} aria-pressed={winter.prefs.level === id} onClick={() => winter.setLevel(id)}>{label}</button>)}
    </div>
  </div>;
}

/** Shown on Today until answered once, so turning it off never needs a hunt. */
export function WinterIntro({ winter }) {
  if (!winter.full || winter.prefs.seen) return null;
  // The note disappears once answered; move focus on to the page so keyboard and
  // screen-reader users aren't dropped back at the top.
  const answer = act => () => { act(); document.getElementById('main-content')?.focus({ preventScroll: true }); };
  return <section className="winter-intro" aria-label="Winter theme">
    <span><Snowflake size={15} aria-hidden="true" /> Winter<span>theme is on</span></span>
    <span className="winter-intro-actions">
      <button type="button" aria-label="Keep it" onClick={answer(winter.dismissIntro)}><Check size={16} aria-hidden="true" /><span>Keep it</span></button>
      <button type="button" onClick={winter.openSettings}>Customise</button>
      <button type="button" onClick={answer(() => winter.setLevel('off'))}>Turn off</button>
    </span>
  </section>;
}

// A clay kulhad of chai. Gradients carry the depth; there are no filters.
function Kulhad() {
  return <svg className="winter-kulhad" viewBox="0 0 48 56" aria-hidden="true">
    <defs>
      <linearGradient id="kulhad-clay" x1="0" x2="1"><stop stopColor="#8a4529" /><stop offset=".3" stopColor="#cf7f55" /><stop offset=".5" stopColor="#dc936a" /><stop offset="1" stopColor="#7a3a22" /></linearGradient>
      <linearGradient id="kulhad-lip" x1="0" x2="1"><stop stopColor="#a85c3b" /><stop offset=".4" stopColor="#f0b48f" /><stop offset="1" stopColor="#95502f" /></linearGradient>
      <radialGradient id="kulhad-chai" cx=".4" cy=".35" r=".75"><stop stopColor="#e6b47c" /><stop offset=".6" stopColor="#c0834a" /><stop offset="1" stopColor="#8a5226" /></radialGradient>
    </defs>
    <g className="winter-steam" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
      <path d="M17 17c-3-3 3-5 0-8.5s1.5-4 1-6" /><path d="M24 16c-3-3.5 3.5-6 .5-9.5S26 2.5 25.5 1" /><path d="M31 17c-3-3 3-5 0-8.5s1.5-4 1-6" />
    </g>
    <ellipse cx="24" cy="52.5" rx="13" ry="2.2" fill="#3a1d10" opacity=".2" />
    <path d="M9.5 23c.6 8 2.3 13 3.3 19 .7 4.5 1 7 2.7 8.3 3.6 2.3 13.4 2.3 17 0 1.7-1.3 2-3.8 2.7-8.3 1-6 2.7-11 3.3-19Z" fill="url(#kulhad-clay)" />
    <path d="M11.6 33.5q12.4 4.6 24.8 0M12.2 36.3q11.8 4.4 23.6 0" fill="none" stroke="#6d321c" strokeOpacity=".45" strokeWidth=".9" />
    <path d="M15.5 28.5c.4 7 1.6 13 2.6 18.5" fill="none" stroke="#ffe0c8" strokeOpacity=".5" strokeWidth="1.7" strokeLinecap="round" />
    <ellipse cx="24" cy="22.5" rx="15.5" ry="5.2" fill="url(#kulhad-lip)" />
    <ellipse cx="24" cy="22.7" rx="12.8" ry="3.8" fill="#5f2d18" />
    <ellipse cx="24" cy="23.3" rx="12.1" ry="3.2" fill="url(#kulhad-chai)" />
    <path d="M15 22.8q3.5-1.9 8-1.8" fill="none" stroke="#fff1dc" strokeOpacity=".8" strokeWidth=".9" strokeLinecap="round" />
    <circle cx="29.5" cy="23.6" r=".9" fill="#f3d2a4" opacity=".8" /><circle cx="32" cy="22.9" r=".55" fill="#f3d2a4" opacity=".7" />
  </svg>;
}

/** Tap for a warm moment. Just for fun: it awards nothing and saves nothing. */
export function ChaiCup({ steaming, onSip }) {
  return <button type="button" className="winter-chai" data-steaming={steaming || undefined} onClick={onSip} aria-label="Warm your hands with a cup of chai" title="Chai break"><Kulhad /></button>;
}

/** Christmas string lights, 24–25 December. */
export function WinterLights() {
  const ref = useWinterVisibility();
  return <div ref={ref} className="winter-lights" aria-hidden="true">{Array.from({ length: 14 }, (_, index) => <i key={index} />)}
    <svg className="winter-stocking" width="16" height="22" viewBox="0 0 16 22" focusable="false">
      <path d="M5 4h8v10q0 3-3 4l-5 2q-4 1-4-3 0-2 4-4Z" fill="#c53c4b" />
      <path d="M2 15q4 0 4 5-5 2-5-3Z" fill="#ffedcf" />
      <rect x="4" y="2" width="10" height="5" rx="1.5" fill="#fff8e9" stroke="#d7b893" strokeWidth=".6" />
      <path d="M7 9l4 3m-4 0 4-3" stroke="#ffedcf" strokeLinecap="round" />
    </svg>
  </div>;
}
