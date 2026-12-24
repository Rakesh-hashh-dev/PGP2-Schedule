export const DEFAULT_ALERT_THRESHOLDS = Object.freeze({
  staleCronMin: 20,
  staleSwPct: 25,
});

export function resolveAlertThresholds(flags) {
  const raw = flags?.alertThresholds || {};
  const cronNum = Number(raw.staleCronMin);
  const swNum = Number(raw.staleSwPct);
  return {
    staleCronMin: Number.isFinite(cronNum) && cronNum >= 5 ? Math.min(240, Math.round(cronNum)) : DEFAULT_ALERT_THRESHOLDS.staleCronMin,
    staleSwPct: Number.isFinite(swNum) && swNum >= 1 ? Math.min(100, Math.round(swNum)) : DEFAULT_ALERT_THRESHOLDS.staleSwPct,
  };
}

// The app lets students postpone an update for up to 3 days (swSeenRecord in
// appStorage.js), so only students who opened the app
// this long after the latest version appeared can count as stuck on an old one.
export const SW_STALE_GRACE_MS = 4 * 24 * 60 * 60 * 1000;

// checkins: [{ version, seen_at }], one row per student.
// latest: { version, first_seen_at } — the most recently first-seen version.
export function evaluateSwStaleness(checkins, latest, staleSwPct = DEFAULT_ALERT_THRESHOLDS.staleSwPct) {
  const latestVersion = latest?.version ?? null;
  const cutoff = Date.parse(latest?.first_seen_at) + SW_STALE_GRACE_MS;
  const rows = latestVersion && Array.isArray(checkins)
    ? checkins.filter((row) => Date.parse(row?.seen_at) > cutoff)
    : [];

  const total = rows.length;
  const staleCount = rows.filter((row) => row.version !== latestVersion).length;
  const stalePct = total ? Math.round((staleCount / total) * 100) : 0;

  return {
    total,
    latestVersion,
    stalePct,
    exceeded: total >= 5 && stalePct > staleSwPct,
  };
}
