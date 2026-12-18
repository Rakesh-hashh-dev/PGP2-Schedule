import { useEffect, useState } from "react";
import { COURSE_HUB_EVENT, COURSE_HUB_KEY, loadCourseHubItems } from "./courseHubStore.js";

export function useTodayCourseNotes(enabled = true) {
  const [items, setItems] = useState(() => enabled ? loadCourseHubItems() : []);
  useEffect(() => {
    if (!enabled) return;
    const refresh = () => setItems(loadCourseHubItems());
    const storage = event => { if (event.key === COURSE_HUB_KEY || event.key === null) refresh(); };
    refresh();
    window.addEventListener("storage", storage);
    window.addEventListener(COURSE_HUB_EVENT, refresh);
    return () => {
      window.removeEventListener("storage", storage);
      window.removeEventListener(COURSE_HUB_EVENT, refresh);
    };
  }, [enabled]);
  return enabled ? items : [];
}
