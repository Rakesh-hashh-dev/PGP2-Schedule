import { describe, it, expect } from "vitest";
import {
  appleSubscribeLink,
  outlookSubscribeLink,
  subscribeLinkFor,
  feedUrlFor,
  subscriptionHasMove,
  FEED_CALENDAR_NAME,
} from "./calendarSubscribe.js";

const FEED = "https://pgp2.termflow.tech/api/calendar?courses=A,B";
const opts = { origin: "https://x.test", enrolled: { FIN1: "A", MKT2: "B" }, selectedCodes: ["FIN1"], includeExams: true, reminderMinutes: 15 };

describe("calendar subscribe links", () => {
  it("apple uses a bare webcal URL", () => {
    expect(appleSubscribeLink(FEED)).toBe("webcal://pgp2.termflow.tech/api/calendar?courses=A,B");
  });

  it("outlook uses addfromweb with the webcal feed and a name", () => {
    const link = new URL(outlookSubscribeLink(FEED));
    expect(link.origin + link.pathname).toBe("https://outlook.live.com/calendar/0/addfromweb");
    expect(link.searchParams.get("url")).toBe("webcal://pgp2.termflow.tech/api/calendar?courses=A,B");
    expect(link.searchParams.get("name")).toBe(FEED_CALENDAR_NAME);
  });

  it("dispatches per platform", () => {
    expect(subscribeLinkFor("apple", opts).startsWith("webcal://x.test/api/calendar?")).toBe(true);
    expect(subscribeLinkFor("google", opts).startsWith("https://calendar.google.com/calendar/r?cid=")).toBe(true);
    expect(subscribeLinkFor("outlook", opts).startsWith("https://outlook.live.com/")).toBe(true);
  });

  it("keeps reminder 0 (no alert) instead of falling back to 15", () => {
    expect(feedUrlFor({ ...opts, reminderMinutes: 0 })).toContain("reminder=0");
    expect(feedUrlFor({ ...opts, reminderMinutes: undefined })).toContain("reminder=15");
  });

  it("carries moved sessions of the selected courses only", () => {
    const moves = [{ code: "FIN1", session: "5", from: "A", to: "B" }, { code: "MKT2", session: "3", from: "B", to: "A" }];
    expect(new URL(feedUrlFor({ ...opts, moves })).searchParams.get("moves")).toBe("FIN1:5:B");
    expect(feedUrlFor(opts)).not.toContain("moves=");
    expect(subscriptionHasMove(moves[0], { subscribedMoves: "FIN1:5:B" })).toBe(true);
    expect(subscriptionHasMove(moves[0], {})).toBe(false);
  });

  it("only includes selected courses", () => {
    const url = feedUrlFor(opts);
    expect(url).toContain("courses=FIN1");
    expect(url).not.toContain("MKT2");
  });
});
