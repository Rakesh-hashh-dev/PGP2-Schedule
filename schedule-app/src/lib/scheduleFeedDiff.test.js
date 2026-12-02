import { describe, it, expect } from "vitest";
import { diffScheduleFeeds } from "./scheduleFeedDiff";

describe("diffScheduleFeeds", () => {
  it("detects added, removed, and room-modified classes while ignoring breaks", () => {
    const current = [
      { date: "2026-12-03", code: "FIN", startTime: "09:00", endTime: "10:15", room: "A01", section: "A" },
      { date: "2026-12-03", code: "MKT", startTime: "10:30", endTime: "11:45", room: "A02", section: "A" },
      { date: "2026-12-03", type: "break", code: "BRK", startTime: "11:45" },
    ];
    const incoming = [
      { date: "2026-12-03", code: "FIN", startTime: "09:00", endTime: "10:15", room: "B04", section: "A" },
      { date: "2026-12-03", code: "STR", startTime: "14:00", endTime: "15:15", room: "C01", section: "A" },
    ];

    const diff = diffScheduleFeeds(current, incoming);
    expect(diff.added).toHaveLength(1);
    expect(diff.added[0].code).toBe("STR");
    expect(diff.removed).toHaveLength(1);
    expect(diff.removed[0].code).toBe("MKT");
    expect(diff.modified).toHaveLength(1);
    expect(diff.modified[0].changes).toEqual(["Room A01 → B04"]);
  });
});
