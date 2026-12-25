// Counts sign-in accounts by batch. Takes Clerk's user objects, returns numbers only.
// The batch rule matches src/lib/studentCohort.js (a test keeps the two the same).
export function accountBatch(email) {
  const address = String(email || "").trim().toLowerCase();
  if (!address.endsWith("@iimsambalpur.ac.in")) return "other";
  if (address.startsWith("mba25")) return "pgp2";
  if (address.startsWith("mba26")) return "pgp1";
  return "other";
}

export function countAccounts(accounts) {
  const counts = { total: 0, pgp2: 0, pgp1: 0, other: 0 };
  const seen = new Set();
  for (const account of accounts) {
    // Someone joining between two pages can make an account appear twice.
    if (!account?.id || seen.has(account.id)) continue;
    seen.add(account.id);
    const primary = account.email_addresses?.find((entry) => entry.id === account.primary_email_address_id);
    counts.total += 1;
    counts[accountBatch(primary?.email_address)] += 1;
  }
  return counts;
}

// Reads every page. `readPage(limit, offset)` returns one page of accounts.
export async function countAllAccounts(readPage, limit = 500, maxPages = 20) {
  const accounts = [];
  for (let page = 0; page < maxPages; page++) {
    const rows = await readPage(limit, page * limit);
    if (!Array.isArray(rows)) throw new Error("Unexpected account list");
    accounts.push(...rows);
    if (rows.length < limit) return countAccounts(accounts);
  }
  throw new Error("Too many accounts to count");
}
