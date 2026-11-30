import { describe, it, expect } from "vitest";
import { diffFlags } from "./configDiff.js";

describe("diffFlags", () => {
  it("identifies added, removed, and changed keys accurately", () => {
    const live = {
      enableAttendance: true,
      heroBackdrop: "swap",
      oldFeature: false,
    };
    const staged = {
      enableAttendance: true, // unchanged
      heroBackdrop: "v2",     // changed
      newFeature: true,       // added
    };

    const diff = diffFlags(live, staged);

    expect(diff.total).toBe(3);
    expect(diff.added).toEqual([{ key: "newFeature", next: true }]);
    expect(diff.removed).toEqual([{ key: "oldFeature", prev: false }]);
    expect(diff.changed).toEqual([{ key: "heroBackdrop", prev: "swap", next: "v2" }]);
  });

  it("handles empty objects gracefully", () => {
    const diff = diffFlags({}, {});
    expect(diff.total).toBe(0);
    expect(diff.added).toEqual([]);
    expect(diff.removed).toEqual([]);
    expect(diff.changed).toEqual([]);
  });

  it("handles null and undefined safely", () => {
    const diff = diffFlags(null, undefined);
    expect(diff.total).toBe(0);
  });

  it("handles complex nested objects", () => {
    const live = { updatePrompt: { title: "v1", count: 1 } };
    const staged = { updatePrompt: { title: "v2", count: 1 } };
    const diff = diffFlags(live, staged);
    expect(diff.changed.length).toBe(1);
    expect(diff.changed[0].key).toBe("updatePrompt");
  });
});
