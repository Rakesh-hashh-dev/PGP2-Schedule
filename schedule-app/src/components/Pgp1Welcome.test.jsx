import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import Pgp1Welcome from "./Pgp1Welcome.jsx";
import { winterCampaign } from "../lib/winter.js";

const view = (iso, level = "full", flags = {}) => {
  const now = new Date(iso), campaign = winterCampaign(now, flags);
  const enabled = !!campaign && level !== "off";
  const winter = { campaign, prefs: { level, seen: false }, enabled, full: enabled && level === "full" };
  return renderToStaticMarkup(<Pgp1Welcome user={{ id: "x", firstName: "Asha" }} winter={winter} now={now} />);
};

describe("PGP1 welcome in winter", () => {
  it("dresses up on Christmas", () => {
    const html = view("2026-12-24T12:00:00+05:30");
    expect(html).toContain("Merry Christmas, Asha.");
    expect(html).toContain("winter-lights");
    expect(html).toContain("whs-pgp1");
  });
  it("shows the usual page, but keeps the switch, when a student turns it off", () => {
    const html = view("2026-12-24T12:00:00+05:30", "off");
    expect(html).toContain("Welcome to TermFlow, Asha.");
    expect(html).not.toMatch(/winter-lights|whs-pgp1|winter-intro/);
    expect(html).toContain("winter-options");
  });
  it("has no trace of winter out of season or when an admin stops it", () => {
    for (const html of [view("2027-02-02T12:00:00+05:30"), view("2026-12-24T12:00:00+05:30", "full", { features: { winterDecor: false } })]) {
      expect(html).toContain("Welcome to TermFlow, Asha.");
      expect(html).not.toMatch(/winter-|whs-/);
    }
  });
});
