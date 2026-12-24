// Admin edits to a student's profile row.
//
// Two traps this guards against:
// - Row security refuses an update as "0 rows changed", not as an error, so a
//   bare `await update()` reports success when nothing was saved. Asking for the
//   changed row back is the only way to know.
// - `courses` is one JSON blob holding much more than courses (status, Registro
//   data, preferences). Writing back the copy loaded with the page would undo
//   anything the student saved since, so the edit starts from a fresh read.

export class ProfileWriteRefused extends Error {
  constructor() {
    super("The database did not save this change. Your account may not be allowed to edit student profiles.");
    this.name = "ProfileWriteRefused";
  }
}

// `edit` gets the current courses object and returns the next one; returning
// the same object means "nothing to change" and skips the write.
export async function updateStudentCourses(client, userId, edit, extra = {}) {
  const { data: row, error: readError } = await client.from("profiles").select("courses").eq("user_id", userId).maybeSingle();
  if (readError) throw new Error(readError.message);
  if (!row) throw new Error("This student's profile was not found.");

  const next = edit(row.courses);
  if (next === row.courses) return { courses: next, changed: false };

  const { data, error } = await client.from("profiles").update({ courses: next, ...extra }).eq("user_id", userId).select("user_id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new ProfileWriteRefused();
  return { courses: next, changed: true };
}

export function withoutCourseKey(key) {
  return courses => {
    const next = { ...(courses || {}) };
    delete next[key];
    return next;
  };
}
