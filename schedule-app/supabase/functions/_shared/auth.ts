// Shared request authentication for edge functions (2026-12-04 audit #7/#8).
//
// Three kinds of caller:
//  1. pg_cron / server-to-server  → `Authorization: Bearer <service-role key>`.
//  2. Admins in the app           → their Clerk session JWT; PostgREST verifies
//     it and `admin_has_capability()` decides (server-side role + expiry).
//  3. LEGACY shared secret        → `x-push-key` / `x-admin-key` == PUSH_ADMIN_SECRET.
//     Still honoured so existing cron jobs keep running until they're moved to
//     the service-role bearer (supabase/operations/cron-service-role-auth.sql).
//     Unset PUSH_ADMIN_SECRET afterwards and this path switches off entirely.
//
// Every comparison is constant-time and exact (no substring matching).

import { createClient } from "npm:@supabase/supabase-js@2";

// Constant-time string equality (length leak only).
export function safeEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const enc = new TextEncoder();
  const x = enc.encode(a), y = enc.encode(b);
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

export function bearerToken(req: Request): string {
  return (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
}

// Exact match against the runtime's service-role key(s).
export function isServiceRole(req: Request): boolean {
  const token = bearerToken(req);
  const keys = [Deno.env.get("SB_SERVICE_ROLE_KEY"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")].filter(Boolean) as string[];
  return keys.some((k) => safeEqual(token, k));
}

// Legacy shared secret (see header). `header` is x-push-key or x-admin-key.
export function hasLegacySecret(req: Request, header = "x-push-key"): boolean {
  const secret = Deno.env.get("PUSH_ADMIN_SECRET") || "";
  return safeEqual(req.headers.get(header) || "", secret);
}

// Signed-in admin holding `capability` (checked in Postgres, including role
// expiry). Returns false on any error.
export async function hasAdminCapability(req: Request, capability: string): Promise<boolean> {
  const token = bearerToken(req);
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const url = Deno.env.get("SB_URL") ?? Deno.env.get("SUPABASE_URL") ?? "";
  if (!token || !anonKey || !url) return false;
  const caller = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await caller.rpc("admin_has_capability", { p_capability: capability });
  return !error && data === true;
}
