import { describe, it, expect } from "vitest";
import { detectConflicts } from "./scheduleConflicts.js";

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
