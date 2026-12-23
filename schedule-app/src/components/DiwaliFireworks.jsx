import { useEffect, useRef } from 'react';
import { advanceFireworks, fireworkBurst, MAX_FIREWORK_PARTICLES } from '../lib/fireworks.js';
// New Year tones for the burst colours: deep on the pale winter sky, bright on the dark one.
const ON_LIGHT = { '232,185,109': '176,108,12', '205,128,165': '184,46,112', '181,157,224': '98,66,190' };
const ON_DARK = { '232,185,109': '255,206,122', '205,128,165': '255,138,194', '181,157,224': '190,166,255' };

/** `bold` (New Year) draws bigger, brighter sparks over the page; Diwali keeps its softer original behind it. */
export default function DiwaliFireworks({ enabled, motion = true, bold = false, saver = false }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!enabled || !motion || !ref.current) return;
    const canvas = ref.current;
    const context = canvas.getContext('2d', { alpha: true });
    if (!context) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let particles = [], frame = 0, timer = 0, previous = 0, width = 0, height = 0;
    const resize = () => {
      width = window.innerWidth; height = window.innerHeight;
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    const draw = stamp => {
      frame = 0;
      if (document.hidden || reduced.matches) return;
      const interval = saver ? 1000 / 15 : width < 600 ? 1000 / 18 : 1000 / 24;
      if (previous && stamp - previous < interval) { frame = requestAnimationFrame(draw); return; }
      const elapsed = previous ? (stamp - previous) / 1000 : 1 / 24; previous = stamp;
      particles = advanceFireworks(particles, elapsed);
      context.clearRect(0, 0, width, height);
      const tones = document.documentElement.dataset.theme === 'dark' ? ON_DARK : ON_LIGHT;
      const alpha = bold ? .9 : .48, trail = bold ? .16 : .035;
      for (const p of particles) {
        context.strokeStyle = `rgba(${bold && tones[p.color] || p.color},${alpha * (1 - (p.age / p.life) ** (bold ? 2 : 1))})`;
        context.lineWidth = bold ? 2.5 : 1.3; context.lineCap = bold ? 'round' : 'butt'; context.beginPath(); context.moveTo(p.x, p.y);
        context.lineTo(p.x - p.vx * trail, p.y - p.vy * trail); context.stroke();
      }
      if (particles.length) frame = requestAnimationFrame(draw);
      else previous = 0; // No animation loop while the sky is empty.
    };
    const burst = () => {
      if (document.hidden || reduced.matches) return;
      // The sidebar paints above the sparks, so bold bursts start to the right of it.
      const edge = bold ? document.querySelector('.sidebar')?.getBoundingClientRect().right || 0 : 0;
      const left = edge > 0 && edge < width / 2 ? edge : 0;
      particles = [...particles, ...fireworkBurst(width, height, width < 600, Math.random, { bold, left })].slice(saver ? -24 : -MAX_FIREWORK_PARTICLES);
      if (!frame) frame = requestAnimationFrame(draw);
      timer = window.setTimeout(burst, width < 600 ? 6500 : 4800);
    };
    const stop = () => { clearTimeout(timer); cancelAnimationFrame(frame); timer = 0; frame = 0; particles = []; previous = 0; context.clearRect(0, 0, width, height); canvas.hidden = true; };
    const sync = () => { stop(); if (!document.hidden && !reduced.matches) { resize(); canvas.hidden = false; timer = window.setTimeout(burst, 1000); } };
    document.addEventListener('visibilitychange', sync); reduced.addEventListener('change', sync); window.addEventListener('resize', resize); sync();
    return () => { stop(); document.removeEventListener('visibilitychange', sync); reduced.removeEventListener('change', sync); window.removeEventListener('resize', resize); };
  }, [enabled, motion, bold, saver]);
  return enabled && motion ? <canvas ref={ref} className="diwali-fireworks" style={bold ? { zIndex: 99 } : undefined} aria-hidden="true" /> : null;
}
