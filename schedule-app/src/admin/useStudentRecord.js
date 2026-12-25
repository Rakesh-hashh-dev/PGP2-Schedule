import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

const MONTH = 30 * 86400000;

// What the database keeps about one student beyond their profile: devices, choices,
// admin actions and, once `history` is opened, their notifications of the last 30 days.
export function useStudentRecord(userId, { support, notifications }) {
  const [state, setState] = useState({});
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!userId || !support) return undefined;
    let live = true;
    supabase.rpc('admin_student_support', { p_user_id: userId }).then(({ data, error }) => { if (live) setState(current => ({ ...current, ...(error ? { supportError: error.message } : { support: data, supportError: '' }) })); });
    // What admins did from these pages. The function above leaves those out, and the list
    // the admin loads at the start is only the latest 200 of everything.
    const mine = `"${userId.replace(/["\\]/g, '')}"`;
    supabase.from('admin_audit_logs').select('id, action, admin_id, details, created_at').neq('action', 'admin_table_mutation')
      .or(`details->>target_user.eq.${mine},details->>user_id.eq.${mine}`).order('created_at', { ascending: false }).limit(50)
      .then(({ data }) => { if (live && data) setState(current => ({ ...current, logs: data })); });
    return () => { live = false; };
  }, [userId, support, round]);
  useEffect(() => {
    if (!userId || !notifications) return undefined;
    let live = true;
    const now = Date.now();
    supabase.rpc('admin_notification_diagnostics', { p_from: new Date(now - MONTH).toISOString(), p_to: new Date(now + 60_000).toISOString(), p_type: null, p_user: userId, p_before: null, p_before_id: null })
      .then(({ data, error }) => { if (live) setState(current => ({ ...current, ...(error ? { pushError: error.message } : { pushes: data?.rows || [], morePushes: !!data?.has_more, pushError: '' }) })); });
    return () => { live = false; };
  }, [userId, notifications, round]);
  return { ...state, reload: useCallback(() => setRound(value => value + 1), []) };
}
