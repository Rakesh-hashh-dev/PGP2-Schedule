import { describe, it, expect } from "vitest";
import { splitDueScheduledBroadcasts, matchBroadcastRecipients } from "./scheduledBroadcasts";

describe("splitDueScheduledBroadcasts", () => {
  const now = new Date("2026-12-02T12:00:00.000Z").getTime();

  it("splits due items from future items", () => {
    const items = [
      { id: "1", sendAt: "2026-12-02T11:59:00.000Z", title: "Due" },
      { id: "2", sendAt: "2026-12-02T12:05:00.000Z", title: "Future" },
      { id: "3", sendAt: "2026-12-02T12:00:00.000Z", title: "Exact" },
    ];
    const { due, remaining } = splitDueScheduledBroadcasts(items, now);
    expect(due.map((i) => i.id)).toEqual(["1", "3"]);
    expect(remaining.map((i) => i.id)).toEqual(["2"]);
  });
});

describe("matchBroadcastRecipients", () => {
  const users = [
    { user_id: "u1", section: "A", courses: { FIN: "A" } },
    { user_id: "u2", section: "B", courses: { MKT_B: true } },
    { user_id: "u3", courses: { _section: "A", STR: "A" } },
  ];

  it("matches all users when target is all", () => {
    expect(matchBroadcastRecipients(users, { target: "all" })).toHaveLength(3);
  });

  it("matches section_A / section_B using section or courses", () => {
    expect(matchBroadcastRecipients(users, { target: "section_A" }).map((u) => u.user_id)).toEqual(["u1", "u3"]);
    expect(matchBroadcastRecipients(users, { target: "section_B", section: "B" }).map((u) => u.user_id)).toEqual(["u2"]);
  });

  it("matches subject_* targets", () => {
    expect(matchBroadcastRecipients(users, { target: "subject_MKT" }).map((u) => u.user_id)).toEqual(["u2"]);
  });

  it("uses recipientIds snapshot when provided", () => {
    expect(matchBroadcastRecipients(users, { target: "custom", recipientIds: ["u2", "u3"] }).map((u) => u.user_id)).toEqual(["u2", "u3"]);
  });
});
