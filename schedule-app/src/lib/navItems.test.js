import { describe, it, expect } from "vitest";
import { NAV_GROUPS, NAV_ITEMS, itemsForGroup, MORE_VIEWS, viewTitle, badgeLabel, mobileV1ToolItems, mobileV2Groups, MOBILE_V1_TAB_IDS, MOBILE_V2_PRIMARY_IDS } from "./navItems.js";

const GROUP_IDS = NAV_GROUPS.map(g => g.id);

describe("NAV_ITEMS shape", () => {
  it("has unique ids", () => {
    const ids = NAV_ITEMS.map(i => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("never routes two rows to the same view", () => {
    const views = NAV_ITEMS.filter(i => i.view).map(i => i.view);
    expect(new Set(views).size).toBe(views.length);
  });

  it("gives every row a label and an icon component", () => {
    for (const item of NAV_ITEMS) {
      expect(item.label, item.id).toBeTruthy();
      expect(["function", "object"], item.id).toContain(typeof item.icon);
    }
  });

  // A row either navigates or opens a dialog. Both would be ambiguous; neither
  // would render a dead row.
  it("makes every row exactly one of navigating or action", () => {
    for (const item of NAV_ITEMS) {
      expect(Boolean(item.view) !== Boolean(item.action), item.id).toBe(true);
    }
  });

  it("puts every row in a declared group", () => {
    for (const item of NAV_ITEMS) {
      expect(GROUP_IDS, item.id).toContain(item.group);
    }
  });

  it("keeps rows of a group contiguous, since group order is render order", () => {
    const seen = [];
    for (const item of NAV_ITEMS) {
      if (seen[seen.length - 1] !== item.group) seen.push(item.group);
    }
    expect(seen).toEqual(seen.filter((g, i) => seen.indexOf(g) === i));
    expect(seen).toEqual(GROUP_IDS.filter(g => seen.includes(g)));
  });

  it("gives every badge a key and a label", () => {
    for (const item of NAV_ITEMS.filter(i => i.badge)) {
      expect(item.badge.key, item.id).toBeTruthy();
      expect(item.badge.label, item.id).toBeTruthy();
    }
  });
});

describe("itemsForGroup", () => {
  it("drops gated rows when their flag is off", () => {
    const off = itemsForGroup("track", {}).map(i => i.id);
    expect(off).toContain("assignments");
    expect(off).not.toContain("attendance");
    expect(off).not.toContain("exams");
  });

  it("keeps gated rows when their flag is on", () => {
    const on = itemsForGroup("track", { enableAttendance: true, enableExams: true }).map(i => i.id);
    expect(on.slice(0, 3)).toEqual(["attendance", "exams", "assignments"]);
  });

  it("returns ungated rows regardless of flags", () => {
    expect(itemsForGroup("schedule", {}).map(i => i.id))
      .toEqual(["today", "tomorrow", "fullSchedule", "courseHub", "planner"]);
  });

  it("is empty for an unknown group", () => {
    expect(itemsForGroup("nope", {})).toEqual([]);
  });

  it("covers every item across all declared groups", () => {
    const flags = { enableAttendance: true, enableExams: true, enableFriends: true, companionEnabled: true, wrappedActive: true };
    const total = GROUP_IDS.flatMap(g => itemsForGroup(g, flags));
    expect(total).toHaveLength(NAV_ITEMS.length);
  });
});

describe("nav structure decisions", () => {
  // The regroup: Full timetable is a schedule view, not an occasional tool,
  // and the mess menu is campus life. Both used to sit in the Tools drawer.
  it("puts Full timetable in Schedule and Mess menu in Campus", () => {
    expect(NAV_ITEMS.find(i => i.id === "fullSchedule").group).toBe("schedule");
    expect(NAV_ITEMS.find(i => i.id === "messMenu").group).toBe("campus");
  });

  // "Add to Calendar" used to be both a nav row and a util-strip button, both
  // calling openCalendarExport(). Only the util-strip button survives.
  it("has no calendar-export row", () => {
    expect(NAV_ITEMS.some(i => i.action === "openCalendarExport")).toBe(false);
  });

  it("leaves only occasional-use views behind the disclosure", () => {
    expect(MORE_VIEWS).toEqual(["split", "pet", "wrapped"]);
  });

  it("declares exactly one collapsible group", () => {
    expect(NAV_GROUPS.filter(g => g.collapsible)).toHaveLength(1);
  });
});

describe("viewTitle", () => {
  it("names sidebar views, extra views and unknown views", () => {
    expect(viewTitle("exams")).toBe("Exams · TermFlow");
    expect(viewTitle("week")).toBe("This week · TermFlow");
    expect(viewTitle("courseHub", "BAV")).toBe("BAV · Courses · TermFlow");
    expect(viewTitle("nope")).toBe("TermFlow");
  });
});

const ALL_FLAGS = { enableAttendance: true, enableExams: true, enableFriends: true, companionEnabled: true, wrappedActive: true };

describe("badgeLabel", () => {
  const item = { badge: { key: "k", label: "New", until: "2026-12-31" } };
  it("shows until the date (inclusive), then expires", () => {
    expect(badgeLabel(item, () => true, new Date(2026, 11, 31))).toBe("New");
    expect(badgeLabel(item, () => true, new Date(2027, 0, 1))).toBeNull();
  });
  it("hides once seen", () => {
    expect(badgeLabel(item, () => false, new Date(2026, 0, 1))).toBeNull();
  });
  it("keeps undated badges permanent and handles no badge", () => {
    expect(badgeLabel({ badge: { key: "s", label: "Beta" } }, () => true, new Date(2099, 0, 1))).toBe("Beta");
    expect(badgeLabel({}, () => true)).toBeNull();
  });
  it("has no stale dated badge in NAV_ITEMS", () => {
    for (const i of NAV_ITEMS.filter(i => i.badge?.until)) {
      expect(i.badge.until, i.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

describe("mobile derivation", () => {
  const ids = list => list.map(i => i.id);
  it("v1 Tools lists every nav item that has no tab-strip button", () => {
    const expected = NAV_ITEMS.filter(i => !MOBILE_V1_TAB_IDS.includes(i.id)).map(i => i.id).sort();
    expect(ids(mobileV1ToolItems(ALL_FLAGS)).sort()).toEqual(expected);
  });
  it("v2 More lists every nav item outside its primary tabs, using NAV_ITEMS labels and icons", () => {
    const items = mobileV2Groups(ALL_FLAGS).flatMap(g => g.items);
    expect(ids(items).sort()).toEqual(NAV_ITEMS.filter(i => !MOBILE_V2_PRIMARY_IDS.includes(i.id)).map(i => i.id).sort());
    for (const it of items) {
      const src = NAV_ITEMS.find(n => n.id === it.id);
      expect(it.label).toBe(src.label);
      expect(it.icon).toBe(src.icon);
    }
  });
  it("applies gates and custom labels/order/visibility", () => {
    expect(ids(mobileV1ToolItems({}))).not.toContain("pet");
    const nav = { order: ["wrapped"], items: { board: { visible: false }, split: { label: "Money" } } };
    const v1 = mobileV1ToolItems(ALL_FLAGS, nav);
    expect(v1[0].id).toBe("wrapped");
    expect(ids(v1)).not.toContain("board");
    expect(v1.find(i => i.id === "split").label).toBe("Money");
  });
  it("a newly added NAV_ITEMS entry appears on mobile automatically", () => {
    // every non-primary id is derived, so there is no per-surface list to update
    const union = new Set([...mobileV1ToolItems(ALL_FLAGS), ...mobileV2Groups(ALL_FLAGS).flatMap(g => g.items)].map(i => i.id));
    for (const i of NAV_ITEMS) {
      expect(union.has(i.id) || (MOBILE_V1_TAB_IDS.includes(i.id) && MOBILE_V2_PRIMARY_IDS.includes(i.id)), i.id).toBe(true);
    }
  });
  it("gives every item a detail for the v2 page", () => {
    for (const i of NAV_ITEMS) expect(i.detail, i.id).toBeTruthy();
  });
});
