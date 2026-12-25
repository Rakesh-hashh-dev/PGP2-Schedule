import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';

const REFRESH_MS = 15 * 60_000;

// The courses and sections the timetable sheet lists for each student, and the part
// of the directory that was open last.
export function useRoster(termStart) {
  const [state, setState] = useState({ loading: true });
  const [view, setView] = useState('');
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_roster_check', { p_term_start: termStart });
    // PGRST202: the database function isn't installed yet. 42501: this role can't read it.
    setState(error ? { error: { PGRST202: 'missing', 42501: 'role' }[error.code] || error.message }
      : { updatedAt: Number(data?.updated_at) || null, listed: Number(data?.listed) || 0, students: data?.students || [] });
  }, [termStart]);
  useEffect(() => {
    const refresh = () => { if (!document.hidden) load(); };
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);
  const byId = useMemo(() => new Map((state.students || []).map(row => [row.user_id, row.courses])), [state.students]);
  return { ...state, byId, reload: load, view, setView };
}
