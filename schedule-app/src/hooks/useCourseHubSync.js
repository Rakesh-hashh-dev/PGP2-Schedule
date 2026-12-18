import { useEffect, useRef, useState } from "react";
import { LAST_USER_KEY } from "../lib/appStorage.js";
import {
  COURSE_HUB_EVENT, COURSE_HUB_KEY, loadCourseHubItems, reconcileCourseHubItems,
  saveCourseHubItems, syncCourseHubItems,
} from "../lib/courseHubStore.js";

const empty = { count: 0, busy: false, error: false, verified: false };

export function useCourseHubSync(userId) {
  const [status, setStatus] = useState(empty);
  const run = useRef(null);
  useEffect(() => {
    if (!userId) return;
    let active = true;
    let running = false;
    let needsFollowup = false;
    let timer;
    const ownsCache = () => {
      try { return active && localStorage.getItem(LAST_USER_KEY) === userId; } catch { return false; }
    };
    const pendingCount = () => loadCourseHubItems().filter(item => item.pending).length;
    const schedule = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => void sync(), 300);
    };
    const sync = async () => {
      if (!ownsCache()) return;
      if (navigator.onLine === false) {
        setStatus({ ...empty, userId, count: pendingCount() });
        return;
      }
      if (running) { needsFollowup = true; return; }
      running = true;
      setStatus({ ...empty, userId, count: pendingCount(), busy: true });
      let synced = false;
      try {
        const result = await syncCourseHubItems(userId, loadCourseHubItems(), { canContinue: ownsCache });
        if (!ownsCache()) return;
        const saved = saveCourseHubItems(reconcileCourseHubItems(loadCourseHubItems(), result.items), { edited: false });
        synced = result.synced && saved;
      } catch { /* pending rows remain on the device */ }
      finally {
        running = false;
        if (ownsCache()) {
          setStatus({ userId, count: pendingCount(), busy: false, error: !synced, verified: synced });
          if (needsFollowup) { needsFollowup = false; schedule(); }
        }
      }
    };
    const edited = event => {
      if (!ownsCache() || event.detail?.edited === false) return;
      setStatus(current => ({ ...(current.userId === userId ? current : empty), userId, count: pendingCount() }));
      schedule();
    };
    const storage = event => { if (event.key === COURSE_HUB_KEY) edited(event); };
    const focus = () => { if (document.visibilityState === "visible") schedule(); };
    run.current = sync;
    schedule();
    window.addEventListener(COURSE_HUB_EVENT, edited);
    window.addEventListener("storage", storage);
    window.addEventListener("online", schedule);
    window.addEventListener("focus", focus);
    return () => {
      active = false;
      clearTimeout(timer);
      run.current = null;
      window.removeEventListener(COURSE_HUB_EVENT, edited);
      window.removeEventListener("storage", storage);
      window.removeEventListener("online", schedule);
      window.removeEventListener("focus", focus);
    };
  }, [userId]);
  return { ...(userId && status.userId === userId ? status : empty), retry: () => run.current?.() };
}
