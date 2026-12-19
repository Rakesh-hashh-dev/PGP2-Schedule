import { createClient } from "npm:@supabase/supabase-js@2";
import { createRemoteJWKSet, jwtVerify } from "npm:jose@5";

const issuer = Deno.env.get("STUDENT_ALLOCATION_CLERK_ISSUER") || "https://clerk.pgp2.termflow.tech";
const jwks = createRemoteJWKSet(new URL("/.well-known/jwks.json", issuer));
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
  "Content-Type": "application/json",
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const bearer = /^Bearer\s+(\S+)$/i.exec(req.headers.get("Authorization") || "");
  if (!bearer) return json({ error: "Unauthorized" }, 401);

  let userId: string;
  try {
    const { payload } = await jwtVerify(bearer[1], jwks, { issuer, algorithms: ["RS256"] });
    if (!payload.sub || !/^user_[A-Za-z0-9]+$/.test(payload.sub)) throw new Error("Invalid subject");
    userId = payload.sub;
  } catch {
    return json({ error: "Unauthorized" }, 401);
  }

  const body = await req.json().catch(() => null);
  const termStart = body?.termStart;
  if (typeof termStart !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(termStart)) {
    return json({ error: "A term start date is required" }, 400);
  }

  const clerkKey = Deno.env.get("CLERK_SECRET_KEY");
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!clerkKey || !url || !serviceKey) return json({ error: "Allocation unavailable" }, 503);

  try {
    const identity = await fetch(`https://api.clerk.com/v1/users/${encodeURIComponent(userId)}`, {
      headers: { Authorization: `Bearer ${clerkKey}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!identity.ok) return json({ error: "Allocation unavailable" }, 503);
    const account = await identity.json();
    const primary = account.email_addresses?.find((entry: { id: string }) => entry.id === account.primary_email_address_id);
    if (account.id !== userId || primary?.verification?.status !== "verified" || typeof primary.email_address !== "string") {
      return json({ error: "A verified primary email is required" }, 403);
    }

    const email = primary.email_address.trim().toLowerCase();
    const db = createClient(url, serviceKey);
    if (email.startsWith("mba26") && email.endsWith("@iimsambalpur.ac.in")) {
      const { data: role, error: roleError } = await db.from("admins").select("role,expires_at").eq("user_id", userId).maybeSingle();
      if (roleError) return json({ error: "Allocation unavailable" }, 503);
      if (!role?.role || (role.expires_at && Date.parse(role.expires_at) <= Date.now())) {
        return json({ error: "Timetable allocation is unavailable for your cohort" }, 403);
      }
    }
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email));
    const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const { data, error } = await db.from("student_allocation_rosters")
      .select(`allocation:allocations->${hash},clashFlags:clash_flags->${hash},source_version`).eq("term_start", termStart).maybeSingle();
    if (error || !data) return json({ error: "Allocation unavailable" }, 503);
    return json({
      allocation: data.allocation ?? null,
      clashFlags: Array.isArray(data.clashFlags) ? data.clashFlags : [],
      termStart, sourceVersion: data.source_version,
    });
  } catch {
    return json({ error: "Allocation unavailable" }, 503);
  }
});
