import { expect, it, vi } from "vitest";
vi.mock("./supabase.js", () => ({ supabase: {} }));
import { rankSuggestions, studyDraft, studyPoll, weekDates } from "./socialStudy.js";
import { sharedTimeSuggestions } from "./socialPlanning.js";
import { sharedSlotDraft } from "./planningUi.js";

const now = new Date("2026-12-30T09:01:00");
const enrolled = { PM: "A" };
const friends = ["one", "two"].map(cloudId => ({ cloudId, name: cloudId, courses: enrolled }));
const context = { userId: "me", now, enrolled, allClasses: [{ code: "PM", type: "class", section: "A", date: "2026-12-30", start: "09:00", end: "10:00" }] };
const input = { ...context, friends, circleId: "selected", selectedIds: ["one", "two"] };

it("keeps every selected person and requires a known timetable for each", () => {
  const slots = sharedTimeSuggestions(input);
  expect(slots[0].memberCloudIds).toEqual(input.selectedIds);
  expect(slots[0].start).toBe("10:00");
  expect(sharedTimeSuggestions({ ...input, selectedIds: ["one", "missing"] })).toEqual([]);
  expect(sharedTimeSuggestions({ ...input, selectedIds: [] })).toEqual([]);
});
it("respects away days and private blocks", () => {
  const slots = sharedTimeSuggestions({ ...input, presence: { two: { away: { from: "2026-12-30", to: "2026-12-30" } } }, commitments: [{ startsAt: "2026-12-31T08:00:00", endsAt: "2026-12-31T12:00:00" }] });
  expect(slots[0]).toMatchObject({ date: "2026-12-31", start: "12:00" });
});
it("creates new plans without passing a calendar key as an edit ID", () => {
  const slot = sharedTimeSuggestions(input)[0];
  expect(sharedSlotDraft(slot)).not.toHaveProperty("id");
  const draft = studyDraft(slot, friends, enrolled);
  expect(draft).toMatchObject({ title: "PM study session", place: "Library", duration: 30, memberCloudIds: input.selectedIds });
  expect(draft).not.toHaveProperty("id");
  expect(slot.id).toBeTruthy();
});
it("ranks a shared hour without changing overlap or inventing availability", () => {
  const matches = [{ user_id: "x", name: "X", courses: {}, rank: 56, score: 56 }, { user_id: "y", name: "Y", courses: enrolled, rank: 50, score: 50 }];
  expect(rankSuggestions(matches, context)[0]).toMatchObject({ name: "Y", score: 50, timeBonus: 12 });
  expect(rankSuggestions(matches, null)[0]).toMatchObject({ name: "X", timeBonus: 0 });
});
it("offers three different upcoming study poll evenings across year boundaries", () => {
  expect(weekDates(now).at(-1)).toBe("2027-01-05");
  expect(new Set(studyPoll(now).options).size).toBe(3);
  expect(studyPoll(now).multi).toBe(true);
});
