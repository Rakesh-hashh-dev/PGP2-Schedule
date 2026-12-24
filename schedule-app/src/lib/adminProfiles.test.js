import { describe, expect, it } from "vitest";
import { ProfileWriteRefused, moveStudentSection, resetSetup, updateStudentCourses, withoutCourseKey } from "./adminProfiles.js";

// `rows` and `rpcErrors` are consumed one per read / save; the last row repeats.
function fakeClient({ rows, readError = null, rpcErrors = [] }) {
  const writes = [];
  let reads = 0;
  return {
    writes,
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: rows[Math.min(reads++, rows.length - 1)], error: readError }) }) }),
    }),
    rpc: async (name, args) => {
      writes.push({ name, ...args });
      return { error: rpcErrors.shift() ?? null };
    },
  };
}
const stale = { code: "PT409", message: "changed" };

describe("updateStudentCourses", () => {
  it("saves through the RPC, naming the courses it read", async () => {
    const courses = { DM: "A", _status: { text: "new" } };
    const client = fakeClient({ rows: [{ courses }] });
    const result = await updateStudentCourses(client, "u1", c => ({ ...c, DM: "B" }));
    expect(client.writes).toEqual([{ name: "admin_save_student_courses", p_user: "u1", p_expected: courses, p_courses: { DM: "B", _status: { text: "new" } } }]);
    expect(result.changed).toBe(true);
  });

  it("re-applies the edit to newer data when the student saved in between", async () => {
    const client = fakeClient({ rows: [{ courses: { DM: "A" } }, { courses: { DM: "A", FT: "A" } }], rpcErrors: [stale] });
    const result = await updateStudentCourses(client, "u1", c => ({ ...c, DM: "B" }));
    expect(client.writes).toHaveLength(2);
    expect(client.writes[1].p_expected).toEqual({ DM: "A", FT: "A" });
    expect(result.courses).toEqual({ DM: "B", FT: "A" });
  });

  it("gives up after three attempts", async () => {
    const client = fakeClient({ rows: [{ courses: {} }], rpcErrors: [stale, stale, stale] });
    await expect(updateStudentCourses(client, "u1", () => ({ DM: "B" }))).rejects.toThrow("kept changing");
    expect(client.writes).toHaveLength(3);
  });

  it("reports a refused write", async () => {
    const client = fakeClient({ rows: [{ courses: {} }], rpcErrors: [{ code: "42501", message: "no" }] });
    await expect(updateStudentCourses(client, "u1", () => ({}))).rejects.toBeInstanceOf(ProfileWriteRefused);
  });

  it("reports a missing profile, at read or at save", async () => {
    await expect(updateStudentCourses(fakeClient({ rows: [null] }), "u1", c => c)).rejects.toThrow("not found");
    const gone = fakeClient({ rows: [{ courses: {} }], rpcErrors: [{ code: "P0002", message: "x" }] });
    await expect(updateStudentCourses(gone, "u1", () => ({}))).rejects.toThrow("not found");
  });

  it("surfaces read and save errors", async () => {
    await expect(updateStudentCourses(fakeClient({ rows: [null], readError: { message: "offline" } }), "u1", c => c)).rejects.toThrow("offline");
    await expect(updateStudentCourses(fakeClient({ rows: [{ courses: {} }], rpcErrors: [{ message: "denied" }] }), "u1", () => ({}))).rejects.toThrow("denied");
  });

  it("does not write when nothing changes", async () => {
    const client = fakeClient({ rows: [{ courses: { DM: "A" } }] });
    expect((await updateStudentCourses(client, "u1", c => c)).changed).toBe(false);
    expect(client.writes).toEqual([]);
  });
});

describe("admin edits", () => {
  it("removes one key and marks it so the device drops its cache too", () => {
    const next = withoutCourseKey("_registro")({ DM: "A", _registro: {} });
    expect(next).toEqual({ DM: "A", _adminReset: { registro: expect.any(String) } });
    expect(withoutCourseKey("_status")(next)._adminReset).toEqual({ registro: expect.any(String), status: expect.any(String) });
  });

  it("resets setup to markers only, never null", () => {
    const at = expect.any(String);
    expect(resetSetup({ DM: "A", _status: {}, _enrolledTerm: "VI" })).toEqual({ _adminReset: { setup: at, registro: at, status: at } });
    expect(resetSetup(null)).toEqual({ _adminReset: { setup: at, registro: at, status: at } });
  });

  it("keeps past terms when resetting setup", () => {
    const archived = { IV: { SM: "A" }, V: { DM: "A" } };
    expect(resetSetup({ FT: "B", _enrolledTerm: "VI", _archivedCourses: archived })._archivedCourses).toEqual(archived);
    // Still on last term's picks: archive them instead of losing them.
    expect(resetSetup({ DM: "A", _enrolledTerm: "V" })._archivedCourses).toEqual({ V: { DM: "A" } });
    // This term's picks are never filed under last term.
    expect(resetSetup({ FT: "B", _enrolledTerm: "VI" })._archivedCourses).toBeUndefined();
  });

  it("pins moved sections so the roster sync keeps them", () => {
    const edit = moveStudentSection("B", { DM: ["A", "B"], FT: ["Single"] });
    expect(edit({ DM: "A", FT: "Single", _manualSections: ["SM"] })).toEqual({
      DM: "B", FT: "Single", _manualSections: ["SM", "DM"], _adminReset: { sections: expect.any(String) },
    });
    const unchanged = { DM: "B" };
    expect(edit(unchanged)).toBe(unchanged);
    expect(edit(null)).toBe(null);
  });
});
