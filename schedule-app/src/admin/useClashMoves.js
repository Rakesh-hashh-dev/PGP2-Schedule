import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

const REFRESH_MS = 10 * 60_000;

// When the section roster arrived, and which students the sheet asks to move.
// Roles that can't read students get the date and the count only.
export function useClashMoves(termStart) {
  const [state, setState] = useState({ loading: true });
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_clash_moves', { p_term_start: termStart });
    // PGRST202: the database function isn't installed yet.
    setState(error ? { error: error.code === 'PGRST202' ? 'missing' : error.message }
      : { updatedAt: Number(data?.updated_at) || null, listed: Number(data?.listed) || 0, students: data?.students || null });
  }, [termStart]);
  useEffect(() => {
    const refresh = () => { if (!document.hidden) load(); };
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);
  return { ...state, reload: load };
}
