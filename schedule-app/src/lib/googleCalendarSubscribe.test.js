import { describe, it, expect } from "vitest";
import { googleSubscribeLink, googleSubscribeLinkFor } from "./googleCalendarSubscribe.js";

describe("googleSubscribeLink", () => {
  it("wraps the feed as an encoded webcal cid", () => {
    const link = googleSubscribeLink("https://pgp2.termflow.tech/api/calendar?courses=A,B");
    expect(link.startsWith("https://calendar.google.com/calendar/r?cid=")).toBe(true);
    const cid = decodeURIComponent(link.split("cid=")[1]);
    expect(cid).toBe("webcal://pgp2.termflow.tech/api/calendar?courses=A,B");
    expect(link).toContain("webcal%3A%2F%2F");
  });
  it("builds from enrolled courses", () => {
    const link = googleSubscribeLinkFor({ origin: "https://x.test", enrolled: { FIN1: "A", MKT2: "B" }, selectedCodes: ["FIN1"], includeExams: false, reminderMinutes: 30 });
    const cid = decodeURIComponent(link.split("cid=")[1]);
    expect(cid).toContain("courses=FIN1");
    expect(cid).not.toContain("MKT2");
    expect(cid).toContain("exams=0");
    expect(cid).toContain("reminder=30");
  });
});
