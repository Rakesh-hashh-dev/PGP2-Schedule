// Pure helpers for the admin Term Rollover wizard (AdminTermRollover.jsx).
// Nothing here touches the network, files or Supabase: the wizard can only
// *generate* the code changes and run read-only checks; the owner applies them.
import { allocationMetadata } from "../../supabase/functions/_shared/allocationMetadata.js";

const ROMAN = [["X", 10], ["IX", 9], ["V", 5], ["IV", 4], ["I", 1]];
export function romanToInt(roman) {
  let rest = String(roman || "").toUpperCase(), total = 0;
  for (const [sym, val] of ROMAN) while (rest.startsWith(sym)) { total += val; rest = rest.slice(sym.length); }
  return rest === "" && total > 0 ? total : null;
}
export function intToRoman(n) {
  let rest = n, out = "";
  for (const [sym, val] of ROMAN) while (rest >= val) { out += sym; rest -= val; }
  return out;
}
/** "V" -> "VI". Returns null for an unparseable number. */
export function nextTermNumber(current) {
  const n = romanToInt(current);
  return n ? intToRoman(n + 1) : null;
}

export const EXPECTED_SECTIONS = ["A", "B", "Single"];
// "All" is an override-only scope, never a feed value, but tolerate it.
const TOLERATED_SECTIONS = new Set([...EXPECTED_SECTIONS, "All"]);

/**
 * Read-only pre-flight over timetable rows and aggregate roster metadata.
 * `config` carries the term-specific hacks currently in the repo so stale
 * entries can be flagged: { areaMap, singleCodes (Set|array), endTermWindow }.
 */
export function preflightFeed(feed, config = {}) {
  const legend = feed?.LEGEND || {};
  const classes = Array.isArray(feed?.CLASSES) ? feed.CLASSES : [];
  const { summary } = allocationMetadata(feed);
  const legendCodes = Object.keys(legend);

  const sectionCounts = {};
  const bump = value => { const k = value === undefined || value === null || value === "" ? "(blank)" : String(value); sectionCounts[k] = (sectionCounts[k] || 0) + 1; };
  for (const c of classes) if (c?.type === "class" || c?.type === "exam") bump(c.section);
  const enrolments = Object.fromEntries(legendCodes.map(code => [code, 0]));
  for (const [section, count] of Object.entries(summary.bySection || {})) {
    sectionCounts[section] = (sectionCounts[section] || 0) + count;
  }
  for (const code of legendCodes) {
    enrolments[code] = Object.values(summary.byCourse?.[code] || {}).reduce((sum, count) => sum + count, 0);
  }
  const unexpectedSections = Object.keys(sectionCounts).filter(s => !TOLERATED_SECTIONS.has(s));
  const zeroEnrolment = summary.studentCount ? legendCodes.filter(code => enrolments[code] === 0) : [];

  const classCodes = new Set(classes.filter(c => c?.type === "class" && c.code).map(c => c.code));
  const classesNotInLegend = [...classCodes].filter(code => !legend[code]);
  const areaMap = config.areaMap || {};
  const missingAreas = legendCodes.filter(code => !areaMap[code]);
  const staleAreas = Object.keys(areaMap).filter(code => !legend[code]);
  const singleCodes = [...(config.singleCodes || [])];
  const staleSingleCodes = singleCodes.filter(code => !legend[code]);

  const window = config.endTermWindow;
  const term = feed?.TERM || null;
  const endTermProblem = window && term?.start && term?.end
    ? (window.from < term.start || window.to > term.end ? "End-term window falls outside the new term dates" : null)
    : null;

  return {
    term, studentCount: summary.studentCount, classCount: classes.length, legendCount: legendCodes.length,
    sectionCounts, unexpectedSections, zeroEnrolment, enrolments,
    classesNotInLegend, missingAreas, staleAreas, staleSingleCodes, endTermProblem,
  };
}

/** Overall verdict + readable findings for display. level: "ok" | "warn" | "error". */
export function preflightFindings(report) {
  const out = [];
  if (!report.classCount) out.push({ level: "error", text: "Feed has no classes." });
  if (!report.legendCount) out.push({ level: "error", text: "Feed has no course legend." });
  if (report.unexpectedSections.length) out.push({ level: "error", text: `Section values other than A / B / Single: ${report.unexpectedSections.join(", ")}. The app hard-codes A/B (override keys, onboarding, allocation) — extend them before rollover.` });
  if (report.zeroEnrolment.length) out.push({ level: "warn", text: `Courses with zero enrolments (blank Section column): ${report.zeroEnrolment.join(", ")}.` });
  if (report.classesNotInLegend.length) out.push({ level: "warn", text: `Class codes missing from the legend (treated as holidays/noise): ${report.classesNotInLegend.join(", ")}.` });
  if (report.missingAreas.length) out.push({ level: "warn", text: `No area in src/data/areas.js for: ${report.missingAreas.join(", ")} (shown as "Other").` });
  if (report.staleAreas.length) out.push({ level: "warn", text: `areas.js still lists old codes: ${report.staleAreas.join(", ")}.` });
  if (report.staleSingleCodes.length) out.push({ level: "warn", text: `SINGLE_SECTION_CODES has codes not in this term: ${report.staleSingleCodes.join(", ")}.` });
  if (report.endTermProblem) out.push({ level: "warn", text: `${report.endTermProblem} (END_TERM_WINDOW).` });
  if (!out.length) out.push({ level: "ok", text: "No problems found." });
  return out;
}

/**
 * Snippets for archiving the CURRENT term (bundled src/data/schedule.js).
 * `legend` is the bundled LEGEND (code -> { name, credits, area }).
 */
export function archiveInstructions({ term, legend }) {
  const n = romanToInt(term?.number);
  const file = `term${n || "X"}.js`;
  const legendLines = Object.entries(legend || {})
    .map(([code, v]) => `      ${code}: ${JSON.stringify({ name: v.name, credits: v.credits, area: v.area })},`)
    .join("\n");
  const entry = `  {
    number: ${JSON.stringify(term?.number)},
    TERM: ${JSON.stringify(term)},
    LEGEND: {
${legendLines}
    },
    loadClasses: () => import("./${file}").then((m) => m.CLASSES),
  },`;
  const commands = [
    `# 1. Archive the live term (run BEFORE running "npm run snapshot" for the new term)`,
    `node -e "const s=require('fs').readFileSync('src/data/schedule.js','utf8').split('\\n').filter(l=>/^export const (TERM|LEGEND|CLASSES)=/.test(l)).join('\\n');require('fs').writeFileSync('src/data/archive/${file}',s+'\\n')"`,
  ];
  return { file, entry, commands: commands.join("\n"), indexNote: `Append this object to ARCHIVED_TERMS in src/data/archive/index.js (keep the list in term order):` };
}

/** Commands for the new term once the Apps Script is redeployed. */
export function snapshotCommands(newNumber) {
  return [
    `# in src/lib/sheet.js (and api/calendar.js, index.html): update FEED_URL if the Apps Script deployment URL changed`,
    `npm run snapshot        # regenerates src/data/schedule.js from the feed`,
    `# then set TERM.number to "${newNumber}" in src/data/schedule.js if the snapshot did not carry it`,
    `npm run lint && npx vitest run && npm run build`,
  ].join("\n");
}

export const RESET_SQL = `-- Run in the Supabase SQL editor (prod) AFTER the new feed is live.
-- Clears the stored "previous schedule" so the first diff is not the whole new term.
delete from public.schedule_snapshots where id = 'latest';`;

export const RESET_APPS_SCRIPT = `// Apps Script editor -> select resetChangeTracking -> Run.
// Wipes the stored baseline + CHANGES log so the new term does not announce
// every class as "added".`;

// ---- Wizard steps & persisted progress -------------------------------------

export const ROLLOVER_STEPS = [
  { id: "preflight", title: "Pre-flight the live feed", auto: true,
    items: ["Run the feed check below and clear every error", "Resolve or accept each warning"] },
  { id: "archive", title: "Archive the current term",
    items: ["Create the archive file from the generated command", "Append the generated entry to ARCHIVED_TERMS", "Open the app, switch to the old term in the term switcher and confirm it loads"] },
  { id: "feed", title: "Publish the new term's feed",
    items: ["Re-paste google_apps_script.js into the Apps Script project and redeploy", "Update FEED_URL in src/lib/sheet.js, api/calendar.js and index.html if the URL changed", "Run npm run snapshot and set TERM.number for the new term"] },
  { id: "hacks", title: "Review term-specific hacks",
    items: ["SINGLE_SECTION_CODES (supabase/functions/_shared/scheduleNormalize.js)", "END_TERM_WINDOW (same file)", "AREA map in src/data/areas.js", "CODE_ALIASES in google_apps_script.js", "SINGLE_SECTION / section handling if the new term is not A/B"] },
  { id: "reset", title: "Reset change tracking",
    items: ["Run resetChangeTracking() in Apps Script", "Run the schedule_snapshots reset SQL on prod", "Confirm the admin Announcements/CHANGES feed is empty"] },
  { id: "verify", title: "Verify and ship", auto: true,
    items: ["Stale-enrollment guard check below passes", "Archived term opens in the app", "Deploy; sign in with a test account and confirm re-onboarding appears", "Delete old-term overrides from the admin publish workspace"] },
];

const progressKey = term => `pgp2.term-rollover.${term || "unknown"}`;

export function loadProgress(term, storage = globalThis.localStorage) {
  try {
    const parsed = JSON.parse(storage.getItem(progressKey(term)) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch { return {}; }
}

export function saveProgress(term, progress, storage = globalThis.localStorage) {
  try { storage.setItem(progressKey(term), JSON.stringify(progress)); } catch { /* ignore */ }
}

export const itemKey = (stepId, index) => `${stepId}:${index}`;

export function stepProgress(step, progress) {
  const done = step.items.filter((_, i) => progress[itemKey(step.id, i)]).length;
  return { done, total: step.items.length, complete: done === step.items.length };
}
