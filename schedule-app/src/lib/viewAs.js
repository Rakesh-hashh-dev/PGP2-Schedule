// "View as student": the admin site opens this app at #viewAs=<student id>, in its own
// tab. That tab shows the student's profile and saves nothing: browser storage starts
// empty and stays in memory, and requests that would change the database are refused.
// Must be the first import in main.jsx, before anything reads storage or the network.
const KEY = 'tf.view-as';
const ID = /^[\w-]{1,80}$/;

// Things that belong to the browser, not to the person using it.
const SHARED = [/^__clerk/, /^clerk/, /^pgp2-feed-cache$/, /^pgp2-mess-feed-cache/, /^pgp2\.cache-bust-seen-epoch$/];
const READ_ONLY = [/^pgp2\.theme$/, /^pgp2\.mobile-ui-version$/, /^pgp2\.last-cohort$/, /^pgp2\.migration-v1$/, /^pgp2\.app-controls-v\d$/, /^pgp2\.seen-whatsnew$/, /^pgp2\.install-prompt-dismissed-at$/];
const READ_CALLS = /^(get_\w+|feedback_(thread|history|last_reply)|admin_role)$/;
const matches = (list, key) => list.some(rule => rule.test(key));

export function viewAsFromHash(hash) {
  const id = new URLSearchParams(String(hash || '').replace(/^#/, '')).get('viewAs');
  return id && ID.test(id) ? id : null;
}

// Other sites (sign-in, weather, the timetable feed) aren't the student's data.
export function readsOnly(url, method, databaseUrl) {
  const target = new URL(url, 'http://localhost');
  if (!databaseUrl || target.origin !== new URL(databaseUrl).origin) return true;
  if (['GET', 'HEAD', 'OPTIONS'].includes(String(method || 'GET').toUpperCase())) return true;
  const call = target.pathname.match(/^\/rest\/v1\/rpc\/([^/]+)$/);
  return !!call && READ_CALLS.test(call[1]);
}

export function guardFetch(send, databaseUrl, onRefused) {
  return (input, init) => {
    const url = typeof input === 'string' || input instanceof URL ? String(input) : input.url;
    const method = init?.method || (typeof input === 'object' && input?.method) || 'GET';
    if (readsOnly(url, method, databaseUrl)) return send(input, init);
    onRefused?.();
    return Promise.resolve(new Response(JSON.stringify({ code: 'VIEW_ONLY', message: "You're viewing as a student, so nothing is saved." }), {
      status: 403, headers: { 'Content-Type': 'application/json' },
    }));
  };
}

// Puts a memory copy in front of `local`. `proto` is Storage.prototype.
export function guardStorage(local, proto) {
  const memory = new Map();
  const real = { get: proto.getItem, set: proto.setItem, remove: proto.removeItem, clear: proto.clear };
  proto.getItem = function getItem(key) {
    if (this !== local || matches(SHARED, key)) return real.get.call(this, key);
    if (memory.has(String(key))) return memory.get(String(key));
    return matches(READ_ONLY, key) ? real.get.call(this, key) : null;
  };
  proto.setItem = function setItem(key, value) {
    if (this !== local || matches(SHARED, key)) return real.set.call(this, key, value);
    memory.set(String(key), String(value));
  };
  proto.removeItem = function removeItem(key) {
    if (this !== local || matches(SHARED, key)) return real.remove.call(this, key);
    memory.set(String(key), null);
  };
  proto.clear = function clear() {
    if (this !== local) return real.clear.call(this);
    memory.clear();
  };
}

export const VIEW_AS_REFUSED = 'tf:view-as-refused';

function start() {
  if (typeof window === 'undefined') return null;
  try {
    const asked = viewAsFromHash(window.location.hash);
    if (asked) {
      sessionStorage.setItem(KEY, asked);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    const id = sessionStorage.getItem(KEY);
    if (!id || !ID.test(id)) return null;
    guardStorage(window.localStorage, window.Storage.prototype);
    // Background saves are refused quietly; only something the person just did gets a note.
    window.fetch = guardFetch(window.fetch.bind(window), import.meta.env.VITE_SUPABASE_URL, () => {
      if (navigator.userActivation?.isActive) window.dispatchEvent(new Event(VIEW_AS_REFUSED));
    });
    return id;
  } catch { return null; } // storage is blocked, so the tab can't be kept apart: open normally
}

export const viewAsId = start();

export function stopViewingAs() {
  try { sessionStorage.removeItem(KEY); } catch { /* nothing kept */ }
}
