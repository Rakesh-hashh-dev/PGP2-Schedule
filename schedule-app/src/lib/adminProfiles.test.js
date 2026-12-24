import { describe, expect, it } from "vitest";
import { ProfileWriteRefused, updateStudentCourses, withoutCourseKey } from "./adminProfiles.js";

function fakeClient({ row, readError = null, updated = [{ user_id: "u1" }], updateError = null }) {
  const writes = [];
  return {
    writes,
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error: readError }) }) }),
      update: payload => { writes.push(payload); return { eq: () => ({ select: async () => ({ data: updated, error: updateError }) }) }; },
    }),
  };
}

describe("updateStudentCourses", () => {
  it("edits the stored courses, not a stale copy", async () => {
    const client = fakeClient({ row: { courses: { DM: "A", _status: { text: "new" } } } });
    const result = await updateStudentCourses(client, "u1", courses => ({ ...courses, DM: "B" }));
    expect(client.writes).toEqual([{ courses: { DM: "B", _status: { text: "new" } } }]);
    expect(result.changed).toBe(true);
  });

  it("reports a refused write, which the database returns as zero rows", async () => {
    const client = fakeClient({ row: { courses: { DM: "A" } }, updated: [] });
    await expect(updateStudentCourses(client, "u1", () => null)).rejects.toBeInstanceOf(ProfileWriteRefused);
  });

  it("surfaces read and write errors", async () => {
    await expect(updateStudentCourses(fakeClient({ row: null, readError: { message: "offline" } }), "u1", c => c)).rejects.toThrow("offline");
    await expect(updateStudentCourses(fakeClient({ row: { courses: {} }, updateError: { message: "denied" } }), "u1", () => null)).rejects.toThrow("denied");
    await expect(updateStudentCourses(fakeClient({ row: null }), "u1", c => c)).rejects.toThrow("not found");
  });

  it("does not write when nothing changes", async () => {
    const client = fakeClient({ row: { courses: { DM: "A" } } });
    expect((await updateStudentCourses(client, "u1", c => c)).changed).toBe(false);
    expect(client.writes).toEqual([]);
  });

  it("removes one key and passes extra columns along", async () => {
    const client = fakeClient({ row: { courses: { DM: "A", _registro: {} } } });
    await updateStudentCourses(client, "u1", withoutCourseKey("_registro"), { registro_sync: null });
    expect(client.writes).toEqual([{ courses: { DM: "A" }, registro_sync: null }]);
  });
});
