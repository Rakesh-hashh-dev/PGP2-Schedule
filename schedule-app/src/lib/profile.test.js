import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ row: null, error: null, writes: [] }));
vi.mock("./supabase.js", () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: db.error ? null : db.row, error: db.error }) }) }),
      upsert: async payload => { db.writes.push(payload.courses); db.row = { courses: payload.courses }; return { error: null }; },
    }),
  },
}));

import { pushProfile, pushReadState, setNotifPrefs, syncProfileFromCloud } from "./profile.js";
import { resetSetup, withoutCourseKey } from "./adminProfiles.js";
import { TERM } from "../data/schedule.js";

const store = new Map();
vi.stubGlobal("localStorage", {
  getItem: k => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k),
});

const OLD = { DM: "A" };
const LIVE = { FT: "A", _enrolledTerm: TERM.number };
function seedDevice() {
  store.set("pgp2.setup", JSON.stringify({ courses: OLD }));
  store.set("pgp2.registro-sync", JSON.stringify({ syncedAt: 1 }));
  store.set("pgp2.my-status", JSON.stringify({ text: "Chai" }));
}
let n = 0;
let user;
beforeEach(() => {
  store.clear();
  Object.assign(db, { row: null, error: null, writes: [] });
  user = `u${++n}`;
  seedDevice();
});

describe("syncProfileFromCloud after an admin reset", () => {
  it("sends the student to onboarding and does not re-upload the old setup", async () => {
    db.row = { courses: resetSetup(OLD) };
    for (let load = 0; load < 2; load++) {
      expect(await syncProfileFromCloud(user)).toMatchObject({ courses: null, setupReset: true });
    }
    expect(db.writes).toEqual([]);
    expect(store.has("pgp2.setup")).toBe(false);
    expect(store.has("pgp2.registro-sync")).toBe(false);
    expect(store.has("pgp2.my-status")).toBe(false);
  });

  it("uploads a setup made after the reset if its save failed, keeping the marker", async () => {
    db.row = { courses: resetSetup(OLD) };
    await syncProfileFromCloud(user);
    store.set("pgp2.setup", JSON.stringify({ courses: { FT: "B" } }));
    expect((await syncProfileFromCloud(user)).courses).toEqual({ FT: "B" });
    expect(db.writes[0]).toMatchObject({ FT: "B", _adminReset: db.row.courses._adminReset });
    expect((await syncProfileFromCloud(user)).courses).toEqual({ FT: "B" });
  });

  it("clears cached Registro data once and keeps courses", async () => {
    db.row = { courses: withoutCourseKey("_registro")({ ...OLD, _registro: { syncedAt: 1 } }) };
    expect(await syncProfileFromCloud(user)).toMatchObject({ courses: OLD, registroReset: true });
    expect(store.has("pgp2.registro-sync")).toBe(false);
    expect(store.has("pgp2.my-status")).toBe(true);
    store.set("pgp2.registro-sync", "{}");
    expect((await syncProfileFromCloud(user)).registroReset).toBe(false);
    expect(store.has("pgp2.registro-sync")).toBe(true);
  });

  it("clears a cached status", async () => {
    db.row = { courses: withoutCourseKey("_status")({ ...OLD, _status: { text: "Chai" } }) };
    await syncProfileFromCloud(user);
    expect(store.has("pgp2.my-status")).toBe(false);
    expect(store.has("pgp2.setup")).toBe(true);
  });

  it("treats a row holding only a Registro marker as empty, not as a reset", async () => {
    db.row = { courses: withoutCourseKey("_registro")({}) };
    expect((await syncProfileFromCloud(user)).courses).toEqual(OLD);
    expect(db.writes[0]).toMatchObject(OLD);
    expect(store.has("pgp2.setup")).toBe(true);
  });

  it.each([
    ["a failed read", () => { db.error = { message: "offline" }; }],
    ["a missing row", () => { db.row = null; }],
    ["a null courses column", () => { db.row = { courses: null }; }],
    ["an empty courses object", () => { db.row = { courses: {} }; }],
  ])("never wipes anything on %s", async (_, arrange) => {
    arrange();
    expect((await syncProfileFromCloud(user)).courses).toEqual(OLD);
    expect(store.has("pgp2.setup")).toBe(true);
    expect(store.has("pgp2.registro-sync")).toBe(true);
    expect(store.has("pgp2.my-status")).toBe(true);
  });

  it("never wipes anything when signed out", async () => {
    expect((await syncProfileFromCloud(null)).courses).toEqual(OLD);
    expect(store.size).toBe(3);
  });
});

describe("pushProfile", () => {
  it("does not let a tab opened before a reset write its old courses back", async () => {
    db.row = { courses: { ...OLD } };
    await syncProfileFromCloud(user);
    db.row = { courses: resetSetup(OLD) };
    expect((await pushProfile(user, OLD)).outdated).toBe(true);
    expect(db.writes).toEqual([]);
    // Nor may the next load upload the copy left on this device.
    expect(await syncProfileFromCloud(user)).toMatchObject({ courses: null, setupReset: true });
    expect(db.writes).toEqual([]);
  });

  it("never files this term's courses under last term, before or after a reset", async () => {
    db.row = { courses: { ...LIVE } };
    await syncProfileFromCloud(user);
    await pushProfile(user, { FT: "B" });
    expect(db.row.courses._archivedCourses).toBeUndefined();
    db.row = { courses: resetSetup({ ...LIVE, _archivedCourses: { V: OLD } }) };
    expect(await syncProfileFromCloud(user)).toMatchObject({ setupReset: true, archivedCourses: { V: OLD } });
    await pushProfile(user, { FT: "B" });
    await pushProfile(user, { FT: "A" });
    expect(db.row.courses).toMatchObject({ FT: "A", _archivedCourses: { V: OLD } });
  });

  it("does not wipe courses when a side save cannot read the cloud copy", async () => {
    db.error = { message: "offline" };
    await pushReadState(user, [1], [], []);
    await setNotifPrefs(user, { mutedCourses: ["DM"] });
    expect(db.writes).toEqual([]);
  });

  it("saves normally once the reset has been synced, and keeps the marker", async () => {
    db.row = { courses: resetSetup(OLD) };
    await syncProfileFromCloud(user);
    await pushProfile(user, { FT: "B" });
    expect(db.writes[0]).toMatchObject({ FT: "B", _adminReset: db.writes[0]._adminReset });
    expect(db.writes[0]._adminReset.setup).toBeTruthy();
  });

  it("does not write when the cloud copy cannot be read", async () => {
    db.error = { message: "offline" };
    await pushProfile(user, OLD);
    expect(db.writes).toEqual([]);
  });
});
