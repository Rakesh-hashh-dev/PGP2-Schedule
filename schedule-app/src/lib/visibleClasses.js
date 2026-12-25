// Which rows of the timetable a student sees. Shared by the student app and the admin
// site's "What they see", so the two can't drift apart.
//
// `enrolled` maps a course code to the student's section, `mine` is the set of codes
// they show, and `provisional` holds courses whose section isn't known yet.
export function visibleClasses(classes, { enrolled, mine, legend, provisional }) {
  if (!enrolled || !mine) return [];
  const seen = new Set();
  return classes.filter((c) => {
    if (c.type === "class") {
      const sec = enrolled[c.code];
      // Provisional courses fall through to every section: showing both A and
      // B is noisy, but it is the only honest option while the real section is
      // unknown, and far better than the course vanishing.
      return sec !== undefined && (c.section === sec || c.section === "Single" || c.section === "All" || provisional.has(c.code)) && mine.has(c.code);
    }
    if (c.type === "cancelled" && c.code) {
      const sec = enrolled[c.code];
      return sec !== undefined && mine.has(c.code) && (c.section === sec || c.section === "Single" || c.section === "All" || provisional.has(c.code));
    }
    // Exams: the feed leaves `code` blank; try to infer the course code from
    // the entry name (e.g. "SAPM MID Term Exam" → "SAPM") and gate on enrollment.
    // If the name doesn't start with a recognisable enrolled code, show the
    // event to everyone (Term Registration, holidays, breaks, etc.).
    if (c.type === "exam" || (c.type === "cancelled" && !c.code)) {
      const key = c.date + c.slot + c.name;
      if (seen.has(key)) return false;
      const code = c.code || (c.name || "").match(/^([A-Za-z]{2,8})\b/)?.[1]?.toUpperCase();
      if (code && Object.keys(legend || {}).includes(code)) {
        if (!mine.has(code)) return false;
      }
      seen.add(key); return true;
    }
    const key = c.date + (c.slot || c.start || "") + (c.code || "") + c.name;
    if (seen.has(key)) return false; seen.add(key); return true;
  });
}
