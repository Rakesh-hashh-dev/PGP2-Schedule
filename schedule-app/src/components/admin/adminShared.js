// Constants and small helpers shared by the admin sections.
import { stripPrivateAdminConfig } from '../../lib/privateAdminConfig.js';
import {
  Users, Megaphone, Flag, Check, AlertTriangle, CalendarDays, Terminal, BellRing, Sparkles, GraduationCap, PartyPopper,
  Shield, Activity, Clock3, Zap, Info,
} from 'lucide-react';
import { CLASSES } from '../../data/schedule.js';
import { taughtSectionsByCode } from '../../lib/sections.js';
import { classIdent, makeOverrideKey } from '../../lib/overrides.js';

// Apps Script cold starts routinely take 5–10s; a shorter limit reports a
// healthy-but-sleeping feed as "Timeout".
export const FEED_CHECK_TIMEOUT_MS = 15000;

// Key an edit-modal change lands on. Editing a class in its own section targets
// that one SESSION (a course can meet twice a day); widening to "Both" sections
// is a deliberate day-wide edit and keeps the legacy whole-day key.
export function editOverrideKey(cls, section, ident = classIdent(cls)) {
  const own = !cls.section || cls.section === "Single" ? "All" : cls.section;
  if (section !== own || !cls.start) return makeOverrideKey(ident, section);
  return cls._ovrKey || makeOverrideKey(ident, section, cls.start);
}

// Render-stable "now" captured at module load — used for relative-time math in
// render (inactivity windows, cron staleness) without an impure Date.now() call.
export const LOAD_NOW = Date.now();

export const LEGACY_DATABASE_EXPLORER = false;

export const BANNER_ICON_CHOICES = [
  { emoji: "⚡", Icon: Zap, label: "Urgent" },
  { emoji: "📢", Icon: Megaphone, label: "Announcement" },
  { emoji: "🚨", Icon: AlertTriangle, label: "Alert" },
  { emoji: "🎉", Icon: PartyPopper, label: "Celebration" },
  { emoji: "🎓", Icon: GraduationCap, label: "Academic" },
  { emoji: "ℹ️", Icon: Info, label: "Information" },
  { emoji: "🗓️", Icon: CalendarDays, label: "Calendar" },
  { emoji: "🔔", Icon: BellRing, label: "Reminder" }
];

export const SOCIAL_ICON_CHOICES = {
  social: { Icon: Users, color: "#8B5CF6" },
  alert: { Icon: Zap, color: "#F59E0B" },
  announcement: { Icon: Megaphone, color: "#3B82F6" },
  sparkles: { Icon: Sparkles, color: "#EC4899" },
  success: { Icon: Check, color: "#10B981" }
};

export const LOAD_TODAY_START = new Date(LOAD_NOW).setHours(0, 0, 0, 0);

export const FLASH_SECTIONS = taughtSectionsByCode(CLASSES);

// Event-time clock. Module-level indirection so the react-hooks/purity linter
// (which flags a literal Date.now() reachable from render) stays happy — only
// ever call this from event handlers, never during render.
export const nowMs = () => Date.now();

// Next upcoming month/day (this year if not yet passed, else next) at 09:00 —
// used by the Time Machine's "Preview Independence/Republic Day" shortcuts,
// formatted for a <input type="datetime-local">.
export function nextOccurrence(month, day) {
  const now = new Date();
  let year = now.getFullYear();
  if (new Date(year, month - 1, day, 23, 59) < now) year += 1;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T09:00`;
}

// datetime-local value for `daysAhead` days from today at `hour`:00 local time.
export function presetDateTime(daysAhead, hour) {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  const pad = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(hour)}:00`;
}

// Canonical feature toggles the app actually reads (all default ON when the key
// is absent, i.e. `flags.x !== false`). Rendered as a curated list so the Feature
// Flags card always shows every real feature — and never internal data keys like
// classOverrides / configHistory / messMenuOverrides. maintenanceMode &
// dispatchEnabled are managed in the Danger Zone.
export const FEATURE_FLAGS = [
  { key: "enableFriends", label: "Friends & Social graph" },
  { key: "enableExams", label: "Exams" },
  { key: "enableAttendance", label: "Attendance" },
  { key: "enableStatus", label: "Status lines" },
  { key: "enableMeetups", label: "Meetups" },
  { key: "enableFreeNudge", label: "Free-time nudges" },
  { key: "enableAwayShare", label: "Away sharing" },
];

export const REGISTRO_FLAGS = [
  { key: "enableRegistroSync", label: "Registro attendance sync", hint: "Show Copy-Paste & 1-Click Bookmarklet sync in Attendance." },
  { key: "enableRegistroFeedbackAlerts", label: "Registro feedback alerts", hint: "Show grade-drop warnings & bell alerts for pending course feedback." },
];

export const FEATURE_FLAG_KEYS = new Set([...FEATURE_FLAGS.map(f => f.key), ...REGISTRO_FLAGS.map(f => f.key)]);

// flags.features.* kill switches (default ON when unset).
export const CORE_MODULES = [
  { key: "social", label: "Social feed & statuses", hint: "User statuses and the social feed." },
  { key: "chat", label: "Group chats", hint: "Group messaging." },
  { key: "splits", label: "Expense splitting", hint: "The group expense splitter." },
  { key: "polls", label: "Group polls", hint: "Poll creation in groups." },
  { key: "specialDayTheme", label: "Independence/Republic Day décor", hint: "Tricolor accents and greetings on 15 Aug and 26 Jan." },
  { key: "diwaliDecor", label: "Diwali décor", hint: "Diwali banner, lanterns, fireworks, bottom diya and festive companion outfit during the event window." },
  { key: "winterDecor", label: "Winter theme", hint: "Frosty colours, morning fog, evening flakes, chai cup, companion muffler, and Christmas, New Year and Sankranti touches during the winter dates." },
];

// System tab sections — ids match the `system-<id>` anchors the nav jumps to.
export const SYSTEM_SECTIONS = [
  { id: "overview", label: "Overview", Icon: Activity },
  { id: "releases", label: "Releases", Icon: Clock3 },
  { id: "features", label: "Features", Icon: Flag },
  { id: "access", label: "Access & safety", Icon: Shield },
  { id: "dev", label: "Dev tools", Icon: Terminal },
];

export const DATABASE_TABLES = [
  { id: "profiles", label: "Profiles", description: "Student profile and setup records" },
  { id: "groups", label: "Groups", description: "Student-created groups" },
  { id: "group_members", label: "Group members", description: "Membership links for groups" },
  { id: "meetups", label: "Meetups", description: "Shared meetup plans" },
  { id: "polls", label: "Polls", description: "Group and cohort polls" },
  { id: "split_groups", label: "Split groups", description: "Expense-splitting groups" },
  { id: "feedback", label: "Feedback", description: "Student feedback submissions" },
  { id: "share_codes", label: "Share codes", description: "Schedule sharing codes" },
];

export const USERS_PER_PAGE = 25;

export function userSection(user) {
  const entries = Object.entries(user?.courses || {}).filter(([code]) => !code.startsWith("_"));
  const hasA = entries.some(([code, value]) => value === "A" || code.endsWith("_A"));
  const hasB = entries.some(([code, value]) => value === "B" || code.endsWith("_B"));
  if (hasA && hasB) return "A/B";
  if (hasA) return "A";
  if (hasB) return "B";
  return "—";
}

export function userCourseCount(user) {
  return Object.keys(user?.courses || {}).filter(code => !code.startsWith("_")).length;
}

export function relativeUserActivity(value) {
  if (!value) return "Never active";
  const elapsed = Math.max(0, LOAD_NOW - new Date(value).getTime());
  const minutes = Math.floor(elapsed / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export const IST_DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function istDateKey(value) {
  const parts = IST_DATE_FORMATTER.formatToParts(new Date(value));
  const part = type => parts.find(item => item.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

// Strip the bookkeeping keys (rollback history + scheduled-deploy queue) out of
// a flags object. These must NEVER live inside a configHistory snapshot: if a
// snapshot embeds the history, and that snapshot is later restored + re-deployed,
// the history nests inside itself and the system_config row grows exponentially
// until an UPDATE exceeds the 8s statement_timeout ("canceling statement due to
// statement timeout"). Used both when snapshotting for history and when loading a
// past version back into the editor.
// `adminRoles` is stripped too, for a different reason: it moved out of this
// blob to public.admins because it was world-readable there. Old snapshots
// still carry a copy, and restoring one would republish the roster publicly and
// resurrect roles the database no longer honours. Any future key added to
// `flags` that is bookkeeping rather than config belongs in this list.
export function _stripHistoryKeys(flags) {
  if (!flags) return flags;
  const { configHistory: _h, scheduledConfigDeploys: _q, adminRoles: _r, ...rest } = flags;
  return stripPrivateAdminConfig(rest);
}

// History lives in admin_config_history; it is never a setting to publish.
export function _withoutHistory(flags) {
  if (!flags) return flags;
  const { configHistory: _h, ...rest } = flags;
  return rest;
}

// ── Pre-deploy config review ─────────────────────────────────────────────────
// Human-readable diff of the local flag edits vs the last-loaded cloud config,
// shown by the "Review changes" button next to Deploy Config to Cloud.

export const FLAG_LABELS = {
  enableFriends: "Social / Friends",
  enableExams: "Exams view",
  enableAttendance: "Attendance view",
  enableRegistroSync: "Registro attendance sync",
  enableRegistroFeedbackAlerts: "Registro feedback alerts",
  registroAttendanceUrl: "Registro attendance URL",
  registroFeedbackUrl: "Registro feedback URL",
  enableStatus: "Friend statuses",
  enableMeetups: "Meetup plans",
  maintenanceMode: "Maintenance mode",
  dispatchEnabled: "Push dispatch",
  wrappedReleaseDate: "TermFlow Wrapped release",
  greetingPets: "Greeting companions",
  heroBackdrop: "Hero backdrop strategy",
  classOverrides: "Class overrides",
  bannedUsers: "Banned users",
  scheduledAnnouncements: "Scheduled announcements",
  feedbackFlashes: "Feedback flashes",
  quickLinks: "Quick links",
  messMenuOverrides: "Mess menu overrides",
  adminRoles: "Admin roles",
  abTests: "A/B tests",
  whatsNew: "What's New",
  updatePrompt: "Update prompt",
};

export function describeVal(v) {
  if (v === undefined || v === null) return "not set";
  if (typeof v === "boolean") return v ? "ON" : "OFF";
  if (typeof v === "string") return v === "" ? "empty" : `“${v.length > 60 ? v.slice(0, 57) + "…" : v}”`;
  if (typeof v === "number") return String(v);
  if (Array.isArray(v)) return `${v.length} item${v.length === 1 ? "" : "s"}`;
  const n = Object.keys(v).length;
  return `${n} entr${n === 1 ? "y" : "ies"}`;
}

// Best-effort display name for an item inside an array flag
export function itemLabel(item) {
  if (item == null || typeof item !== "object") return String(item);
  return item.title || item.name || item.label
    || (typeof item.message === "string" ? `“${item.message.slice(0, 40)}${item.message.length > 40 ? "…" : ""}”` : null)
    || item.id || "(item)";
}

export function diffFlagKey(key, before, after) {
  const details = [];
  const bothArrays = Array.isArray(before) && Array.isArray(after);
  const bothObjects = !bothArrays && before && after
    && typeof before === "object" && typeof after === "object"
    && !Array.isArray(before) && !Array.isArray(after);

  if (bothArrays) {
    const keyOf = (it, i) => (it && typeof it === "object" && it.id != null) ? `id:${it.id}` : JSON.stringify(it) || `#${i}`;
    const beforeMap = new Map(before.map((it, i) => [keyOf(it, i), it]));
    const afterMap = new Map(after.map((it, i) => [keyOf(it, i), it]));
    for (const [k, it] of afterMap) {
      if (!beforeMap.has(k)) details.push(`+ added ${itemLabel(it)}`);
      else if (JSON.stringify(beforeMap.get(k)) !== JSON.stringify(it)) details.push(`~ edited ${itemLabel(it)}`);
    }
    for (const [k, it] of beforeMap) {
      if (!afterMap.has(k)) details.push(`− removed ${itemLabel(it)}`);
    }
  } else if (bothObjects) {
    const subKeys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
    for (const sk of subKeys) {
      const b = before[sk], a = after[sk];
      if (JSON.stringify(b) === JSON.stringify(a)) continue;
      if (b === undefined) details.push(`+ ${sk}: ${describeVal(a)}`);
      else if (a === undefined) details.push(`− ${sk} (was ${describeVal(b)})`);
      else details.push(`~ ${sk}: ${describeVal(b)} → ${describeVal(a)}`);
    }
  }

  return {
    key,
    label: FLAG_LABELS[key] || key,
    summary: `${describeVal(before)} → ${describeVal(after)}`,
    details: details.slice(0, 12),
    extra: details.length > 12 ? details.length - 12 : 0,
  };
}

export function _summarizeConfigChanges(orig, cur) {
  if (!orig) return [];
  const keys = [...new Set([...Object.keys(cur || {}), ...Object.keys(orig)])]
    .filter(k => k !== "configHistory");
  const out = [];
  for (const k of keys) {
    if (JSON.stringify(cur?.[k]) === JSON.stringify(orig[k])) continue;
    out.push(diffFlagKey(k, orig[k], cur?.[k]));
  }
  return out.sort((a, b) => a.label.localeCompare(b.label));
}
