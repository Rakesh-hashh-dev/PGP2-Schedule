import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import MobileV2MorePage from "./MobileV2MorePage.jsx";

const requiredProps = {
  user: { firstName: "Student" },
  navCounts: { unreadChangeCount: 2, unreadFriendCount: 0 },
  onNavigate: () => {},
  onOpenMess: () => {},
  onOpenCalendar: () => {},
  onFilter: () => {},
  onEditSetup: () => {},
  onWhatsNew: () => {},
  onFeedback: () => {},
  onOpenGuide: () => {},
  onSignOut: () => {},
};

describe("MobileV2MorePage", () => {
  it("keeps the core campus, tool, settings and account routes reachable", () => {
    const html = renderToStaticMarkup(<MobileV2MorePage {...requiredProps} />);
    for (const label of [
      "Announcements", "Campus Board", "Mess menu", "Full timetable",
      "Split", "Add to calendar", "Filter subjects",
      "Edit setup", "Submit feedback", "Sign out",
    ]) expect(html).toContain(label);
    expect(html).not.toContain("Leave planner");
    expect(html.indexOf("Planner")).toBeLessThan(html.indexOf("Campus Board"));
  });

  it("removes gated rows without leaving empty personal content", () => {
    const hidden = renderToStaticMarkup(
      <MobileV2MorePage {...requiredProps} enableFriends={false} enableCompanion={false} wrappedActive={false} showAdmin={false} />
    );
    for (const label of ["Social", "Companion", "Term Wrapped", "Admin tools"]) expect(hidden).not.toContain(label);

    const visible = renderToStaticMarkup(
      <MobileV2MorePage {...requiredProps} enableFriends enableCompanion wrappedActive showAdmin />
    );
    for (const label of ["Social", "Companion", "Term Wrapped", "Admin tools"]) expect(visible).toContain(label);
  });
});
