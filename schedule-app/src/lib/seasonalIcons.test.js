import { describe, expect, it } from "vitest";
import { christmasIconsActive, logoPath } from "./seasonalIcons.js";

describe("TermFlow Christmas icons in India", () => {
  it.each([
    ["2026-12-19T18:29:59Z", false],
    ["2026-12-19T18:30:00Z", true],
    ["2026-12-31T18:29:59Z", true],
    ["2026-12-31T18:30:00Z", false],
    ["2027-12-25T00:00:00Z", true],
  ])("selects the right artwork at %s", (time, active) => {
    const december = christmasIconsActive(new Date(time));
    expect(december).toBe(active);
    expect(logoPath(december)).toBe(active ? "/termflow-christmas.svg" : "/termflow-icon.svg");
  });
});
