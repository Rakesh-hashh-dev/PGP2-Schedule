import { CLASSES, COMBINED_SECTIONS, LEGEND } from "../data/schedule.js";
import { backfillScheduleRooms, normalizeClasses } from "../../supabase/functions/_shared/scheduleNormalize.js";

const snapshot = normalizeClasses(CLASSES, { legend: LEGEND, combinedSections: COMBINED_SECTIONS });

export function backfillBundledScheduleRooms(rows) {
  return backfillScheduleRooms(rows, snapshot);
}
