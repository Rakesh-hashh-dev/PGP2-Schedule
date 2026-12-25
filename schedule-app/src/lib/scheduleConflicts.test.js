import { describe, it, expect } from "vitest";
import { detectConflicts, detectCrossScheduleClashes } from "./scheduleConflicts.js";

describe("detectConflicts", () => {
  const existingClasses = [
    {
      code: "DSC",
      section: "A",
      date: "2026-09-28",
      startTime: "09:00",
      endTime: "10:30",
      room: "CR-01",
    },
    {
      code: "FIN",
      section: "B",
      date: "2026-09-28",
      startTime: "11:00",
      endTime: "12:30",
      room: "CR-01",
    },
  ];

  it("detects overlap when room and date match and times overlap", () => {
    const clashingOverride = {
      code: "MKT",
      section: "A",
      date: "2026-09-28",
      start: "09:30",
      end: "11:00",
      room: "CR-01",
    };
    const conflicts = detectConflicts(clashingOverride, existingClasses);
    expect(conflicts.length).toBe(1);
    expect(conflicts[0].code).toBe("DSC");
  });

  it("returns empty when rooms differ", () => {
    const nonClashing = {
      code: "MKT",
      section: "A",
      date: "2026-09-28",
      start: "09:00",
      end: "10:30",
      room: "CR-02",
    };
    const conflicts = detectConflicts(nonClashing, existingClasses);
    expect(conflicts.length).toBe(0);
  });

  it("returns empty when dates differ", () => {
    const nonClashing = {
      code: "MKT",
      section: "A",
      date: "2026-09-29",
      start: "09:00",
      end: "10:30",
      room: "CR-01",
    };
    const conflicts = detectConflicts(nonClashing, existingClasses);
    expect(conflicts.length).toBe(0);
  });

  it("ignores the same course section itself", () => {
    const selfUpdate = {
      code: "DSC",
      section: "A",
      date: "2026-09-28",
      start: "09:00",
      end: "10:30",
      room: "CR-01",
    };
    const conflicts = detectConflicts(selfUpdate, existingClasses);
    expect(conflicts.length).toBe(0);
  });
});

describe("detectCrossScheduleClashes", () => {
  it("detects exam/bidflow overlap with regular classes and respects cancelled overrides", () => {
    const classes = [
      { code: "FIN", section: "A", date: "2026-12-05", startTime: "09:00", endTime: "10:30", room: "A01", type: "class" },
      { code: "MKT-EXAM", section: "A", date: "2026-12-05", startTime: "09:30", endTime: "11:00", room: "A02", type: "exam" },
    ];
    const clashes = detectCrossScheduleClashes(classes, {});
    expect(clashes).toHaveLength(1);
    expect(clashes[0].reason).toContain("Section A");

    const cancelled = {
      "2026-12-05": {
        "FIN|09:00|A": { cancelled: true },
      },
    };
    expect(detectCrossScheduleClashes(classes, cancelled)).toHaveLength(0);
    // The way the admin tools save it today.
    expect(detectCrossScheduleClashes(classes, { "2026-12-05": { FIN_A: { type: "cancelled" } } })).toHaveLength(0);
    const real = classes.map(({ startTime, endTime, ...c }) => ({ ...c, start: startTime, end: endTime }));
    expect(detectCrossScheduleClashes(real, {})).toHaveLength(1);
    expect(detectCrossScheduleClashes(real, { "2026-12-05": { "FIN_A@09:00": { start: "07:00", end: "08:30" } } })).toHaveLength(0);
  });
});
