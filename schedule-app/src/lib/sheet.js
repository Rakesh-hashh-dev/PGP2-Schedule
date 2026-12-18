import { AREA } from "../data/areas.js";
import { backfillScheduleRooms, normalizeClasses, cleanRoom, normalizeEndTermExam } from "../../supabase/functions/_shared/scheduleNormalize.js";
import { allocationMetadata } from "../../supabase/functions/_shared/allocationMetadata.js";
// Eager import — snapshot is bundled, no network round-trip needed for fallback
import { TERM, LEGEND, CLASSES, COMBINED_SECTIONS, ROSTER_SUMMARY } from "../data/schedule.js";

export const FEED_URL = "https://script.google.com/macros/s/AKfycbwOCmpZAbzN7hRkb-xx6-SDejt3c45E5NBZ0NHuJW8CBRYO4ROJfwE_MI_g4aODwo08Gg/exec";

// SHA-256 hash of a string, returns lowercase hex (matches Code.gs)
export async function sha256hex(str) {
  const buf = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(str)
  );
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

const CACHE_KEY = "pgp2-feed-cache";

function readScheduleCache() {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
    if (cached?.data && Object.hasOwn(cached.data, "STUDENTS")) {
      cached.data = publicSchedule(cached.data);
      localStorage.removeItem(CACHE_KEY);
      writeScheduleCache(cached.data, cached.ts);
    }
    return cached?.data?.CLASSES?.length ? cached : null;
  } catch { return null; }
}

function writeScheduleCache(data, verifiedAt) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: verifiedAt, data })); } catch { /* cache is optional */ }
}

// Normalisation lives in supabase/functions/_shared so the class-reminders edge
// function runs exactly the same rules as the app (see that file for details).
export { cleanRoom, normalizeEndTermExam };

function publicSchedule(data) {
  const { STUDENTS: legacyRoster, ...timetable } = data;
  const { combined, summary } = allocationMetadata(data);
  const hasMetadata = Array.isArray(data.COMBINED_SECTIONS) || Boolean(legacyRoster);
  const currentTerm = !data.TERM?.start || data.TERM.start === TERM.start;
  return {
    ...timetable,
    COMBINED_SECTIONS: !hasMetadata && currentTerm ? COMBINED_SECTIONS : combined,
    ROSTER_SUMMARY: !data.ROSTER_SUMMARY && !legacyRoster && currentTerm ? ROSTER_SUMMARY : summary,
  };
}

function withAreas(data) {
  const timetable = publicSchedule(data);
  const legend = {};
  for (const code in data.LEGEND) {
    legend[code] = { ...data.LEGEND[code], area: AREA[code] || "Other" };
  }
  const classes = normalizeClasses(data.CLASSES || [], {
    legend: data.LEGEND || {},
    combinedSections: timetable.COMBINED_SECTIONS,
    decorate: (c) => ({ ...c, area: c.code ? (AREA[c.code] || "Other") : "" }),
  });
  // Preserve static fields (like number) that the live feed may omit
  const term = data.TERM ? { number: TERM.number, ...data.TERM } : data.TERM;
  return { ...timetable, TERM: term, LEGEND: legend, CLASSES: classes };
}

const STATIC_SNAPSHOT = withAreas({ TERM, LEGEND, CLASSES, COMBINED_SECTIONS, ROSTER_SUMMARY, CHANGES: [], _source: "snapshot" });

// Synchronous — returns localStorage cache if present, otherwise the static snapshot.
// Called before any async work so the UI renders immediately.
export function getSnapshot() {
  try {
    const cached = readScheduleCache();
    // Re-normalize: cached payloads were processed by an older withAreas and
    // may predate fixes (e.g. the guest-session code repair).
    if (cached) return { ...withAreas(cached.data), _source: "cache", _verifiedAt: Number.isFinite(cached.ts) ? cached.ts : null };
  } catch {}
  return STATIC_SNAPSHOT;
}

export function scheduleSyncStatus(data, { now = Date.now(), syncing, isOffline, error } = {}) {
  const verifiedAt = data?._verifiedAt;
  const minutes = Number.isFinite(verifiedAt) ? Math.max(0, Math.floor((now - verifiedAt) / 60000)) : null;
  const lastVerified = minutes === null ? null : `Last checked ${minutes < 1 ? "just now" : minutes < 60 ? `${minutes}m ago` : new Date(verifiedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}`;
  const cached = data?._source === "cache" || data?._source === "live";
  const timetable = cached ? "Saved timetable" : "Bundled timetable";
  const detail = lastVerified || "Awaiting a successful feed check.";
  if (isOffline) return { label: `Offline · ${timetable.toLowerCase()}`, detail, live: false };
  if (syncing) return { label: "Checking timetable…", detail, live: false };
  if (error) return { label: `Refresh failed · ${timetable.toLowerCase()}`, detail: `${error} ${detail}`, live: false, failed: true };
  if (data?._source === "live" && minutes !== null && minutes < 15) return { label: lastVerified, detail, live: true };
  return { label: timetable, detail, live: false };
}

// Async — always hits the live feed and updates localStorage.
// Used for background refresh; falls back to snapshot on error.
export async function fetchSchedule(force = false) {
  if (!FEED_URL || FEED_URL.startsWith("PASTE_")) return STATIC_SNAPSHOT;

  let step = "Request schedule feed";
  try {
    const cached = readScheduleCache();
    let url = FEED_URL;
    if (force) {
      url += "?force=admin_force_123";
    } else if (cached?.data?.buildTs) {
      url += `?since=${cached.data.buildTs}`;
    }

    let data;
    step = "Request schedule feed";
    // Consume the eager fetch promise from index.html if it exists and matches this request
    const preload = globalThis.window?.__schedulePromise;
    if (preload) window.__schedulePromise = null;
    if (!force && preload) data = await preload.catch(() => null);
    if (data == null) {
      const getFeed = async (u) => {
        const res = await fetch(u, { redirect: "follow", cache: "no-store", signal: AbortSignal.timeout(15000) });
        if (!res.ok) throw new Error("HTTP " + res.status);
        step = "Read feed JSON";
        return res.json();
      };
      try {
        data = await getFeed(url);
      } catch (err) {
        // A forced rebuild runs the whole sheet parse server-side and is the
        // request most likely to drop on a flaky connection — fall back once
        // to the server's cached payload rather than failing the refresh.
        if (!force) throw err;
        step = "Request schedule feed";
        data = await getFeed(FEED_URL);
      }
    }
    
    step = "Check feed response";
    if (data?.error) throw new Error(data.error);
    if (data?.unchanged && cached?.data) {
      // The server just confirmed the cache is current, so this counts as live
      // even if the cached payload predates _source being written.
      step = "Process cached schedule";
      const verifiedAt = Date.now();
      const result = { ...withAreas(cached.data), _source: "live", _verifiedAt: verifiedAt };
      writeScheduleCache(result, verifiedAt);
      return { ...result, _meta: { status: "success", source: "Google Apps Script schedule feed", step: "Feed unchanged", message: "No changes from live sheet (using cache)", ts: new Date(verifiedAt).toISOString() } };
    }

    if (!data?.CLASSES?.length) throw new Error("empty feed");

    step = "Process schedule in app";
    const classes = backfillScheduleRooms(data.CLASSES, STATIC_SNAPSHOT.CLASSES);

    const verifiedAt = Date.now();
    const result = withAreas({ CHANGES: [], ...data, CLASSES: classes, _source: "live", _verifiedAt: verifiedAt });
    writeScheduleCache(result, verifiedAt);
    return { ...result, _meta: { status: "success", source: "Google Apps Script schedule feed", step: "Feed updated", message: `Successfully fetched ${classes.length} classes from live sheet.`, ts: new Date(verifiedAt).toISOString() } };
  } catch (err) {
    console.warn("[sheet] live feed failed:", err.message);
    const source = step === "Process schedule in app" || step === "Process cached schedule" ? "App schedule processing" : "Google Apps Script schedule feed";
    // Network-level failures surface as raw browser/service-worker text
    // ("Failed to fetch", "no-response :: [...]") — show students something readable.
    const offlineish = err instanceof TypeError || err.name === "TimeoutError" || /no-response|failed to fetch|network/i.test(err.message);
    const message = offlineish ? "Couldn't reach the schedule server. Check your connection and tap Retry." : err.message;
    return { ...getSnapshot(), _meta: { status: "error", source, step, message, detail: err.message, ts: new Date().toISOString() } };
  }
}
