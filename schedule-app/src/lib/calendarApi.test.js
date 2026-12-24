import { afterEach, describe, expect, it, vi } from "vitest";
import handler, { buildCalendar, calendarEvents, validCalendarQuery } from "../../api/calendar.js";
import { cancelOverride, restoreCancelledOverride } from "../../supabase/functions/_shared/overrides.js";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("live calendar endpoint", () => {
  const payload = { CLASSES: [
    { date: "2026-10-01", code: "CRM", section: "Single", start: "10:00", end: "11:30", type: "class", name: "CRM" },
    { date: "2026-10-01", code: "ECOM", section: "B", start: "12:00", end: "13:30", type: "exam", name: "Exam" },
  ] };

  it("filters by course, section and event type", () => {
    expect(calendarEvents(payload, { courses: "CRM,ECOM", sections: "ECOM:A", exams: "0" })).toHaveLength(1);
  });

  it("shows a moved session with the other section, and ignores malformed moves", () => {
    const rows = ["A", "B"].flatMap(section => ["5 (Prof. X)", "6 (Prof. X)"].map((session, i) => (
      { date: `2027-01-0${6 + i}`, code: "SA", name: "SA", section, session, start: section === "A" ? "10:00" : "14:30", end: section === "A" ? "11:30" : "16:00", type: "class" })));
    const query = { courses: "SA", sections: "SA:A", reminder: "0" };
    const starts = moves => calendarEvents({ CLASSES: rows }, { ...query, moves }).map(e => e.start);
    expect(starts("SA:5:B")).toEqual(["14:30", "10:00"]);
    for (const bad of ["", "SA:5:A", "SA:5:C", "SA:x:B", "FRM:5:B", "SA:99:B", "SA:5:B:z"]) expect(starts(bad), bad).toEqual(["10:00", "10:00"]);
    const ics = buildCalendar(calendarEvents({ CLASSES: rows }, { ...query, moves: "SA:5:B" }), query);
    expect(ics).toContain("UID:20270106-SA-143000-B@termflow.tech");
    expect(ics).toContain("DESCRIPTION:Section B");
    expect(validCalendarQuery({ ...query, moves: "SA:5:B" })).toBe(true);
    expect(validCalendarQuery({ ...query, moves: "x".repeat(1300) })).toBe(false);
  });

  it("adds attendance links to classes only, filed under the student's own section", () => {
    const rows = [
      { date: "2027-01-06", code: "SA", name: "SA", section: "A", session: "5 (Prof. X)", start: "10:00", end: "11:30", type: "class" },
      { date: "2027-01-06", code: "SA", name: "SA", section: "B", session: "5 (Prof. X)", start: "14:30", end: "16:00", type: "class" },
      { date: "2027-02-01", code: "SA", name: "SA", section: "A", session: "MID TERM", start: "10:00", end: "11:30", type: "class" },
    ];
    const query = { courses: "SA", sections: "SA:A", moves: "SA:5:B", reminder: "0" };
    const links = { registroUrl: "https://registro.test/a" };
    const ics = buildCalendar(calendarEvents({ CLASSES: rows }, query), query, links);
    expect(ics.match(/Mark attendance/g)).toHaveLength(1);
    expect(ics).toContain("DESCRIPTION:Section B\\n\\nMark attendance: https://pgp2.termflow.tech/?view=attendance&attend=2027-01-06_14%3A30_SA_A\\nOfficial record (Registro): https://registro.test/a");
    expect(buildCalendar(calendarEvents({ CLASSES: rows }, query), query)).not.toContain("attend=");
  });

  it("follows the admin attendance switches", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://supabase.invalid");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "test-public-key");
    const body = async flags => {
      vi.stubGlobal("fetch", async url => {
        if (new URL(url).hostname === "script.google.com") return Response.json({ CLASSES: [event()] });
        return Response.json(new URL(url).pathname.endsWith("overrides") ? {} : flags);
      });
      const get = requestResponse();
      await handler(get.request, get.response);
      return get.response.send.mock.calls[0][0];
    };
    expect(await body({})).toMatch(/attend=2026-10-01_10%3A00_CRM_A\\nOfficial record \(Registro\): https:\/\/registro/);
    expect(await body({ enableRegistroSync: false })).not.toContain("Registro");
    expect(await body({ enableAttendance: false })).not.toContain("Mark attendance");
  });

  it("creates a valid calendar with a reminder", () => {
    const ics = buildCalendar(payload.CLASSES.slice(0, 1), { reminder: "30" });
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("TRIGGER:-PT30M");
    expect(ics).toContain("DTSTART;TZID=Asia/Kolkata:20261001T100000");
    expect(ics).toContain("BEGIN:VTIMEZONE");
    expect(ics).toMatch(/DTSTAMP:\d{8}T\d{6}Z/);
  });

  it("rejects empty, oversized and malformed subscription options", () => {
    expect(validCalendarQuery({ courses: "CRM,ECOM", sections: "ECOM:A", reminder: "30" })).toBe(true);
    expect(validCalendarQuery({ courses: "" })).toBe(false);
    expect(validCalendarQuery({ courses: "CRM<script>" })).toBe(false);
    expect(validCalendarQuery({ courses: Array.from({ length: 33 }, (_, index) => `C${index}`).join(",") })).toBe(false);
    expect(validCalendarQuery({ courses: "CRM", reminder: "99999" })).toBe(false);
  });

  const date = "2026-10-01";
  const event = (values = {}) => ({ date, type: "class", code: "CRM", name: "CRM", section: "A", start: "10:00", end: "11:30", room: "R1", ...values });
  const options = { courses: "CRM,LAB", sections: "CRM:A,LAB:A", reminder: "0" };
  const sync = (rows, overrides, query = options, metadata = {}) => buildCalendar(calendarEvents({ CLASSES: rows, ...metadata }, query, { [date]: overrides }), query);

  it("keeps each original UID through admin time/room changes, cancellation and restoration", () => {
    const rows = [event(), event({ start: "12:00", end: "13:30" }), event({ section: "B" })];
    const key = "CRM_A@10:00";
    const originalUid = "UID:20261001-CRM-100000-A@termflow.tech";
    const laterUid = "UID:20261001-CRM-120000-A@termflow.tech";
    const move = { start: "10:30", end: "12:00", room: "R7" };
    const base = sync(rows, {});
    expect(base).toContain(originalUid);
    expect(base).toContain(laterUid);
    expect(base).not.toContain("100000-B@");
    expect(base).not.toContain("BEGIN:VALARM");
    const moved = sync(rows, { [key]: move });
    expect(moved).toContain(originalUid);
    expect(moved).toContain("DTSTART;TZID=Asia/Kolkata:20261001T103000");
    expect(moved).toContain("LOCATION:R7");
    expect(moved).not.toContain("UID:20261001-CRM-103000-A@termflow.tech");
    for (const visibility of ["show", "hide"]) {
      const cancelled = cancelOverride(move, visibility);
      const ics = sync(rows, { [key]: cancelled });
      expect(ics).not.toContain(originalUid);
      expect(ics).toContain(laterUid);
      expect(sync(rows, { [key]: restoreCancelledOverride(cancelled) })).toContain(originalUid);
    }
  });

  it("anchors added sessions to the override key even when edited or restored", () => {
    const key = "LAB_A@10:00";
    const addition = { type: "class", name: "Guest lecture", start: "10:00", end: "11:30", room: "L1" };
    const added = sync([], { [key]: addition });
    const uid = added.split("\r\n").find(line => line.startsWith("UID:"));
    expect(uid).toBe("UID:20261001-override-LAB_A%4010%3A00@termflow.tech");
    const moved = { ...addition, start: "11:30", end: "13:00", room: "L2" };
    expect(sync([], { [key]: moved })).toContain(uid);
    expect(sync([], { [key]: { ...moved, name: undefined } })).not.toContain("BEGIN:VEVENT");
    const cancelled = cancelOverride(moved, "hide");
    expect(sync([], { [key]: cancelled })).not.toContain("BEGIN:VEVENT");
    expect(sync([], { [key]: restoreCancelledOverride(cancelled) })).toContain(uid);
  });

  it("normalizes aggregate sections and exams before applying subscription filters", () => {
    const rows = [
      event({ section: "B" }), event(),
      event({ date: "2026-12-11", slot: 0, start: "08:00", end: "13:30" }),
      event({ code: "", type: "exam", name: "Term Registration", start: "15:00" }),
      event({ code: "CRM", type: "break", name: "Lunch", start: "11:45" }),
      event({ code: "LAB-2\n(Guest Session)", name: "Lab", section: "A", start: "14:00" }),
    ];
    const metadata = { LEGEND: { CRM: {}, LAB: {} }, COMBINED_SECTIONS: ["CRM"] };
    const onlyClasses = sync(rows, {}, { ...options, exams: ["0"] }, metadata);
    expect(onlyClasses.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(onlyClasses).toContain("UID:20261001-CRM-100000-A@termflow.tech");
    expect(onlyClasses).not.toContain("100000-B@");
    const onlyExams = sync(rows, {}, { ...options, classes: "0" }, metadata);
    expect(onlyExams.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(onlyExams).toContain("20261211T080000");
    expect(onlyExams).toContain("Term Registration");
  });

  function requestResponse(method = "GET") {
    const headers = new Map();
    const response = {
      setHeader: (key, value) => headers.set(key, value),
      status: vi.fn(() => response),
      json: vi.fn(),
      send: vi.fn(),
    };
    return { request: { method, query: options }, response, headers };
  }

  it("reads the published overrides through the public functions for GET and HEAD", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://supabase.invalid");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "test-public-key");
    const fetch = vi.fn(async (url, opts) => {
      if (new URL(url).hostname === "script.google.com") return Response.json({ CLASSES: [event()] });
      expect(opts.headers.apikey).toBe("test-public-key");
      const { pathname } = new URL(url);
      expect(pathname).toMatch(/^\/rest\/v1\/rpc\/published_(class_overrides|calendar_switches)$/);
      return Response.json(pathname.endsWith("overrides") ? { [date]: { "CRM_A@10:00": { room: "R3" } } } : {});
    });
    vi.stubGlobal("fetch", fetch);
    const get = requestResponse();
    await handler(get.request, get.response);
    expect(get.response.status).toHaveBeenCalledWith(200);
    expect(get.response.send.mock.calls[0][0]).toContain("LOCATION:R3");
    expect(get.headers.get("Content-Type")).toContain("text/calendar");
    const head = requestResponse("HEAD");
    await handler(head.request, head.response);
    expect(head.response.status).toHaveBeenCalledWith(200);
    expect(head.response.send).toHaveBeenCalledWith("");
  });

  it("reads the config row directly while the public functions do not exist yet", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://supabase.invalid");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "test-public-key");
    vi.stubGlobal("fetch", async url => {
      const { hostname, pathname, searchParams } = new URL(url);
      if (hostname === "script.google.com") return Response.json({ CLASSES: [event()] });
      if (pathname.includes("/rpc/")) return Response.json({ code: "PGRST202" }, { status: 404 });
      expect(searchParams.get("id")).toBe("eq.global");
      return Response.json([{ flags: { classOverrides: { [date]: { "CRM_A@10:00": { room: "R4" } } } } }]);
    });
    const get = requestResponse();
    await handler(get.request, get.response);
    expect(get.response.status).toHaveBeenCalledWith(200);
    expect(get.response.send.mock.calls[0][0]).toContain("LOCATION:R4");
  });

  it("fails rather than publish without overrides when the config row is missing", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://supabase.invalid");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "test-public-key");
    vi.stubGlobal("fetch", async url => Response.json(new URL(url).hostname === "script.google.com" ? { CLASSES: [event()] } : null));
    const get = requestResponse();
    await handler(get.request, get.response);
    expect(get.response.status).toHaveBeenCalledWith(503);
  });

  it("returns a retryable failure if the published config cannot be verified", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://supabase.invalid");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "test-public-key");
    vi.stubGlobal("fetch", async url => new URL(url).hostname === "script.google.com"
      ? Response.json({ CLASSES: [event()] })
      : Response.json({ error: "unavailable" }, { status: 503 }));
    const get = requestResponse();
    await handler(get.request, get.response);
    expect(get.response.status).toHaveBeenCalledWith(503);
    expect(get.headers.get("Cache-Control")).toBe("no-store");
    expect(get.response.send).not.toHaveBeenCalled();
  });
});
