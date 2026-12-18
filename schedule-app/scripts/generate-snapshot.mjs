// Regenerates src/data/schedule.js (the bundled fallback snapshot) from the
// live Apps Script feed, and records the outcome in src/data/snapshot-meta.json
// so the admin dashboard can show whether the last run passed or failed.
//
// Runs automatically before every `npm run build` (prebuild), or manually via
// `npm run snapshot`. A feed failure never breaks the build — the existing
// snapshot is kept and the meta file records the error.

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { allocationMetadata } from "../supabase/functions/_shared/allocationMetadata.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, "..", "src", "data");
const SNAPSHOT_PATH = path.join(DATA_DIR, "schedule.js");
const META_PATH = path.join(DATA_DIR, "snapshot-meta.json");

const FEED_URL =
  "https://script.google.com/macros/s/AKfycbwOCmpZAbzN7hRkb-xx6-SDejt3c45E5NBZ0NHuJW8CBRYO4ROJfwE_MI_g4aODwo08Gg/exec";

// Sanity floor — refuse to overwrite the snapshot with a suspiciously small feed
const MIN_CLASSES = 100;

// The feed doesn't carry the term number; normally inherited from the previous
// snapshot, this is the fallback if that ever fails. Update once per term.
const TERM_NUMBER_FALLBACK = "VI";

function writeMeta(meta) {
  fs.writeFileSync(META_PATH, JSON.stringify(meta, null, 2) + "\n");
}

async function main() {
  // TERM.number comes from the feed (Term VI onward); older feeds omit it, so
  // fall back to the existing snapshot's number.
  let termNumber = "";
  let bundledStart = "";
  try {
    const existing = fs.readFileSync(SNAPSHOT_PATH, "utf8");
    const m = existing.match(/"number"\s*:\s*"([^"]*)"|number:\s*'([^']*)'/);
    termNumber = (m && (m[1] || m[2])) || "";
    bundledStart = (existing.match(/^export const TERM=.*?"start":"([^"]*)"/m) || [])[1] || "";
  } catch {}
  if (!termNumber) termNumber = TERM_NUMBER_FALLBACK;

  const { AREA } = await import(
    "file://" + path.join(DATA_DIR, "areas.js").replace(/\\/g, "/")
  );

  // SNAPSHOT_FEED_FILE=path/to/feed.json reads a saved feed instead of the live
  // URL — for dry-running a term handover before the Apps Script is redeployed.
  let feed;
  if (process.env.SNAPSHOT_FEED_FILE) {
    feed = JSON.parse(fs.readFileSync(process.env.SNAPSHOT_FEED_FILE, "utf8"));
  } else {
    const res = await fetch(FEED_URL, { redirect: "follow" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    feed = await res.json();
  }
  if (feed?.error) throw new Error(feed.error);
  if (!Array.isArray(feed?.CLASSES) || feed.CLASSES.length < MIN_CLASSES) {
    throw new Error(
      `feed too small (${feed?.CLASSES?.length ?? 0} classes < ${MIN_CLASSES})`
    );
  }
  if (!feed?.LEGEND || Object.keys(feed.LEGEND).length === 0) {
    throw new Error("feed has no LEGEND");
  }

  // A feed from an OLDER term than the bundle means the Apps Script has not
  // been rolled over yet: fail rather than ship last term's classes under the
  // new term's number (Vercel then keeps the previous deployment).
  if (bundledStart && feed.TERM?.start && feed.TERM.start < bundledStart) {
    const err = new Error(`feed term starts ${feed.TERM.start}, before the bundled term (${bundledStart}) — redeploy the Apps Script first`);
    err.fatal = true;
    throw err;
  }
  const TERM = { start: feed.TERM.start, end: feed.TERM.end, number: feed.TERM.number || termNumber };
  const LEGEND = {};
  for (const code of Object.keys(feed.LEGEND)) {
    LEGEND[code] = {
      name: feed.LEGEND[code].name,
      credits: feed.LEGEND[code].credits || "",
      area: AREA[code] || "Other",
    };
  }
  // Keep only timetable fields — CHANGES/buildTs must not be bundled.
  const CLASSES = feed.CLASSES.map(
    ({ date, day, section, slot, start, end, type, code, session, name, faculty, room, id }) => ({
      date, day, section, slot, start, end, type, code, session, name, faculty, id,
      room: room || "",
    })
  );

  const { combined, summary } = allocationMetadata(feed);

  const out =
    "export const TERM=" + JSON.stringify(TERM) + ";\n" +
    "export const LEGEND=" + JSON.stringify(LEGEND) + ";\n" +
    "export const CLASSES=" + JSON.stringify(CLASSES) + ";\n" +
    "export const COMBINED_SECTIONS=" + JSON.stringify(combined) + ";\n" +
    "export const ROSTER_SUMMARY=" + JSON.stringify(summary) + ";\n";
  fs.writeFileSync(SNAPSHOT_PATH, out);

  writeMeta({
    status: "success",
    ts: new Date().toISOString(),
    classes: CLASSES.length,
    courses: Object.keys(LEGEND).length,
    students: summary.studentCount,
    termStart: TERM.start,
    termEnd: TERM.end,
    feedBuildTs: feed.buildTs || null,
    error: null,
  });
  console.log(
    `[snapshot] OK — ${CLASSES.length} classes, ${Object.keys(LEGEND).length} courses, ` +
      `${summary.studentCount} students, term ${TERM.start} → ${TERM.end}`
  );
}

main().catch((err) => {
  console.warn("[snapshot] FAILED — keeping existing snapshot:", err.message);
  let prev = {};
  try { prev = JSON.parse(fs.readFileSync(META_PATH, "utf8")); } catch {}
  writeMeta({
    ...prev,
    status: "failed",
    ts: new Date().toISOString(),
    error: err.message,
    // lastSuccessTs survives across failures so the admin panel can show
    // how old the snapshot actually is
    lastSuccessTs: prev.status === "success" ? prev.ts : prev.lastSuccessTs || null,
  });
  // Exit 0 on purpose: a dead feed must not block deploys — the old snapshot
  // is still valid as a fallback, and the meta indicator surfaces the failure.
  // Except a feed from an older term: the deployed app would pair last term's
  // live data with this bundle's term, so the build must stop.
  process.exit(err.fatal ? 1 : 0);
});
