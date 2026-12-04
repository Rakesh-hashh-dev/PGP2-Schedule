import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("./supabase.js", () => ({ supabase: { from: mocks.from } }));

const KEY = "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";
async function load(vapid = KEY) {
  vi.resetModules();
  vi.stubEnv("VITE_VAPID_PUBLIC_KEY", vapid);
  return import("./push.js");
}
function setBrowser({ sw = true, pm = true, notif = true, ua = "Mozilla/5.0 (Windows NT 10.0)", platform = "Win32", touch = 0, standalone = false, mq = false, permission = "granted" } = {}) {
  const navigator = { userAgent: ua, platform, maxTouchPoints: touch, standalone };
  if (sw) navigator.serviceWorker = { ready: Promise.resolve(globalThis.__reg) };
  vi.stubGlobal("navigator", navigator);
  const win = { matchMedia: () => ({ matches: mq }), navigator };
  if (pm) win.PushManager = function () {};
  if (notif) { win.Notification = { permission, requestPermission: vi.fn().mockResolvedValue(permission), maxActions: 2 }; vi.stubGlobal("Notification", win.Notification); }
  else vi.stubGlobal("Notification", undefined);
  vi.stubGlobal("window", win);
}
function registration(existing = null) {
  const sub = existing;
  return { pushManager: { getSubscription: vi.fn().mockResolvedValue(sub), subscribe: vi.fn() }, showNotification: vi.fn().mockResolvedValue(undefined) };
}
const fakeSub = (keys = { p256dh: "p", auth: "a" }) => ({ endpoint: "https://push.example/1", toJSON: () => ({ keys }), unsubscribe: vi.fn().mockResolvedValue(true) });
function upsertDb(error = null) {
  const upsert = vi.fn().mockResolvedValue({ error });
  mocks.from.mockReturnValue({ upsert });
  return upsert;
}

beforeEach(() => { mocks.from.mockReset(); globalThis.__reg = registration(); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); delete globalThis.__reg; });

describe("capability detection", () => {
  it("needs service worker, PushManager and Notification", async () => {
    setBrowser(); expect((await load()).pushSupported()).toBe(true);
    setBrowser({ sw: false }); expect((await load()).pushSupported()).toBe(false);
    setBrowser({ pm: false }); expect((await load()).pushSupported()).toBe(false);
    setBrowser({ notif: false }); expect((await load()).pushSupported()).toBe(false);
  });
  it("pushBlockReason prioritises unconfigured, then iOS install, then unsupported", async () => {
    setBrowser(); expect((await load("")).pushBlockReason()).toBe("unconfigured");
    setBrowser(); expect((await load()).pushBlockReason()).toBeNull();
    setBrowser({ sw: false, pm: false, ua: "iPhone" }); expect((await load()).pushBlockReason()).toBe("ios-install");
    setBrowser({ sw: false, pm: false, ua: "iPhone", standalone: true }); expect((await load()).pushBlockReason()).toBe("unsupported");
    setBrowser({ sw: false, pm: false }); expect((await load()).pushBlockReason()).toBe("unsupported");
  });
  it("detects iPadOS as MacIntel with touch", async () => {
    setBrowser({ platform: "MacIntel", touch: 5 }); expect((await load()).isIOS()).toBe(true);
    setBrowser({ platform: "MacIntel", touch: 0 }); expect((await load()).isIOS()).toBe(false);
  });
  it("isStandalone honours display-mode and navigator.standalone", async () => {
    setBrowser({ mq: true }); expect((await load()).isStandalone()).toBe(true);
    setBrowser({ standalone: true }); expect((await load()).isStandalone()).toBe(true);
    setBrowser(); expect((await load()).isStandalone()).toBe(false);
  });
});

describe("subscriptions", () => {
  it("getPushSubscription is null when unsupported", async () => {
    setBrowser({ pm: false }); expect(await (await load()).getPushSubscription()).toBeNull();
  });
  it("syncPushSubscription upserts the endpoint for the user", async () => {
    globalThis.__reg = registration(fakeSub()); setBrowser();
    const upsert = upsertDb();
    const sub = await (await load()).syncPushSubscription("u1");
    expect(sub.endpoint).toBe("https://push.example/1");
    expect(mocks.from).toHaveBeenCalledWith("push_subscriptions");
    expect(upsert).toHaveBeenCalledWith({ endpoint: "https://push.example/1", user_id: "u1", p256dh: "p", auth: "a" }, { onConflict: "endpoint" });
  });
  it("syncPushSubscription does nothing without a user, subscription or granted permission", async () => {
    globalThis.__reg = registration(fakeSub()); setBrowser(); const m = await load();
    expect(await m.syncPushSubscription(null)).toBeNull();
    setBrowser({ permission: "denied" }); expect(await (await load()).syncPushSubscription("u1")).toBeNull();
    globalThis.__reg = registration(null); setBrowser(); expect(await (await load()).syncPushSubscription("u1")).toBeNull();
    expect(mocks.from).not.toHaveBeenCalled();
  });
  it("syncPushSubscription reports missing keys and database errors", async () => {
    globalThis.__reg = registration(fakeSub({})); setBrowser();
    await expect((await load()).syncPushSubscription("u1")).rejects.toThrow(/keys are missing/);
    globalThis.__reg = registration(fakeSub()); setBrowser(); upsertDb({ message: "rls" });
    await expect((await load()).syncPushSubscription("u1")).rejects.toThrow("Could not sync push subscription: rls");
  });
  it("subscribeToPush validates support, config and permission", async () => {
    setBrowser({ pm: false }); await expect((await load()).subscribeToPush("u")).rejects.toThrow(/not supported/);
    setBrowser(); await expect((await load("")).subscribeToPush("u")).rejects.toThrow(/not configured/);
    setBrowser({ permission: "denied" }); await expect((await load()).subscribeToPush("u")).rejects.toThrow(/denied/);
  });
  it("subscribeToPush creates a subscription with a decoded VAPID key, then syncs it", async () => {
    const reg = registration(null); globalThis.__reg = reg; setBrowser();
    reg.pushManager.subscribe.mockImplementation(async () => { reg.pushManager.getSubscription.mockResolvedValue(fakeSub()); });
    upsertDb();
    await (await load()).subscribeToPush("u1");
    const arg = reg.pushManager.subscribe.mock.calls[0][0];
    expect(arg.userVisibleOnly).toBe(true);
    expect(arg.applicationServerKey).toBeInstanceOf(Uint8Array);
    expect(arg.applicationServerKey).toHaveLength(65);
    expect(arg.applicationServerKey[0]).toBe(4);
  });
  it("subscribeToPush reuses an existing browser subscription", async () => {
    const reg = registration(fakeSub()); globalThis.__reg = reg; setBrowser(); upsertDb();
    await (await load()).subscribeToPush("u1");
    expect(reg.pushManager.subscribe).not.toHaveBeenCalled();
  });
  it("unsubscribeFromPush removes the cloud row and unsubscribes locally even if cleanup throws", async () => {
    const sub = fakeSub(); globalThis.__reg = registration(sub); setBrowser();
    mocks.from.mockImplementation(() => { throw new Error("offline"); });
    await (await load()).unsubscribeFromPush();
    expect(sub.unsubscribe).toHaveBeenCalled();
  });
});

describe("showTestNotification", () => {
  it("shows a local notification capped at the browser's max actions", async () => {
    const reg = registration(); globalThis.__reg = reg; setBrowser();
    await (await load()).showTestNotification();
    const [title, opts] = reg.showNotification.mock.calls[0];
    expect(title).toBe("Test notification displayed");
    expect(opts.tag).toBe("termflow-test");
    expect(opts.actions.length).toBeLessThanOrEqual(2);
  });
});

describe("reminder prefs", () => {
  const selectRow = data => mocks.from.mockReturnValue({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data }) }) }) });
  it("defaults when no row exists", async () => {
    setBrowser(); selectRow(null);
    expect(await (await load()).getReminderPrefs("u")).toEqual({ enabled: true, leadMinutes: 30, dailySummary: false, summaryTime: "07:20", cancellationAlerts: true });
  });
  it("keeps explicit false/0-like values rather than defaulting them", async () => {
    setBrowser(); selectRow({ class_reminders: false, cancellation_alerts: false, daily_summary: true, lead_minutes: 15, summary_time: "06:00" });
    expect(await (await load()).getReminderPrefs("u")).toEqual({ enabled: false, leadMinutes: 15, dailySummary: true, summaryTime: "06:00", cancellationAlerts: false });
  });
  it("setReminderPrefs retries without cancellation_alerts when the column is missing", async () => {
    setBrowser();
    const upsert = vi.fn().mockResolvedValueOnce({ error: { code: "PGRST204", message: "x" } }).mockResolvedValueOnce({ error: null });
    mocks.from.mockReturnValue({ upsert });
    await (await load()).setReminderPrefs("u", { enabled: true, leadMinutes: 15 });
    expect(upsert.mock.calls[0][0]).toHaveProperty("cancellation_alerts", true);
    expect(upsert.mock.calls[1][0]).not.toHaveProperty("cancellation_alerts");
    expect(upsert.mock.calls[1][0]).toMatchObject({ class_reminders: true, lead_minutes: 15, summary_time: "07:20", daily_summary: false });
  });
  it("setReminderPrefs surfaces other errors", async () => {
    setBrowser(); mocks.from.mockReturnValue({ upsert: vi.fn().mockResolvedValue({ error: { message: "denied" } }) });
    await expect((await load()).setReminderPrefs("u", { enabled: true, leadMinutes: 30 })).rejects.toThrow("Could not save reminder settings: denied");
  });
});

describe("full prefs matrix", () => {
  const selectRow = data => mocks.from.mockReturnValue({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data }) }) }) });
  it("overlays the prefs JSON on legacy columns and quiet hours", async () => {
    setBrowser();
    selectRow({ class_reminders: true, lead_minutes: 60, prefs: { class_reminder: { lead: 15 }, daily_summary: { push: true } }, quiet_start: "22:00", quiet_end: "07:00" });
    const p = await (await load()).getFullPrefs("u");
    expect(p.class_reminder).toEqual({ push: true, inapp: true, lead: 15 });
    expect(p.daily_summary).toMatchObject({ push: true, time: "07:20" });
    expect([p.quiet_start, p.quiet_end]).toEqual(["22:00", "07:00"]);
  });
  it("setFullPrefs mirrors legacy columns and persists quiet hours", async () => {
    setBrowser(); const upsert = vi.fn().mockResolvedValue({ error: null }); mocks.from.mockReturnValue({ upsert });
    await (await load()).setFullPrefs("u", { class_reminder: { push: false, lead: 60 }, daily_summary: { push: true, time: "06:30" }, quiet_start: "23:00" });
    const row = upsert.mock.calls[0][0];
    expect(row).toMatchObject({ class_reminders: false, lead_minutes: 60, daily_summary: true, summary_time: "06:30", quiet_start: "23:00", quiet_end: null });
    expect(row.prefs.class_reminder).toEqual({ push: false, inapp: true, lead: 60 });
  });
  it("setFullPrefs refuses to silently drop a festive opt-out on a pre-migration schema", async () => {
    setBrowser(); mocks.from.mockReturnValue({ upsert: vi.fn().mockResolvedValue({ error: { code: "PGRST204", message: "column" } }) });
    await expect((await load()).setFullPrefs("u", { festive_greeting: { push: false } })).rejects.toThrow(/Festive greeting/);
  });
  it("setFullPrefs falls back to legacy columns otherwise", async () => {
    setBrowser();
    const upsert = vi.fn().mockResolvedValueOnce({ error: { code: "PGRST204", message: "column" } }).mockResolvedValueOnce({ error: null });
    mocks.from.mockReturnValue({ upsert });
    await (await load()).setFullPrefs("u", {});
    expect(upsert.mock.calls[1][0]).not.toHaveProperty("prefs");
  });
});
