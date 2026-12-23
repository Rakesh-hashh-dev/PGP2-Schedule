import { describe, expect, it } from "vitest";
import { attendKeyFromParams, attendanceLinkLines, classForAttendKey } from "./attendanceLink.js";
import { applySessionMoves } from "./sessionMoves.js";

const row = (section, start, extra) => ({ type: "class", date: "2027-01-06", code: "SA", section, start, session: "5 (Prof. X)", ...extra });

describe("calendar attendance links", () => {
  it("round-trips from the event to the student's class, including a moved one", () => {
    const mine = applySessionMoves([row("A", "10:00"), row("B", "14:30")], [{ code: "SA", session: "5", from: "A", to: "B" }]);
    const link = attendanceLinkLines(mine[0], { registroUrl: "" })[0].replace("Mark attendance: ", "");
    const key = attendKeyFromParams(new URL(link).searchParams);
    expect(classForAttendKey(key, mine, { SA: "A" })).toMatchObject({ start: "14:30", movedFrom: "B" });
  });

  it("follows a class whose time changed after the calendar last refreshed", () => {
    const key = "2027-01-06_10:00_SA_A";
    expect(classForAttendKey(key, [row("A", "11:00", { _originalStart: "10:00" }), row("A", "15:00")], { SA: "A" }).start).toBe("11:00");
    expect(classForAttendKey(key, [row("A", "11:00")], { SA: "A" }).start).toBe("11:00");
  });

  it("finds nothing when unsure, cancelled, an exam, or not the student's class", () => {
    const key = "2027-01-06_10:00_SA_A";
    expect(classForAttendKey(key, [row("A", "11:00"), row("A", "15:00")], { SA: "A" })).toBeNull();
    expect(classForAttendKey(key, [row("A", "10:00", { type: "cancelled" })], { SA: "A" })).toBeNull();
    expect(classForAttendKey(key, [row("A", "10:00", { session: "MID TERM" })], { SA: "A" })).toBeNull();
    expect(classForAttendKey(key, [row("A", "10:00")], { SA: "B" })).toBeNull();
    expect(classForAttendKey("junk", [row("A", "10:00")], { SA: "A" })).toBeNull();
  });

  it("ignores malformed links", () => {
    for (const bad of ["", "x", "2027-01-06_10:00_SA", "2027-01-06_10:00_SA_A_B"]) expect(attendKeyFromParams(new URLSearchParams({ attend: bad }))).toBeNull();
  });
});
