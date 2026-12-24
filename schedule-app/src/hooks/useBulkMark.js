import { useEffect, useState } from "react";
import { sessionKey } from "../lib/attendance.js";

/** "Mark all present" with a short undo. Undo only clears marks that are still
    "present", so a class corrected by hand in the meantime keeps its mark. */
export function useBulkMark(markAll, attendance) {
  const [last, setLast] = useState(null);

  useEffect(() => {
    if (!last) return undefined;
    const timer = setTimeout(() => setLast(null), 8000);
    return () => clearTimeout(timer);
  }, [last]);

  return {
    last,
    markPresent(sessions) {
      const open = sessions.filter((s) => !attendance[sessionKey(s)]);
      if (!open.length) return;
      markAll(open, "present");
      setLast(open);
    },
    undo() {
      const undoable = (last || []).filter((s) => attendance[sessionKey(s)] === "present");
      if (undoable.length) markAll(undoable, null);
      setLast(null);
    },
  };
}
