import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download, Share2 } from 'lucide-react';
import PetCameo from './PetCameo.jsx';
import { istDate } from '../../supabase/functions/_shared/diwali.js';
import { downloadNewYearCard, newYearFor } from '../lib/newYearCard.js';
import '../styles/new-year.css';

// Hand-placed so the scene never shifts between renders.
const FLAKES = 'M18 14h0M62 40h0M108 9h0M36 74h0M150 26h0M196 62h0M232 18h0M16 116h0M214 108h0M172 92h0M82 20h0M224 140h0M46 128h0';

function Burst({ x, y, r, className }) {
  const rays = Array.from({ length: 12 }, (_, index) => {
    const angle = index * Math.PI / 6, reach = index % 2 ? r * .7 : r;
    const at = distance => `${(x + Math.cos(angle) * distance).toFixed(1)} ${(y + Math.sin(angle) * distance).toFixed(1)}`;
    return `M${at(reach * .42)}L${at(reach)}M${at(reach + 3.5)}h0`;
  }).join('');
  return <path className={className} d={rays} />;
}

/** Night sky and two firs; the companion stands in front of them. */
function Scene() {
  return <svg className="ny-scene" viewBox="0 0 240 180" preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false">
    <g fill="none" strokeLinecap="round">
      <Burst x={34} y={42} r={21} className="ny-burst-gold" />
      <Burst x={208} y={34} r={17} className="ny-burst-blue" />
      <path d={FLAKES} className="ny-flakes" />
    </g>
    <g className="ny-fir">
      <path d="M34 82 46 104H40L53 128H45L60 156H8L23 128H15L28 104H22Z" />
      <path d="M208 96 218 115H213L224 135H217L230 160H186L199 135H192L203 115H198Z" />
    </g>
    <path className="ny-fir-snow" d="M34 82 41 95Q37 93 34 97Q31 93 27 95ZM27 110Q31 106 34 110Q38 106 42 110L46 113Q39 112 36 116Q31 111 22 114ZM208 96 214 108Q210 106 208 110Q205 106 202 108ZM201 121Q205 117 208 121Q212 118 216 121L219 125Q212 123 209 127Q205 122 197 125Z" />
  </svg>;
}

/** Snow across the whole foot of the panel, low under the words. */
function Ground() {
  return <svg className="ny-ground" viewBox="0 0 400 40" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <path fill="#8ea7d4" d="M0 34C60 30 130 39 205 33S285 14 325 19S375 12 400 17V40H0Z" />
    <path fill="#eef4fe" d="M0 38C50 35 120 41 200 38S270 24 320 27S370 21 400 26V40H0Z" />
  </svg>;
}

function MidnightCountdown({ now, year }) {
  const [seconds, setSeconds] = useState(null);
  const target = Date.parse(year + '-01-01T00:00:00+05:30');
  const remaining = target - now.getTime();
  useEffect(() => {
    const until = Date.now() + remaining;
    let timer;
    function tick() {
      const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setSeconds(left);
      if (left > 0) timer = setTimeout(tick, 1000);
    }
    function sync() {
      clearTimeout(timer);
      if (!document.hidden) tick();
    }
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', sync); };
  }, [remaining]);
  const left = seconds ?? Math.ceil(remaining / 1000);
  const clock = [Math.floor(left / 3600), Math.floor(left / 60) % 60, left % 60]
    .map(part => String(part).padStart(2, '0')).join(':');
  return <p className="ny-countdown" role="timer">{left ? clock + ' to midnight IST' : 'Welcome, ' + year + '!'}</p>;
}

export default function NewYearCelebration({ storageKey, name, pet, petSettings, petContext, petsEnabled, now = new Date() }) {
  const [downloading, setDownloading] = useState(false);
  const [feedback, setFeedback] = useState('');
  const artRef = useRef(null), busy = useRef(false);
  const year = newYearFor(now);
  const eve = istDate(now).slice(5, 7) === '12';
  const visitKey = storageKey + '.newyear.' + istDate(now);
  const [expanded, setExpanded] = useState(() => {
    if (!storageKey) return true;
    try { return !window.matchMedia('(max-width: 767px)').matches && !localStorage.getItem(visitKey); }
    catch { return true; }
  });
  useEffect(() => {
    if (storageKey) {
      try { localStorage.setItem(visitKey, 'seen'); } catch { /* Private browsing */ }
    }
  }, [storageKey, visitKey]);
  const companionVisible = !!(petsEnabled && pet?.petKey && pet?.companionEnabled !== false && petSettings?.enabled !== false);
  const download = async (share = false) => {
    if (busy.current) return;
    busy.current = true; setDownloading(true); setFeedback('');
    try {
      const result = await downloadNewYearCard({ name, share, companionElement: companionVisible ? artRef.current?.querySelector('.dg-pet') : null, year });
      setFeedback(result === 'shared' ? 'Card shared.' : 'Your card is in your downloads. Send it to someone who made this year better.');
    } catch (error) {
      if (error.name === 'AbortError') return;
      console.warn('New Year card failed', error);
      setFeedback('We could not create the card this time. Please try again.');
    } finally { busy.current = false; setDownloading(false); }
  };

  return <section className="ny-panel" aria-labelledby="ny-title">
    {storageKey && <button type="button" className="ny-toggle" aria-expanded={expanded}
      onClick={() => setExpanded(value => !value)}>
      <span>{expanded ? 'Collapse' : 'Open card'}</span><ChevronDown size={16} aria-hidden="true" />
    </button>}
    {!expanded ? <div className="ny-summary">
      <strong id="ny-title">{eve ? 'New Year’s Eve' : 'Happy New Year' + (name ? ', ' + name : '')}</strong>
      {eve && <MidnightCountdown now={now} year={year} />}
    </div> : <>
    <Ground />
    <div className="ny-inner">
      <div className="ny-copy">
        <p className="ny-eyebrow">{eve ? 'New Year’s Eve' : 'A fresh page'}</p>
        <h2 id="ny-title">{eve ? `One more night of ${year - 1}` : 'Happy New Year' + (name ? ', ' + name : '')}</h2>
        {eve && <MidnightCountdown now={now} year={year} />}
        <p className="ny-line">{eve ? `Thank you for showing up this year. Here’s to a kind ${year}.` : `May ${year} bring you good work, good company and time to rest.`}</p>
      </div>
      <div className="ny-art">
        <span className="ny-year"><span className="ny-sr">Welcoming </span>{year}</span>
        <Scene />
        {companionVisible && <div ref={artRef} className="ny-companion"><PetCameo pet={pet} petSettings={petSettings} petContext={petContext} now={now} size={84} motion={false} /></div>}
      </div>
      <div className="ny-actions">
        <button type="button" className="ny-button" onClick={() => download()} aria-disabled={downloading}><Download size={16} aria-hidden="true" /> {downloading ? 'Creating your card…' : 'Download card'}</button>
        {typeof navigator !== 'undefined' && navigator.share && navigator.canShare && (
          <button className="ny-button ny-share" type="button" aria-disabled={downloading} onClick={() => download(true)}><Share2 size={16} /> Share card</button>
        )}
        <p className="ny-feedback" role="status">{feedback}</p>
      </div>
    </div>
    </>}
  </section>;
}
