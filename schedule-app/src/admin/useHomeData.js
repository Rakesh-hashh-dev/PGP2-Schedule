import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

// Signing in, background table writes and app updates are logged too, and are most of
// the log. Home shows what admins did.
const ROUTINE = '(admin_table_mutation,admin_sign_in,interaction:admin_sign_in,interaction:sw_activated,interaction:self_test,self_test)';
const EVERY = 5 * 60_000;

// Read again while Home is open. Job health goes stale in minutes, so an old copy
// would look like a stopped job. `refreshed` changes when the admin presses Refresh.
export function useHomeData(refreshed) {
  const [data, setData] = useState({ activity: null, cronHealth: null, cronAt: 0 });
  useEffect(() => {
    let active = true;
    const load = async () => {
      const [jobs, log] = await Promise.all([
        supabase.rpc('get_cron_health'),
        supabase.from('admin_audit_logs').select('*').not('action', 'in', ROUTINE).order('created_at', { ascending: false }).limit(5),
      ]);
      if (!active) return;
      setData(current => ({
        cronHealth: !jobs.error && Array.isArray(jobs.data) ? jobs.data : current.cronHealth, cronAt: jobs.error ? current.cronAt : Date.now(),
        activity: !log.error && Array.isArray(log.data) ? log.data : current.activity,
      }));
    };
    load();
    const timer = setInterval(load, EVERY);
    return () => { active = false; clearInterval(timer); };
  }, [refreshed]);
  return data;
}
