import { describe, expect, it } from "vitest";
import { getConfigHistoryDiff, stageConfigSnapshot, withoutPastPushes } from "./configHistory";

describe("configuration restore staging", () => {
  it("keeps the deploy queue and republishes neither history nor a retired role roster", () => {
    const history = [{ timestamp: "2026-09-01", flags: {} }];
    const queue = [{ id: "later" }];
    const staged = stageConfigSnapshot({
      enableFriends: false,
      configHistory: [{ flags: { configHistory: [{ flags: {} }] } }],
      scheduledConfigDeploys: [{ id: "old" }],
      adminRoles: { user_1: "superadmin" },
    }, { configHistory: history, scheduledConfigDeploys: queue });

    expect(staged).toEqual({ enableFriends: false, scheduledConfigDeploys: queue });
    expect(staged.scheduledConfigDeploys).toBe(queue);
  });

  it("shows changed live settings without exposing bookkeeping as a setting", () => {
    const changes = getConfigHistoryDiff(
      { enableFriends: true, configHistory: [{ flags: {} }], scheduledConfigDeploys: [{ id: 1 }] },
      { enableFriends: false, configHistory: [] },
    );
    expect(changes).toEqual([{ key: "enableFriends", label: "Social / Friends", before: "On", after: "Off", beforeRaw: "true", afterRaw: "false", details: "" }]);
  });
});

describe("withoutPastPushes", () => {
  it("keeps only pushes that are still to come, by India time", () => {
    const now = Date.parse("2026-12-24T09:00:00+05:30");
    const next = withoutPastPushes({ a: 1, scheduledPushes: [{ id: "old", date: "2026-12-24", time: "08:59" }, { id: "new", date: "2026-12-24", time: "09:01" }], scheduledBroadcasts: [{ id: "old", sendAt: "2026-12-01T00:00:00Z" }] }, now);
    expect(next).toEqual({ a: 1, scheduledPushes: [{ id: "new", date: "2026-12-24", time: "09:01" }], scheduledBroadcasts: [] });
    expect(stageConfigSnapshot({ scheduledPushes: [{ id: "old", date: "2020-01-01", time: "08:00" }] }, {}).scheduledPushes).toEqual([]);
  });
});
