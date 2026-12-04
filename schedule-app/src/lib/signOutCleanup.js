// Runs before the Clerk session ends: drops this device's push subscription
// (browser PushSubscription + its push_subscriptions row, matched by endpoint)
// so a signed-out device stops receiving the previous user's notifications.
// Best-effort and time-boxed — sign-out must never hang on it.

const CLEANUP_TIMEOUT_MS = 4000;

export async function cleanupPushForSignOut({ unsubscribe, timeoutMs = CLEANUP_TIMEOUT_MS } = {}) {
  try {
    const run = unsubscribe || (async () => (await import("./push.js")).unsubscribeFromPush());
    await Promise.race([
      Promise.resolve().then(run),
      new Promise((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
    return true;
  } catch {
    return false;
  }
}

/** Wrap a Clerk signOut so push cleanup always runs first. */
export function withPushCleanup(signOut, opts) {
  return async (...args) => {
    await cleanupPushForSignOut(opts);
    return signOut(...args);
  };
}
