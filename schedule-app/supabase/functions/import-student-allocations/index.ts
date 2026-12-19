import { createClient } from "npm:@supabase/supabase-js@2";
import { safeEqual } from "../_shared/auth.ts";

const headers = { "Cache-Control": "no-store", "Content-Type": "application/json" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const expected = Deno.env.get("STUDENT_ALLOCATION_IMPORT_KEY") || "";
  if (!safeEqual(req.headers.get("x-allocation-import-key") || "", expected)) {
    return json({ error: "Unauthorized" }, 401);
  }

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return json({ error: "Import unavailable" }, 503);

  try {
    const text = await req.text();
    if (text.length > 2000000) return json({ error: "Roster too large" }, 413);
    const { termStart, sourceVersion, allocations, clashFlags } = JSON.parse(text);
    if (typeof termStart !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(termStart)
      || !Number.isSafeInteger(sourceVersion) || sourceVersion <= 0) {
      return json({ error: "Invalid roster version" }, 400);
    }

    const db = createClient(url, serviceKey);
    const { data, error } = await db.rpc("import_student_allocation_roster", {
      p_term_start: termStart,
      p_source_version: sourceVersion,
      p_allocations: allocations,
      // Older feed scripts send no clash flags: store none rather than fail.
      p_clash_flags: clashFlags && typeof clashFlags === "object" ? clashFlags : {},
    });
    if (error) return json({ error: "Allocation import failed" }, 400);
    if (data !== true) {
      const { data: current, error: lookupError } = await db.from("student_allocation_rosters")
        .select("source_version").eq("term_start", termStart).maybeSingle();
      if (lookupError) return json({ error: "Could not confirm the imported version" }, 503);
      if (current?.source_version !== sourceVersion) return json({ error: "A newer roster is already active" }, 409);
    }
    return json({ imported: data === true });
  } catch {
    return json({ error: "Allocation import failed" }, 400);
  }
});
