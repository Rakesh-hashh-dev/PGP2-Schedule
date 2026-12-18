import { describe, expect, it } from "vitest";
import { readStudentAllocation, storeStudentAllocation } from "./studentAllocation.js";

function storage() {
  const values = new Map();
  return { getItem: (key) => values.get(key), setItem: (key, value) => values.set(key, value) };
}

describe("private timetable allocation cache", () => {
  const termStart = "2026-09-05";
  const value = { termStart, sourceVersion: 200, allocation: { DEMO: "B" } };

  it("only returns the allocation for the same account and term", () => {
    const cache = storage();
    storeStudentAllocation("user_one", termStart, value, cache);
    expect(readStudentAllocation("user_two", termStart, cache)).toBeNull();
    expect(readStudentAllocation("user_one", "2027-01-05", cache)).toBeNull();
    expect(readStudentAllocation("user_one", termStart, cache)?.allocation).toEqual({ DEMO: "B" });
  });

  it("keeps newer data and distinguishes an authoritative empty allocation", () => {
    const cache = storage();
    storeStudentAllocation("user_one", termStart, value, cache);
    storeStudentAllocation("user_one", termStart, { ...value, sourceVersion: 100, allocation: {} }, cache);
    expect(readStudentAllocation("user_one", termStart, cache)?.allocation).toEqual({ DEMO: "B" });
    storeStudentAllocation("user_one", termStart, { ...value, sourceVersion: 300, allocation: null }, cache);
    expect(readStudentAllocation("user_one", termStart, cache)?.allocation).toBeNull();
    expect(readStudentAllocation("user_one", termStart, cache)?.sourceVersion).toBe(300);
  });
});
