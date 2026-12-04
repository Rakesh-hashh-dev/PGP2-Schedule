import { useEffect, useState } from "react";
import { queuedCount, QUEUE_EVENT } from "../lib/attendanceQueue.js";

/** Number of attendance marks waiting to sync to the cloud. */
export function usePendingAttendance() {
  const [count, setCount] = useState(() => queuedCount());
  useEffect(() => {
    const update = () => setCount(queuedCount());
    window.addEventListener(QUEUE_EVENT, update);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    update();
    return () => {
      window.removeEventListener(QUEUE_EVENT, update);
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return count;
}
