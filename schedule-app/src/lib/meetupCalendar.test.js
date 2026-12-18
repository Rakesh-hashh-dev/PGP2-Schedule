import { describe, it, expect } from "vitest";
import { buildMeetupICS, buildTravelICS } from "./meetupCalendar.js";
describe("meetup calendar export", () => {
 const plan = { id: "immutable-id", title: "Study, prep\nNew line", starts_at: "2026-11-12T10:00:00Z", ends_at: "2026-11-12T11:00:00Z", version: 2, member_ids: ["private-user"], created_by: "owner" };
 it("keeps the UID after rescheduling with new sequence and UTC times", () => {
  const before = buildMeetupICS(plan); const after = buildMeetupICS({ ...plan, starts_at: "2026-11-13T10:00:00Z", ends_at: "2026-11-13T11:00:00Z", version: 3 });
  expect(before.match(/UID:.*/)[0]).toBe(after.match(/UID:.*/)[0]); expect(after).toContain("SEQUENCE:3"); expect(after).toContain("DTSTART:20261113T100000Z");
  expect(before).not.toContain("private-user"); expect(before).not.toContain("owner"); expect(before).toContain("Study\\, prep\\nNew line");
 });
 it("folds UTF8 lines within 75 octets without cutting characters", () => {
  const ics = buildMeetupICS({ ...plan, title: "\u2615".repeat(80) });
  expect(ics.split("\r\n").every(line => new TextEncoder().encode(line).length <= 75)).toBe(true);
  expect(ics.replace(/\r\n /g, "")).toContain("\u2615".repeat(80));
 });
 it("uses the campus departure time without exporting the contact or inventing a duration", () => {
  const trip = { id: "same-trip", journey_date: "2026-12-08", depart_time: "00:15:00", origin: "Campus", destination: "Station", wa_number: "5550199", note: "Private pickup instructions" };
  const calendar = buildTravelICS(trip);
  expect(calendar).toContain("UID:travel-same-trip@termflow.app");
  expect(calendar).toContain("DTSTART:20261207T184500Z");
  expect(calendar).not.toMatch(/DTEND|5550199|Private pickup/);
 });
});
