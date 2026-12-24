import { supabase } from "./supabase.js";

// Tells the backend which build this student is running, so health-monitor can
// spot students stuck on an old one. At most one write per user, version and
// IST day. Best effort: never throws, and callers do not await it.
const sent = new Set(); // covers blocked storage
const pending = new Set();

// Dev servers and preview deployments share the production database. Their
// unreleased builds would count as the "latest" version and flag everyone.
function isUnreleasedBuild() {
  const host = globalThis.location?.hostname || "";
  return import.meta.env.DEV || host === "localhost" || host === "127.0.0.1" || host.endsWith(".vercel.app");
}

export async function reportAppVersion(userId) {
  try {
    const version = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "";
    if (!userId || !version || isUnreleasedBuild()) return;

    const day = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
    const storageKey = `pgp2.app-version.${userId}`;
    const marker = `${day}|${version}`;
    const key = `${userId}|${marker}`;
    if (sent.has(key) || pending.has(key)) return;

    // Today's reported versions, newline separated.
    let stored = [];
    try { stored = (localStorage.getItem(storageKey) || "").split("\n"); } catch { /* storage blocked */ }
    if (stored.includes(marker)) return;

    pending.add(key);
    try {
      const { error } = await supabase.rpc("record_app_version", { p_version: version });
      if (error) return; // retried on the next call
      sent.add(key);
      const today = stored.filter((entry) => entry.startsWith(`${day}|`));
      try { localStorage.setItem(storageKey, [...today, marker].join("\n")); } catch { /* storage blocked */ }
    } finally {
      pending.delete(key);
    }
  } catch { /* telemetry must never interrupt the student */ }
}
