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

// Keys the runtime knows about. NOTE (2026-12-05): hosted projects now inject
// an internal key into SUPABASE_SERVICE_ROLE_KEY that matches NEITHER the
// legacy service_role JWT nor the dashboard `sb_secret_` key, so an exact
// match alone rejects every real cron caller. It stays as a fast path only.
function runtimeSecretKeys(): string[] {
  const keys = [Deno.env.get("SB_SERVICE_ROLE_KEY"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")];
  try {
    const parsed = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
    if (parsed && typeof parsed === "object") keys.push(...Object.values(parsed).map(String));
  } catch { /* not JSON — ignore */ }
  return keys.filter(Boolean) as string[];
}

// Positive results only, per isolate (tokens are long-lived cron keys).
const verifiedServiceTokens = new Set<string>();

// True when the bearer token is a service-role / secret key. Fast path: exact
// match with a runtime key. Otherwise Supabase Auth validates it — the admin
// users endpoint answers 200 only for service-role JWTs and `sb_secret_` keys.
export async function isServiceRole(req: Request): Promise<boolean> {
  const token = bearerToken(req);
  if (!token) return false;
  if (runtimeSecretKeys().some((k) => safeEqual(token, k))) return true;
  if (verifiedServiceTokens.has(token)) return true;
  const url = Deno.env.get("SB_URL") ?? Deno.env.get("SUPABASE_URL") ?? "";
  if (!url) return false;
  try {
    const res = await fetch(`${url}/auth/v1/admin/users?page=1&per_page=1`, {
      headers: { apikey: token, Authorization: `Bearer ${token}` },
    });
    await res.body?.cancel();
    if (res.ok) {
      verifiedServiceTokens.add(token);
      return true;
    }
  } catch { /* network error → treat as unauthenticated */ }
  return false;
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
