import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import MarkPrompt from "../components/MarkPrompt.jsx";
import TomorrowSummary from "../components/TomorrowSummary.jsx";
import { useBulkMark } from "./useBulkMark.js";
import { sessionKey } from "../lib/attendance.js";
import { previewPendingSessions } from "../lib/attendanceWorkspace.js";

const cls = (code, start, end) => ({ type: "class", code, name: code, date: "2026-12-24", start, end, session: "1", section: "A", room: "A1" });
const list = [cls("SM", "08:00", "09:30"), cls("SA", "10:00", "11:30")];
const now = new Date(2026, 11, 24, 13, 0);

describe("mark all present", () => {
  it("only marks classes that have no mark yet", () => {
    const markAll = vi.fn();
    function Probe() { useBulkMark(markAll, { [sessionKey(list[0])]: "absent" }).markPresent(list); return null; }
    // Static render: state updates are ignored, the call itself is what matters.
    try { renderToStaticMarkup(<Probe />); } catch { /* setState during render */ }
    expect(markAll.mock.calls[0]).toEqual([[list[1]], "present"]);
  });

  it("is offered only when enabled and more than one class is waiting", () => {
    const html = (props) => renderToStaticMarkup(<MarkPrompt now={now} attendance={{}} markAttendance={() => {}} {...props} />);
    expect(html({ list, markAll: () => {} })).toContain("Mark all 2 present");
    expect(html({ list })).not.toContain("Mark all");
    expect(html({ list: list.slice(0, 1), markAll: () => {} })).not.toContain("Mark all");
  });
});

describe("Tomorrow brief", () => {
  it("shows first class, finish, count and time in class in one card", () => {
    const html = renderToStaticMarkup(<TomorrowSummary brief list={list} changeCount={0} todayNote={<i>today</i>} />);
    expect(html).toContain("First class");
    expect(html).toContain("<dt>Classes</dt><dd>2</dd>");
    expect(html).toContain("<dt>In class</dt><dd>3h</dd>");
    expect(html).toContain("<i>today</i>");
    expect(html).not.toContain("tmrw-summary-grid");
  });
});

describe("pending preview", () => {
  it("lists newest first across courses and keeps the last day whole", () => {
    const day = (date, start, code) => ({ ...cls(code, start, "23:00"), date });
    const pending = [day("2026-12-22", "08:00", "A"), day("2026-12-24", "08:00", "A"), day("2026-12-23", "08:00", "B"), day("2026-12-24", "10:00", "B"), day("2026-12-23", "10:00", "C")];
    expect(previewPendingSessions(pending, 3).map((s) => s.date.slice(8) + s.code)).toEqual(["24B", "24A", "23C", "23B"]);
    expect(previewPendingSessions(pending, 9)).toHaveLength(5);
  });
});
