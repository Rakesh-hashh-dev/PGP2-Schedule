// Per-student session moves: attending one session of a course with the other
// section, the way the Academic Committee resolves timetable clashes ("if your
// roll number is listed against SA-1, attend SA-1 with Section B").
//
// Two inputs feed this:
// - clash flags: from the private roster (student-allocation edge function),
//   one per session the admin listed this student against. Shape:
//   { date, code, session, section } — `section` is the student's own section
//   whose copy of the session clashes.
// - moves: what the student accepted, saved in their profile as
//   courses._sessionMoves = { term, moves: [{ code, session, from, to, kept? }], dismissed: [key] }.
//   `kept` means the sheet stopped listing the clash and they chose to stay moved.
//   Shared by the app and the class-reminders edge function, so push
//   reminders follow a moved session.
//
// A move matches on course code + the session's leading number: the sheet's
// session text also carries the professor, which can differ per section.

export const SESSION_MOVES_KEY = "_sessionMoves";

export function sessionNumber(session) {
  const m = String(session || "").match(/^\s*(\d+)/);
  return m ? m[1] : "";
}

export function moveKey(code, session) {
  return `${code}|${sessionNumber(session)}`;
}

const isSection = (s) => s === "A" || s === "B";

/** Valid moves for `term` from a profile's courses object (or the stored value itself). */
export function readSessionMoves(source, term) {
  const stored = source && SESSION_MOVES_KEY in Object(source) ? source[SESSION_MOVES_KEY] : source;
  if (!stored || typeof stored !== "object" || !term || stored.term !== term) return { moves: [], dismissed: [] };
  const moves = (Array.isArray(stored.moves) ? stored.moves : []).filter((m) =>
    m && typeof m.code === "string" && sessionNumber(m.session) && isSection(m.from) && isSection(m.to) && m.from !== m.to);
  const dismissed = (Array.isArray(stored.dismissed) ? stored.dismissed : []).filter((k) => typeof k === "string");
  return { moves, dismissed };
}

function indexMoves(moves) {
  const byKey = new Map();
  for (const m of moves || []) byKey.set(moveKey(m.code, m.session), m);
  return byKey;
}

/**
 * The student's own view of the timetable: for every move whose other-section
 * session exists, drop their own section's copy and relabel the other copy as
 * their section (`movedFrom` keeps the real one for display). Every existing
 * "is this my section" filter then works unchanged. A move whose target is
 * missing (session renumbered, deleted) changes nothing, so the student never
 * loses the session entirely. So does a move made from a section the student has
 * since left (`enrolled` is their courses), or it would hide the class they now attend.
 */
export function applySessionMoves(classes, moves, enrolled) {
  if (!moves?.length || !classes?.length) return classes;
  const byKey = indexMoves(enrolled ? moves.filter((m) => !enrolled[m.code] || enrolled[m.code] === m.from) : moves);
  const hasTarget = new Set();
  for (const c of classes) {
    if (!c.code || (c.type && c.type !== "class" && c.type !== "cancelled")) continue;
    const m = byKey.get(moveKey(c.code, c.session));
    if (m && c.section === m.to) hasTarget.add(moveKey(c.code, c.session));
  }
  if (!hasTarget.size) return classes;
  const out = [];
  for (const c of classes) {
    const key = c.code && (!c.type || c.type === "class" || c.type === "cancelled") ? moveKey(c.code, c.session) : "";
    const m = key && hasTarget.has(key) ? byKey.get(key) : null;
    if (!m) { out.push(c); continue; }
    if (c.section === m.from) continue;
    if (c.section === m.to) out.push({ ...c, section: m.from, movedFrom: m.to });
    else out.push(c);
  }
  return out;
}

/**
 * Server-side twin of applySessionMoves for one class: does this student
 * attend `cls`? Same rules as the app's section filter, plus moves.
 */
export function attendsSession(courses, cls, moves, { allowBlank = false } = {}) {
  const enrolled = courses?.[cls?.code];
  if (!enrolled) return false;
  const m = moves?.length ? indexMoves(moves).get(moveKey(cls.code, cls.session)) : null;
  if (m && m.from === enrolled) return cls.section === m.to;
  return cls.section === "Single" || cls.section === "All" || (allowBlank && !cls.section) || cls.section === enrolled;
}

const MAX_LINK_MOVES = 40;

/**
 * Moves as a calendar-link parameter ("SA:5:B,…" = attend SA-5 with Section B),
 * for the courses in the link. The section moved from is the link's own section.
 */
export function sessionMovesParam(moves, enrolled = {}, codes = Object.keys(enrolled)) {
  return (moves || []).filter((m) => codes.includes(m.code) && enrolled[m.code] === m.from)
    .slice(0, MAX_LINK_MOVES).map((m) => `${m.code}:${sessionNumber(m.session)}:${m.to}`).join(",");
}

/** Moves from a calendar link. `sections` is a Map of course code → section. */
export function sessionMovesFromParam(value, sections) {
  return String(value || "").split(",").slice(0, MAX_LINK_MOVES).flatMap((part) => {
    const [code, session, to, extra] = part.split(":");
    const from = sections.get(code);
    return extra === undefined && /^\d{1,3}$/.test(session || "") && isSection(from) && isSection(to) && from !== to
      ? [{ code, session, from, to }] : [];
  });
}

const toMin = (t) => {
  const m = String(t || "").match(/^(\d{1,2}):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/**
 * Clash flags the student still has to act on, each with the session it
 * clashes with and where the other section takes it.
 *
 * - Ignores flags for a course/section the student is not in (the admin's
 *   list has typos; the roster parser already filters most of them).
 * - Skips flags already moved or dismissed, and ones whose sessions are past.
 * - `target` is null when the other section has no such session: the card
 *   then only warns.
 */
export function clashSuggestions(classes, enrolled, flags, { moves = [], dismissed = [], todayISO = "" } = {}) {
  if (!flags?.length || !enrolled) return [];
  const moved = new Set(moves.map((m) => moveKey(m.code, m.session)));
  const skipped = new Set(dismissed);
  const seen = new Set();
  const out = [];
  for (const f of flags) {
    if (!f || !f.code || enrolled[f.code] !== f.section || !isSection(f.section)) continue;
    const key = moveKey(f.code, f.session);
    if (!sessionNumber(f.session) || seen.has(key) || moved.has(key) || skipped.has(key)) continue;
    seen.add(key);
    const num = sessionNumber(f.session);
    const isSession = (c, section) => c.code === f.code && c.section === section && sessionNumber(c.session) === num
      && (!c.type || c.type === "class");
    const flagged = classes.find((c) => isSession(c, f.section) && (!f.date || c.date === f.date))
      || classes.find((c) => isSession(c, f.section));
    if (!flagged) continue;
    const to = f.section === "A" ? "B" : "A";
    const target = classes.find((c) => isSession(c, to)) || null;
    const lastDate = [flagged.date, target?.date].filter(Boolean).sort().pop();
    if (todayISO && lastDate < todayISO) continue;
    const s = toMin(flagged.start), e = toMin(flagged.end);
    const clashesWith = classes.filter((c) => c !== flagged && c.date === flagged.date && c.code && c.code !== f.code
      && (!c.type || c.type === "class") && enrolled[c.code]
      && (c.section === "Single" || c.section === "All" || c.section === enrolled[c.code])
      && s !== null && e !== null && toMin(c.start) < e && toMin(c.end) > s);
    out.push({ key, code: f.code, session: num, from: f.section, to, flagged, target, clashesWith });
  }
  return out.sort((a, b) => (a.flagged.date + a.flagged.start).localeCompare(b.flagged.date + b.flagged.start));
}

/**
 * Accepted moves the sheet no longer lists this student for: the clash was fixed
 * after they moved, so they may want their own section back. Every move starts from
 * a listing, so a missing one was removed. `flags` must be the current, confirmed
 * list, never an empty stand-in for one that failed to load.
 */
export function unlistedMoves(classes, enrolled, flags, { moves = [], todayISO = "" } = {}) {
  if (!moves.length || !classes?.length || !enrolled || !Array.isArray(flags)) return [];
  const listed = new Set(flags.filter((f) => f?.code && f.section === enrolled[f.code]).map((f) => moveKey(f.code, f.session)));
  const out = [];
  for (const m of moves) {
    const key = moveKey(m.code, m.session);
    if (m.kept || listed.has(key) || enrolled[m.code] !== m.from) continue;
    const find = (section) => classes.find((c) => c.code === m.code && c.section === section
      && sessionNumber(c.session) === sessionNumber(m.session) && (!c.type || c.type === "class"));
    const own = find(m.from), target = find(m.to);
    // Without both there is nothing to choose between.
    if (!own || !target || (todayISO && [own.date, target.date].sort()[0] < todayISO)) continue;
    out.push({ key, code: m.code, session: sessionNumber(m.session), from: m.from, to: m.to, own, target });
  }
  return out.sort((a, b) => (a.own.date + a.own.start).localeCompare(b.own.date + b.own.start));
}

/** Stored value after accepting / undoing / keeping / dismissing. Pure. */
export function nextSessionMoves(stored, term, action) {
  const { moves, dismissed } = readSessionMoves(stored, term);
  const key = moveKey(action.code, action.session);
  let nextMoves = moves.filter((m) => moveKey(m.code, m.session) !== key);
  let nextDismissed = dismissed.filter((k) => k !== key);
  if (action.type === "move") nextMoves = [...nextMoves, { code: action.code, session: sessionNumber(action.session), from: action.from, to: action.to }];
  if (action.type === "keep") nextMoves = moves.map((m) => moveKey(m.code, m.session) === key ? { ...m, kept: true } : m);
  if (action.type === "dismiss") nextDismissed = [...nextDismissed, key];
  return { term, moves: nextMoves, dismissed: nextDismissed, at: Date.now() };
}

/** Of the cloud and device copies, the one saved last (cloud wins ties). */
export function newerSessionMoves(cloud, local) {
  if (!local) return cloud || null;
  if (!cloud) return local;
  return (Number(local.at) || 0) > (Number(cloud.at) || 0) ? local : cloud;
}
