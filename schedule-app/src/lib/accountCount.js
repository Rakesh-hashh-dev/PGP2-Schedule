// The number of people with a sign-in account, for the admin banner.
import { supabase } from './supabase.js';

export async function loadAccountCount() {
  try {
    const { data, error } = await supabase.functions.invoke('account-count');
    return !error && Number.isInteger(data?.total) ? data : null;
  } catch { return null; }
}

// `accounts` is null when the count couldn't be loaded. Then the saved profiles are
// shown, and the card says so, because that number leaves people out.
export function userCountCard(accounts, profiles) {
  if (!accounts) return { value: profiles ?? '—', note: 'Saved profiles only. Couldn’t count accounts.' };
  const parts = [[accounts.pgp2, 'PGP2'], [accounts.pgp1, 'PGP1'], [accounts.other, 'other']];
  return { value: accounts.total, note: parts.filter(([count]) => count > 0).map(([count, name]) => `${count} ${name}`).join(' · ') || 'Sign-in accounts' };
}
