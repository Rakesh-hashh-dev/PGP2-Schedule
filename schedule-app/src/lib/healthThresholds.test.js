import { describe, it, expect } from "vitest";
import { DEFAULT_ALERT_THRESHOLDS, resolveAlertThresholds, evaluateSwStaleness } from "./healthThresholds";

describe("resolveAlertThresholds", () => {
  it("falls back to defaults when unset or invalid", () => {
    expect(resolveAlertThresholds(null)).toEqual(DEFAULT_ALERT_THRESHOLDS);
    expect(resolveAlertThresholds({ alertThresholds: { staleCronMin: 1, staleSwPct: -5 } })).toEqual(DEFAULT_ALERT_THRESHOLDS);
  });

  it("clamps and rounds valid custom thresholds", () => {
    expect(resolveAlertThresholds({ alertThresholds: { staleCronMin: 45.4, staleSwPct: 30 } })).toEqual({
      staleCronMin: 45,
      staleSwPct: 30,
    });
  });
});

describe("evaluateSwStaleness", () => {
  it("does not trigger when total samples < 5", () => {
    const logs = [
      { metadata: { sw_version: "v2" } },
      { metadata: { sw_version: "v1" } },
    ];
    expect(evaluateSwStaleness(logs, 25).exceeded).toBe(false);
  });

  it("triggers when stale percentage exceeds threshold with >= 5 samples", () => {
    const logs = [
      { metadata: { sw_version: "v2" } },
      { metadata: { sw_version: "v2" } },
      { metadata: { sw_version: "v2" } },
      { metadata: { sw_version: "v1" } },
      { metadata: { sw_version: "v1" } },
    ];
    const res = evaluateSwStaleness(logs, 25);
    expect(res.latestVersion).toBe("v2");
    expect(res.stalePct).toBe(40);
    expect(res.exceeded).toBe(true);
  });
});
