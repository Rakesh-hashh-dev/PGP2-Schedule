// Offline queue for attendance marks. Every mark is recorded here first and
// removed only once the cloud write is confirmed, so a dropped connection (or a
// failed write — supabase-js returns errors rather than throwing) never loses it.
//
// Shape in localStorage: { userId, ops: { [sessionKey]: "present" | "absent" | null } }
// One op per key (latest wins) makes replays idempotent: upsert/delete of the
// same final state is a no-op the second time. null = delete the cloud row.

export const QUEUE_KEY = "pgp2.attendance.queue";
export const QUEUE_EVENT = "pgp2:attendance-queue";

function read(storage) {
  try {
    const q = JSON.parse(storage.getItem(QUEUE_KEY));
    if (q && typeof q === "object" && q.ops && typeof q.ops === "object") return q;
  } catch { /* corrupt → treat as empty */ }
  return { userId: null, ops: {} };
}

function write(storage, q, notify = true) {
  try {
    if (Object.keys(q.ops).length === 0) storage.removeItem(QUEUE_KEY);
    else storage.setItem(QUEUE_KEY, JSON.stringify(q));
  } catch { /* quota / private mode */ }
  if (notify && typeof window !== "undefined") {
    try { window.dispatchEvent(new Event(QUEUE_EVENT)); } catch { /* ignore */ }
  }
}

const defaultStorage = () => (typeof localStorage !== "undefined" ? localStorage : null);

export function enqueueMark(userId, key, status, storage = defaultStorage()) {
  if (!storage || !userId) return;
  const q = read(storage);
  // A different account's leftovers must never be replayed under this user.
  const ops = q.userId && q.userId !== userId ? {} : q.ops;
  write(storage, { userId, ops: { ...ops, [key]: status ?? null } });
}

export function pendingMarks(userId, storage = defaultStorage()) {
  if (!storage) return {};
  const q = read(storage);
  return q.userId === userId ? q.ops : {};
}

export function pendingCount(userId, storage = defaultStorage()) {
  return Object.keys(pendingMarks(userId, storage)).length;
}

/** Queue size regardless of user (UI indicator; the queue only ever holds one user's ops). */
export function queuedCount(storage = defaultStorage()) {
  return storage ? Object.keys(read(storage).ops).length : 0;
}

/**
 * Replay queued ops through `send(userId, ops)` → resolves true if the cloud
 * accepted them. Ops that changed while the request was in flight are kept.
 */
const flushing = new Map();
export function flushQueue(userId, send, storage = defaultStorage()) {
  if (!storage || !userId) return Promise.resolve(false);
  if (flushing.has(userId)) return flushing.get(userId);
  const snapshot = pendingMarks(userId, storage);
  const keys = Object.keys(snapshot);
  if (!keys.length) return Promise.resolve(true);
  const request = (async () => {
    let ok;
    try { ok = await send(userId, snapshot); } catch { ok = false; }
    if (ok) {
      const q = read(storage);
      if (q.userId !== userId) return ok;
      const rest = {};
      for (const [k, v] of Object.entries(q.ops)) {
        if (!(k in snapshot) || snapshot[k] !== v) rest[k] = v; // changed since snapshot → keep
      }
      write(storage, { userId: q.userId, ops: rest });
      // Marks made while this request was in flight joined the in-flight
      // promise instead of starting their own flush — send them now.
      if (Object.keys(rest).length) setTimeout(() => flushQueue(userId, send, storage), 0);
    }
    return ok;
  })().finally(() => { flushing.delete(userId); });
  flushing.set(userId, request);
  return request;
}

/** Apply still-pending ops over a freshly pulled cloud map so a pull can't revert them. */
export function overlayPending(remote, pending) {
  const out = { ...remote };
  for (const [k, v] of Object.entries(pending || {})) {
    if (v === null) delete out[k]; else out[k] = v;
  }
  return out;
}
