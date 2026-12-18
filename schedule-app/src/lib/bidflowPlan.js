export const GENERATED_COURSE_PREFIX = 'BF-CAT-';

export function officialCourseCode(code) {
  return code && !code.startsWith(GENERATED_COURSE_PREFIX) ? code : '';
}


const EMPTY_PLAN = { primary: [], backup: [] };
const EMPTY_WORKSPACE = { plan: EMPTY_PLAN, saved: [] };
const ROMAN_TERMS = ['I', 'II', 'III', 'IV', 'V', 'VI'];

export function termKey(term) {
  const value = String(term || '').trim().replace(/^term\s+/i, '').toUpperCase();
  return /^[1-6]$/.test(value) ? ROMAN_TERMS[Number(value) - 1] : value;
}

export function termDisplayLabel(term) {
  const index = ROMAN_TERMS.indexOf(termKey(term));
  return index < 0 ? term : 'Term ' + (index + 1);
}

export function bidflowCourseKey(course, defaultTerm) {
  return JSON.stringify([termKey(course.term || defaultTerm), course.code]);
}

export function generatedCourseCode(name) {
  const normalized = name.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  const slug = normalized.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20).toUpperCase();
  let hash = 2166136261;
  for (const char of normalized) hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
  return GENERATED_COURSE_PREFIX + (slug || 'COURSE') + '-' + (hash >>> 0).toString(36).toUpperCase();
}

export function bidflowPlanKey(accountId, config) {
  return 'pgp2.bidflow-plan-v2:' + JSON.stringify([accountId, config.cohort.trim().toUpperCase(), termKey(config.term)]);
}

export function loadBidflowWorkspace(key) {
  if (!key) return EMPTY_WORKSPACE;
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null');
    return {
      ...normalizeBidflowWorkspace(value),
      restorePoint: value?.restorePoint ? normalizeBidflowWorkspace(value.restorePoint) : null,
    };
  } catch {
    return EMPTY_WORKSPACE;
  }
}

export function normalizeBidflowWorkspace(value) {
  const saved = Array.isArray(value?.saved) ? value.saved : [];
  return {
    plan: normalizePlan(value?.plan),
    saved: saved.filter(item => typeof item?.id === 'string' && typeof item?.name === 'string')
      .slice(0, 5)
      .map(item => ({ id: item.id, name: item.name, plan: normalizePlan(item.plan) })),
    labels: Object.fromEntries(Object.entries(value?.labels || {}).filter(([, label]) => typeof label === 'string')),
  };
}

function normalizePlan(value) {
  const primary = uniqueIds(value?.primary);
  return { primary, backup: uniqueIds(value?.backup).filter(id => !primary.includes(id)) };
}

function uniqueIds(list) {
  return Array.isArray(list) ? [...new Set(list.filter(id => typeof id === 'string' && id))] : [];
}

export function availablePlan(plan, courseMap) {
  return {
    primary: plan.primary.filter(id => Object.hasOwn(courseMap, id)),
    backup: plan.backup.filter(id => Object.hasOwn(courseMap, id)),
  };
}

export function summarizeBidflowPlan(plan, courseMap) {
  const selected = plan.primary.map(id => courseMap[id]).filter(Boolean);
  const tally = field => Object.entries(selected.reduce((result, course) => {
    result[course[field]] = addCredits(result[course[field]] || 0, course.credits);
    return result;
  }, Object.create(null)));
  return {
    credits: selected.reduce((sum, course) => addCredits(sum, course.credits), 0),
    byTerm: tally('term'),
    byArea: tally('area'),
  };
}

// Institute rule: the area(s) with the most primary credits are majors (ties = dual/multi
// major); the area(s) at the next-highest total are minors (ties = all minors). Optional
// admin minimums gate each label. "Other" holds courses without an area and never counts.
export const SPECIALIZATION_EXCLUDED_AREA = 'Other';
export function bidflowSpecializations(byArea, rules = {}) {
  const majorMin = Number.isFinite(rules?.majorMinCredits) ? rules.majorMinCredits : null;
  const minorMin = Number.isFinite(rules?.minorMinCredits) ? rules.minorMinCredits : null;
  const counted = byArea.filter(([area, total]) => area !== SPECIALIZATION_EXCLUDED_AREA && total > 0);
  const tiers = [...new Set(counted.map(([, total]) => creditUnits(total)))].sort((a, b) => b - a);
  const meets = (total, min) => min === null || creditUnits(total) >= creditUnits(min);
  const top = counted.filter(([, total]) => creditUnits(total) === tiers[0]);
  const majors = top.every(([, total]) => meets(total, majorMin)) ? top.map(([area]) => area) : [];
  const minors = majors.length && tiers.length > 1
    ? counted.filter(([, total]) => creditUnits(total) === tiers[1] && meets(total, minorMin)).map(([area]) => area)
    : [];
  const rows = [...counted].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([area, credits]) => ({
    area, credits,
    role: majors.includes(area) ? 'major' : minors.includes(area) ? 'minor' : null,
  }));
  let hint = null;
  if (counted.length && !majors.length && majorMin !== null) {
    hint = `${formatCredits(addCredits(majorMin, -top[0][1]))} cr more in ${top.map(([area]) => area).join(' or ')} for a major`;
  } else if (majors.length && !minors.length && minorMin !== null && tiers.length > 1) {
    const next = counted.filter(([, total]) => creditUnits(total) === tiers[1]);
    hint = `${formatCredits(addCredits(minorMin, -next[0][1]))} cr more in ${next.map(([area]) => area).join(' or ')} for a minor`;
  }
  return { rows, majors, minors, hint, uncounted: byArea.some(([area]) => area === SPECIALIZATION_EXCLUDED_AREA) };
}

const creditPrecision = 1_000_000;
const creditUnits = value => Math.round(value * creditPrecision);
export const addCredits = (left, right) => (creditUnits(left) + creditUnits(right)) / creditPrecision;
export const formatCredits = value => Number(value).toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 6 });

export function timetableHandoff(ids, courseMap, { term, cohort, legend, sectionsByCode, picked }, catalogCohort) {
  if (!termKey(term) || (cohort && cohort.toUpperCase() !== catalogCohort.trim().toUpperCase())) {
    return { eligible: {}, blocked: [], otherTerm: 0, unavailable: true };
  }
  const eligible = [];
  const blocked = [];
  let otherTerm = 0;
  for (const id of ids) {
    const item = courseMap[id];
    if (termKey(item.term) !== termKey(term)) {
      otherTerm++;
      continue;
    }
    const { code, credits } = item;
    const course = officialCourseCode(code) && Object.hasOwn(legend, code) ? legend[code] : null;
    if (!course || !Number.isFinite(Number(course.credits)) || creditUnits(Number(course.credits)) !== creditUnits(credits)) {
      blocked.push(code);
      continue;
    }
    const sections = [...new Set((sectionsByCode?.[code] || []).filter(section => section === 'A' || section === 'B'))];
    const current = picked[code];
    if (sections.length > 1 && !sections.includes(current)) {
      blocked.push(code);
      continue;
    }
    eligible.push([code, sections.includes(current) ? current : sections[0] || 'Single']);
  }
  return { eligible: Object.fromEntries(eligible), blocked, otherTerm, unavailable: false };
}

export function bidflowTimetableReview(ids, courseMap, timetable, cohort, sections = {}) {
  const handoff = timetableHandoff(ids, courseMap, { ...timetable, picked: { ...timetable.picked, ...sections } }, cohort);
  const rows = ids.map(id => {
    const course = courseMap[id];
    const { code } = course;
    if (handoff.unavailable) return { course, note: 'Timetable is unavailable for this catalog' };
    if (termKey(course.term) !== termKey(timetable.term)) return { course, note: 'Different term' };
    if (!officialCourseCode(code)) return { course, note: 'Official course code needed' };
    const scheduledCredits = timetable.legend[code]?.credits;
    if (scheduledCredits == null || creditUnits(Number(scheduledCredits)) !== creditUnits(course.credits)) {
      return { course, note: scheduledCredits == null ? 'Course unavailable in setup' : 'Credits differ from the timetable' };
    }
    const options = [...new Set((timetable.sectionsByCode?.[code] || []).filter(section => section === 'A' || section === 'B'))];
    return { course, options, section: handoff.eligible[code] };
  });
  const picks = { ...timetable.picked, ...handoff.eligible };
  const proposed = new Set(Object.keys(handoff.eligible));
  const sessions = (timetable.classes || []).filter(session =>
    (session.type === 'class' || session.type === 'exam') && session.date
    && Object.hasOwn(picks, session.code)
    && (!session.section || ['Single', 'All', picks[session.code]].includes(session.section))
    && (session.startTime || session.start) && (session.endTime || session.end));
  const byDate = Object.groupBy(sessions, session => session.date);
  const clashes = new Set();
  for (const day of Object.values(byDate)) {
    for (const [index, first] of day.entries()) {
      for (const second of day.slice(index + 1)) {
        if (first.code === second.code || (!proposed.has(first.code) && !proposed.has(second.code))) continue;
        if ((first.startTime || first.start) < (second.endTime || second.end)
          && (second.startTime || second.start) < (first.endTime || first.end)) {
          clashes.add([first.code, second.code].sort().join(' / ') + ' · ' + first.date);
        }
      }
    }
  }
  return { ...handoff, rows, clashes: [...clashes], scheduledCodes: new Set(sessions.map(item => item.code)) };
}

export function swapBidflowChoices(plan, primaryId, backupId) {
  if (!plan.primary.includes(primaryId) || !plan.backup.includes(backupId)) return plan;
  return {
    primary: plan.primary.map(id => id === primaryId ? backupId : id),
    backup: plan.backup.map(id => id === backupId ? primaryId : id),
  };
}

export const BIDFLOW_EXPORT_HEADERS = [
  'Choice', 'Rank', 'Term', 'Course Title', 'Area', 'Credits', 'Faculty', 'Faculty Type', 'Course Code',
];

export function bidflowExportRows(plan, courseMap) {
  const selected = availablePlan(plan, courseMap);
  return [['Primary', selected.primary], ['Backup', selected.backup]].flatMap(([choice, ids]) =>
    ids.map((id, index) => {
      const { code, name, term, area, credits, faculty, facultyType } = courseMap[id];
      return [choice, index + 1, termDisplayLabel(term), name, area, credits, faculty, facultyType, officialCourseCode(code)];
    })
  );
}

export function generateBidFlowCsv(plan, courseMap) {
  return [BIDFLOW_EXPORT_HEADERS, ...bidflowExportRows(plan, courseMap)].map(row => row.map(value => {
    let cell = String(value ?? '');
    if (/^[\s]*[=+\-@]|^[\t\r\n]/.test(cell)) cell = "'" + cell;
    return '"' + cell.replaceAll('"', '""') + '"';
  }).join(',')).join('\r\n');
}

export function bidflowCatalogNotice({ payload: { bidflow }, loaded, error }) {
  if (bidflow.enabled) return null;
  if (bidflow.updatedAt) return 'BidFlow is currently hidden from students.';
  if (!loaded) return 'Checking for electives…';
  if (error) return 'The elective catalog is temporarily unavailable.';
  return 'The elective catalog hasn’t been published yet.';
}

export function bidflowCatalogFreshness({ payload: { bidflow }, loaded, refreshing, checkedAt, source, error }) {
  const status = refreshing || !loaded ? 'checking'
    : error ? (source === 'cache' ? 'saved' : 'unavailable')
    : source === 'live' ? 'checked' : 'saved';
  return { status, publishedAt: bidflow.updatedAt, checkedAt };
}

export const BIDFLOW_MILESTONE_LABELS = Object.freeze({
  biddingOpens: 'Bidding opens',
  biddingCloses: 'Bidding closes',
  allocationDay: 'Allocation day',
});

export function bidflowMilestones(config) {
  if (!config?.enabled) return [];
  return Object.entries(BIDFLOW_MILESTONE_LABELS).flatMap(([id, label]) => {
    const date = config.milestones?.[id];
    return date ? [{ id, label, date }] : [];
  });
}

export function creditStatus(total, min, max) {
  if (creditUnits(total) < creditUnits(min)) return { kind: 'under', label: formatCredits(addCredits(min, -total)) + ' cr below minimum' };
  if (creditUnits(total) > creditUnits(max)) return { kind: 'over', label: formatCredits(addCredits(total, -max)) + ' cr above maximum' };
  return { kind: 'within', label: 'Within range' };
}
