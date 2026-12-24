import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { joinWithLogin } from "./realtimeLogin.js";

// The real Supabase client over a fake socket, so joins are checked as sent.
let sockets, token, session, client;
class FakeSocket {
  constructor() { this.readyState = 0; this.sent = []; sockets.push(this); setTimeout(() => { this.readyState = 1; this.onopen?.({}); }, 5); }
  send(raw) { this.sent.push(raw); }
  close() { this.readyState = 3; this.onclose?.({ code: 1000 }); }
}
const joins = () => sockets.flatMap(s => s.sent).map(raw => JSON.parse(raw))
  .map(m => Array.isArray(m) ? { topic: m[2], event: m[3], payload: m[4] } : m).filter(m => m.event === "phx_join");

beforeEach(() => {
  vi.useFakeTimers();
  sockets = []; token = async () => "student-login"; session = false;
  client = joinWithLogin(createClient("https://example.invalid", "public-key", {
    accessToken: async () => (session ? token() : null), realtime: { transport: FakeSocket },
  }), () => session);
});
afterEach(() => { client.realtime.disconnect(); vi.useRealTimers(); });

it("joins with the student's login when the session appeared after start-up", async () => {
  await vi.advanceTimersByTimeAsync(0);
  session = true;
  token = () => new Promise(resolve => setTimeout(() => resolve("student-login"), 300));
  client.channel("profile").on("broadcast", { event: "x" }, () => {}).subscribe();
  client.channel("notifications").on("broadcast", { event: "x" }, () => {}).subscribe();
  await vi.advanceTimersByTimeAsync(1000);
  expect(joins().map(j => [j.topic, j.payload.access_token])).toEqual([
    ["realtime:profile", "student-login"], ["realtime:notifications", "student-login"],
  ]);
});

it("joins right away when signed out", async () => {
  client.channel("public").subscribe();
  await vi.advanceTimersByTimeAsync(50);
  expect(joins()).toHaveLength(1);
});

it("does not join a channel that closed while the login was loading", async () => {
  await vi.advanceTimersByTimeAsync(0);
  session = true;
  token = () => new Promise(resolve => setTimeout(() => resolve("student-login"), 300));
  const channel = client.channel("chat");
  channel.subscribe();
  void client.removeChannel(channel);
  await vi.advanceTimersByTimeAsync(1000);
  expect(joins()).toEqual([]);
});

it("still joins if the login never arrives", async () => {
  await vi.advanceTimersByTimeAsync(0);
  session = true;
  token = () => new Promise(() => {});
  client.channel("slow").subscribe();
  await vi.advanceTimersByTimeAsync(5100);
  expect(joins()).toHaveLength(1);
});
