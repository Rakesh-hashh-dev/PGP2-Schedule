import { configureNav } from './navigationControls.js';
// Declarative config for the desktop sidebar's navigation.
//
// Before this file, DesktopSidebar.jsx hand-wrote 17 near-identical 4-line
// blocks, each repeating the same `showSbTip`/`hideSbTip` pair and the same
// `setView(v); setCompareTarget(null); hideSbTip()` body. The config below is
// the single source of truth for what is in the desktop nav; <SbLink> renders
// it.
//
// Scope note: all three nav surfaces (desktop sidebar, mobile v1 overflow
// "Tools" list, mobile v2 More page) render from NAV_ITEMS. Mobile surfaces
// only drop the ids that already have a dedicated control on that surface
// (tab bar / switcher); every other entry, including ones added later, shows
// up automatically. See mobileV1ToolItems / mobileV2Groups below.
import {
  Clock, Sunrise, CalendarRange, ClipboardCheck, GraduationCap, NotebookPen,
  Megaphone, Users, LayoutGrid, UtensilsCrossed, ReceiptText, PawPrint,
  Sparkles, CalendarCheck2, BookOpen, Briefcase,
} from "lucide-react";

// Group order here IS the render order. `collapsible` marks the one group
// behind a disclosure; everything else is always visible.
export const NAV_GROUPS = [
  { id: "schedule", label: "Schedule" },
  { id: "track", label: "Track" },
  { id: "campus", label: "Campus" },
  // `mobileLabel`: section title on the mobile More page, where "More" inside
  // a page already called More would read oddly.
  { id: "more", label: "More", mobileLabel: "Tools", collapsible: true },
];

// Item fields:
//   id        stable key
//   group     one of NAV_GROUPS[].id
//   label     the visible row text
//   tip       hover tooltip; falls back to `label` when omitted
//   icon      component taking a numeric `size` prop
//   view      sets the app view — a NAVIGATING row
//   action    opens a dialog instead — an ACTION row
//             (`view` and `action` are mutually exclusive; asserted in tests)
//   gate      name of the feature flag that must be true for the row to exist
//   detail    one-line description shown under the label on mobile v2
//   badge     { key, label, until? } for the showBadge/markBadgeSeen pair.
//             `until` ("YYYY-MM-DD", inclusive) hides the badge after that
//             date, so a "New" tag expires on its own. Omit for permanent
//             tags such as "Beta". Use badgeLabel() to resolve.
//   count     name of the unread counter that renders as a .nav-badge
//   effect    extra side effect to run on select, resolved by the renderer
export const NAV_ITEMS = [
  { id: "today", group: "schedule", label: "Today", detail: "Your classes today", icon: Clock, view: "today" },
  { id: "tomorrow", group: "schedule", label: "Tomorrow", detail: "Plan the next day", icon: Sunrise, view: "tomorrow" },
  { id: "fullSchedule", group: "schedule", label: "Full timetable", detail: "Browse the complete term", icon: CalendarRange, view: "fullSchedule" },
  { id: "courseHub", group: "schedule", label: "Courses", detail: "Classes, work and materials by subject", icon: BookOpen, view: "courseHub" },
  { id: "planner", group: "schedule", label: "Planner", detail: "Schedule, workload and leave plans", icon: CalendarCheck2, view: "planner" },

  { id: "attendance", group: "track", label: "Attendance", detail: "Track what you have attended", icon: ClipboardCheck, view: "attendance", gate: "enableAttendance" },
  { id: "exams", group: "track", label: "Exams", detail: "Papers, rooms and seats", icon: GraduationCap, view: "exams", gate: "enableExams" },
  { id: "assignments", group: "track", label: "Assignments", detail: "Tasks and deadlines", icon: NotebookPen, view: "assignments" },
  { id: "placements", group: "track", label: "Placements", detail: "Applications, stages and deadlines", icon: Briefcase, view: "placements" },

  { id: "notifications", group: "campus", label: "Announcements", detail: "Updates and alerts", icon: Megaphone, view: "notifications", count: "unreadChangeCount" },
  {
    id: "friends", group: "campus", label: "Social", detail: "Friends, groups and free slots", icon: Users, view: "friends",
    gate: "enableFriends", badge: { key: "social", label: "Beta" },
    count: "unreadFriendCount", effect: "markGroupsSeen",
  },
  { id: "board", group: "campus", label: "Campus Board", detail: "Community posts", icon: LayoutGrid, view: "board" },
  { id: "messMenu", group: "campus", label: "Mess menu", detail: "Today's meals", icon: UtensilsCrossed, action: "openMessMenu" },

  { id: "split", group: "more", label: "Split", tip: "Split expenses", detail: "Settle group spending", icon: ReceiptText, view: "split" },
  { id: "pet", group: "more", label: "Companion", detail: "Care, progress and rewards", icon: PawPrint, view: "pet", gate: "companionEnabled" },
  { id: "wrapped", group: "more", label: "Term Wrapped", detail: "Your term in review", icon: Sparkles, view: "wrapped", gate: "wrappedActive" },
];

/** Items in `group`, minus any whose feature flag is off. */
export function itemsForGroup(groupId, flags = {}, controls = {}) {
  return configureNav(NAV_ITEMS.filter(i => i.group === groupId && (!i.gate || Boolean(flags[i.gate]))), controls);
}

/** Views reachable from the collapsible group — used to keep it open on a tool page. */
export const MORE_VIEWS = NAV_ITEMS.filter(i => i.group === "more" && i.view).map(i => i.view);

// Browser-tab / history title for a view, e.g. "Exams · TermFlow". Labels come
// from the sidebar so the two never drift; views outside it are named here.
const EXTRA_VIEW_LABELS = { week: "This week", glance: "Glance", leave: "Leave planner", admin: "Admin tools", bidflow: "BidFlow" };
export function viewTitle(view, detail) {
  const label = NAV_ITEMS.find(i => i.view === view)?.label || EXTRA_VIEW_LABELS[view];
  if (!label) return "TermFlow";
  return `${detail ? `${detail} · ` : ""}${label} · TermFlow`;
}

// ---- Badges ---------------------------------------------------------------

const pad = n => String(n).padStart(2, "0");
const localISO = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Visible badge text for `item`, or null. `isUnseen(key)` is the per-user seen check. */
export function badgeLabel(item, isUnseen = () => true, now = new Date()) {
  const b = item?.badge;
  if (!b) return null;
  if (b.until && localISO(now) > b.until) return null;
  return isUnseen(b.key) ? b.label : null;
}

// ---- Mobile surfaces ------------------------------------------------------

// Ids that already have a dedicated control on each mobile surface. Everything
// else in NAV_ITEMS is listed automatically.
export const MOBILE_V1_TAB_IDS = ["today", "tomorrow", "attendance", "exams", "notifications", "assignments", "friends"];
export const MOBILE_V2_PRIMARY_IDS = ["today", "tomorrow", "attendance", "exams"];

const allItems = (flags, controls) => NAV_GROUPS.flatMap(g => itemsForGroup(g.id, flags, controls));

/** Mobile v1 overflow "Tools" list: every nav item without a tab-strip button. */
export function mobileV1ToolItems(flags = {}, controls = {}) {
  return configureNav(allItems(flags, {}).filter(i => !MOBILE_V1_TAB_IDS.includes(i.id)), controls);
}

/** Mobile v2 More page sections: [{ id, label, items }], empty groups dropped. */
export function mobileV2Groups(flags = {}, controls = {}) {
  return NAV_GROUPS
    .map(g => ({
      id: g.id,
      label: g.mobileLabel || g.label,
      items: itemsForGroup(g.id, flags, controls).filter(i => !MOBILE_V2_PRIMARY_IDS.includes(i.id)),
    }))
    .filter(g => g.items.length > 0);
}
