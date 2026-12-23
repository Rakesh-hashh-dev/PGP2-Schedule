// Shared by dispatch and PC/mobile previews; the OS owns the final card layout.
import { scheduleAnnouncementFocus, scheduleNoticeLink, scheduleNotificationSession } from "./notificationRoutes.js";

type PushRow = {
  title: string; body?: string | null; type: string; url?: string | null;
  data?: Record<string, unknown> | null; id?: string; dedup_key?: string; created_at?: string;
};

export function pushImage(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const value = raw.trim();
  try {
    const parsed = new URL(value, "https://termflow.invalid");
    if (parsed.protocol !== "https:") return undefined;
    return value.startsWith("https://") || /^\/(?![\/\\])/.test(value) ? value : undefined;
  } catch { return undefined; }
}

export function buildPushPayload(row: PushRow) {
  const detail = row.data || {};
  const fallback = row.type === "admin_broadcast" ? "/?view=notifications" : "/";
  let url = row.url && row.url !== "/" ? row.url : fallback;
  let actions = [{ action: "open", title: "Open TermFlow", url }];
  const session = scheduleNotificationSession(row.type, detail, row.id, row.dedup_key);
  if (row.type === "class_reminder") {
    if (session) url = scheduleNoticeLink("fullSchedule", session);
    actions = [{ action: "open", title: "View class", url }, { action: "today", title: "Today's schedule", url: "/?view=today" }];
  } else if (row.type === "class_cancelled" || row.type === "schedule_change") {
    const focus = scheduleAnnouncementFocus(detail, row.id, row.dedup_key);
    url = session ? scheduleNoticeLink("fullSchedule", session) : scheduleNoticeLink("notifications", focus);
    const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
    const future = typeof detail.date === 'string' && detail.date > today;
    actions = [{ action: "open", title: session ? "View session" : "View changes", url }, future
      ? { action: "week", title: "This week", url: "/?view=week" }
      : { action: "today", title: "Today's schedule", url: "/?view=today" }];
  } else if (row.type === "daily_summary") {
    url = "/?view=today";
    actions = [{ action: "open", title: "Today's schedule", url }, { action: "week", title: "This week", url: "/?view=week" }];
  } else if (row.type === "attendance_check" && typeof detail.session_key === "string") {
    // Present/Absent open the app, which records the mark via the offline queue.
    const mark = (status: string) => `/?view=attendance&mark=${encodeURIComponent(detail.session_key as string)}&status=${status}`;
    url = "/?view=attendance";
    actions = [{ action: "present", title: "✅ Present", url: mark("present") }, { action: "absent", title: "❌ Absent", url: mark("absent") }];
  } else if (row.type === "weekly_digest") {
    url = "/?view=week";
    actions = [{ action: "open", title: "See the week", url }, { action: "planner", title: "Planner", url: "/?view=planner" }];
  } else if (row.type === "admin_broadcast") {
    actions = [{ action: "open", title: "Read update", url }, { action: "dismiss", title: "Dismiss", url: "" }];
  } else {
    const label: Record<string, string> = {
      friend_request: "View request", friend_accepted: "Open Friends", group_invite: "View group",
      group_poll: "View poll", meetup_reminder: "View meetup", free_nudge: "Open Friends",
      board_contact: "View post", board_comment: "View comment", board_reply: "View reply",
      festive_greeting: "See greeting", clash_reminder: "Review clash",
    };
    if (label[row.type]) actions = [{ action: "open", title: label[row.type], url }];
  }
  return {
    title: row.title, body: row.body || "", type: row.type, url,
    tag: row.dedup_key, icon: "/icon-notification.png",
    image: pushImage(detail.image), actions,
    timestamp: row.created_at ? Date.parse(row.created_at) : undefined,
  };
}
