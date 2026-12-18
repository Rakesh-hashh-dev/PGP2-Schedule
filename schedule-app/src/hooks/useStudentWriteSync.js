import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushPendingMarks } from "../lib/attendance.js";
import { pendingCount, QUEUE_EVENT } from "../lib/attendanceQueue.js";
import { flushQueue, queuedCount, SPLIT_QUEUE_EVENT } from "../lib/expenses.js";

const attendance = { event: QUEUE_EVENT, count: pendingCount, retry: flushPendingMarks };
const split = { event: SPLIT_QUEUE_EVENT, count: (userId, groupId) => queuedCount(groupId, userId), retry: flushQueue };
const initial = { busy: false, error: false };

function useWriteSync(queue, userId, groupId) {
  const [status, setStatus] = useState(initial);
  const scope = useRef(null);
  const count = useCallback(() => userId ? queue.count(userId, groupId) : 0, [queue, userId, groupId]);
  const subscribe = useCallback(callback => {
    window.addEventListener(queue.event, callback);
    window.addEventListener("storage", callback);
    return () => { window.removeEventListener(queue.event, callback); window.removeEventListener("storage", callback); };
  }, [queue]);
  const pending = useSyncExternalStore(subscribe, count, () => 0);
  const retry = useCallback(async () => {
    const current = scope.current;
    if (!current || current.busy || !count() || navigator.onLine === false) return;
    current.busy = true;
    setStatus({ userId, groupId, busy: true, error: false });
    try { await queue.retry(userId); }
    catch { /* anything unsent stays queued */ }
    finally {
      current.busy = false;
      if (scope.current === current) setStatus({ userId, groupId, busy: false, error: count() > 0 });
    }
  }, [queue, userId, groupId, count]);
  useEffect(() => {
    scope.current = { busy: false };
    return () => { scope.current = null; };
  }, [userId, groupId]);
  const current = userId === status.userId && groupId === status.groupId ? status : initial;
  return { count: pending, busy: current.busy, error: pending > 0 && current.error, retry };
}

export function useAttendanceWriteSync(userId) {
  const state = useWriteSync(attendance, userId);
  const retry = state.retry;
  useEffect(() => {
    void retry();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [retry]);
  return state;
}

export function useSplitWriteSync(userId, groupId) {
  const state = useWriteSync(split, userId, groupId);
  const retry = state.retry;
  useEffect(() => {
    if (groupId) return;
    void retry();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [groupId, retry]);
  return state;
}
