// Supabase Edge Function: account-count
// How many people have a TermFlow sign-in account, by batch. The profiles table
// misses anyone who signed in but never saved a timetable (all of PGP1, for one).
//
// Auth: the caller's Clerk session; admin_has_capability('admin.read') decides.
// Returns totals only. Names, emails and ids never leave this function.
import { hasAdminCapability } from "../_shared/auth.ts";
import { countAllAccounts } from "../_shared/accountCounts.js";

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
  if (!(await hasAdminCapability(req, "admin.read"))) return json({ error: "Unauthorized" }, 401);

  const clerkKey = Deno.env.get("CLERK_SECRET_KEY");
  if (!clerkKey) return json({ error: "Account count unavailable" }, 503);

  try {
    return json(await countAllAccounts(async (limit: number, offset: number) => {
      const res = await fetch(`https://api.clerk.com/v1/users?limit=${limit}&offset=${offset}&order_by=created_at`, {
        headers: { Authorization: `Bearer ${clerkKey}` },
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) throw new Error(`account list returned ${res.status}`);
      return await res.json();
    }));
  } catch (error) {
    console.error("account-count:", (error as Error).message);
    return json({ error: "Account count unavailable" }, 503);
  }
});
