import { useEffect, useState } from 'react';
import { fetchSchedule, getSnapshot } from '../lib/sheet.js';

const REFRESH_MS = 10 * 60_000;

// The admin cards show the feed's own change list and a log of each sync. The
// student app passes these in; here the site loads them itself. `schedule` is the newest
// timetable: a browser opening this site for the first time has nothing saved yet.
export function useTimetableFeed() {
  const [changes, setChanges] = useState([]);
  const [syncLogs, setSyncLogs] = useState([]);
  const [schedule, setSchedule] = useState(getSnapshot);
  useEffect(() => {
    let active = true;
    let last = 0;
    const load = async trigger => {
      last = Date.now();
      let meta;
      try {
        const data = await fetchSchedule();
        meta = data?._meta;
        if (active && data?.CHANGES) setChanges(data.CHANGES);
        if (active && data?.CLASSES?.length) setSchedule(data);
      } catch (error) {
        meta = { ts: Date.now(), status: 'error', source: 'Admin site', step: trigger, message: error.message || 'Unexpected error' };
      }
      if (active && meta) setSyncLogs(logs => [{ ...meta, trigger }, ...logs].slice(0, 200));
    };
    const refresh = () => { if (!document.hidden && Date.now() - last >= REFRESH_MS) load('Automatic refresh'); };
    load('Opened admin');
    const timer = setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    return () => { active = false; clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, []);
  return { changes, syncLogs, schedule };
}
