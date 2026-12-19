export const STUDENT_ALLOCATION_KEY = "pgp2.student-allocation";

export function readStudentAllocation(userId, termStart, storage = globalThis.localStorage) {
  if (!userId || !termStart) return null;
  try {
    const cached = JSON.parse(storage.getItem(STUDENT_ALLOCATION_KEY) || "null");
    return cached?.userId === userId && cached.termStart === termStart ? cached : null;
  } catch {
    return null;
  }
}

export function storeStudentAllocation(userId, termStart, data, storage = globalThis.localStorage) {
  if (data?.termStart !== termStart || !Number.isSafeInteger(data.sourceVersion)) return null;
  const current = readStudentAllocation(userId, termStart, storage);
  if (current && current.sourceVersion > data.sourceVersion) return current;
  // clashFlags: sessions the admin listed this student against (see lib/sessionMoves.js).
  const clashFlags = Array.isArray(data.clashFlags) ? data.clashFlags : [];
  const value = { userId, termStart, sourceVersion: data.sourceVersion, allocation: data.allocation ?? null, clashFlags };
  try {
    storage.setItem(STUDENT_ALLOCATION_KEY, JSON.stringify(value));
  } catch {
    // The fresh allocation remains usable even if offline storage is unavailable.
  }
  return value;
}
