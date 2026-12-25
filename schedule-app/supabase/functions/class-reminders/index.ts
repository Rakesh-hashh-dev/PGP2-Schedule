// Supabase Edge Function: class-reminders
// Called by pg_cron every 5 minutes. Finds classes starting `lead` minutes from
// now (per-user lead: 15/30/60, stored in push_prefs), plus due morning summaries
// and cancellation alerts, and INSERTS a notification row per matched student.
//
// Phase 2: this function no longer sends web-push. It is a *producer* — it writes
// events into `notifications` (dedup via the unique(user_id, dedup_key) constraint,
// which replaces reminder_log). The `dispatch` function owns push delivery.
//
// Auth: service-role bearer (cron), or legacy header x-push-key: <PUSH_ADMIN_SECRET>
// (see _shared/auth.ts)
// Secrets: PUSH_ADMIN_SECRET, FEED_URL (Apps Script schedule feed),
//          CLERK_SECRET_KEY (evening clash reminders)
// Tables: notifications, push_subscriptions, push_prefs, schedule_cache,
//         profiles (courses jsonb), system_config (flags.classOverrides)

import { createClient } from "npm:@supabase/supabase-js@2";
import { isServiceRole, hasLegacySecret } from '../_shared/auth.ts';
import { scheduleNoticeCovered } from '../_shared/scheduleNoticeCoverage.js';
import { classReminderCopy, clashReminderCopy, clashRemovedCopy, dailySummaryCopy, scheduleNoticeCopy, meetupReminderCopy, freeNudgeCopy } from '../_shared/notificationCopy.js';
import { diwaliGreetingRows } from '../_shared/diwali.js';
import { combinedSectionCodes, normalizeClasses } from '../_shared/scheduleNormalize.js';
import { applyClassOverrides, parseOverrideKey } from '../_shared/overrides.js';
import { backfillBundledScheduleRooms } from '../../../src/lib/scheduleSnapshotRooms.js';
import { attendsSession, clashSuggestions, readSessionMoves, unlistedMoves } from '../../../src/lib/sessionMoves.js';

const LEADS = [15, 30, 60];
// How far back a trigger moment may be and still fire. Wider than the 5-min cron
// interval so a late or skipped cron run still catches up on the next run (the
// notifications unique constraint guarantees once-only, so no duplicates).
const LOOKBACK_MIN = 15;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-push-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(status: number, payload: unknown) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

// IST = UTC+5:30, no DST. Returns { dateISO: "YYYY-MM-DD", minutes: 0-1439 }
function nowIST() {
  const t = new Date(Date.now() + 5.5 * 3600_000);
  return {
    dateISO: t.toISOString().slice(0, 10),
    minutes: t.getUTCHours() * 60 + t.getUTCMinutes(),
  };
}

// National-holiday check for the morning-summary push copy (mirrors
// src/lib/datetime.js's getSpecialDay — this function runs standalone in
// Deno so it can't import from the app bundle).
function getSpecialDay(dateISO: string) {
  const [, m, d] = dateISO.split("-").map(Number);
  if (m === 8 && d === 15) return { label: "Independence Day" };
  if (m === 1 && d === 26) return { label: "Republic Day" };
  return null;
}

function toMin(hhmm?: string) {
  if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

// An IST wall-clock date+time (YYYY-MM-DD, HH:mm) as a UTC ISO instant — used for
// the push-expiry the dispatcher enforces (a reminder is worthless after the
// class starts). Returns null on bad input.
function istToUTCISO(dateISO: string, hhmm?: string) {
  if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm)) return null;
  const d = new Date(`${dateISO}T${hhmm.padStart(5, "0")}:00+05:30`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

type Cls = {
  date: string; code: string; section: string; name?: string;
  room?: string; start?: string; end?: string; type?: string; session?: string; faculty?: string;
  _originalStart?: string;
};

// Clash flags are stored under a hash of the student's email, so recipients
// need their verified primary email from Clerk (as student-allocation does).
async function emailHashes(userIds: string[], clerkKey: string) {
  const hashes = new Map<string, string>();
  for (let i = 0; i < userIds.length; i += 100) {
    const batch = userIds.slice(i, i + 100);
    const query = new URLSearchParams([...batch.map((id) => ["user_id", id]), ["limit", "100"]]);
    const res = await fetch(`https://api.clerk.com/v1/users?${query}`, {
      headers: { Authorization: `Bearer ${clerkKey}` },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) throw new Error(`account lookup returned ${res.status}`);
    for (const account of await res.json()) {
      const primary = account.email_addresses?.find((e: { id: string }) => e.id === account.primary_email_address_id);
      if (primary?.verification?.status !== "verified" || typeof primary.email_address !== "string") continue;
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(primary.email_address.trim().toLowerCase()));
      hashes.set(account.id, Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join(""));
    }
  }
  return hashes;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json(405, { error: "POST only" });

  if (!(await isServiceRole(req)) && !hasLegacySecret(req, "x-push-key")) {
    return json(401, { error: "Unauthorized" });
  }

  const supabase = createClient(
    Deno.env.get("SB_URL") ?? Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SB_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // Acknowledge the cron immediately and produce rows in the background — the
  // feed fetch can be slow and pg_net tears the request down on disconnect.
  const work = runReminders(supabase).then(
    (stats) => console.log("class-reminders:", JSON.stringify(stats)),
    (e) => console.error("class-reminders failed:", e),
  );
  // deno-lint-ignore no-explicit-any
  const runtime = globalThis as any;
  if (runtime.EdgeRuntime?.waitUntil) runtime.EdgeRuntime.waitUntil(work);
  else await work;
  return json(200, { accepted: true });
});

async function runReminders(supabase: ReturnType<typeof createClient>) {
  const { dateISO, minutes: nowMin } = nowIST();
  const tomorrowISO = new Date(new Date(`${dateISO}T00:00:00Z`).getTime() + 86400_000)
    .toISOString().slice(0, 10);

  // ── 1. Today's schedule: live feed, fall back to cached copy ──────────────
  // Cache timetable metadata used by normalization, with no individual allocations.
  let feed: { TERM?: { number?: string; start?: string }; CLASSES: Cls[]; LEGEND?: Record<string, unknown>; COMBINED_SECTIONS?: string[] } | null = null;
  const feedUrl = Deno.env.get("FEED_URL");
  if (feedUrl) {
    try {
      const res = await fetch(feedUrl, { redirect: "follow", signal: AbortSignal.timeout(8_000) });
      // (8s, not 20s — a slow feed must not starve the run; cache covers us)
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.CLASSES) && data.CLASSES.length > 0) {
          const combinedSections = Array.isArray(data.COMBINED_SECTIONS) ? data.COMBINED_SECTIONS
            : data.STUDENTS ? [...combinedSectionCodes(Object.values(data.STUDENTS))] : undefined;
          feed = { TERM: data.TERM, CLASSES: backfillBundledScheduleRooms(data.CLASSES), LEGEND: data.LEGEND || {}, COMBINED_SECTIONS: combinedSections };
          await supabase.from("schedule_cache").upsert({
            id: "latest",
            payload: feed,
            fetched_at: new Date().toISOString(),
          });
        }
      }
    } catch { /* fall through to cache */ }
  }
  if (!feed) {
    const { data: cached } = await supabase.from("schedule_cache").select("payload").eq("id", "latest").maybeSingle();
    if (Array.isArray(cached?.payload?.CLASSES)) feed = { TERM: cached.payload.TERM, CLASSES: backfillBundledScheduleRooms(cached.payload.CLASSES), LEGEND: cached.payload.LEGEND || {}, COMBINED_SECTIONS: cached.payload.COMBINED_SECTIONS };
  }
  if (!feed) return { skipped: "no schedule available (feed down, cache empty)" };

  // ── 4. Load users, prefs, subscriptions ───────────────────────────────────
  // (loaded even when no class is due — the morning summary check needs prefs;
  //  subs are used to skip producing events for users who can't receive push.
  //  Loaded before matching because profile enrolments stand in for the feed
  //  roster when deciding which courses are one combined section.)
  const [{ data: profiles, error: profilesError }, { data: prefs, error: prefsError }, { data: subs, error: subsError }] = await Promise.all([
    supabase.from("profiles").select("user_id, courses"),
    supabase.from("push_prefs").select("user_id, class_reminders, lead_minutes, daily_summary, summary_time, cancellation_alerts, prefs"),
    supabase.from("push_subscriptions").select("user_id"),
  ]);
  if (profilesError || prefsError || subsError) {
    throw new Error(`Could not load reminder recipients: ${profilesError?.message || prefsError?.message || subsError?.message}`);
  }

  // ── 2. Normalise exactly like the app (src/lib/sheet.js): breaks, festival
  // banners, guest-session repair, single-section courses, end-term exams.
  const allocations = feed.COMBINED_SECTIONS ? [] : (profiles || []).map((p) => p.courses || {});
  const classes = normalizeClasses(feed.CLASSES, { legend: feed.LEGEND || {}, combinedSections: feed.COMBINED_SECTIONS, allocations }) as Cls[];
  // Per-student session moves (clash → attend with the other section).
  const termNumber = feed.TERM?.number;
  const movesCache = new Map<string, ReturnType<typeof readSessionMoves>>();
  const movesFor = (profile: { user_id: string; courses?: Record<string, unknown> }) => {
    let found = movesCache.get(profile.user_id);
    if (!found) { found = readSessionMoves(profile.courses, termNumber); movesCache.set(profile.user_id, found); }
    return found;
  };

  // ── 3. Apply admin class overrides (cancel / room / time / admin-added) ───
  // Same code path as the app: session + legacy keys, admin-added classes, and
  // hidden cancellations dropped. Shown cancellations keep type "cancelled".
  const { data: sysConfig, error: configError } = await supabase.from("system_config").select("flags").eq("id", "global").maybeSingle();
  const flags = sysConfig?.flags;
  const configAvailable = !configError && flags && typeof flags === "object" && !Array.isArray(flags)
    && (flags.classOverrides == null || (typeof flags.classOverrides === "object" && !Array.isArray(flags.classOverrides)));
  if (!configAvailable) console.error("class-reminders: skipping config-dependent notifications —", configError?.message || "invalid or missing published config");
  const allOverrides = configAvailable ? flags.classOverrides || {} : {};
  // Only today's overrides are passed, so admin-added rows are today's too.
  const effectiveToday = configAvailable
    ? (applyClassOverrides(classes.filter((c) => c.date === dateISO), { [dateISO]: allOverrides[dateISO] || {} }, { includeOriginalStart: true }) as Cls[]).filter((c) => c.type !== "cancelled")
    : [];

  // ── 3b. Classes whose start hits a lead window this run ───────────────────
  const dueByLead: Record<number, Cls[]> = {};
  for (const c of effectiveToday) {
    if (c.type && c.type !== "class") continue;
    const startMin = toMin(c.start);
    if (startMin === null) continue;
    for (const lead of LEADS) {
      const trigger = startMin - lead;
      if (trigger <= nowMin && nowMin < trigger + LOOKBACK_MIN) {
        (dueByLead[lead] ??= []).push(c);
      }
    }
  }

  // The evening clash note is kept in the inbox, so it goes out even with no devices.
  const CLASH_AT = 20 * 60;
  const clashEvening = CLASH_AT <= nowMin && nowMin < CLASH_AT + LOOKBACK_MIN;
  if (!subs?.length && !clashEvening) return { created: 0, note: "no push subscribers" };

  const prefByUser = new Map((prefs || []).map((p) => [p.user_id, p]));
  const subscribed = new Set(((subs || []) as { user_id: string }[]).map((s) => s.user_id));

  // ── 5. Match enrolled students to due classes ─────────────────────────────
  type Job = { userId: string; cls: Cls };
  const jobs: Job[] = [];
  for (const [leadStr, due] of Object.entries(dueByLead)) {
    const lead = Number(leadStr);
    for (const profile of profiles || []) {
      if (!subscribed.has(profile.user_id)) continue;
      const pref = prefByUser.get(profile.user_id);
      const remindersOn = pref?.class_reminders ?? true; // default on
      const userLead = pref?.lead_minutes ?? 30;         // default 30 min
      if (!remindersOn || userLead !== lead) continue;
      const { moves } = movesFor(profile);
      for (const cls of due) {
        if (attendsSession(profile.courses, cls, moves)) jobs.push({ userId: profile.user_id, cls });
      }
    }
  }

  // ── 5b. Morning summaries due this run (per-user summary_time) ────────────
  type SummaryJob = { userId: string; title: string; body: string };
  const summaryJobs: SummaryJob[] = [];
  for (const profile of configAvailable ? profiles || [] : []) {
    if (!subscribed.has(profile.user_id)) continue;
    const pref = prefByUser.get(profile.user_id);
    if (!pref?.daily_summary) continue;
    const trigger = toMin(pref.summary_time || "07:20");
    if (trigger === null || !(trigger <= nowMin && nowMin < trigger + LOOKBACK_MIN)) continue;

    const mine = effectiveToday
      .filter((c) => !c.type || c.type === "class")
      .filter((c) => attendsSession(profile.courses, c, movesFor(profile).moves))
      .sort((a, b) => (a.start || "").localeCompare(b.start || ""));

    // One-line day extras: exams today (from the feed) + assignments due today
    // (synced to profiles.courses._assignments by the app's assignments panel).
    const examsToday = effectiveToday
      .filter((c) => c.type === "exam" && c.code && profile.courses?.[c.code])
      .filter(c => c.section === 'Single' || c.section === 'All' || !c.section || c.section === profile.courses?.[c.code])
      .sort((a, b) => (a.start || '').localeCompare(b.start || ''));
    const dueToday: { code: string; title?: string }[] = [];
    const assignStore = (profile.courses?._assignments ?? {}) as Record<string, unknown>;
    for (const [code, tasks] of Object.entries(assignStore)) {
      if (code.startsWith("_") || !Array.isArray(tasks)) continue;
      for (const t of tasks as { completed?: boolean; dueDate?: string; title?: string }[]) {
        if (!t?.completed && t?.dueDate === dateISO) dueToday.push({ code, title: t.title });
      }
    }
    const specialDay = sysConfig?.flags?.features?.specialDayTheme !== false ? getSpecialDay(dateISO) : null;
    summaryJobs.push({ userId: profile.user_id, ...dailySummaryCopy({ classes: mine, exams: examsToday, assignments: dueToday, specialDay }) });
  }

  // ── 5b'. After-class attendance check-in (opt-in: prefs.attendance_check.push)
  // Fires once when a class ends, with Present/Absent push actions. Skipped for
  // exams, when attendance is switched off, and for sessions already marked.
  // The session key mirrors src/lib/attendance.js sessionKey() on the effective
  // (post-override) class, so the push marks exactly the row the app shows.
  type AttendJob = { userId: string; cls: Cls; key: string };
  const attendJobs: AttendJob[] = [];
  const attendanceOn = configAvailable && flags?.enableAttendance !== false;
  const isExamLike = (c: Cls) => c.type === "exam"
    || /\b(mid|end)\s*-?\s*term\b|\bexam\b/i.test(`${c.session || ""} ${c.name || ""}`);
  const endedNow = attendanceOn ? effectiveToday.filter((c) => {
    if ((c.type && c.type !== "class") || isExamLike(c)) return false;
    const endMin = toMin(c.end);
    return endMin !== null && endMin <= nowMin && nowMin < endMin + LOOKBACK_MIN;
  }) : [];
  if (endedNow.length) {
    for (const profile of profiles || []) {
      if (!subscribed.has(profile.user_id)) continue;
      if (prefByUser.get(profile.user_id)?.prefs?.attendance_check?.push !== true) continue;
      for (const cls of endedNow) {
        if (!attendsSession(profile.courses, cls, movesFor(profile).moves)) continue;
        // A moved session is recorded under the student's own section, as the app shows it.
        const enrolledSection = profile.courses?.[cls.code];
        const movedIn = cls.section !== enrolledSection && cls.section !== "Single" && cls.section !== "All";
        if (movedIn) { attendJobs.push({ userId: profile.user_id, cls, key: `${cls.date}_${cls.start}_${cls.code}_${enrolledSection}` }); continue; }
        attendJobs.push({ userId: profile.user_id, cls, key: `${cls.date}_${cls.start}_${cls.code}_${cls.section}` });
      }
    }
  }
  if (attendJobs.length) {
    // Drop sessions the student already marked (best effort: on error, send anyway).
    const { data: marked } = await supabase.from("attendance").select("user_id, session_key")
      .in("user_id", [...new Set(attendJobs.map((j) => j.userId))])
      .in("session_key", [...new Set(attendJobs.map((j) => j.key))]);
    const done = new Set((marked || []).map((m: { user_id: string; session_key: string }) => `${m.user_id}|${m.session_key}`));
    for (let i = attendJobs.length - 1; i >= 0; i--) {
      if (done.has(`${attendJobs[i].userId}|${attendJobs[i].key}`)) attendJobs.splice(i, 1);
    }
  }

  // ── 5b''. Sunday "your week" digest (opt-in: prefs.weekly_digest.push) ─────
  // Sunday 19:00 IST: the coming Mon–Sat's classes per day, the first class,
  // plus exams and assignments due that week. One per user per week (dedup).
  type WeeklyJob = { userId: string; title: string; body: string; weekStart: string };
  const weeklyJobs: WeeklyJob[] = [];
  const WEEKLY_AT = 19 * 60;
  const isSunday = new Date(`${dateISO}T00:00:00Z`).getUTCDay() === 0;
  if (configAvailable && isSunday && WEEKLY_AT <= nowMin && nowMin < WEEKLY_AT + LOOKBACK_MIN) {
    const days = Array.from({ length: 6 }, (_, i) => new Date(new Date(`${dateISO}T00:00:00Z`).getTime() + (i + 1) * 86400_000).toISOString().slice(0, 10));
    const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const weekOverrides = Object.fromEntries(days.map((d) => [d, allOverrides[d] || {}]));
    const week = (applyClassOverrides(classes.filter((c) => days.includes(c.date)), weekOverrides) as Cls[])
      .filter((c) => c.type !== "cancelled");
    const mineFor = (courses: Record<string, unknown> | undefined, c: Cls) =>
      attendsSession(courses, c, readSessionMoves(courses, termNumber).moves, { allowBlank: true });
    for (const profile of profiles || []) {
      if (!subscribed.has(profile.user_id)) continue;
      if (prefByUser.get(profile.user_id)?.prefs?.weekly_digest?.push !== true) continue;
      const mine = week.filter((c) => c.code && mineFor(profile.courses, c));
      const lessons = mine.filter((c) => (!c.type || c.type === "class") && !/\b(mid|end)\s*-?\s*term\b/i.test(`${c.session || ""} ${c.name || ""}`))
        .sort((a, b) => (a.date + (a.start || "")).localeCompare(b.date + (b.start || "")));
      const exams = mine.filter((c) => c.type === "exam");
      let due = 0;
      for (const [code, tasks] of Object.entries((profile.courses?._assignments ?? {}) as Record<string, unknown>)) {
        if (code.startsWith("_") || !Array.isArray(tasks)) continue;
        for (const t of tasks as { completed?: boolean; dueDate?: string }[]) if (!t?.completed && t?.dueDate && days.includes(t.dueDate)) due++;
      }
      if (!lessons.length && !exams.length && !due) continue; // nothing to say → no push
      const perDay = days.map((d) => `${DOW[new Date(`${d}T00:00:00Z`).getUTCDay()]} ${lessons.filter((c) => c.date === d).length}`).join(" · ");
      const first = lessons[0];
      const extras = [
        first ? `First up: ${first.code} ${DOW[new Date(`${first.date}T00:00:00Z`).getUTCDay()]} ${first.start}` : "",
        exams.length ? `${exams.length} exam${exams.length === 1 ? "" : "s"}` : "",
        due ? `${due} assignment${due === 1 ? "" : "s"} due` : "",
      ].filter(Boolean).join(" · ");
      weeklyJobs.push({
        userId: profile.user_id,
        weekStart: days[0],
        title: `Your week ahead: ${lessons.length} class${lessons.length === 1 ? "" : "es"}`,
        body: `${perDay}${extras ? `\n${extras}` : ""}`,
      });
    }
  }

  // ── 5b'''. Evening-before clash reminder (20:00 IST) ──────────────────────
  // For students listed against a clashing session who have neither moved nor
  // ignored it. Fires the evening before the earlier of the two sections'
  // sessions, so there is still time to attend either. One note per evening.
  // Students who moved a session the sheet has since stopped listing are told too.
  const clashRows: Record<string, unknown>[] = [];
  const clerkKey = Deno.env.get("CLERK_SECRET_KEY");
  if (configAvailable && clerkKey && feed.TERM?.start && clashEvening) {
    try {
      const { data: roster, error } = await supabase.from("student_allocation_rosters")
        .select("clash_flags").eq("term_start", feed.TERM.start).maybeSingle();
      if (error) throw new Error(error.message);
      type Flag = { date: string; code: string; session: string; section: string };
      const flagsByHash = (roster?.clash_flags || {}) as Record<string, Flag[]>;
      const effective = applyClassOverrides(classes, allOverrides) as Cls[];
      const isTomorrow = (a?: { date: string } | null, b?: { date: string } | null) =>
        [a?.date, b?.date].filter(Boolean).sort()[0] === tomorrowISO;
      const dueFor = (courses: Record<string, unknown>, own: Flag[], saved: { moves?: unknown[]; dismissed?: string[] }) =>
        clashSuggestions(effective, courses, own, { ...saved, todayISO: dateISO }).filter((c) => isTomorrow(c.flagged, c.target));
      const removedFor = (courses: Record<string, unknown>, own: Flag[], moves: unknown[]) =>
        unlistedMoves(effective, courses, own, { moves, todayISO: dateISO }).filter((m) => isTomorrow(m.own, m.target));
      const unique = new Map(Object.values(flagsByHash).flat().map((f) => [JSON.stringify([f.code, f.session, f.section, f.date]), f]));
      const dueFlags = [...unique.values()].filter((f) => dueFor({ [f.code]: f.section }, [f], {}).length);
      // Someone who has not set up this term yet still has last term's courses, so
      // the listing itself says which section they are in.
      const enrolledFor = (p: { courses?: Record<string, unknown> | null }, own: Flag[]) => {
        const courses = p.courses || {};
        return courses._enrolledTerm === termNumber ? courses
          : { ...Object.fromEntries(own.map((f) => [f.code, f.section])), ...courses };
      };
      // Look up accounts only for students who could be affected. No device needed:
      // the note waits in their inbox, and dispatch pushes it to those who have one.
      const listing = unique.size > 0; // an empty roster means a failed import, not that every clash was fixed
      const candidates = listing ? (profiles || []).filter((p) =>
        (dueFlags.length > 0 && dueFor(enrolledFor(p, dueFlags), dueFlags, movesFor(p)).length > 0)
        || removedFor(p.courses || {}, [], movesFor(p).moves).length > 0) : [];
      const hashes = candidates.length ? await emailHashes(candidates.map((p) => p.user_id), clerkKey) : new Map<string, string>();
      const firstTomorrow = (sessions: ({ date: string; start: string } | null)[]) =>
        sessions.flatMap((c) => c?.date === tomorrowISO ? [c.start] : []).sort()[0];
      for (const p of candidates) {
        const hash = hashes.get(p.user_id);
        if (!hash) continue;
        const own = flagsByHash[hash] || [];
        const row = (copy: { title: string; body: string }, key: string, sessions: string[], firstStart: string) => ({
          user_id: p.user_id,
          type: "clash_reminder",
          ...copy,
          url: "/?view=today",
          icon: "/icon-192.png",
          data: {
            date: tomorrowISO, sessions, ttl: 43200, expires_at: istToUTCISO(tomorrowISO, firstStart),
            // Reminders switched off: keep it in the inbox, without a push.
            ...(prefByUser.get(p.user_id)?.class_reminders === false && { silent: true }),
          },
          dedup_key: `${key}:${tomorrowISO}`,
        });
        const due = dueFor(enrolledFor(p, own), own, movesFor(p));
        if (due.length) clashRows.push(row(clashReminderCopy(due, dateISO), "clash", due.map((c) => c.key), firstTomorrow(due.flatMap((c) => [c.flagged, c.target]))));
        const removed = removedFor(p.courses || {}, own, movesFor(p).moves);
        if (removed.length) clashRows.push(row(clashRemovedCopy(removed, dateISO), "clash-removed", removed.map((m) => m.key), firstTomorrow(removed.flatMap((m) => [m.own, m.target]))));
      }
    } catch (e) {
      // Retries on the next runs inside the window; everything else still goes out.
      console.error("class-reminders: skipping clash reminders —", (e as Error).message);
    }
  }

  // ── 5c. Cancellation alerts (today's still-upcoming + all of tomorrow's) ───
  type CancelJob = { userId: string; code: string; section: string; classDate: string; slot?: string | null; start?: string; room?: string; name?: string };
  const cancelJobs: CancelJob[] = [];
  // Without coverage we can't tell whether an admin already notified a student
  // directly, so skip only the cancellation alerts this run (they retry next
  // run via dedup) — reminders, summaries, meetups and nudges still go out.
  const { data: noticeCoverage, error: coverageError } = configAvailable
    ? await supabase.rpc('admin_list_schedule_notice_coverage', { p_dates: [dateISO, tomorrowISO] })
    : { data: null, error: null };
  if (coverageError) console.error(`class-reminders: skipping cancellation alerts — coverage check failed: ${coverageError.message}`);
  for (const cancelDate of !configAvailable || coverageError ? [] : [dateISO, tomorrowISO]) {
    const dayOverrides = allOverrides[cancelDate] || {};
    for (const [key, ovr] of Object.entries(dayOverrides)) {
      if ((ovr as { type?: string })?.type !== "cancelled") continue;
      const { ident: code, section, start } = parseOverrideKey(key);
      const slotStart = start || null;
      // Admin-added classes only exist in overrides; fall back to the override
      // itself (it carries name/start/room) so their cancellation still alerts.
      const added = ovr as Cls & { name?: string };
      const orig = classes.find(
        (c) => c.date === cancelDate && (c.code || c.name) === code &&
          (section === "All" || c.section === section || c.section === "Single") &&
          (!slotStart || c.start === slotStart),
      ) || (added?.name ? { ...added, date: cancelDate, code, section } as Cls : undefined);
      const startMin = toMin(orig?.start);
      // Today: skip classes that already started — a "cancelled" alert then is moot
      if (cancelDate === dateISO && startMin !== null && startMin <= nowMin) continue;
      for (const profile of profiles || []) {
        if (!subscribed.has(profile.user_id)) continue;
        const pref = prefByUser.get(profile.user_id);
        if (!(pref?.cancellation_alerts ?? true)) continue; // own opt-out
        const enrolledSection = profile.courses?.[code];
        if (!enrolledSection) continue;
        const matches = section === "All" || enrolledSection === section;
        if (!matches) continue;
        const profileOriginal = classes.find(c => c.date === cancelDate && c.code === code && (c.section === enrolledSection || c.section === 'Single') && (!slotStart || c.start === slotStart)) || orig;
        if (scheduleNoticeCovered(noticeCoverage || [], profile.user_id, profileOriginal, dayOverrides)) continue;
        cancelJobs.push({
          userId: profile.user_id, code, section, classDate: cancelDate, slot: slotStart,
          start: orig?.start, room: orig?.room, name: orig?.name,
        });
      }
    }
  }

  // ── 5d. Meetup reminders (social plans) due this run ──────────────────────
  // A meetup starting within the next 15 min reminds the creator + everyone
  // who RSVP'd "going". Inserted here (service role) rather than at creation
  // time so the row hits the inbox at fire time; dedup makes re-runs no-ops.
  type MeetupRow = {
    id: string; title: string; place: string | null; starts_at: string;
    created_by: string; member_ids: string[] | null; version: number;
  };
  const meetupRows: Record<string, unknown>[] = [];
  {
    const nowMs = Date.now();
    const { data: dueMeetups } = await supabase
      .from("meetups")
      .select("id, title, place, starts_at, created_by, member_ids, version")
      .eq("cancelled", false)
      .gt("starts_at", new Date(nowMs).toISOString())
      .lte("starts_at", new Date(nowMs + 15 * 60_000).toISOString());
    if (dueMeetups && dueMeetups.length > 0) {
      const { data: rsvps } = await supabase
        .from("meetup_rsvps")
        .select("meetup_id, user_id, response")
        .in("meetup_id", (dueMeetups as MeetupRow[]).map((m) => m.id));
      const goingByMeetup = new Map<string, Set<string>>();
      for (const r of (rsvps || []) as { meetup_id: string; user_id: string; response: string }[]) {
        if (r.response !== "going") continue;
        (goingByMeetup.get(r.meetup_id) ?? goingByMeetup.set(r.meetup_id, new Set()).get(r.meetup_id)!).add(r.user_id);
      }
      for (const m of dueMeetups as MeetupRow[]) {
        const going = goingByMeetup.get(m.id) ?? new Set<string>();
        const recipients = new Set<string>([m.created_by, ...going]);
        for (const userId of recipients) {
          meetupRows.push({
            user_id: userId,
            type: "meetup_reminder",
            ...meetupReminderCopy(m),
            url: "/?view=friends",
            icon: "/icon-192.png",
            data: {
              meetup_id: m.id,
              urgency: "high", ttl: 900,
              expires_at: m.starts_at,
            },
            dedup_key: `meetup_reminder:${m.id}:${m.starts_at}:${m.version}`,
          });
        }
      }
    }
  }

  // ── 5e. Free-time nudges ("ping me when free", Phase C) ───────────────────
  // Drain due scheduled_nudges into notifications, then delete them (one-shot).
  // The dedup key includes the row id, so a re-run between insert and delete
  // still can't double-notify.
  const nudgeRows: Record<string, unknown>[] = [];
  {
    // An old scheduled end is no longer useful as an availability nudge.
    await supabase.from('scheduled_nudges').delete().lte('fire_at', new Date(Date.now() - 30 * 60_000).toISOString());
    const { data: dueNudges } = await supabase
      .from("scheduled_nudges")
      .select("id, user_id, about_name, fire_at")
      .lte("fire_at", new Date().toISOString())
      .limit(500);
    if (dueNudges && dueNudges.length > 0) {
      for (const n of dueNudges as { id: string; user_id: string; about_name: string; fire_at: string }[]) {
        const expiresAt = new Date(Date.parse(n.fire_at) + 30 * 60_000);
        if (!Number.isFinite(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) continue;
        nudgeRows.push({
          user_id: n.user_id,
          type: "free_nudge",
          ...freeNudgeCopy(n.about_name),
          url: "/?view=friends",
          icon: "/icon-192.png",
          data: { urgency: "normal", ttl: 1800, expires_at: expiresAt.toISOString() },
          dedup_key: `free_nudge:${n.id}`,
        });
      }
    }
  }

  const festiveRows = configAvailable ? diwaliGreetingRows({ now: new Date(), flags, profiles: profiles || [], prefs: prefs || [], subscriptions: subs || [] }) : [];
  if (jobs.length === 0 && summaryJobs.length === 0 && attendJobs.length === 0 && weeklyJobs.length === 0 && cancelJobs.length === 0 && meetupRows.length === 0 && nudgeRows.length === 0 && festiveRows.length === 0 && clashRows.length === 0) {
    return { created: 0, note: "nothing due this run", date: dateISO, nowMin };
  }

  // ── 6. Build notification rows (dispatch delivers them) ───────────────────
  // urgency:"high" wakes a dozing phone; ttl bounds staleness; expires_at lets
  // dispatch drop a push that can no longer be useful (kept as an in-app record).
  const coursesByUser = new Map((profiles || []).map((p) => [p.user_id, p.courses]));
  const classRows = jobs.map(({ userId, cls }) => {
    // The app files a moved session under the student's own section, so the tap
    // target must too; the message still names the section they sit with.
    const ownSection = cls.section === "Single" || cls.section === "All" ? cls.section : coursesByUser.get(userId)?.[cls.code] || cls.section;
    const lead = prefByUser.get(userId)?.lead_minutes ?? 30;
    return {
      user_id: userId,
      type: "class_reminder",
      ...classReminderCopy(cls, dateISO),
      url: "/?view=today",
      icon: "/icon-192.png",
      data: {
        code: cls.code, section: ownSection, date: dateISO,
        start: cls.start, end: cls.end, room: cls.room, lead,
        original_start: cls._originalStart || cls.start,
        urgency: "high", ttl: Math.max(60, lead * 60),
        expires_at: istToUTCISO(dateISO, cls.start),
      },
      // A course may meet twice on one day. Include the start time so both
      // sessions get a reminder while repeat cron runs still deduplicate.
      dedup_key: `class:${dateISO}:${cls.code}:${cls.section}:${cls.start}`,
    };
  });

  const summaryRows = summaryJobs.map((s) => ({
    user_id: s.userId,
    type: "daily_summary",
    title: s.title,
    body: s.body,
    url: "/?view=today",
    icon: "/icon-192.png",
    data: { urgency: "high", ttl: 14400 }, // 4h — still useful when a phone wakes mid-morning
    dedup_key: `summary:${dateISO}`,
  }));

  const cancelRows = cancelJobs.map((j) => {
    return {
      user_id: j.userId,
      type: "class_cancelled",
      ...scheduleNoticeCopy({ code: j.code, date: j.classDate, section: j.section, effective: { type: 'cancelled', start: j.start, room: j.room }, today: dateISO }),
      url: "/?view=today",
      icon: "/icon-192.png",
      data: {
        code: j.code, section: j.section, date: j.classDate,
        start: j.start, original_start: j.slot || j.start,
        urgency: "high", ttl: 21600, // 6h
        expires_at: istToUTCISO(j.classDate, j.start) || istToUTCISO(j.classDate, "23:59"),
      },
      // Session-scoped cancels get their own dedup slot so both of a day's
      // sessions can alert; legacy keys keep the old format (no re-sends).
      dedup_key: `cancel:${j.classDate}:${j.code}:${j.section}${j.slot ? `@${j.slot}` : ""}`,
    };
  });

  const attendRows = attendJobs.map(({ userId, cls, key }) => {
    const course = cls.name || cls.code;
    const range = cls.start && cls.end ? ` (${cls.start}–${cls.end})` : "";
    return {
      user_id: userId,
      type: "attendance_check",
      title: `Did you attend ${cls.code}?`,
      body: `Mark today's ${course} session${range} — tap Present or Absent.`,
      url: "/?view=attendance",
      icon: "/icon-192.png",
      data: {
        code: cls.code, section: cls.section, date: dateISO, start: cls.start, end: cls.end,
        session_key: key, ttl: 10800, // 3h
        expires_at: istToUTCISO(dateISO, "23:59"),
      },
      dedup_key: `attend:${key}`,
    };
  });

  const weeklyRows = weeklyJobs.map((w) => ({
    user_id: w.userId,
    type: "weekly_digest",
    title: w.title,
    body: w.body,
    url: "/?view=week",
    icon: "/icon-192.png",
    data: { week_start: w.weekStart, ttl: 43200 }, // 12h — still useful Monday morning
    dedup_key: `weekly:${w.weekStart}`,
  }));

  const rows = [...classRows, ...summaryRows, ...attendRows, ...weeklyRows, ...cancelRows, ...meetupRows, ...nudgeRows, ...festiveRows, ...clashRows];

  // ── 7. Insert — the unique(user_id, dedup_key) constraint makes this once-only
  // across cron runs (ignoreDuplicates); .select() returns only the fresh rows.
  const { data: inserted, error } = await supabase
    .from("notifications")
    .upsert(rows, { onConflict: "user_id,dedup_key", ignoreDuplicates: true })
    .select("id");
  if (error) return { error: error.message, candidates: rows.length, date: dateISO, nowMin };
  // Delete fresh nudges only after durable inbox insertion succeeds.
  if (nudgeRows.length) await supabase.from('scheduled_nudges').delete()
    .in('id', nudgeRows.map(row => String(row.dedup_key).replace('free_nudge:', '')));

  return {
    created: inserted?.length ?? 0,
    candidates: rows.length,
    classes: classRows.length,
    summaries: summaryRows.length,
    attendanceChecks: attendRows.length,
    weekly: weeklyRows.length,
    cancellations: cancelRows.length,
    meetups: meetupRows.length,
    nudges: nudgeRows.length,
    festive: festiveRows.length,
    clashes: clashRows.length,
    date: dateISO, nowMin,
  };
}
