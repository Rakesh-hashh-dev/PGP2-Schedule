import { describe, expect, it } from "vitest";
import {
  applySessionMoves, attendsSession, clashSuggestions, moveKey, newerSessionMoves, nextSessionMoves, readSessionMoves,
} from "./sessionMoves.js";

// Term VI, 23 Dec: SA-1 Sec A clashes with CSRM-2 at 10:00; Sec B takes SA-1 at 12:00.
const classes = [
  { date: "2026-12-23", section: "A", start: "10:00", end: "11:30", type: "class", code: "SA", session: "1 (Prof. R. Vivekanand)", room: "A01" },
  { date: "2026-12-23", section: "B", start: "12:00", end: "13:30", type: "class", code: "SA", session: "1 (Prof. R. Vivekanand)", room: "A02" },
  { date: "2026-12-23", section: "Single", start: "10:00", end: "11:30", type: "class", code: "CSRM", session: "2 (Prof. A. Manish Kumar)" },
  { date: "2026-12-24", section: "A", start: "10:00", end: "11:30", type: "class", code: "SA", session: "3 (Prof. R. Vivekanand)" },
  { date: "2026-12-24", section: "B", start: "12:00", end: "13:30", type: "class", code: "SA", session: "3 (Prof. R. Vivekanand)" },
];
const enrolled = { SA: "A", CSRM: "Single" };
const flag = { date: "2026-12-23", code: "SA", session: "1 (Prof. R. Vivekanand)", section: "A" };
const move = { code: "SA", session: "1", from: "A", to: "B" };

describe("clashSuggestions", () => {
  it("pairs the flagged session with the other section's copy and the clashing course", () => {
    const [s] = clashSuggestions(classes, enrolled, [flag], { todayISO: "2026-12-19" });
    expect(s.key).toBe("SA|1");
    expect([s.from, s.to]).toEqual(["A", "B"]);
    expect(s.target.start).toBe("12:00");
    expect(s.clashesWith.map(c => c.code)).toEqual(["CSRM"]);
  });

  it("ignores flags for another section, moved or dismissed sessions, and past ones", () => {
    expect(clashSuggestions(classes, { ...enrolled, SA: "B" }, [flag], {})).toEqual([]);
    expect(clashSuggestions(classes, enrolled, [flag], { moves: [move] })).toEqual([]);
    expect(clashSuggestions(classes, enrolled, [flag], { dismissed: ["SA|1"] })).toEqual([]);
    expect(clashSuggestions(classes, enrolled, [flag], { todayISO: "2026-12-24" })).toEqual([]);
  });

  it("still warns when the other section has no such session", () => {
    const [s] = clashSuggestions(classes.filter(c => !(c.code === "SA" && c.section === "B")), enrolled, [flag], {});
    expect(s.target).toBeNull();
  });
});

describe("applySessionMoves", () => {
  it("swaps only the moved session into the student's section", () => {
    const out = applySessionMoves(classes, [move]);
    const sa1 = out.filter(c => moveKey(c.code, c.session) === "SA|1");
    expect(sa1).toHaveLength(1);
    expect(sa1[0]).toMatchObject({ start: "12:00", section: "A", movedFrom: "B", room: "A02" });
    expect(out.filter(c => moveKey(c.code, c.session) === "SA|3")).toHaveLength(2);
  });

  it("ignores a move made from a section the student has since left", () => {
    expect(applySessionMoves(classes, [move], { [move.code]: move.to })).toBe(classes);
    expect(applySessionMoves(classes, [move], { [move.code]: move.from })).toEqual(applySessionMoves(classes, [move]));
  });

  it("changes nothing when the target session is missing", () => {
    const noB = classes.filter(c => !(c.code === "SA" && c.section === "B" && c.session.startsWith("1")));
    expect(applySessionMoves(noB, [move])).toBe(noB);
  });
});

describe("attendsSession (push reminders)", () => {
  const courses = { SA: "A", CSRM: "Single" };
  it("follows a move and keeps everything else on the enrolled section", () => {
    expect(attendsSession(courses, classes[0], [move])).toBe(false);
    expect(attendsSession(courses, classes[1], [move])).toBe(true);
    expect(attendsSession(courses, classes[3], [move])).toBe(true);
    expect(attendsSession(courses, classes[4], [move])).toBe(false);
    expect(attendsSession(courses, classes[2], [move])).toBe(true);
  });
});

describe("stored value", () => {
  it("is scoped to its term and round-trips actions", () => {
    let v = nextSessionMoves(null, "VI", { type: "move", ...move, session: "1 (Prof. R. Vivekanand)" });
    expect(readSessionMoves(v, "VI").moves).toEqual([move]);
    expect(readSessionMoves({ _sessionMoves: v }, "VI").moves).toEqual([move]);
    expect(readSessionMoves(v, "VII").moves).toEqual([]);
    v = nextSessionMoves(v, "VI", { type: "undo", code: "SA", session: "1" });
    expect(readSessionMoves(v, "VI").moves).toEqual([]);
    v = nextSessionMoves(v, "VI", { type: "dismiss", code: "SA", session: "1" });
    expect(readSessionMoves(v, "VI").dismissed).toEqual(["SA|1"]);
  });

  it("keeps the copy saved last", () => {
    const cloud = { term: "VI", moves: [], at: 1 }, local = { term: "VI", moves: [move], at: 2 };
    expect(newerSessionMoves(cloud, local)).toBe(local);
    expect(newerSessionMoves(cloud, { ...local, at: 1 })).toBe(cloud);
    expect(newerSessionMoves(null, local)).toBe(local);
  });
});
