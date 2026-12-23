import { memo, useEffect, useRef } from 'react';
import '../styles/winter-ambience.css';

// Transform/opacity-only CSS on a handful of nodes: no canvas, blur or images,
// because this runs for weeks on students' phones. Midday renders nothing.
const KITES = ['#c8553d', '#2f7f6f', '#c98a1b'];
const Kite = ({ color }) => <svg viewBox="0 0 40 96"><path d="M20 38q9 14 0 27t3 29" fill="none" stroke="currentColor" strokeWidth=".9" /><path d="M20 2 37 20 20 40 3 20Z" fill={color} /><path d="M20 2v38M3 20q17-13 34 0" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="1" /><path d="m20 40-6 8h12Z" fill={color} /></svg>;

function WinterAmbience({ phase, occasion, motion = true }) {
  const ref = useRef(null);
  const kites = occasion === 'sankranti' && phase !== 'flakes';
  const flakes = phase === 'flakes' || occasion === 'christmas';
  const fog = phase === 'fog';
  useEffect(() => {
    const layer = ref.current;
    if (!layer) return undefined;
    const sync = () => { layer.dataset.paused = String(document.hidden); };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, [fog, flakes, kites]);
  if (!fog && !flakes && !kites) return null;
  return <div ref={ref} className="winter-ambience" data-motion={motion ? 'on' : 'off'} aria-hidden="true">
    {fog && <><i className="winter-fog" /><i className="winter-fog winter-fog-low" /></>}
    {kites && KITES.map((color, index) => <i key={color} className={`winter-kite winter-kite-${index}`}><Kite color={color} /></i>)}
    {flakes && Array.from({ length: occasion === 'christmas' ? 14 : 8 }, (_, index) => <i key={index} className="winter-flake" style={{ '--i': index, left: `${(index * 37 + 5) % 97}%` }} />)}
  </div>;
}
export default memo(WinterAmbience);
