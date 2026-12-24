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
  const latest = { version: "v2", first_seen_at: "2026-12-20T00:00:00Z" };
  const after = "2026-12-24T01:00:00Z"; // past the 4 day grace
  const within = "2026-12-23T12:00:00Z";
  const rows = (version, seen_at, n) => Array.from({ length: n }, () => ({ version, seen_at }));

  it("does not trigger when total samples < 5", () => {
    const res = evaluateSwStaleness(rows("v1", after, 4), latest, 25);
    expect(res).toEqual({ total: 4, latestVersion: "v2", stalePct: 100, exceeded: false });
  });

  it("triggers when stale percentage exceeds threshold with >= 5 samples", () => {
    const res = evaluateSwStaleness([...rows("v2", after, 3), ...rows("v1", after, 2)], latest, 25);
    expect(res).toEqual({ total: 5, latestVersion: "v2", stalePct: 40, exceeded: true });
  });

  it("does not trigger at exactly the threshold", () => {
    const res = evaluateSwStaleness([...rows("v2", after, 6), ...rows("v1", after, 2)], latest, 25);
    expect(res.stalePct).toBe(25);
    expect(res.exceeded).toBe(false);
  });

  it("stays quiet during a normal release, when old versions were seen within 4 days", () => {
    const res = evaluateSwStaleness([...rows("v1", within, 20), ...rows("v1", "2026-12-19T00:00:00Z", 20)], latest, 25);
    expect(res).toEqual({ total: 0, latestVersion: "v2", stalePct: 0, exceeded: false });
  });

  it("takes the percentage only over students seen after the 4 day point", () => {
    const res = evaluateSwStaleness([...rows("v1", within, 50), ...rows("v2", after, 4), ...rows("v1", after, 1)], latest, 25);
    expect(res).toEqual({ total: 5, latestVersion: "v2", stalePct: 20, exceeded: false });
  });

  it("is quiet without data or a known latest version", () => {
    expect(evaluateSwStaleness(null, latest, 25).exceeded).toBe(false);
    expect(evaluateSwStaleness(rows("v1", after, 9), null, 25).exceeded).toBe(false);
    expect(evaluateSwStaleness(rows("v1", after, 9), { version: "v2" }, 25).exceeded).toBe(false);
  });
});
