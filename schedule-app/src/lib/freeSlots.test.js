import { describe, expect, it, vi } from "vitest";
vi.mock("./supabase.js", () => ({ supabase: {} }));
import { findFreeSlots, findGroupFreeSlots, scheduleInsights, friendVisibleClasses } from "./friends.js";

const D = "2026-11-09";
const cls = (start, end, extra = {}) => ({ date: D, type: "class", start, end, code: "X", section: "A", ...extra });
const span = s => s.map(x => `${x.start}-${x.end}`);

describe("findFreeSlots", () => {
  it("returns the whole day when both schedules are empty", () => {
    expect(findFreeSlots([], [], D)).toEqual([{ start: "08:00", end: "22:00", durationMin: 840 }]);
  });
  it("splits the day around classes from either person", () => {
    const slots = findFreeSlots([cls("09:00", "10:30")], [cls("12:00", "13:00")], D);
    expect(span(slots)).toEqual(["08:00-09:00", "10:30-12:00", "13:00-22:00"]);
    expect(slots[1].durationMin).toBe(90);
  });
  it("merges overlapping classes across people", () => {
    const slots = findFreeSlots([cls("09:00", "11:00")], [cls("10:00", "12:00")], D);
    expect(span(slots)).toEqual(["08:00-09:00", "12:00-22:00"]);
  });
  it("treats a class fully inside another as one busy block", () => {
    expect(span(findFreeSlots([cls("09:00", "13:00"), cls("10:00", "11:00")], [], D))).toEqual(["08:00-09:00", "13:00-22:00"]);
  });
  it("leaves no gap between back-to-back classes", () => {
    expect(span(findFreeSlots([cls("09:00", "10:00"), cls("10:00", "11:00")], [], D))).toEqual(["08:00-09:00", "11:00-22:00"]);
  });
  it("ignores other dates, cancelled classes, holidays and breaks; counts exams", () => {
    const mine = [cls("09:00", "10:00", { date: "2026-11-10" }), cls("10:00", "11:00", { type: "cancelled" }), cls("11:00", "12:00", { type: "holiday" }), cls("12:00", "13:00", { type: "break" }), cls("14:00", "15:00", { type: "exam" })];
    expect(span(findFreeSlots(mine, [], D))).toEqual(["08:00-14:00", "15:00-22:00"]);
  });
  it("clips to custom day boundaries and handles classes outside them", () => {
    expect(span(findFreeSlots([cls("07:00", "09:00")], [], D, 480, 600))).toEqual(["09:00-10:00"]);
    expect(findFreeSlots([cls("08:00", "18:00")], [], D, 480, 600)).toEqual([]);
    expect(findFreeSlots([cls("20:00", "23:00")], [], D, 480, 1320)).toEqual([{ start: "08:00", end: "20:00", durationMin: 720 }]);
  });
  it("does not mutate its inputs", () => {
    const mine = [cls("09:00", "11:00")], theirs = [cls("10:00", "12:00")];
    const snap = JSON.stringify([mine, theirs]);
    findFreeSlots(mine, theirs, D);
    expect(JSON.stringify([mine, theirs])).toBe(snap);
  });
  it("handles unsorted input", () => {
    expect(span(findFreeSlots([cls("15:00", "16:00"), cls("09:00", "10:00")], [], D))).toEqual(["08:00-09:00", "10:00-15:00", "16:00-22:00"]);
  });
});

describe("findGroupFreeSlots", () => {
  it("returns the whole day for no people / empty schedules", () => {
    expect(findGroupFreeSlots([], D)).toHaveLength(1);
    expect(findGroupFreeSlots([[], []], D)).toEqual([{ start: "08:00", end: "22:00", durationMin: 840 }]);
  });
  it("finds only the gaps free for everyone", () => {
    const slots = findGroupFreeSlots([[cls("09:00", "10:00")], [cls("09:30", "11:00")], [cls("13:00", "14:00")]], D, 480, 960);
    expect(span(slots)).toEqual(["08:00-09:00", "11:00-13:00", "14:00-16:00"]);
  });
  it("agrees with the pairwise version for two people", () => {
    const a = [cls("09:00", "10:30"), cls("14:00", "15:00")], b = [cls("10:00", "11:00")];
    expect(findGroupFreeSlots([a, b], D)).toEqual(findFreeSlots(a, b, D));
  });
  it("returns nothing when the day is fully booked", () => {
    expect(findGroupFreeSlots([[cls("08:00", "15:00")], [cls("15:00", "22:00")]], D)).toEqual([]);
  });
});

describe("scheduleInsights / friendVisibleClasses", () => {
  it("separates shared, same-section and unique courses", () => {
    expect(scheduleInsights({ A: "A", B: "A", C: "B" }, { A: "A", B: "B", D: "A" })).toEqual({
      matching: ["A", "B"], sameClass: [{ code: "A", section: "A" }], uniqueToMe: ["C"], uniqueToThem: ["D"],
    });
    expect(scheduleInsights(null, undefined)).toEqual({ matching: [], sameClass: [], uniqueToMe: [], uniqueToThem: [] });
  });
  it("returns nothing for a friend without courses", () => {
    expect(friendVisibleClasses([cls("09:00", "10:00")], null)).toEqual([]);
  });
});
