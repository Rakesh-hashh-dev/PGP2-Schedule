import { describe, it, expect } from "vitest";
import { isMaintenanceActive } from "./maintenanceGate";

describe("isMaintenanceActive", () => {
  const now = new Date("2026-12-02T10:00:00.000Z").getTime();

  it("returns false when flags are empty or absent", () => {
    expect(isMaintenanceActive(null, now)).toBe(false);
    expect(isMaintenanceActive({}, now)).toBe(false);
  });

  it("returns true when immediate maintenanceMode is enabled", () => {
    expect(isMaintenanceActive({ maintenanceMode: true }, now)).toBe(true);
  });

  it("enforces maintenanceWindow when now is within [start, end]", () => {
    expect(
      isMaintenanceActive(
        {
          maintenanceWindow: {
            start: "2026-12-02T09:00:00.000Z",
            end: "2026-12-02T11:00:00.000Z",
          },
        },
        now
      )
    ).toBe(true);

    expect(
      isMaintenanceActive(
        {
          maintenanceWindow: {
            start: "2026-12-02T10:30:00.000Z",
            end: "2026-12-02T11:30:00.000Z",
          },
        },
        now
      )
    ).toBe(false);
  });

  it("enforces maintenanceSchedule with optional null end", () => {
    expect(
      isMaintenanceActive(
        {
          maintenanceSchedule: {
            start: "2026-12-02T09:30:00.000Z",
            end: null,
          },
        },
        now
      )
    ).toBe(true);

    expect(
      isMaintenanceActive(
        {
          maintenanceSchedule: {
            start: "2026-12-02T12:00:00.000Z",
            end: null,
          },
        },
        now
      )
    ).toBe(false);
  });

  it("ignores inverted windows where end <= start", () => {
    expect(
      isMaintenanceActive(
        {
          maintenanceSchedule: {
            start: "2026-12-02T11:00:00.000Z",
            end: "2026-12-02T09:00:00.000Z",
          },
        },
        now
      )
    ).toBe(false);
  });
});
