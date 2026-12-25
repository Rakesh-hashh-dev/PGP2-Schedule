// Admin edits to a student's profile row.
//
// Row security only lets students write their own row, so saving goes through
// the admin_save_student_courses RPC. `courses` is one JSON blob holding much
// more than courses (status, Registro data, preferences), so each edit starts
// from a fresh read and the RPC refuses it if the row changed in between.
//
// A student's device also caches this data and would write it back, so edits
// that remove or replace something leave a marker under ADMIN_RESET_KEY. See
// syncProfileFromCloud in profile.js for the other half.
import { moveToSection } from "./sections.js";
import { TERM as LIVE_TERM } from "../data/schedule.js";
import { ARCHIVED_TERMS } from "../data/archive/index.js";

const PRIOR_TERM = ARCHIVED_TERMS[ARCHIVED_TERMS.length - 1];

// { setup, registro, status, sections }: the time of the latest admin edit of
// each kind. Devices only compare these for equality, so clocks don't matter.
export const ADMIN_RESET_KEY = "_adminReset";

const ATTEMPTS = 3;

export class ProfileWriteRefused extends Error {
  constructor() {
    super("The database did not save this change. Your account may not be allowed to edit student profiles.");
    this.name = "ProfileWriteRefused";
  }
}

// `edit` gets the current courses object and returns the next one; returning
// the same object means "nothing to change" and skips the write. It can run
// more than once if the student saves while we do.
export async function updateStudentCourses(client, userId, edit) {
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const { data: row, error: readError } = await client.from("profiles").select("courses").eq("user_id", userId).maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!row) throw new Error("This student's profile was not found.");

    const next = edit(row.courses);
    if (next === row.courses) return { courses: next, changed: false };

    const { error } = await client.rpc("admin_save_student_courses", { p_user: userId, p_expected: row.courses, p_courses: next });
    if (!error) return { courses: next, changed: true };
    if (error.code === "42501") throw new ProfileWriteRefused();
    if (error.code === "P0002") throw new Error("This student's profile was not found.");
    if (error.code !== "PT409") throw new Error(error.message);
  }
  throw new Error("This student's profile kept changing while saving. Please try again.");
}

function markReset(courses, kinds) {
  const at = new Date().toISOString();
  return {
    ...courses,
    [ADMIN_RESET_KEY]: { ...courses?.[ADMIN_RESET_KEY], ...Object.fromEntries(kinds.map(kind => [kind, at])) },
  };
}

const MARKED_KEYS = { _registro: "registro", _status: "status" };

export function withoutCourseKey(key) {
  return courses => {
    const next = { ...(courses || {}) };
    delete next[key];
    return MARKED_KEYS[key] ? markReset(next, [MARKED_KEYS[key]]) : next;
  };
}

// Reset Setup. Never write null: an empty row looks like "not uploaded yet" to
// the student's app, which would put the old setup straight back.
// Past terms are kept: students cannot enter those again. If the setup being
// reset is still last term's, it is archived the way pushProfile would have.
export function resetSetup(courses) {
  const kept = {};
  if (courses?.[ADMIN_RESET_KEY]) kept[ADMIN_RESET_KEY] = courses[ADMIN_RESET_KEY];
  const archived = { ...courses?._archivedCourses };
  if (courses?._enrolledTerm !== LIVE_TERM.number && PRIOR_TERM && PRIOR_TERM.number !== LIVE_TERM.number && !archived[PRIOR_TERM.number]) {
    const prior = Object.fromEntries(Object.entries(courses || {}).filter(([k]) => !k.startsWith("_")));
    if (Object.keys(prior).length) archived[PRIOR_TERM.number] = prior;
  }
  if (Object.keys(archived).length) kept._archivedCourses = archived;
  return markReset(kept, ["setup", "registro", "status"]);
}

// Bulk section move. The moved courses are also recorded as deliberate picks
// (_manualSections), or the roster sync would move the student straight back.
export function moveStudentSection(target, taught) {
  return courses => {
    const moved = moveToSection(courses, target, taught);
    if (moved === courses) return courses;
    const codes = Object.keys(moved).filter(code => moved[code] !== courses[code]);
    return markReset({ ...moved, _manualSections: [...new Set([...(courses._manualSections || []), ...codes])] }, ["sections"]);
  };
}

// Sets single course sections for one student: { SA: "B" }. Like the bulk move, the
// picks are recorded as deliberate so the roster doesn't put them straight back.
// Only courses they already have, and only sections that course teaches. A pick that
// matches the `roster` isn't an exception, so that course follows the roster again.
export function setStudentSections(picks, taught, roster = null) {
  return courses => {
    const next = { ...(courses || {}) };
    const codes = Object.keys(picks).filter(code => !code.startsWith("_") && next[code] !== undefined && next[code] !== picks[code] && taught[code]?.includes(picks[code]));
    if (!codes.length) return courses;
    for (const code of codes) next[code] = picks[code];
    const manual = new Set((next._manualSections || []).filter(code => !codes.includes(code)));
    for (const code of codes) if (!roster?.[code] || roster[code] !== picks[code]) manual.add(code);
    return markReset({ ...next, _manualSections: [...manual] }, ["sections"]);
  };
}
