import { useEffect, useRef, useState } from 'react';
import { winterDefaults, winterEffects, readWinterFlags, readWinterPrefs, saveWinterFlags, saveWinterPrefs, winterCampaign, winterStorageKey } from '../lib/winter.js';

// Local preview only (dropped from production builds): ?winterDay=2026-12-24
const params = import.meta.env.DEV && typeof window !== 'undefined' ? new URLSearchParams(window.location?.search) : null;
const previewTime = params?.get('winterTime') || '12:00';
const previewDate = params?.has('winterDay') ? new Date(params.get('winterDay') + 'T' + previewTime + ':00+05:30') : null;

function deviceProfile() {
  if (typeof window === 'undefined' || !window.matchMedia) return { limited: false, reduced: false, small: false };
  const limited = navigator.connection?.saveData || navigator.deviceMemory <= 4 || navigator.hardwareConcurrency <= 4;
  return {
    limited: !!limited,
    small: window.matchMedia('(max-width: 767px)').matches,
    reduced: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  };
}

export function useWinterVisibility(enabled = true) {
  const ref = useRef(null);
  useEffect(() => {
    const node = ref.current;
    if (!enabled || !node) return;
    let visible = true;
    const sync = () => { node.dataset.winterPaused = String(document.hidden || !visible); };
    const observer = window.IntersectionObserver && new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer?.observe(node);
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      observer?.disconnect();
      document.removeEventListener('visibilitychange', sync);
    };
  }, [enabled]);
  return ref;
}

export function useWinterDevice() {
  const [profile, setProfile] = useState(deviceProfile);
  useEffect(() => {
    if (!window.matchMedia) return;
    const sources = [window.matchMedia('(max-width: 767px)'), window.matchMedia('(prefers-reduced-motion: reduce)'), navigator.connection];
    const refresh = () => setProfile(deviceProfile());
    sources.forEach(source => source?.addEventListener?.('change', refresh));
    return () => sources.forEach(source => source?.removeEventListener?.('change', refresh));
  }, []);
  return profile;
}

export function useWinter(userId, realNow, liveFlags, specialDay, weatherCode) {
  const now = Number.isFinite(previewDate?.getTime()) ? previewDate : realNow;
  // Admin flags arrive after first paint, and not at all offline. Until then use
  // the last ones seen, so a switched-off season never flashes up.
  const [cachedFlags] = useState(readWinterFlags);
  useEffect(() => { if (liveFlags) saveWinterFlags(liveFlags); }, [liveFlags]);
  const campaign = winterCampaign(now, liveFlags ?? cachedFlags, specialDay);
  const key = winterStorageKey(userId, campaign?.key || 'inactive');
  const [snapshot, setSnapshot] = useState(() => ({ key, value: readWinterPrefs(key) }));
  // Re-read when the account changes or a season starts. Adjusting during render
  // (rather than reading storage every tick) keeps the live clock cheap.
  if (snapshot.key !== key) setSnapshot({ key, value: readWinterPrefs(key) });
  const prefs = { ...winterDefaults, ...snapshot.value };
  const profile = useWinterDevice();
  const device = { ...profile, weatherCode, allowed: (liveFlags ?? cachedFlags)?.greetingPets?.motion !== false };
  const [editing, setEditing] = useState(null);
  useEffect(() => {
    const sync = event => { if (event.key === key) setSnapshot({ key, value: readWinterPrefs(key) }); };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [key]);
  const update = patch => {
    const value = { ...prefs, ...patch };
    saveWinterPrefs(key, value);
    setSnapshot({ key, value });
  };
  const enabled = !!campaign && prefs.level !== 'off';
  const full = enabled && prefs.level === 'full';
  const effects = full ? winterEffects(campaign, prefs, device) : null;
  return {
    campaign, prefs, enabled, full, effects, device, now, key,
    editing: !!campaign && editing === key,
    openSettings: () => setEditing(key), closeSettings: () => setEditing(null),
    saveSettings: values => { update({ ...values, seen: true }); setEditing(null); },
    setLevel: level => update({ level, seen: true }), dismissIntro: () => update({ seen: true }),
  };
}
