
import { afterEach, expect, it, vi } from 'vitest';
import { GENERATED_COURSE_PREFIX, availablePlan, bidflowCatalogFreshness, bidflowCourseKey, bidflowMilestones, bidflowPlanKey, bidflowTimetableReview, creditStatus, generateBidFlowCsv, loadBidflowWorkspace, summarizeBidflowPlan, swapBidflowChoices, timetableHandoff } from './bidflowPlan.js';
import { bidflowCatalog, prepareBidflowIdentity, reconcileBidflowPlan, reviewBidflowImport } from './bidflowCatalog.js';
import { normalizeControls, validateControls } from './controlsSchema.js';
import { normalizeCourses, parseCSVText } from './bidflowFeed.js';
import { generateBidFlowPdfHtml } from './bidflowPdf.js';

const first = { code: 'ECOM', term: 'Term IV', credits: 3, name: 'E-commerce', area: 'ISM' };
const second = { code: 'ECOM', term: 'Term V', credits: 1.5, name: 'E-commerce research', area: 'ISM' };
const firstKey = bidflowCourseKey(first, 'IV');
const secondKey = bidflowCourseKey(second, 'IV');
const map = { [firstKey]: first, [secondKey]: second };
afterEach(() => vi.unstubAllGlobals());

it('exposes only approved milestone dates on an enabled catalog and preserves legacy publications', () => {
  const milestones = { biddingCloses: '2027-02-10', allocationDay: '2027-02-12' };
  const enabled = validateControls('bidflow', { enabled: true, courses: [first], milestones });
  expect(bidflowMilestones(enabled)).toEqual([
    { id: 'biddingCloses', label: 'Bidding closes', date: '2027-02-10' },
    { id: 'allocationDay', label: 'Allocation day', date: '2027-02-12' },
  ]);
  expect(bidflowMilestones({ ...enabled, enabled: false })).toEqual([]);
  expect(bidflowMilestones(validateControls('bidflow', { enabled: true, courses: [first] }))).toEqual([]);
  expect(bidflowMilestones(normalizeControls({ bidflow: { enabled: true, courses: [first] }, bidflowMilestones: milestones }).bidflow)).toEqual(bidflowMilestones(enabled));
  expect(() => validateControls('bidflow', { milestones: { ...milestones, biddingOpens: '2027-02-11' } })).toThrow(/must follow/);
  expect(() => validateControls('bidflow', { milestones: { allocationDay: '2027-02-29' } })).toThrow(/valid calendar dates/);
});

it('separates the catalog publication from a cached or failed recheck', () => {
  const state = {
    payload: { bidflow: { updatedAt: '2027-01-01T12:00:00Z' } },
    loaded: true,
    checkedAt: '2027-01-05T12:00:00Z',
  };
  expect(bidflowCatalogFreshness({ ...state, source: 'live' })).toEqual({
    status: 'checked', publishedAt: state.payload.bidflow.updatedAt, checkedAt: state.checkedAt,
  });
  expect(bidflowCatalogFreshness({ ...state, source: 'cache', error: 'offline' }).status).toBe('saved');
  expect(bidflowCatalogFreshness({ ...state, source: null, error: 'offline' }).status).toBe('unavailable');
  expect(bidflowCatalogFreshness({ ...state, source: 'cache', refreshing: true }).status).toBe('checking');
});

it('keeps same-code electives distinct across terms and rejects normalized duplicates', () => {
  expect(validateControls('bidflow', { enabled: true, courses: [first, second] }).courses).toHaveLength(2);
  expect(() => normalizeCourses([first, { ...first, term: '4', code: 'ecom' }])).toThrow(/duplicates/);
  expect(() => validateControls('bidflow', { courses: [first, { ...first, term: '4' }] })).toThrow(/within each term/);
  expect(normalizeControls({}).bidflow).toMatchObject({ enabled: false, courses: [] });
});

it('parses multiline CSV and rejects missing credits without inventing values', () => {
  const [course] = parseCSVText('Code,Name,Credits\r\nECOM,"First\nsecond ""line""",1.5');
  expect(course).toMatchObject({ name: 'First\nsecond "line"', credits: 1.5 });
  expect(() => parseCSVText('Code,Name,Credits\nECOM,E-commerce,')).toThrow(/positive numeric credits/);
});

it('isolates and validates saved plans by account, cohort and planning cycle', () => {
  const config = { cohort: 'PGP2', term: 'Term IV' };
  const key = bidflowPlanKey('student-1', config);
  const plan = { primary: [firstKey, firstKey, 42], backup: [firstKey, secondKey] };
  vi.stubGlobal('localStorage', { getItem: lookup => lookup === key ? JSON.stringify({ plan, saved: [{ id: 'one', name: 'Plan A', plan }] }) : null });
  expect(loadBidflowWorkspace(key)).toMatchObject({ plan: { primary: [firstKey], backup: [secondKey] }, saved: [{ id: 'one' }] });
  expect(loadBidflowWorkspace(bidflowPlanKey('student-2', config)).saved).toEqual([]);
  expect(loadBidflowWorkspace(bidflowPlanKey('student-1', { ...config, term: 'V' })).plan.primary).toEqual([]);
  expect(loadBidflowWorkspace()).toEqual({ plan: { primary: [], backup: [] }, saved: [] });
  expect(availablePlan({ primary: ['unavailable'], backup: [secondKey] }, map)).toEqual({ primary: [], backup: [secondKey] });
});

it('sums primary credits individually by term and area', () => {
  expect(summarizeBidflowPlan({ primary: [firstKey, secondKey], backup: [] }, map)).toEqual({
    credits: 4.5, byTerm: [['Term IV', 3], ['Term V', 1.5]], byArea: [['ISM', 4.5]],
  });
  expect(summarizeBidflowPlan({ primary: [firstKey], backup: [secondKey] }, map).credits).toBe(3);
});

it('hands off the current term and cohort while preserving assigned sections', () => {
  const timetable = { cohort: 'PGP2', term: '5', legend: { ECOM: { credits: '1.5' } }, sectionsByCode: { ECOM: ['A', 'B'] }, picked: { ECOM: 'B' } };
  expect(timetableHandoff([firstKey, secondKey], map, timetable, 'PGP2')).toEqual({ eligible: { ECOM: 'B' }, blocked: [], otherTerm: 1, unavailable: false });
  expect(timetableHandoff([secondKey], map, { ...timetable, picked: {} }, 'PGP2').blocked).toEqual(['ECOM']);
  expect(timetableHandoff([secondKey], map, { ...timetable, legend: { ECOM: { credits: 3 } } }, 'PGP2').eligible).toEqual({});
  expect(timetableHandoff([secondKey], map, timetable, 'PGP1').unavailable).toBe(true);
});

it('preserves punctuation in CSV and renders course details as text in print', () => {
  const special = { [firstKey]: { ...first, name: 'Research "#1"', faculty: '=Faculty & Co' } };
  const plan = { primary: [firstKey], backup: [] };
  const csv = generateBidFlowCsv(plan, special);
  expect(csv).toContain('"Choice","Rank","Term","Course Title","Area","Credits","Faculty","Faculty Type","Course Code"');
  expect(csv).toContain('"Primary","1","Term 4","Research ""#1""","ISM","3","\'=Faculty & Co"');
  const html = generateBidFlowPdfHtml({ plan, courseMap: special, rulesText: '<b>Rules & notes</b>' });
  expect(html).toContain('Research &quot;#1&quot;');
  expect(html).toContain('&lt;b&gt;Rules &amp; notes&lt;/b&gt;');
});


it('keeps generated catalog IDs out of timetable setup', () => {
  const course = { ...second, code: GENERATED_COURSE_PREFIX + 'ECOM' };
  const id = bidflowCourseKey(course, 'V');
  const timetable = { cohort: 'PGP2', term: 'V', legend: { [course.code]: { credits: 1.5 } }, sectionsByCode: {}, picked: {} };
  expect(timetableHandoff([id], { [id]: course }, timetable, 'PGP2')).toMatchObject({
    eligible: {}, blocked: [course.code],
  });
  const plan = { primary: [id], backup: [] };
  expect(generateBidFlowCsv(plan, { [id]: course })).not.toContain(course.code);
  expect(generateBidFlowPdfHtml({ plan, courseMap: { [id]: course } })).not.toContain(course.code);
});

it('preserves old selections and stable identities when a code is added and then corrected', () => {
  const [legacy] = parseCSVText('Name,Credits\nDesign Thinking,0.3');
  const [firstCode] = parseCSVText('Code,Name,Credits\nDES1,Design Thinking,0.3');
  const [corrected] = parseCSVText('Code,Name,Credits\nDES2,Design Thinking,0.4');
  const state = { cohort: 'PGP2', term: 'IV', courses: [legacy] };
  const firstImport = reviewBidflowImport(state.courses, [firstCode], state.term);
  expect(firstImport.changed).toEqual([{ before: legacy, course: firstCode, differences: ['code'] }]);
  const withCode = {
    ...state, courses: [firstCode], catalogIdentity: prepareBidflowIdentity(state, [firstCode], firstImport.matches),
  };
  const oldKey = bidflowCourseKey(legacy, state.term);
  const firstCatalog = bidflowCatalog(withCode);
  const id = firstCatalog.courses[0].id;
  expect(reconcileBidflowPlan({ primary: [oldKey], backup: [] }, firstCatalog.aliases).primary).toEqual([id]);

  const latestImport = reviewBidflowImport(withCode.courses, [corrected], state.term);
  expect(latestImport.changed[0].differences).toEqual(['code', 'credits']);
  const updatedAt = '2026-12-16T12:00:00.000Z';
  const latest = normalizeControls({
    bidflow: { ...state, courses: [corrected], updatedAt },
    bidflowCatalogIdentity: { ...prepareBidflowIdentity(withCode, [corrected], latestImport.matches), publishedAt: updatedAt },
  }).bidflow;
  const finalCatalog = bidflowCatalog(latest);
  expect(finalCatalog.courses[0].id).toBe(id);
  expect(reconcileBidflowPlan({
    primary: [oldKey, bidflowCourseKey(firstCode, state.term)], backup: [id],
  }, finalCatalog.aliases)).toEqual({ primary: [id], backup: [] });
});

it('leaves ambiguous title matches for manual review', () => {
  const duplicate = { ...first, code: 'ECOM2' };
  const incoming = { ...first, code: 'ECOM3' };
  expect(reviewBidflowImport([first, duplicate], [incoming], 'IV')).toMatchObject({
    added: [incoming], removed: [first, duplicate], changed: [],
  });
});

it('flags a legacy code for review when a different elective takes the code', () => {
  const moved = { ...first, code: 'ECOM2' };
  const replacement = { ...first, name: 'Retail Operations' };
  const state = { cohort: 'PGP2', term: 'IV', courses: [first] };
  state.catalogIdentity = prepareBidflowIdentity(state);
  const original = bidflowCatalog(state).courses[0].id;
  const incoming = [replacement, moved];
  const { matches } = reviewBidflowImport(state.courses, incoming, state.term);
  const next = bidflowCatalog({ ...state, courses: incoming, catalogIdentity: prepareBidflowIdentity(state, incoming, matches) });
  expect(next.courses.find(course => course.code === moved.code).id).toBe(original);
  const legacyKey = bidflowCourseKey(first, state.term);
  expect(reconcileBidflowPlan({ primary: [legacyKey], backup: [] }, next.aliases).primary).toEqual([legacyKey]);
});

it('compares fractional credit boundaries consistently in summaries and print', () => {
  const catalog = {
    A: { ...first, credits: 0.1 },
    B: { ...first, credits: 0.2 },
  };
  const plan = { primary: ['A', 'B'], backup: [] };
  expect(summarizeBidflowPlan(plan, catalog).credits).toBe(0.3);
  expect(creditStatus(0.1 + 0.2, 0.3, 0.3).kind).toBe('within');
  expect(creditStatus(0.325, 0.3, 0.3).label).toBe('0.025 cr above maximum');
  expect(generateBidFlowPdfHtml({ plan, courseMap: catalog, minCredits: 0.3, maxCredits: 0.3 })).not.toContain('Over Maximum');
});

it('previews a backup at the original rank and checks the selected section for clashes', () => {
  const other = { ...second, code: 'STRAT' };
  const plan = { primary: ['one', 'two'], backup: ['three', 'four'] };
  expect(swapBidflowChoices(plan, 'two', 'three')).toEqual({ primary: ['one', 'three'], backup: ['two', 'four'] });
  expect(plan.primary[1]).toBe('two');
  const timetable = {
    cohort: 'PGP2', term: 'V', picked: { EXISTING: 'A' },
    legend: { STRAT: { credits: 1.5 } },
    sectionsByCode: { STRAT: ['A', 'B'] },
    classes: [
      { code: 'EXISTING', section: 'A', type: 'class', date: '2027-01-08', start: '10:00', end: '11:00' },
      { code: 'STRAT', section: 'A', type: 'class', date: '2027-01-08', start: '10:30', end: '11:30' },
      { code: 'STRAT', section: 'B', type: 'class', date: '2027-01-08', start: '11:00', end: '12:00' },
    ],
  };
  const review = section => bidflowTimetableReview(['three'], { three: other }, timetable, 'PGP2', { STRAT: section });
  expect(review('').eligible).toEqual({});
  expect(review('A').clashes).toEqual(['EXISTING / STRAT · 2027-01-08']);
  expect(review('B')).toMatchObject({ eligible: { STRAT: 'B' }, clashes: [] });
});

import { bidflowSpecializations } from './bidflowPlan.js';
it('major/minor follows institute ranking with ties', () => {
  const r = bidflowSpecializations([['Ops', 15], ['Strategy', 12], ['Finance', 6]]);
  expect([r.majors, r.minors]).toEqual([['Ops'], ['Strategy']]);
  const dual = bidflowSpecializations([['Ops', 12], ['Finance', 12], ['ISM', 10]]);
  expect([dual.majors, dual.minors]).toEqual([['Ops', 'Finance'], ['ISM']]);
  const minorTie = bidflowSpecializations([['Ops', 15], ['Strategy', 10], ['Finance', 10]]);
  expect(minorTie.minors).toEqual(['Strategy', 'Finance']);
  expect(bidflowSpecializations([['Ops', 12], ['Finance', 12], ['Strategy', 12]]).majors).toHaveLength(3);
  expect(bidflowSpecializations([['Other', 20], ['Ops', 6]]).majors).toEqual(['Ops']);
  const gated = bidflowSpecializations([['Ops', 9], ['Finance', 6]], { majorMinCredits: 12, minorMinCredits: 9 });
  expect(gated.majors).toEqual([]);
  expect(gated.hint).toBe('3.0 cr more in Ops for a major');
  const noMinor = bidflowSpecializations([['Ops', 15], ['Finance', 6]], { majorMinCredits: 12, minorMinCredits: 9 });
  expect([noMinor.majors, noMinor.minors, noMinor.hint]).toEqual([['Ops'], [], '3.0 cr more in Finance for a minor']);
  expect(bidflowSpecializations([])).toMatchObject({ rows: [], majors: [], minors: [] });
});
