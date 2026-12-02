/**
 * Helpers for filtering due scheduled broadcasts and resolving target users.
 */

export function splitDueScheduledBroadcasts(list, nowMs = Date.now()) {
  const items = Array.isArray(list) ? list : [];
  const due = [];
  const remaining = [];
  for (const item of items) {
    const sendMs = item?.sendAt ? new Date(item.sendAt).getTime() : NaN;
    if (!Number.isNaN(sendMs) && sendMs <= nowMs) {
      due.push(item);
    } else {
      remaining.push(item);
    }
  }
  return { due, remaining };
}

export function matchBroadcastRecipients(users, broadcast) {
  const list = Array.isArray(users) ? users : [];
  if (!broadcast || (!broadcast.target && !broadcast.section && !Array.isArray(broadcast.recipientIds))) {
    return list;
  }

  if (Array.isArray(broadcast.recipientIds) && broadcast.recipientIds.length > 0) {
    const allowed = new Set(broadcast.recipientIds);
    return list.filter((u) => allowed.has(u.user_id));
  }

  const target = broadcast.target || "all";
  if (target === "all") return list;

  const section =
    broadcast.section ||
    (target === "section_A" ? "A" : target === "section_B" ? "B" : null);
  if (section) {
    return list.filter(
      (u) =>
        u.section === section ||
        u.courses?._section === section ||
        Object.entries(u.courses || {}).some(
          ([code, val]) => !code.startsWith("_") && (val === section || code.endsWith(`_${section}`))
        )
    );
  }

  if (target.startsWith("subject_")) {
    const code = target.slice("subject_".length);
    return list.filter((u) =>
      Object.keys(u.courses || {}).some((c) => c === code || c.startsWith(`${code}_`))
    );
  }

  return list;
}
