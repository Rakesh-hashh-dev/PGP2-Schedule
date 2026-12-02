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

export function evaluateSwStaleness(swLogs, staleSwPct = DEFAULT_ALERT_THRESHOLDS.staleSwPct) {
  const rows = Array.isArray(swLogs) ? swLogs : [];
  if (rows.length === 0) {
    return { total: 0, latestVersion: null, stalePct: 0, exceeded: false };
  }

  const counts = {};
  for (const row of rows) {
    const v = row?.metadata?.sw_version || row?.sw_version || "unknown";
    counts[v] = (counts[v] || 0) + 1;
  }

  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const [latestVersion, latestCount] = sorted[0];
  const total = rows.length;
  const staleCount = total - latestCount;
  const stalePct = Math.round((staleCount / total) * 100);

  return {
    total,
    latestVersion,
    stalePct,
    exceeded: total >= 5 && stalePct > staleSwPct,
  };
}
