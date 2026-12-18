// Timetable normalisation shared by the app (src/lib/sheet.js) and the
// class-reminders edge function. Pure JS, no imports — Deno and Vite both load it.
//
// The Apps Script feed is a faithful dump of the institute sheet, which has
// quirks: lunch rows, festival banners in class slots, guest sessions split
// badly, single-section courses emitting stray A/B rows, and end-term exams
// arriving as plain classes. Every consumer of the feed must run it through
// normalizeClasses() or it will disagree with what students see in the app.

// Meals are timetable context, never teaching sessions or scheduled activities.
export function isScheduleBreak(item) {
  return item?.type === "break" || /^lunch(?:\s+break)?$/i.test(String(item?.name || item?.code || "").replace(/\s+/g, " ").trim());
}

export function normalizeScheduleBreak(item) {
  return isScheduleBreak(item) ? { ...item, type: "break", code: "", session: "", faculty: "", room: "" } : item;
}

// Term V courses whose source feed sometimes emits stray A/B rows. Repair
// them only while the current roster allocates every enrolled student Single.
// Recheck this term-specific list on rollover. Exact combined duplicates are
// removed after normalization; distinct sessions and A/B courses stay separate.
export const SINGLE_SECTION_CODES = new Set(["CRM", "SCA", "AOA", "SDM"]);

function normalizeSingleSection(c, combinedCodes) {
  if (c.type !== "class") return c;
  // Repair guest cells the feed regex failed on: a line break in the sheet cell
  // ("DVB-9\n(Guest Session)") makes the whole cell land in `code` with an
  // empty session, so the enrollment filter (keyed by code) drops them.
  // The section is kept as-is: section-wise guests belong to their section;
  // combined guests already arrive from the feed as "Single" (merged cell).
  if (!c.session && /guest/i.test(c.code || "")) {
    const m = c.code.replace(/\s+/g, " ").match(/^([A-Za-z]+)[\s-]*(.*)$/);
    if (m) c = { ...c, code: m[1], session: m[2].trim(), name: m[0] };
  }
  if (combinedCodes.has(c.code) && (c.section === "A" || c.section === "B")) {
    return { ...c, section: "Single" };
  }
  return c;
}

// The source sheet pads faculty cells with runs of whitespace (spreadsheet
// column alignment) — collapse to single spaces so it renders cleanly.
export function cleanFaculty(f) {
  if (!f) return f;
  return f.replace(/\s+/g, " ").replace(/\s*&\s*/g, " & ").trim();
}

// The sheet's room column is sometimes used for the guest speaker or their
// company instead of a venue ("Zoho", "Mr. Procyon Mukherjee"), which then
// renders as the room. Two tells, both precise enough to leave real rooms
// alone: a personal title, or a value that already appears in the session /
// class name — a genuine room number never does.
export function cleanRoom(c) {
  const room = (c.room || "").trim();
  if (!room) return "";
  if (/^(mr|mrs|ms|dr|prof)\.?\s/i.test(room)) return "";
  const context = `${c.session || ""} ${c.name || ""}`.toLowerCase();
  if (context.includes(room.toLowerCase())) return "";
  return room;
}

// Keep an explicit live room. A matching date, course, section and slot in
// the bundled timetable can fill a room that the live feed omitted.
export function backfillScheduleRooms(rows, fallbackRows) {
  if (!rows.some(row => row && !row.room)) return rows;
  const key = row => [row.date, row.code, row.section, row.slot].join("|");
  const rooms = new Map(fallbackRows.filter(row => row.room).map(row => [key(row), row.room]));
  return rows.map(row => {
    if (!row || row.room) return row;
    const savedRoom = rooms.get(key(row));
    return savedRoom ? { ...row, room: savedRoom } : row;
  });
}

// A feed "class" whose code isn't a real course (not in the legend) isn't a
// class — the sheet has full-day festival/event banners (NUAKHAI, Dussehra,
// Foundation Day, …) and the occasional stray token in a slot. Multi-letter
// cells become holidays (so they render as non-teaching blocks); 1–2 char
// stray tokens (e.g. a leftover "B") are dropped. Real courses are always in
// the legend, so this never touches a genuine class.
function reclassifyUnknown(c, legend) {
  if (c.type !== "class" || !c.code || legend[c.code]) return c;
  const label = String(c.name || c.code).replace(/\s+/g, " ").trim();
  if (label.replace(/[^A-Za-z]/g, "").length >= 3) {
    return { ...c, type: "holiday", code: "", session: "", name: label };
  }
  return null; // stray noise → drop
}

// End Term exam window: from 2026-12-11 through term end (2026-12-20).
// In the institute timetable sheet, End Term exams are scheduled in 5.5-hour blocks
// (08:00–13:30 slot 0 and 14:30–20:00 slot 4) with empty session strings and course codes,
// which causes the feed classifier to emit them as type: "class".
// We normalize these to type: "exam" with session: "End Term Exam" so they don't count
// toward attendance tracking and appear in the Exams tab, Today Timeline, and Leave Planner Exam Shields.
export const END_TERM_WINDOW = { from: "2026-12-11", to: "2026-12-20" };

export function normalizeEndTermExam(c) {
  if (!c || c.type === "break" || c.type === "holiday") return c;
  const isEndTermPeriod = c.date >= END_TERM_WINDOW.from && c.date <= END_TERM_WINDOW.to;
  const hasExamIndicators = /end[\s-]*term/i.test(c.session || "") || /end[\s-]*term/i.test(c.name || "");
  const isBroadExamSlot = c.slot === 0 || c.slot === 4 || (c.start === "08:00" && c.end === "13:30") || (c.start === "14:30" && c.end === "20:00");

  if (isEndTermPeriod && c.code && (hasExamIndicators || isBroadExamSlot || !c.session)) {
    const sessionLabel = c.session && /end[\s-]*term/i.test(c.session)
      ? c.session
      : (c.session ? `${c.session} (End Term)` : "End Term Exam");
    return {
      ...c,
      type: "exam",
      session: sessionLabel,
    };
  }
  return c;
}

// Codes confirmed as one combined section by the roster. `allocations` is a
// list of per-student { CODE: section } maps (feed STUDENTS values, or profile
// `courses` objects on the server).
export function combinedSectionCodes(allocations) {
  return new Set([...SINGLE_SECTION_CODES].filter(code => {
    const sections = (allocations || []).map(student => student?.[code]).filter(Boolean);
    return sections.length > 0 && sections.every(section => section === "Single");
  }));
}

// Normalise raw feed rows. `legend` is the feed LEGEND (code → course); when it
// is empty (e.g. an old cache without it) unknown-code reclassification is
// skipped rather than dropping every class. `decorate(c, source)` lets callers
// add presentation fields or retain an identity from the original feed row.
export function normalizeClasses(rawClasses, { legend = {}, combinedSections, allocations = [], decorate } = {}) {
  const combinedCodes = Array.isArray(combinedSections)
    ? new Set(combinedSections.filter(code => SINGLE_SECTION_CODES.has(code)))
    : combinedSectionCodes(allocations);
  const canReclassify = Object.keys(legend || {}).length > 0;
  const seenCombined = new Set();
  const classes = [];
  for (let i = 0; i < (rawClasses || []).length; i++) {
    let c = rawClasses[i];
    if (!c) continue;
    c = normalizeSingleSection(normalizeScheduleBreak(c), combinedCodes);
    if (!c) continue;
    if (canReclassify) c = reclassifyUnknown(c, legend);
    if (!c) continue;
    c = normalizeEndTermExam(c);
    // The feed can repeat a combined event once as A/B and once as Single.
    // Compare every field after normalization so distinct sessions stay intact.
    if ((c.type === "class" || c.type === "exam") && combinedCodes.has(c.code)) {
      const key = JSON.stringify(Object.keys(c).sort().map(field => [field, c[field]]));
      if (seenCombined.has(key)) continue;
      seenCombined.add(key);
    }
    const row = { ...c, faculty: cleanFaculty(c.faculty), room: cleanRoom(c) };
    classes.push(decorate ? decorate(row, rawClasses[i]) : row);
  }
  return classes;
}
