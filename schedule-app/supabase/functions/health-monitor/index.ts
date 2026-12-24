// Supabase Edge Function: health-monitor
// Runs on a cron (~every 15 min). Detects stalled/failed background jobs and an
// unreachable Google Sheets feed, then pushes an alert to ADMINS ONLY.
//
// "Admins only" = the union of:
//   • public.admin_alert_recipients  (explicit user_ids, managed from the
//     admin panel's "Health Alerts" card), kept only while their admin role is
//     active (active_admin_ids() RPC, which honours admins.expires_at);
//   • or, when no explicit list is set, every active admin.
// If that set is empty, the function no-ops (never pushes to regular students).
//
// Alerts are written straight to the `notifications` table (service role) and
// delivered by the existing `dispatch` cron — same path as send-push. A time-
// bucketed dedup_key (problem signature + 3h bucket) makes re-runs idempotent, so
// admins get at most one ping per distinct problem per 3 hours.
//
// Auth: service-role bearer (cron via pg_net) or the legacy x-push-key secret.
// Anything else gets 401 — this function reads cron state and pings admins.
// Secrets: SB_URL / SB_SERVICE_ROLE_KEY fall back to platform SUPABASE_* vars.

import { createClient } from "npm:@supabase/supabase-js@2";
import { isServiceRole, hasLegacySecret } from "../_shared/auth.ts";
import { resolveAlertThresholds, evaluateSwStaleness } from "../../../src/lib/healthThresholds.js";

const SHEETS_FEED = "https://script.google.com/macros/s/AKfycbwOCmpZAbzN7hRkb-xx6-SDejt3c45E5NBZ0NHuJW8CBRYO4ROJfwE_MI_g4aODwo08Gg/exec";
const BUCKET_MS = 3 * 60 * 60 * 1000; // re-alert cadence for an unresolved problem

// A "frequent" job is expected to run at least every ~hour; daily jobs are exempt
// from the staleness check (a 24h-old last_run is normal for them).
function isFrequent(schedule: string): boolean {
  const s = (schedule || "").trim();
  return s.includes("* * * * *") || /^\*\/\d+ /.test(s) || /^[\d,]+ \* /.test(s);
}

// Hours (UTC — pg_cron's clock) a schedule's hour field allows, or null for
// every hour. Handles *, n, a-b, a,b and /step forms.
function activeHours(schedule: string): Set<number> | null {
  const field = (schedule || "").trim().split(/\s+/)[1];
  if (!field || field === "*") return null;
  const hours = new Set<number>();
  for (const part of field.split(",")) {
    const [range, stepStr] = part.split("/");
    const step = stepStr ? Number(stepStr) : 1;
    let [lo, hi] = range === "*" ? [0, 23] : range.split("-").map(Number);
    if (hi === undefined) hi = stepStr ? 23 : lo;
    if (!Number.isFinite(lo) || !Number.isFinite(hi) || !(step > 0)) return null; // unparseable → treat as all-day
    for (let h = lo; h <= hi; h += step) hours.add(h);
  }
  return hours.size ? hours : null;
}

// How long a frequent job has gone without a run *while it was supposed to be
// running*, or null when it's outside its active hours right now. A job
// limited to e.g. 01–17 UTC is not stale at 18:15, and at 01:10 it is measured
// from 01:00 (the window opening), not from yesterday's last run.
function staleAgeMs(schedule: string, lastRun: string | null, now: number): number | null {
  const hours = activeHours(schedule);
  const lastMs = lastRun ? new Date(lastRun).getTime() : -Infinity;
  if (!hours) return now - lastMs;
  const HOUR = 3600_000;
  let windowStart = Math.floor(now / HOUR) * HOUR;
  if (!hours.has(new Date(windowStart).getUTCHours())) return null;
  for (let i = 0; i < 24 && hours.has(new Date(windowStart - HOUR).getUTCHours()); i++) windowStart -= HOUR;
  return now - Math.max(lastMs, windowStart);
}

Deno.serve(async (req) => {
  if (!(await isServiceRole(req)) && !hasLegacySecret(req, "x-push-key")) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
  }
  const supabase = createClient(
    Deno.env.get("SB_URL") ?? Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SB_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // 1. Resolve admin recipients (ignoring expired adminRoles) & thresholds.
  const { data: cfg } = await supabase
    .from("system_config").select("flags").eq("id", "global").single();
  const flags = cfg?.flags ?? {};
  const thresholds = resolveAlertThresholds(flags);
  const staleMs = thresholds.staleCronMin * 60 * 1000;
  const now = Date.now();
  // Recipients live in the admin-only admin_alert_recipients table (they used
  // to be flags.alertRecipients, which was world-readable).
  const { data: recipientRows } = await supabase.from("admin_alert_recipients").select("user_id");
  const explicit: string[] = (recipientRows ?? []).map((r: { user_id: string }) => r.user_id);
  // Roles moved off flags.adminRoles onto public.admins (expiry enforced in
  // SQL). Only currently-active admins may receive alerts — an explicit
  // recipient whose role lapsed is dropped too.
  const { data: activeRows } = await supabase.rpc("active_admin_ids");
  const activeIds = new Set<string>((activeRows ?? []).map((r: unknown) => typeof r === "string" ? r : (r as { active_admin_ids?: string }).active_admin_ids ?? ""));
  // Explicit list (Health Alerts card) wins; with none set, all active admins.
  const recipients = (explicit.length ? explicit.filter((id) => activeIds.has(id)) : [...activeIds]).filter(Boolean);
  if (recipients.length === 0) {
    return new Response(JSON.stringify({ skipped: "no admin recipients configured" }));
  }

  // Each problem has a stable `key` (what is wrong) and a `text` (details that
  // change run to run — minutes stale, percentages). Only keys feed the dedup
  // signature, so an unresolved issue re-pings every 3 h, not every 15 min.
  const problems: { key: string; text: string }[] = [];
  const add = (key: string, text: string) => problems.push({ key, text });

  // 2. Cron health via the SECURITY DEFINER RPC (jobname/status/last_run/schedule/active).
  try {
    const { data: jobs, error } = await supabase.rpc("get_cron_health");
    if (error) {
      add("cron-rpc", `cron health RPC error: ${error.message}`);
    } else {
      for (const j of jobs ?? []) {
        if (!j.active) continue; // paused on purpose
        const status = String(j.status ?? "").toLowerCase();
        if (status === "failed") { add(`cron-failed:${j.jobname}`, `${j.jobname}: last run FAILED`); continue; }
        if (isFrequent(j.schedule)) {
          const age = staleAgeMs(j.schedule, j.last_run, now);
          if (age !== null && age > staleMs) add(`cron-stale:${j.jobname}`, `${j.jobname}: no successful run in ${j.last_run ? Math.round(age / 60000) + " min" : "recorded history"}`);
        }
      }
    }
  } catch (e) {
    add("cron-threw", `cron health check threw: ${(e as Error).message}`);
  }

  // 3. Google Sheets live feed. Apps Script web apps cold-start (and the /exec
  //    → googleusercontent redirect adds a hop), so a single 8 s probe raised
  //    false "unreachable (timeout)" alerts while the feed was fine. Probe up
  //    to twice with a 15 s budget each; only alert if both attempts fail.
  const probeFeed = async (): Promise<string | null> => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      const resp = await fetch(`${SHEETS_FEED}?action=ping`, { signal: ctrl.signal });
      await resp.body?.cancel();
      return resp.ok ? null : `Sheets feed returned HTTP ${resp.status}`;
    } catch (e) {
      return `Sheets feed unreachable (${(e as Error).name === "AbortError" ? "timeout" : (e as Error).message})`;
    } finally {
      clearTimeout(timer);
    }
  };
  let feedErr = await probeFeed();
  if (feedErr) feedErr = await probeFeed(); // first hit usually warms the script
  if (feedErr) add("feed", `${feedErr} after 2 attempts`);

  // 4. Service Worker staleness check (student version check-ins, last 7 days).
  //    Optional telemetry: a query error (e.g. tables not migrated yet) skips
  //    the check rather than failing the monitor or alerting.
  try {
    const { data: versions, error: versionsErr } = await supabase
      .from("app_versions")
      .select("version, first_seen_at")
      .order("first_seen_at", { ascending: false })
      .order("version", { ascending: false })
      .limit(1);
    const { data: checkins, error: checkinsErr } = await supabase
      .from("app_version_checkins")
      .select("version, seen_at")
      .gte("seen_at", new Date(now - 7 * 86400_000).toISOString())
      .order("seen_at", { ascending: false })
      .limit(1000);
    const queryErr = versionsErr ?? checkinsErr;
    if (queryErr) {
      console.warn(`SW staleness check skipped: ${queryErr.message}`);
    } else {
      const swCheck = evaluateSwStaleness(checkins, versions?.[0], thresholds.staleSwPct);
      if (swCheck.exceeded) {
        add("sw-stale", `Client SW staleness: ${swCheck.stalePct}% on older versions (latest: ${swCheck.latestVersion})`);
      }
    }
  } catch {
    // Optional telemetry — do not fail health monitor if the query is unavailable
  }

  if (problems.length === 0) {
    return new Response(JSON.stringify({ ok: true, recipients: recipients.length }));
  }

  // 4. Alert admins. Signature = sorted problem set; bucket the time so an
  //    unresolved issue re-pings every BUCKET_MS instead of every run.
  const signature = [...new Set(problems.map((p) => p.key))].sort().join("|");
  const bucket = Math.floor(now / BUCKET_MS);
  const dedupKey = `health:${bucket}:${hash(signature)}`;
  const title = problems.length === 1 ? "⚠️ TermFlow health alert" : `⚠️ TermFlow: ${problems.length} health issues`;
  const bodyText = problems.slice(0, 4).map((p) => p.text).join(" · ") + (problems.length > 4 ? ` · +${problems.length - 4} more` : "");

  const rows = recipients.map((uid) => ({
    user_id: uid,
    type: "health_alert",
    title,
    body: bodyText,
    url: "/?view=admin",
    data: { urgency: "high", ttl: 6 * 3600 },
    dedup_key: dedupKey,
  }));

  const { data: inserted, error: insErr } = await supabase
    .from("notifications")
    .upsert(rows, { onConflict: "user_id,dedup_key", ignoreDuplicates: true })
    .select("id");
  if (insErr) return new Response(JSON.stringify({ error: insErr.message }), { status: 500 });

  return new Response(JSON.stringify({ alerted: inserted?.length ?? 0, recipients: recipients.length, problems: problems.map((p) => p.text) }));
});

// Tiny stable string hash for the dedup key (djb2).
function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
