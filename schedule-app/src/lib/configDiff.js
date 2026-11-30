/**
 * Config Diff Helper
 * Computes structured before/after diffs between two configuration objects.
 */
export function diffFlags(live = {}, staged = {}) {
  const allKeys = new Set([...Object.keys(live || {}), ...Object.keys(staged || {})]);
  const added = [];
  const removed = [];
  const changed = [];

  for (const k of allKeys) {
    const lv = live?.[k];
    const sv = staged?.[k];

    if (!(k in (live || {}))) {
      added.push({ key: k, next: sv });
    } else if (!(k in (staged || {}))) {
      removed.push({ key: k, prev: lv });
    } else if (JSON.stringify(lv) !== JSON.stringify(sv)) {
      changed.push({ key: k, prev: lv, next: sv });
    }
  }

  return {
    added,
    removed,
    changed,
    total: added.length + removed.length + changed.length,
  };
}
