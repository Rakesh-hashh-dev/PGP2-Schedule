import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Hero from "./Hero.jsx";
import { isAttendanceClass } from "../lib/attendanceSession.js";

const lesson = { type: "class", date: "2026-12-25", start: "14:30", end: "16:00", code: "SM", name: "Marketing", section: "A" };
function dashboard(last) {
  return renderToStaticMarkup(<Hero now={new Date("2026-12-25T19:00:00+05:30")}
    todayISO={lesson.date} tomorrowISO="2026-12-26" next={{ ...lesson, date: "2026-12-26" }}
    todayList={[last]} onMarkAttendance={() => {}} />);
}

describe("Dashboard attendance eligibility", () => {
  it.each([{ type: "holiday", name: "Christmas", code: "" }, { type: "holiday" },
    { type: "break" }, { type: "exam" }, { type: "cancelled" }, { session: "Quiz" },
    { name: "Mid-term" }, { code: "" }])("skips %o", override => {
    const row = { ...lesson, ...override };
    expect(isAttendanceClass(row)).toBe(false);
    expect(dashboard(row)).not.toContain("Did you attend");
  });
  it("retains attendance for a normal class", () => {
    expect(dashboard(lesson)).toContain("Did you attend Marketing?");
  });
});
