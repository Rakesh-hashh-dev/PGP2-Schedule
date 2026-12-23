import { useEffect, useState } from 'react';
import { readWinterFlags, readWinterPrefs, saveWinterFlags, saveWinterPrefs, winterCampaign, winterStorageKey } from '../lib/winter.js';

// Local preview only (dropped from production builds): ?winterDay=2026-12-24
const previewDay = import.meta.env.DEV && typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('winterDay') : null;

export function useWinter(userId, realNow, liveFlags, specialDay) {
  const now = previewDay ? new Date(`${previewDay}T12:00:00+05:30`) : realNow;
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
  const prefs = snapshot.value;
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
  return { campaign, prefs, enabled, full: enabled && prefs.level === 'full', setLevel: level => update({ level, seen: true }), dismissIntro: () => update({ seen: true }) };
}
