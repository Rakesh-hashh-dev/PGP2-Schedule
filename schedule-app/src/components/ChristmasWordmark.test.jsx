import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import ChristmasWordmark from "./ChristmasWordmark.jsx";
import { winterCampaign } from "../lib/winter.js";

describe("Christmas logo", () => {
  it("is still announced as TermFlow", () => {
    expect(renderToStaticMarkup(<ChristmasWordmark />)).toContain('role="img" aria-label="TermFlow"');
  });
  it("gives every copy its own gradients, all of them defined", () => {
    const html = renderToStaticMarkup(<><ChristmasWordmark /><ChristmasWordmark /></>);
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...html.matchAll(/url\(#([^)]+)\)/g)].every(m => ids.includes(m[1]))).toBe(true);
  });
  it("has a Christmas occasion on 24 and 25 December only (IST)", () => {
    const on = iso => winterCampaign(new Date(iso), {})?.occasion === "christmas";
    expect([on("2026-12-23T23:59:00+05:30"), on("2026-12-24T00:00:00+05:30"), on("2026-12-25T23:59:00+05:30"), on("2026-12-26T00:00:00+05:30")])
      .toEqual([false, true, true, false]);
  });
});
