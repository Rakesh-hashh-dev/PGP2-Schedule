import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ClashMoveNotice from "./ClashMoveNotice.jsx";
import { clashSuggestions, unlistedMoves } from "../lib/sessionMoves.js";

const classes = [
  { date: "2026-12-23", section: "A", start: "10:00", end: "11:30", type: "class", code: "SA", session: "1 (Prof. R. Vivekanand)" },
  { date: "2026-12-23", section: "B", start: "12:00", end: "13:30", type: "class", code: "SA", session: "1 (Prof. R. Vivekanand)", room: "A02" },
  { date: "2026-12-23", section: "Single", start: "10:00", end: "11:30", type: "class", code: "CSRM", session: "2 (Prof. A. Manish Kumar)" },
];
const flags = [{ date: "2026-12-23", code: "SA", session: "1 (Prof. R. Vivekanand)", section: "A" }];
const noop = () => {};

describe("ClashMoveNotice", () => {
  it("names the session, its clash and where the other section takes it", () => {
    const suggestions = clashSuggestions(classes, { SA: "A", CSRM: "Single" }, flags, {});
    const html = renderToStaticMarkup(<ClashMoveNotice suggestions={suggestions} onMove={noop} onDismiss={noop} onUndo={noop} />);
    expect(html).toContain("SA-1");
    expect(html).toContain("clashes with CSRM-2");
    expect(html).toContain("Attend with Sec B");
    expect(html).toContain("12:00PM · A02");
    expect(html).toContain("Move to Sec B");
    expect(html).not.toContain("Move all");
  });

  it("renders nothing with no suggestions or moves", () => {
    expect(renderToStaticMarkup(<ClashMoveNotice suggestions={[]} moved={[]} onMove={noop} onDismiss={noop} onUndo={noop} />)).toBe("");
  });

  it("offers the way back when the sheet stops listing a moved session", () => {
    const moves = [{ code: "SA", session: "1", from: "A", to: "B" }];
    const unlisted = unlistedMoves(classes, { SA: "A" }, [], { moves, todayISO: "2026-12-23" });
    const html = renderToStaticMarkup(<ClashMoveNotice suggestions={[]} unlisted={unlisted} onMove={noop} onDismiss={noop} onUndo={noop} onKeep={noop} />);
    expect(html).toContain("A class you moved no longer clashes");
    expect(html).toContain("Back to Sec A");
    expect(html).toContain("Stay in Sec B");
    expect(html).toContain("10:00AM");
  });

  it("lists a moved session with undo", () => {
    const html = renderToStaticMarkup(<ClashMoveNotice suggestions={[]} onMove={noop} onDismiss={noop} onUndo={noop}
      moved={[{ key: "SA|1", code: "SA", session: "1", from: "A", to: "B", cls: { ...classes[1], section: "A", movedFrom: "B" } }]} />);
    expect(html).toContain("Moved to the other section");
    expect(html).toContain("Undo");
    expect(html).toContain("Subscribe again so it shows this move");
  });
});
