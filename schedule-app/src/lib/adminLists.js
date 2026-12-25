// Small rules for lists an admin edits before publishing.

const same = (a, b) => a === b || (a?.id != null && a.id === b?.id);

// Undo for a removal: puts back only what was removed, beside its old neighbour,
// so anything added or edited since then stays.
export function putBack(current, before, removed) {
  const next = [...(current || [])];
  for (const item of before.filter(entry => removed.includes(entry))) {
    if (next.some(entry => same(entry, item))) continue;
    const neighbour = before.slice(0, before.indexOf(item)).reverse().find(entry => next.some(other => same(other, entry)));
    next.splice(neighbour ? next.findIndex(entry => same(entry, neighbour)) + 1 : 0, 0, item);
  }
  return next;
}

export const PUSH_QUEUES = ['scheduledPushes', 'scheduledBroadcasts'];

// The server takes a planned push off its queue when it sends it. This brings a page
// that has been open for a while up to date and keeps the unpublished edits.
// `mine` is the edited list, `loaded` the list it started from, `server` the list now.
export function syncQueue(mine, loaded, server) {
  const has = (list, item) => (list || []).some(entry => same(entry, item));
  return [
    ...(mine || []).filter(item => !has(loaded, item) || has(server, item)),
    ...(server || []).filter(item => !has(loaded, item) && !has(mine, item)),
  ];
}
