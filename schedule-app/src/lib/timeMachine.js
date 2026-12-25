// Time Machine: the admin site opens this app at #asOf=2026-12-28T09:00, in its own tab.
// For an admin, that tab shows the app as if it were that moment. Nobody else is affected.
const KEY = 'tf.as-of';
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const real = text => TIME.test(text || '') && Number.isFinite(new Date(text).getTime());

export function asOfFromHash(hash) {
  const text = new URLSearchParams(String(hash || '').replace(/^#/, '')).get('asOf');
  return real(text) ? text : null;
}

// Kept for this tab only, so a refresh stays at the same moment.
function start() {
  if (typeof window === 'undefined') return null;
  try {
    const asked = asOfFromHash(window.location.hash);
    if (asked) {
      sessionStorage.setItem(KEY, asked);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    const kept = sessionStorage.getItem(KEY);
    return real(kept) ? kept : null;
  } catch { return null; }
}
export const startAsOf = start();
export function forgetAsOf() {
  try { sessionStorage.removeItem(KEY); } catch { /* nothing kept */ }
}
