import { AREA } from "../data/areas.js";
import { normalizeClasses, cleanRoom, normalizeEndTermExam } from "../../supabase/functions/_shared/scheduleNormalize.js";
// Eager import — snapshot is bundled, no network round-trip needed for fallback
import { TERM, LEGEND, CLASSES, STUDENTS } from "../data/schedule.js";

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

// Normalisation lives in supabase/functions/_shared so the class-reminders edge
// function runs exactly the same rules as the app (see that file for details).
export { cleanRoom, normalizeEndTermExam };

function withAreas(data) {
  const legend = {};
  for (const code in data.LEGEND) {
    legend[code] = { ...data.LEGEND[code], area: AREA[code] || "Other" };
  }
  const classes = normalizeClasses(data.CLASSES || [], {
    legend: data.LEGEND || {},
    allocations: Object.values(data.STUDENTS || STUDENTS),
    decorate: (c) => ({ ...c, area: c.code ? (AREA[c.code] || "Other") : "" }),
  });
  // Preserve static fields (like number) that the live feed may omit
  const term = data.TERM ? { number: TERM.number, ...data.TERM } : data.TERM;
  return { ...data, TERM: term, LEGEND: legend, CLASSES: classes };
}

// `_source` marks how fresh a payload is. Onboarding's auto-allocation needs it:
// a student missing from a stale bundled STUDENTS map must not be written off as
// "no allocation" — it has to wait for the live feed before giving up. Anything
// restored from the cache came from a live fetch, so it keeps its own marker.
const STATIC_SNAPSHOT = withAreas({ TERM, LEGEND, CLASSES, STUDENTS, CHANGES: [], _source: "snapshot" });

// Synchronous — returns localStorage cache if present, otherwise the static snapshot.
// Called before any async work so the UI renders immediately.
export function getSnapshot() {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
    // Re-normalize: cached payloads were processed by an older withAreas and
    // may predate fixes (e.g. the guest-session code repair).
    if (cached?.data) return withAreas(cached.data);
  } catch {}
  return STATIC_SNAPSHOT;
}

// Async — always hits the live feed and updates localStorage.
// Used for background refresh; falls back to snapshot on error.
export async function fetchSchedule(force = false) {
  if (!FEED_URL || FEED_URL.startsWith("PASTE_")) return STATIC_SNAPSHOT;

  let step = "Read browser cache";
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
    let url = FEED_URL;
    if (force) {
      url += "?force=admin_force_123";
    } else if (cached?.data?.buildTs) {
      url += `?since=${cached.data.buildTs}`;
    }

    let data;
    step = "Request schedule feed";
    // Consume the eager fetch promise from index.html if it exists and matches this request
    if (!force && window.__schedulePromise) {
      data = await window.__schedulePromise;
      window.__schedulePromise = null; // Clear it so subsequent fetches hit the network
      if (data == null) throw new Error("Preloaded feed request failed");
    } else {
      const getFeed = async (u) => {
        const res = await fetch(u, { redirect: "follow" });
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
      return { ...withAreas(cached.data), _source: "live", _meta: { status: "success", source: "Google Apps Script schedule feed", step: "Feed unchanged", message: "No changes from live sheet (using cache)", ts: new Date().toISOString() } };
    }

    if (!data?.CLASSES?.length) throw new Error("empty feed");

    step = "Process schedule in app";
    // Backfill room from snapshot when the live feed omits it
    let classes = data.CLASSES;
    if (classes.some((c) => !c.room)) {
      const snapIdx = new Map();
      for (const c of STATIC_SNAPSHOT.CLASSES) {
        if (c.room) snapIdx.set(`${c.date}|${c.code}|${c.section}|${c.slot}`, c.room);
      }
      classes = data.CLASSES.map((c) => {
        if (c.room) return c;
        const room = snapIdx.get(`${c.date}|${c.code}|${c.section}|${c.slot}`);
        return room ? { ...c, room } : c;
      });
    }

    // STUDENTS ahead of the spread so the live map wins when present and the
    // bundled one only fills a gap; _source after it so the feed can't spoof it.
    const result = withAreas({ CHANGES: [], STUDENTS, ...data, CLASSES: classes, _source: "live" });
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data: result })); } catch {}
    result._meta = { status: "success", source: "Google Apps Script schedule feed", step: "Feed updated", message: `Successfully fetched ${classes.length} classes from live sheet.`, ts: new Date().toISOString() };
    return result;
  } catch (err) {
    console.warn("[sheet] live feed failed, using snapshot:", err.message);
    const source = step === "Read browser cache" ? "Browser cache" : step === "Process schedule in app" || step === "Process cached schedule" ? "App schedule processing" : "Google Apps Script schedule feed";
    // Network-level failures surface as raw browser/service-worker text
    // ("Failed to fetch", "no-response :: [...]") — show students something readable.
    const offlineish = err instanceof TypeError || /no-response|failed to fetch|network/i.test(err.message);
    const message = offlineish ? "Couldn't reach the schedule server. Check your connection and tap Retry." : err.message;
    return { ...STATIC_SNAPSHOT, _meta: { status: "error", source, step, message, detail: err.message, ts: new Date().toISOString() } };
  }
}
