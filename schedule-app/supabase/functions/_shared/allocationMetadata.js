// Legacy feeds still include a bulk roster. Reduce it at the boundary and
// retain only the public statistics needed by schedule and rollover tools.
export function allocationMetadata(feed) {
  const summary = feed?.ROSTER_SUMMARY;
  const combined = feed?.COMBINED_SECTIONS;
  if (summary && Array.isArray(combined)) return { summary, combined };

  const roster = Object.values(feed?.STUDENTS || {});
  const byCourse = Object.create(null);
  const bySection = Object.create(null);
  for (const courses of roster) {
    for (const [code, section] of Object.entries(courses || {})) {
      const label = section || "(blank)";
      bySection[label] = (bySection[label] || 0) + 1;
      if (!section) continue;
      const counts = byCourse[code] ??= Object.create(null);
      counts[section] = (counts[section] || 0) + 1;
    }
  }

  return {
    combined: Array.isArray(combined) ? combined : Object.keys(byCourse).filter(code => Object.keys(byCourse[code]).join("") === "Single"),
    summary: summary || { studentCount: roster.length, byCourse, bySection },
  };
}
