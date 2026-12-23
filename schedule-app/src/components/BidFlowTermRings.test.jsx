import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import BidFlowTermRings from "./BidFlowTermRings.jsx";

const row = (credits, min = 18, max = 21) => renderToStaticMarkup(<BidFlowTermRings termSummary={[{ term: "Term 4", credits, min, max }]} />);

describe("BidFlow term rings", () => {
  it("closes the ring at the minimum", () => {
    expect(row(9)).toContain('stroke-dasharray="50 100"');
    expect(row(18)).toContain('stroke-dasharray="100 100"');
    expect(row(9)).toContain("of 18–21 cr");
  });
  it("draws no fill at zero, and copes with no minimum", () => {
    expect(row(0)).not.toContain("bf-ring-fill");
    expect(row(6, 0, 12)).toContain('stroke-dasharray="50 100"');
  });
  it("says how far over the maximum a term is", () => {
    expect(row(24)).toContain("3.0 cr over");
  });
  it("shows nothing without terms", () => {
    expect(renderToStaticMarkup(<BidFlowTermRings termSummary={[]} />)).toBe("");
  });
});
