import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { once } from "node:events";
import { relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { build, preview } from "vite";
import { CLASSES, LEGEND, TERM } from "../src/data/schedule.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = resolve(root, ".local/browser-smoke/dist");
const artifacts = resolve(root, ".local/browser-smoke/artifacts");
const fixture = resolve(root, "scripts/fixtures/browserClerk.mjs");
const supabaseOrigin = "https://supabase.termflow.invalid";
const fixtureDate = new Date(`${TERM.start}T09:00:00+05:30`);
const timetableSession = CLASSES.find(session => LEGEND[session.code] && session.section === "A" && session.type === "class");
const courseCode = timetableSession?.code || Object.keys(LEGEND)[0];

// Explicit fixture settings override any developer .env.local values.
process.env.VITE_CLERK_PUBLISHABLE_KEY = "pk_test_fixture";
process.env.VITE_SUPABASE_URL = supabaseOrigin;
process.env.VITE_SUPABASE_ANON_KEY = "fixture-anon-key";
process.env.VITE_SENTRY_DSN = "";
delete process.env.SENTRY_AUTH_TOKEN;

await mkdir(artifacts, { recursive: true });
await build({
  root,
  configFile: resolve(root, "vite.config.js"),
  resolve: { alias: [{ find: "@clerk/clerk-react", replacement: fixture }] },
  build: { outDir: output, reportCompressedSize: false },
});
const { version } = JSON.parse(await readFile(resolve(output, "meta.json"), "utf8"));
assert.match(version, /^\d+\.\d+\.\d+\+/);

const server = await preview({ root, build: { outDir: output }, preview: { host: "127.0.0.1", port: 0 } });
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
let browser;

function browserExecutable() {
  if (process.env.TERMFLOW_CHROMIUM) return process.env.TERMFLOW_CHROMIUM;
  if (existsSync(chromium.executablePath())) return undefined;
  if (process.platform === "win32") return [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  ].find(existsSync);
}

async function withPage(name, options, run, fixtures = {}) {
  const context = await browser.newContext({ timezoneId: "Asia/Kolkata", ...options });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  try {
    page.setDefaultTimeout(12_000);
    await page.clock.setFixedTime(fixtureDate);
    await context.addInitScript(({ code, term }) => {
      if (!/^https?:$/.test(location.protocol)) return;
      const setup = { name: "Fixture Student", courses: { [code]: "A" }, term };
      localStorage.setItem("pgp2.setup", JSON.stringify(setup));
      localStorage.setItem("pgp2.last-user-id", "user_termflow_smoke");
    }, { code: courseCode, term: TERM.number });
    await context.route("**/*", async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin === origin) return route.continue();
      if (url.origin !== supabaseOrigin) return route.abort();
      const objectResponse = (await request.headerValue("accept"))?.includes("pgrst.object");
      const fixture = request.method() === "OPTIONS" ? null : fixtures[url.pathname]?.(request);
      const json = fixture?.json ?? (url.pathname === "/rest/v1/app_controls"
        ? { payload: {}, revision: 1, updated_at: fixtureDate.toISOString() }
        : objectResponse || url.pathname.startsWith("/rest/v1/rpc/") ? null : []);
      return route.fulfill({
        status: fixture?.status ?? 200,
        json,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-headers": "*",
          "access-control-allow-methods": "GET, POST, PATCH, DELETE, OPTIONS",
        },
      });
    });
    await run(page, context);
    assert.deepEqual(errors, [], "Uncaught browser errors");
    console.log(`PASS ${name}`);
  } catch (error) {
    await page.screenshot({ path: resolve(artifacts, `${name}.png`) }).catch(() => {});
    const body = await page.locator("body").innerText({ timeout: 1500 }).catch(() => "");
    throw new Error(`${name} (${page.url()})\n${errors.join("\n")}\n${body.slice(0, 1500)}`, { cause: error });
  } finally {
    await context.close();
  }
}

async function open(page, path = "/") {
  return page.goto(`${origin}${path}`, { waitUntil: "domcontentloaded" });
}

async function activateWorker(page) {
  await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration())?.active?.state === "activated");
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
}

try {
  browser = await chromium.launch({
    executablePath: browserExecutable(),
    args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
  });

  await withPage("sign-in", { viewport: { width: 1280, height: 900 } }, async page => {
    await open(page, "/?fixtureSignedOut=1");
    await page.getByRole("heading", { name: /Your campus day/ }).waitFor();
    await page.getByRole("button", { name: "Continue with Google" }).waitFor();
    const manifest = await (await page.request.get(`${origin}/manifest.webmanifest`)).json();
    assert.equal(manifest.name, "TermFlow");
    assert.equal(manifest.display, "standalone");
    assert.equal(manifest.start_url, "/");
  });

  await withPage("pgp1-welcome-and-explore", { viewport: { width: 390, height: 844 }, isMobile: true }, async (page, context) => {
    await context.addInitScript(() => localStorage.setItem('pgp2.mobile-nav', 'bottom'));
    const scheduleRequests = [];
    page.on("request", request => {
      if (/\/functions\/v1\/student-allocation|\/rest\/v1\/(profiles|attendance|friends)/.test(request.url())) scheduleRequests.push(request.url());
    });
    await open(page, "/?fixturePgp1=1&view=fullSchedule");
    await page.getByRole("heading", { name: /Welcome to TermFlow, First Year/ }).waitFor();
    await page.getByText("PGP1 · 2026–28", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Sign out" }).waitFor();
    await page.getByRole("heading", { name: "Explore what TermFlow offers" }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), "PGP1 welcome fits mobile");
    await page.getByRole("button", { name: "Explore app" }).click();
    await page.locator('.app-shell .app .desk-layout').waitFor();
    await page.getByRole("region", { name: "Today", exact: true }).waitFor();
    const bidflowEntry = page.getByRole('region', { name: 'BidFlow elective planner' });
    await bidflowEntry.getByRole('heading', { name: 'Plan your electives with BidFlow' }).waitFor();
    await bidflowEntry.getByText('Your PGP1 timetable and course allocation are awaiting publication.').waitFor();
    const bidflowAction = bidflowEntry.getByRole('button', { name: 'Go to BidFlow' });
    assert.ok(await bidflowAction.evaluate(button => button.getBoundingClientRect().height >= 44 && button.scrollWidth <= button.clientWidth));
    assert.ok(await bidflowEntry.evaluate(card => card.scrollWidth <= card.clientWidth));
    await bidflowEntry.screenshot({ path: resolve(artifacts, "pgp1-bidflow-entry-mobile.png") });
    await bidflowAction.click();
    await page.getByRole('button', { name: 'Back to app' }).click();
    await page.getByRole("region", { name: "Today", exact: true }).waitFor();
    const dock = page.getByRole("navigation", { name: "Main navigation" });
    await dock.getByRole("button", { name: "Attendance", exact: true }).click();
    await page.getByText("No courses enrolled", { exact: true }).waitFor();
    await dock.getByRole("button", { name: "Week", exact: true }).click();
    await page.getByRole("button", { name: /View full schedule/i }).first().click();
    await page.getByText("No sessions found", { exact: true }).waitFor();
    await page.getByRole("button", { name: /^Planner/ }).click();
    await page.getByRole("heading", { name: "Your academic command centre" }).waitFor();
    await page.getByRole("button", { name: "Welcome page", exact: true }).click();
    await page.getByRole("heading", { name: /Welcome to TermFlow/ }).waitFor();
    await page.getByRole("button", { name: "Go to BidFlow" }).click();
    await page.getByRole("heading", { name: "BidFlow", exact: true }).waitFor();
    await page.getByText("PGP1 fixture elective", { exact: true }).waitFor();
    await page.locator(".bf-course").filter({ hasText: "PGP1 fixture elective" }).getByRole("button", { name: /^Primary / }).click();
    await page.getByRole("button", { name: /My plan/ }).click();
    assert.equal(await page.getByRole("region", { name: "Timetable review" }).count(), 0);
    await page.getByRole("button", { name: /Saved plans/ }).click();
    await page.getByRole("button", { name: "Check account backup" }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Show my schedule" }).count(), 0);
    await page.getByRole("button", { name: "Back to welcome" }).waitFor();
    assert.deepEqual(scheduleRequests, []);
    const layout = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }));
    assert.ok(layout.scrollWidth <= layout.clientWidth);
  }, {
    "/rest/v1/app_controls": () => ({ json: { revision: 1, payload: { bidflow: {
      enabled: true, cohort: "PGP1", term: "IV", updatedAt: fixtureDate.toISOString(),
      courses: [{ code: "PGP1FIXTURE", name: "PGP1 fixture elective", area: "Other", credits: 3 }],
    } } } }),
  });

  await withPage("pgp1-welcome-desktop", { viewport: { width: 1280, height: 900 } }, async page => {
    await open(page, "/?fixturePgp1=1");
    await page.getByRole("heading", { name: /Welcome to TermFlow/ }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
    await page.getByRole("button", { name: "Explore app" }).click();
    const nav = page.locator('.sidebar .sb-nav');
    await nav.getByRole("button", { name: "Courses", exact: true }).click();
    await page.getByText("Your courses will appear here", { exact: true }).waitFor();
    await nav.getByRole("button", { name: "Exams", exact: true }).click();
    await page.getByText("No courses enrolled", { exact: true }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
  });

  await withPage("pgp1-explore-original-mobile-v2", { viewport: { width: 390, height: 844 }, isMobile: true }, async (page, context) => {
    await context.addInitScript(() => localStorage.setItem('pgp2.mobile-ui-version', 'v2'));
    await open(page, "/?fixturePgp1=1");
    await page.getByRole("button", { name: "Explore app" }).click();
    await page.locator('.app-shell.mobile-ui-v2').waitFor();
    const primary = page.getByRole("navigation", { name: "Primary" });
    await primary.getByRole("button", { name: "Attendance", exact: true }).click();
    await page.getByText("No courses enrolled", { exact: true }).waitFor();
    await primary.getByRole("button", { name: "More", exact: true }).click();
    await page.locator('.mobile-v2-profile-batch').waitFor();
    assert.equal(await page.locator('.mobile-v2-profile-batch').innerText(), 'PGP1 · 2026–28');
    await page.locator('.mobile-v2-more-page').getByRole("button", { name: /^Courses/ }).click();
    await page.getByText("Your courses will appear here", { exact: true }).waitFor();
    await primary.getByRole("button", { name: "More", exact: true }).click();
    await page.locator('.mobile-v2-more-page').getByRole("button", { name: "Welcome page" }).click();
    await page.getByRole("heading", { name: /Welcome to TermFlow/ }).waitFor();
  });

  await withPage("owner-workspace-selector", { viewport: { width: 390, height: 844 }, isMobile: true }, async page => {
    await open(page, "/?fixtureOwner=1&view=planner");
    await page.getByRole("heading", { name: "Choose your workspace" }).waitFor();
    await page.getByRole("button", { name: /Login as PGP1/ }).click();
    await page.getByRole("heading", { name: /Welcome to TermFlow/ }).waitFor();
    await page.getByRole("button", { name: "Go to BidFlow" }).click();
    await page.getByText("PGP1 · Account preview", { exact: true }).waitFor();
    await page.getByText("PGP1 fixture elective", { exact: true }).waitFor();
    await page.locator(".bf-course").filter({ hasText: "PGP1 fixture elective" }).getByRole("button", { name: /^Primary / }).click();
    await page.getByRole("button", { name: /Saved plans/ }).click();
    assert.equal(await page.getByRole("button", { name: "Check account backup" }).count(), 0);
    assert.ok(await page.evaluate(() => Object.keys(localStorage).some(key => key.startsWith('pgp1-preview:'))));
    await page.getByRole("button", { name: "Switch workspace" }).click();
    await page.getByRole("button", { name: /Login as PGP2/ }).click();
    await page.getByRole("heading", { name: "Your academic command centre" }).waitFor();
  }, {
    "/rest/v1/app_controls": () => ({ json: { revision: 1, payload: { bidflow: {
      enabled: true, cohort: "PGP1", term: "IV", updatedAt: fixtureDate.toISOString(),
      courses: [{ code: "PGP1FIXTURE", name: "PGP1 fixture elective", area: "Other", credits: 3 }],
    } } } }),
  });

  for (const width of [320, 390, 900, 1280]) {
    await withPage(`planner-${width}`, {
      viewport: { width, height: 900 },
      hasTouch: width < 600,
      isMobile: width < 600,
      reducedMotion: width === 390 ? "reduce" : "no-preference",
    }, async page => {
      await open(page, "/?view=planner");
      await page.getByRole("heading", { name: "Your academic command centre" }).waitFor();
      const schedule = page.getByRole("tablist", { name: "Planner", exact: true }).getByRole("tab", { name: "Schedule" });
      await schedule.focus();
      await page.keyboard.press("ArrowRight");
      const selected = page.getByRole("tablist", { name: "Planner", exact: true }).getByRole("tab", { selected: true });
      assert.match(await selected.innerText(), /Leave/i);
      assert.equal(await selected.evaluate(element => element === document.activeElement), true);
      const layout = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }));
      assert.ok(layout.scrollWidth <= layout.clientWidth, `Horizontal overflow at ${width}px (${layout.scrollWidth}px on ${layout.clientWidth}px)`);
      if (width === 390) {
        assert.equal(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches), true);
      }
    });
  }

  await withPage("schedule-deep-link", { viewport: { width: 1280, height: 900 } }, async page => {
    assert.ok(timetableSession, "The checked-in snapshot contains the enrolled fixture session");
    const { date, code, start, section } = timetableSession;
    await open(page, `/?${new URLSearchParams({ view: "fullSchedule", date, code, start, section })}`);
    await page.locator(`[data-class-key="${date}-${code}-${start}"][data-class-section="${section}"].fs-card-jump-highlight`).waitFor();
  });

  const cancelledNoticeId = "02020402-0000-4000-8000-000000000001";
  await withPage("cancelled-notice", { viewport: { width: 390, height: 900 }, isMobile: true, hasTouch: true }, async page => {
    await open(page, `/?view=notifications&notice=${cancelledNoticeId}`);
    const notice = page.getByRole("heading", { name: "Fixture class cancelled", exact: true });
    await notice.waitFor();
    await page.waitForFunction(() => document.activeElement?.id === "focused-notification-title");
    assert.equal(await page.getByRole("button", { name: "View timetable", exact: true }).count(), 0);
  }, {
    "/rest/v1/notifications": request => {
      const params = new URL(request.url()).searchParams;
      const scoped = params.get("user_id") === "eq.user_termflow_smoke" && params.get("id") === `eq.${cancelledNoticeId}`;
      return { json: scoped ? [{
        id: cancelledNoticeId, title: "Fixture class cancelled", body: "The fixture class will not run.",
        user_id: "user_termflow_smoke", type: "class_cancelled", created_at: fixtureDate.toISOString(),
        data: { ...timetableSession, effective: { ...timetableSession, type: "cancelled" } },
      }] : [] };
    },
  });

  let catalogUnavailable = false;
  await withPage("bidflow-freshness", { viewport: { width: 390, height: 900 }, isMobile: true, hasTouch: true }, async page => {
    await open(page, "/?view=bidflow");
    await page.getByText("Published catalog checked", { exact: true }).waitFor();
    await page.getByRole("list", { name: "BidFlow milestones" }).getByText("Bidding closes").waitFor();
    await page.getByText("Fixture Elective", { exact: true }).waitFor();
    catalogUnavailable = true;
    await page.getByRole("button", { name: "Check for updates" }).click();
    await page.getByText(/Showing the saved publication/).waitFor();
    await page.getByText("Fixture Elective", { exact: true }).waitFor();
  }, {
    "/rest/v1/app_controls": () => catalogUnavailable
      ? { status: 503, json: { message: "Fixture connection unavailable" } }
      : { json: {
        revision: 1,
        payload: { bidflow: {
          enabled: true,
          updatedAt: fixtureDate.toISOString(),
          courses: [{ code: "FIXTURE", name: "Fixture Elective", area: "Other", credits: 3 }],
        }, bidflowMilestones: { biddingCloses: "2027-01-05" } },
      } },
  });

  const electiveCode = Object.keys(LEGEND).find(code => code !== courseCode && code === code.toUpperCase() && Number(LEGEND[code].credits) > 0);
  let bidflowBackup = null;
  const bidflowFixtures = {
    "/rest/v1/app_controls": () => ({ json: {
      revision: 1,
      payload: { bidflow: {
        enabled: true, cohort: "PGP2", term: String(TERM.number), updatedAt: fixtureDate.toISOString(),
        courses: [
          { code: electiveCode, name: "Fixture primary elective", area: "Other", credits: Number(LEGEND[electiveCode].credits) },
          { code: "FALLBACK", name: "Fixture backup elective", area: "Other", credits: 0.35 },
        ],
      } },
    } }),
    "/rest/v1/bidflow_backups": () => ({ json: bidflowBackup ? [bidflowBackup] : [] }),
    "/rest/v1/rpc/save_bidflow_backup": request => {
      const { p_account, p_version, p_workspace } = request.postDataJSON();
      assert.equal(p_account, "user_termflow_smoke");
      assert.equal(p_version, bidflowBackup?.version ?? 0);
      bidflowBackup = { version: p_version + 1, workspace: p_workspace, updated_at: fixtureDate.toISOString() };
      return { json: bidflowBackup };
    },
  };
  await withPage("bidflow-review-and-backup", { viewport: { width: 390, height: 900 }, isMobile: true, hasTouch: true }, async page => {
    await open(page, "/?view=planner");
    await page.getByRole("button", { name: /Open BidFlow/i }).click();
    await page.locator(".bf-course").filter({ hasText: "Fixture primary elective" }).getByRole("button", { name: /^Primary / }).click();
    await page.locator(".bf-course").filter({ hasText: "Fixture backup elective" }).getByRole("button", { name: /^Backup / }).click();
    await page.getByRole("button", { name: /My plan/ }).click();
    const handoff = page.getByRole("region", { name: "Timetable review" });
    await handoff.getByRole("button", { name: /Review timetable picks/, expanded: false }).click();
    await handoff.getByText("Fixture primary elective").waitFor();
    const section = handoff.getByRole("combobox", { name: /Section for/ });
    if (await section.count()) await section.selectOption("A");
    const swap = page.getByRole("region", { name: "Preview a backup swap" });
    await swap.getByLabel("Replace primary choice").selectOption({ index: 1 });
    await swap.getByLabel("Use backup choice").selectOption({ index: 1 });
    await swap.getByText(/0.35 cr/).first().waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "BidFlow review fits mobile");
    await page.getByRole("button", { name: /Saved plans/ }).click();
    await page.getByLabel("Plan name").fill("Fixture plan");
    await page.getByRole("button", { name: "Save current plan" }).click();
    await page.getByRole("button", { name: "Check account backup" }).click();
    await page.getByRole("button", { name: "Back up this device" }).click();
    await page.getByText("Account backup saved.", { exact: true }).waitFor();
    await page.getByRole("button", { name: /My plan/ }).click();
    await handoff.getByRole("button", { name: /Review timetable picks/, expanded: false }).click();
    await handoff.getByRole("button", { name: "Add 1 to setup" }).click();
    await page.getByRole("button", { name: /Save changes/i }).waitFor();
  }, bidflowFixtures);

  await withPage("bidflow-restore-second-device", { viewport: { width: 1280, height: 900 } }, async page => {
    await open(page, "/?view=bidflow");
    await page.getByRole("button", { name: /Saved plans/ }).click();
    await page.getByRole("button", { name: "Check account backup" }).click();
    await page.getByRole("button", { name: "Restore account backup" }).click();
    await page.getByRole("button", { name: "Restore plans", exact: true }).click();
    await page.getByText("Fixture plan", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Undo last account restore" }).click();
    await page.getByText("Save a named copy of your current plan to revisit it later.").waitFor();
  }, bidflowFixtures);

  let catalogRevision = 1;
  let publishedCatalog = {
    bidflow: {
      enabled: true, cohort: "PGP2", term: String(TERM.number), updatedAt: fixtureDate.toISOString(),
      courses: [{ code: "ORIGINAL", name: "Existing elective", area: "Other", credits: 1 }],
    },
  };
  await withPage("bidflow-admin-import-preview", { viewport: { width: 1280, height: 900 } }, async page => {
    await open(page, "/?view=admin");
    await page.getByRole("tab", { name: "Schedule", exact: true }).click();
    await page.getByRole("navigation", { name: "Schedule sections" }).getByRole("button", { name: "BidFlow" }).click();
    const panel = page.getByRole("region", { name: "BidFlow catalog" });
    await panel.getByLabel("Import file").setInputFiles({
      name: "electives.csv", mimeType: "text/csv",
      buffer: Buffer.from("Code,Name,Credits\nREVISED,Existing elective,1.5\nADDED,New elective,1"),
    });
    await panel.getByText("1 added · 1 changed · 0 removed").waitFor();
    await panel.getByText("Course code ORIGINAL → REVISED").waitFor();
    assert.equal(await panel.getByRole("button", { name: "Publish catalog" }).isDisabled(), true);
    await panel.getByRole("button", { name: "Replace draft catalog" }).click();
    await panel.getByRole("button", { name: "Publish catalog" }).click();
    await panel.getByText("Catalog is now visible to students.").waitFor();
    assert.equal(catalogRevision, 2);
  }, {
    "/rest/v1/rpc/admin_role": () => ({ json: "schedule_editor" }),
    "/rest/v1/app_controls": () => ({ json: { revision: catalogRevision, payload: publishedCatalog } }),
    "/rest/v1/rpc/admin_publish_bidflow_catalog": request => {
      const { p_payload: { catalogIdentity, milestones, ...bidflow }, p_revision } = request.postDataJSON();
      assert.equal(p_revision, catalogRevision);
      assert.equal(Object.values(catalogIdentity.entries).some(entry => entry.aliases.flatMap(alias => JSON.parse(alias)).includes("ORIGINAL")), true);
      publishedCatalog = { bidflow, bidflowMilestones: milestones, bidflowCatalogIdentity: { ...catalogIdentity, publishedAt: bidflow.updatedAt } };
      return { json: ++catalogRevision };
    },
  });

  const backupItems = new Map();
  const backupFixture = {
    "/rest/v1/rpc/sync_placement_backup": request => {
      const changes = request.postDataJSON()?.p_changes || [];
      const results = changes.map(({ id, item, operationId, expectedVersion }) => {
        const version = backupItems.get(id)?.version || 0;
        if (version !== expectedVersion) return { id, operationId, version, status: "conflict" };
        backupItems.set(id, { id, item, version: version + 1 });
        return { id, operationId, version: version + 1, status: "applied" };
      });
      return { json: { items: [...backupItems.values()], results } };
    },
  };
  await withPage("placements-backup", { viewport: { width: 390, height: 900 }, isMobile: true, hasTouch: true }, async page => {
    await open(page, "/?view=placements");
    await page.getByRole("heading", { name: "Placements", exact: true }).waitFor();
    await page.getByRole("button", { name: "Add application", exact: true }).click();
    await page.getByLabel("Company", { exact: true }).fill("Fixture Recruiter");
    await page.getByLabel("Notes", { exact: true }).fill("Synthetic private note");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByText("Fixture Recruiter", { exact: true }).waitFor();
    assert.equal(backupItems.size, 0, "Applications stay on-device before backup opt-in");
    await page.getByRole("button", { name: "Enable private backup", exact: true }).click();
    await page.getByText("Applications are backed up to your account.", { exact: true }).waitFor();
    assert.equal([...backupItems.values()][0].item.notes, "Synthetic private note");
  }, backupFixture);

  await withPage("placements-second-device", { viewport: { width: 1280, height: 900 } }, async page => {
    await open(page, "/?view=placements");
    await page.getByText("No applications yet", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Enable private backup", exact: true }).click();
    await page.getByText("Fixture Recruiter", { exact: true }).waitFor();
    await page.getByText("Synthetic private note", { exact: true }).waitFor();
  }, backupFixture);

  await withPage("shared-device-account-switch", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, async (page, context) => {
    await context.addInitScript(() => {
      localStorage.setItem("pgp2.student-allocation", JSON.stringify({ userId: "user_termflow_smoke", allocation: { PRIVATE: "A" } }));
      localStorage.setItem("pgp2.course-hub-items", JSON.stringify([{ title: "First account's private note" }]));
    });
    await open(page, "/?fixtureSecondAccount=1");
    await page.getByRole("heading", { name: "Set up your timetable." }).waitFor();
    const keys = await page.evaluate(() => ["pgp2.last-user-id", "pgp2.setup", "pgp2.student-allocation", "pgp2.course-hub-items"].map(key => localStorage.getItem(key)));
    assert.deepEqual(keys.slice(0, 3), ["user_termflow_second", null, null]);
    assert.deepEqual(JSON.parse(keys[3] || "[]"), []);
  });

  for (const theme of ["light", "dark"]) {
    await withPage(`today-v2-${theme}`, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" }, async (page, context) => {
      await context.addInitScript(value => {
        localStorage.setItem("pgp2.theme", value);
        localStorage.setItem("pgp2.mobile-ui-version", "v2");
      }, theme);
      await open(page, "/?view=today");
      await page.locator(".mobile-ui-v2 .day-greeting-text").waitFor();
      await page.waitForFunction(value => (document.documentElement.dataset.theme || "light") === value, theme);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    });
  }

  await withPage("offline-reconnect", { viewport: { width: 1280, height: 900 } }, async (page, context) => {
    await open(page, "/?view=planner");
    await page.getByRole("heading", { name: "Your academic command centre" }).waitFor();
    await activateWorker(page);
    await context.setOffline(true);
    const response = await open(page, "/?view=planner&offline=1");
    assert.equal(response.fromServiceWorker(), true, "The cached app shell is available offline");
    await page.getByRole("heading", { name: "Your academic command centre" }).waitFor();
    const sidebar = page.locator("#termflow-sidebar");
    const expand = sidebar.getByRole("button", { name: "Expand sidebar" });
    if (await expand.isVisible()) await expand.click();
    const more = sidebar.getByRole("button", { name: /More/, expanded: false });
    if (await more.isVisible()) await more.click();
    await sidebar.getByRole("button", { name: "Split", exact: true }).click();
    await page.getByText("Needs a connection", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Retry" }).click();
    await page.getByText(/Still offline/).waitFor();
    assert.equal(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)), true);
    await context.setOffline(false);
    await page.getByText("Needs a connection", { exact: true }).waitFor({ state: "hidden" });
    await page.getByRole("navigation", { name: "Split sections" }).waitFor();
    assert.equal(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)), true);
  });
} catch (error) {
  console.error(`Smoke failure artifacts are under ${relative(root, artifacts)}`);
  throw error;
} finally {
  await browser?.close();
  const closed = once(server.httpServer, "close");
  server.httpServer.close();
  await closed;
}
