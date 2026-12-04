import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./supabase.js", () => ({ supabase: {} }));
import { ymd, courseStats, weeklyRecap, upcomingDeadlines, scheduleDisruptions, assignmentDueToday } from "./insights.js";

let store;
beforeEach(() => { store = {}; vi.stubGlobal("localStorage", { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } }); });
afterEach(() => vi.unstubAllGlobals());
const setAssignments = a => { store["pgp2.assignments"] = JSON.stringify(a); };
const c = (date, start, end, extra = {}) => ({ date, start, end, type: "class", code: "SCA", section: "A", ...extra });
const NOW = new Date(2026, 10, 11, 10, 0); // Wed 11 Nov 2026
const LEGEND = { SCA: { name: "Supply Chain", credits: "3", area: "Ops" }, FIN: { name: "Finance", credits: "1.5" } };

describe("ymd", () => {
  it("formats local dates with padding", () => { expect(ymd(new Date(2026, 0, 5))).toBe("2026-01-05"); });
});

describe("courseStats", () => {
  const all = [c("2026-11-09", "09:00", "10:00"), c("2026-11-11", "08:00", "09:00"), c("2026-11-11", "11:00", "12:00"), c("2026-11-12", "09:00", "10:00"),
    c("2026-11-12", "09:00", "10:00", { section: "B" }), c("2026-11-12", "13:00", "14:00", { section: "Single", code: "SCA" }),
    c("2026-11-13", "09:00", "12:00", { type: "exam" }), c("2026-11-14", "09:00", "10:00", { session: "Mid Term" })];
  it("returns [] when not enrolled", () => { expect(courseStats(all, null, LEGEND, {}, NOW)).toEqual([]); });
  it("counts done/remaining over teaching sessions only and finds the next unfinished one", () => {
    const [s] = courseStats(all, { SCA: "A" }, LEGEND, {}, NOW);
    expect(s).toMatchObject({ code: "SCA", name: "Supply Chain", total: 5, done: 1, remaining: 4 });
    expect(s.next).toMatchObject({ date: "2026-11-11", start: "11:00" }); // 08:00-09:00 already ended
  });
  it("falls back to the code for unknown courses and sorts by name", () => {
    const res = courseStats([c("2026-11-12", "09:00", "10:00", { code: "ZZZ" })], { ZZZ: "A", SCA: "A" }, LEGEND, {}, NOW);
    expect(res.map(r => r.name)).toEqual(["Supply Chain", "ZZZ"]);
  });
});

describe("weeklyRecap", () => {
  const visible = [c("2026-11-09", "09:00", "10:30", { area: "Ops" }), c("2026-11-11", "09:00", "10:00", { area: "Ops", code: "FIN" }), c("2026-11-11", "11:00", "12:00", { area: "Fin", code: "FIN" }),
    c("2026-11-12", "09:00", "10:00", { type: "exam" }), c("2026-11-16", "09:00", "10:00"), c("2026-11-08", "09:00", "10:00")];
  it("uses the Mon-Sun window, excludes exams and neighbouring weeks", () => {
    const r = weeklyRecap(visible, NOW, {});
    expect([r.startISO, r.endISO]).toEqual(["2026-11-09", "2026-11-15"]);
    expect(r.totalSessions).toBe(3);
    expect(r.totalHrs).toBe(3.5);
    expect(r.busiest).toMatchObject({ day: "Wednesday", count: 2 });
    expect(r.topCourse).toEqual(["FIN", 2]);
    expect([r.firstMin, r.lastMin]).toEqual([540, 720]);
  });
  it("supports week offsets and an empty week", () => {
    const next = weeklyRecap(visible, NOW, {}, 1);
    expect(next.totalSessions).toBe(1);
    const empty = weeklyRecap(visible, NOW, {}, 5);
    expect(empty).toMatchObject({ totalSessions: 0, busiest: null, firstMin: null, lastMin: null, attendancePct: null });
  });
  it("computes attendance percentage from marked sessions", () => {
    const att = { "2026-11-09_09:00_SCA_A": "present", "2026-11-11_09:00_FIN_A": "absent", "2026-11-11_11:00_FIN_A": "present" };
    expect(weeklyRecap(visible, NOW, att)).toMatchObject({ present: 2, absent: 1, marked: 3, attendancePct: 67 });
  });
  it("defaults missing durations to one hour", () => {
    expect(weeklyRecap([c("2026-11-11", undefined, undefined)], NOW, {}).totalHrs).toBe(1);
  });
});

describe("upcomingDeadlines", () => {
  it("merges exams and open assignments in date order (untimed first) within the horizon", () => {
    setAssignments({ SCA: [{ id: 1, title: "Report", dueDate: "2026-11-12" }, { id: 2, title: "Done", dueDate: "2026-11-12", completed: true }, { id: 3, title: "Far", dueDate: "2026-12-30" }, { id: 4, dueDate: "2026-11-11" }, { id: 5, title: "Late", dueDate: "2026-11-10" }], _assignments: [{ dueDate: "2026-11-12" }] });
    const visible = [c("2026-11-13", "09:00", "10:00", { type: "exam", session: "Quiz" }), c("2026-11-11", "09:00", "10:00", { session: "Mid Term" }), c("2026-11-12", "09:00", "10:00", { type: "exam", code: "" }), c("2026-11-12", "09:00", "10:00", { type: "exam", code: "UNK" })];
    const out = upcomingDeadlines(visible, LEGEND, NOW);
    expect(out.map(i => i.key)).toEqual(["assign-4", "exam-2026-11-11-SCA-09:00", "assign-1", "exam-2026-11-13-SCA-09:00"]);
    expect(out[0].title).toBe("Untitled task");
  });
  it("survives corrupt assignment storage", () => {
    store["pgp2.assignments"] = "{nope";
    expect(upcomingDeadlines([], LEGEND, NOW)).toEqual([]);
  });
});

describe("assignmentDueToday", () => {
  it("is true only for incomplete tasks due today not already awarded", () => {
    setAssignments({ SCA: [{ id: "a", dueDate: "2026-11-11" }], _x: [{ id: "z", dueDate: "2026-11-11" }] });
    expect(assignmentDueToday("2026-11-11")).toBe(true);
    expect(assignmentDueToday("2026-11-11", { "due:a": 1 })).toBe(false);
    expect(assignmentDueToday("2026-11-12")).toBe(false);
    setAssignments({ SCA: [{ id: "a", dueDate: "2026-11-11", completed: true }] });
    expect(assignmentDueToday("2026-11-11")).toBe(false);
  });
});

describe("scheduleDisruptions", () => {
  const all = [c("2026-11-11", "14:00", "15:00", { type: "cancelled" }), c("2026-11-12", "09:00", "10:00", { type: "cancelled", section: "B" }), c("2026-11-12", "11:00", "12:00", { type: "cancelled", section: "Single" }),
    c("2026-11-20", "09:00", "10:00", { type: "cancelled" }), c("2026-11-10", "09:00", "10:00", { type: "cancelled" }), c("2026-11-11", "09:00", "10:00", { type: "cancelled", code: "FIN" })];
  it("lists enrolled cancellations inside the window, sorted, respecting section", () => {
    const out = scheduleDisruptions(all, { SCA: "A" }, new Set(["SCA"]), LEGEND, NOW);
    expect(out.map(o => o.key)).toEqual(["cx-2026-11-11-SCA-14:00", "cx-2026-11-12-SCA-11:00"]);
    expect(out[0].courseName).toBe("Supply Chain");
  });
  it("returns [] without enrolment", () => { expect(scheduleDisruptions(all, null, new Set(), LEGEND, NOW)).toEqual([]); });
});
