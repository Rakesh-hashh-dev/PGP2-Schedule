import { memo } from 'react';
import { useWinterVisibility } from '../hooks/useWinter.js';
import '../styles/winter-ambience.css';

// Transform and opacity only. Keep the scene out of the schedule's stacking order.
const KITES = ['#c8553d', '#2f7f6f', '#c98a1b'];
const Kite = ({ color }) => <svg viewBox="0 0 40 96"><path d="M20 38q9 14 0 27t3 29" fill="none" stroke="currentColor" strokeWidth=".9" /><path d="M20 2 37 20 20 40 3 20Z" fill={color} /><path d="M20 2v38M3 20q17-13 34 0" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="1" /><path d="m20 40-6 8h12Z" fill={color} /></svg>;

function WinterAmbience({ phase, occasion, effects }) {
  const ref = useWinterVisibility();
  const kites = occasion === 'sankranti' && phase !== 'flakes';
  const { snow, layers, sky, motion, saver } = effects;
  const { fog, mist, aurora, stars, strength } = effects;
  return <div ref={ref} className="winter-ambience" data-sky={sky} data-mist={mist} style={{ opacity: strength }} data-saver={saver} data-motion={motion ? 'on' : 'off'} aria-hidden="true">
    {['sunrise', 'sunset', 'frost', 'midnight'].includes(sky) && <i key={sky} className="winter-horizon" />}
    {aurora && <i className="winter-ribbon" />}
    {stars && <i className="winter-stars" />}
    {fog && <><i className="winter-fog" /><i className="winter-fog winter-fog-low" /></>}
    {kites && KITES.map((color, index) => <i key={color} className={`winter-kite winter-kite-${index}`}><Kite color={color} /></i>)}
    {Array.from({ length: snow }, (_, index) => (
      <i key={index} className="winter-flake" data-depth={index % layers}
        style={{ '--i': index, '--wind': ((index * 17) % 63 - 31) + 'px', left: ((index * 37 + 5) % 97) + '%', top: motion ? undefined : ((index * 23 + 7) % 96) + '%' }} />
    ))}
  </div>;
}
export default memo(WinterAmbience);
