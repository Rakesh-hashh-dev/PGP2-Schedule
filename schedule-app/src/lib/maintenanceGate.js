/**
 * Evaluates whether student access should be blocked by maintenance mode or a
 * scheduled maintenance window / schedule.
 *
 * Supports both legacy `flags.maintenanceWindow` ({ start, end }) and
 * `flags.maintenanceSchedule` ({ start, end? }) where `end` may be null/omitted
 * for an open-ended scheduled start.
 */
export function isMaintenanceActive(flags, nowMs = Date.now()) {
  if (!flags) return false;
  if (flags.maintenanceMode) return true;

  const candidates = [flags.maintenanceSchedule, flags.maintenanceWindow].filter(Boolean);
  for (const win of candidates) {
    if (!win.start) continue;
    const startMs = new Date(win.start).getTime();
    if (Number.isNaN(startMs) || nowMs < startMs) continue;

    if (!win.end) return true;
    const endMs = new Date(win.end).getTime();
    if (!Number.isNaN(endMs) && endMs > startMs && nowMs <= endMs) {
      return true;
    }
  }

  return false;
}
