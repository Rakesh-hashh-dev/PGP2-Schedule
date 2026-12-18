import { useEffect, useMemo, useRef, useState } from 'react';
import { X, Search, Layers, Check, Plus, ArrowLeftRight, ArrowRight, Download, FileText, BookOpen, ListChecks, Bookmark, SlidersHorizontal, List, LayoutGrid, RotateCcw, ChevronDown, FileSpreadsheet } from 'lucide-react';
import { addCredits, availablePlan, bidflowMilestones, bidflowSpecializations, bidflowTimetableReview, creditStatus, formatCredits, generateBidFlowCsv, loadBidflowWorkspace, officialCourseCode, summarizeBidflowPlan, swapBidflowChoices, termDisplayLabel, termKey } from '../lib/bidflowPlan.js';
import { bidflowCatalog, reconcileBidflowPlan } from '../lib/bidflowCatalog.js';
import BidFlowPlanList from './BidFlowPlanList.jsx';
import BidFlowPlanSummary from './BidFlowPlanSummary.jsx';
import BidFlowSavedPlans from './BidFlowSavedPlans.jsx';
import BidFlowTimetableReview from './BidFlowTimetableReview.jsx';
import BidFlowBackup from './BidFlowBackup.jsx';
import { exportBidFlowPdf } from '../lib/bidflowPdf.js';
import '../styles/bidflow.css';

function CourseFaculty({ faculty, facultyType, area }) {
  if (!faculty && !facultyType) return null;
  return <p className="bf-course-faculty">
    {faculty}
    {facultyType && <span className="bf-faculty-type" data-faculty-type={facultyType} data-area={facultyType === "Internal" ? area : undefined}>{facultyType}</span>}
  </p>;
}

export default function BidFlowWorkspace({ onClose, config, storageKey, accountId, timetable, onApply, studentName = '', preview = false, catalogNotice, catalogStatus }) {
  const milestones = bidflowMilestones(preview ? { ...config, enabled: true } : config);
  const [initial] = useState(() => loadBidflowWorkspace(storageKey));
  const [rawDraft, setRawDraft] = useState(initial.plan);
  const [rawSaved, setRawSaved] = useState(initial.saved);
  const [storedLabels, setStoredLabels] = useState(initial.labels);
  const [restorePoint, setRestorePoint] = useState(initial.restorePoint);
  const [sectionChoices, setSectionChoices] = useState({});
  const [swap, setSwap] = useState({ primary: '', backup: '' });
  const [swapNotice, setSwapNotice] = useState('');
  const [view, setView] = useState('catalog');
  const [catalogLayout, setCatalogLayout] = useState('list');
  const [collapsedTerms, setCollapsedTerms] = useState({});
  const viewHeading = useRef(null);
  const searchInputRef = useRef(null);
  const [search, setSearch] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [area, setArea] = useState('');
  const [termFilter, setTermFilter] = useState('');
  const [faculty, setFaculty] = useState('');
  const [facultyTypeFilter, setFacultyTypeFilter] = useState('');
  const [creditFilter, setCreditFilter] = useState('');
  const [pickFilter, setPickFilter] = useState('all');
  const [sortBy, setSortBy] = useState('default');
  const [storageError, setStorageError] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);
  const { courses, cohort, term, minCredits, maxCredits, totalMinCredits, totalMaxCredits, termCreditRanges = {}, rulesText, specialization: specializationRules } = config;
  const { courses: catalog, aliases } = useMemo(() => bidflowCatalog(config), [config]);
  const courseMap = useMemo(() => Object.fromEntries(catalog.map(course => [course.id, course])), [catalog]);
  const draft = useMemo(() => reconcileBidflowPlan(rawDraft, aliases), [rawDraft, aliases]);
  const saved = useMemo(() => rawSaved.map(item => ({ ...item, plan: reconcileBidflowPlan(item.plan, aliases) })), [rawSaved, aliases]);
  const workspace = useMemo(() => {
    const ids = [draft, ...saved.map(item => item.plan)].flatMap(item => [...item.primary, ...item.backup]);
    const labels = Object.fromEntries(ids.map(id => [id, courseMap[id]?.name || storedLabels?.[id]]).filter(([, label]) => label));
    return { plan: draft, saved, labels };
  }, [draft, saved, courseMap, storedLabels]);
  function setDraft(next) {
    setRawDraft(previous => typeof next === 'function' ? next(reconcileBidflowPlan(previous, aliases)) : next);
  }
  function setSaved(next) {
    setRawSaved(previous => next(previous.map(item => ({ ...item, plan: reconcileBidflowPlan(item.plan, aliases) }))));
  }
  function restore(next, undo = false) {
    setRestorePoint(undo ? null : workspace);
    setRawDraft(next.plan);
    setRawSaved(next.saved);
    setStoredLabels(next.labels);
    setSwap({ primary: '', backup: '' });
  }
  const plan = availablePlan(draft, courseMap);
  const missing = [...draft.primary, ...draft.backup].filter(id => !Object.hasOwn(courseMap, id));
  const unavailable = missing.length;
  const { credits, byTerm, byArea } = summarizeBidflowPlan(plan, courseMap);
  const specialization = bidflowSpecializations(byArea, specializationRules);
  const terms = [...new Set(catalog.map(course => course.term))].sort((a, b) => termDisplayLabel(a).localeCompare(termDisplayLabel(b), undefined, { numeric: true }));
  const termTotals = Object.fromEntries(byTerm);
  const termSummary = terms.map(label => ({
    term: label,
    credits: termTotals[label] || 0,
    ...(termCreditRanges[termKey(label)] || { min: minCredits, max: maxCredits }),
  }));
  const hasTotalRange = totalMinCredits != null && totalMaxCredits != null;
  const minTotal = hasTotalRange ? totalMinCredits : terms.length === 1 ? termSummary[0].min : null;
  const maxTotal = hasTotalRange ? totalMaxCredits : terms.length === 1 ? termSummary[0].max : null;
  const handoff = timetable && view === 'plan' && bidflowTimetableReview(plan.primary, courseMap, timetable, cohort, sectionChoices);
  const swapPlan = swapBidflowChoices(plan, swap.primary, swap.backup);
  const swapPreview = swapPlan !== plan ? summarizeBidflowPlan(swapPlan, courseMap) : null;
  const swapReview = swapPreview && timetable && bidflowTimetableReview(swapPlan.primary, courseMap, timetable, cohort, sectionChoices);
  const query = search.trim().toLowerCase();
  const areas = [...new Set(catalog.map(course => course.area))].sort();
  const facultyList = [...new Set(catalog.map(course => course.faculty).filter(Boolean))].sort();
  const facultyTypes = [...new Set(catalog.map(course => course.facultyType).filter(Boolean))].sort();
  const creditValues = [...new Set(catalog.map(course => course.credits))].sort((a, b) => a - b);
  const hasSlots = catalog.some(course => course.slots != null);
  const filterCount = [faculty, facultyTypeFilter, creditFilter].filter(Boolean).length;
  const hasActiveFilters = Boolean(query || termFilter || area || filterCount || pickFilter !== 'all');
  const hasFilters = Boolean(hasActiveFilters || sortBy !== 'default');
  const primarySet = new Set(plan.primary);
  const backupSet = new Set(plan.backup);
  const filtered = catalog.filter(course => {
    if (area && course.area !== area) return false;
    if (termFilter && course.term !== termFilter) return false;
    if (faculty && course.faculty !== faculty) return false;
    if (facultyTypeFilter && course.facultyType !== facultyTypeFilter) return false;
    if (creditFilter && course.credits !== Number(creditFilter)) return false;
    if (pickFilter === 'picked' && !primarySet.has(course.id) && !backupSet.has(course.id)) return false;
    if (pickFilter === 'unpicked' && (primarySet.has(course.id) || backupSet.has(course.id))) return false;
    if (!query) return true;
    return [course.name, course.code, course.faculty, course.area, course.facultyType].some(value => value?.toLowerCase().includes(query));
  });
  const visible = sortBy === 'default' ? filtered : [...filtered].sort((a, b) => {
    if (sortBy === 'name') return a.name.localeCompare(b.name);
    if (sortBy === 'area') return a.area.localeCompare(b.area) || a.name.localeCompare(b.name);
    if (sortBy === 'credits-desc') return (b.credits - a.credits) || a.name.localeCompare(b.name);
    if (sortBy === 'credits-asc') return (a.credits - b.credits) || a.name.localeCompare(b.name);
    if (sortBy === 'slots-desc') return ((b.slots ?? -1) - (a.slots ?? -1)) || a.name.localeCompare(b.name);
    return 0;
  });

  const grouped = new Map();
  for (const course of visible) {
    if (!grouped.has(course.term)) grouped.set(course.term, []);
    grouped.get(course.term).push(course);
  }
  const visibleTerms = terms.filter(label => grouped.has(label));
  const allTermsCollapsed = visibleTerms.length > 0 && visibleTerms.every(label => !!collapsedTerms[label]);

  useEffect(() => {
    if (view !== 'catalog') return undefined;
    function onKeyDown(event) {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
      event.preventDefault();
      searchInputRef.current?.focus();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view]);

  useEffect(() => {
    if (!storageKey) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify({ ...workspace, restorePoint }));
    } catch {
      // Keep the current working draft available for export.
      const timer = setTimeout(() => setStorageError(true), 0);
      return () => clearTimeout(timer);
    }
  }, [workspace, restorePoint, storageKey]);

  function toggle(code, list) {
    const other = list === 'primary' ? 'backup' : 'primary';
    setStoredLabels(previous => ({ ...previous, [code]: courseMap[code].name }));
    setDraft(previous => ({
      ...previous,
      [list]: previous[list].includes(code) ? previous[list].filter(item => item !== code) : [...previous[list], code],
      [other]: previous[other].filter(item => item !== code),
    }));
  }

  function move(codes, list, index, offset) {
    const reordered = [...codes];
    [reordered[index], reordered[index + offset]] = [reordered[index + offset], reordered[index]];
    setDraft(previous => ({ ...previous, [list]: [...reordered, ...previous[list].filter(code => !Object.hasOwn(courseMap, code))] }));
  }

  function reorder(list, orderedCodes) {
    setDraft(previous => ({ ...previous, [list]: [...orderedCodes, ...previous[list].filter(code => !Object.hasOwn(courseMap, code))] }));
  }

  function moveToList(code, targetList) {
    const other = targetList === 'primary' ? 'backup' : 'primary';
    setStoredLabels(previous => ({ ...previous, [code]: courseMap[code].name }));
    setDraft(previous => ({
      ...previous,
      [targetList]: previous[targetList].includes(code) ? previous[targetList] : [...previous[targetList], code],
      [other]: previous[other].filter(item => item !== code),
    }));
  }

  function downloadFile(file, extension) {
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'TermFlow_BidFlow_Elective_Plan.' + extension;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function downloadCsv() {
    downloadFile(new Blob(['\uFEFF', generateBidFlowCsv(plan, courseMap)], { type: 'text/csv;charset=utf-8' }), 'csv');
  }

  async function downloadExcel() {
    setExportError(false);
    setExporting(true);
    try {
      const { generateBidFlowWorkbook, BIDFLOW_XLSX_TYPE } = await import('../lib/bidflowSpreadsheet.js');
      const workbook = await generateBidFlowWorkbook({ plan, courseMap, cohort, studentName });
      downloadFile(new Blob([workbook], { type: BIDFLOW_XLSX_TYPE }), 'xlsx');
    } catch {
      setExportError(true);
    } finally {
      setExporting(false);
    }
  }

  function selectView(next, focus = false) {
    setView(next);
    if (focus) requestAnimationFrame(() => {
      viewHeading.current?.scrollIntoView({ block: 'nearest' });
      viewHeading.current?.focus({ preventScroll: true });
    });
  }

  function resetFilters() {
    setSearch('');
    setArea('');
    setTermFilter('');
    setFaculty('');
    setFacultyTypeFilter('');
    setCreditFilter('');
    setPickFilter('all');
    setSortBy('default');
  }

  function resetPlan() {
    if (!window.confirm('Clear all primary and backup choices? Your saved plans will still be available.')) return;
    setDraft({ primary: [], backup: [] });
    resetFilters();
    setShowFilters(false);
    selectView('catalog', true);
  }

  const hasPicks = plan.primary.length + plan.backup.length > 0;
  const Heading = preview ? 'h2' : 'h1';
  const viewTitle = { catalog: 'Browse electives', plan: 'Rank your choices', saved: 'Saved plans' }[view];
  const handoffNote = storageKey && !storageError ? 'Draft saved on this device.' : '';
  const actions = <>
    <div className="bf-export-actions">
      <button type="button" className="bf-quiet" disabled={!hasPicks || exporting} onClick={downloadExcel}><FileSpreadsheet size={15} aria-hidden="true" /> {exporting ? 'Preparing…' : 'Excel'}</button>
      <button type="button" className="bf-quiet" disabled={!hasPicks} onClick={downloadCsv}><Download size={15} aria-hidden="true" /> CSV</button>
      <button type="button" className="bf-quiet" disabled={!hasPicks} onClick={() => exportBidFlowPdf({ plan, courseMap, cohortName: cohort,
        termName: terms.join(' · ') || term, minCredits: minTotal, maxCredits: maxTotal, studentName, rulesText, termSummary })}><FileText size={15} aria-hidden="true" /> Print / PDF</button>
    </div>
    {exportError && <p role="alert">Excel export failed. Try again or download the CSV.</p>}
  </>;

  return <>
    <header className="bf-heading">
      <div className="bf-brand"><Layers aria-hidden="true" size={22} /></div>
      <div>
        <Heading>BidFlow</Heading>
        <p>{preview ? 'Student preview' : 'Elective planner'}{!catalogNotice && ' · ' + cohort}</p>
      </div>
      {preview && <button type="button" className="bf-icon bf-close" onClick={onClose} aria-label="Close BidFlow"><X size={20} /></button>}
    </header>

    {catalogStatus}
    {milestones.length > 0 && <ul className="bf-catalog-milestones" aria-label="BidFlow milestones">
      {milestones.map(({ id, label, date }) => <li key={id}><span>{label}</span><time dateTime={date}>
        {new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))}
      </time></li>)}
    </ul>}

    {catalogNotice ? <div className="bf-body bf-catalog-status">
      <BookOpen size={25} aria-hidden="true" />
      <h2>Elective catalog</h2>
      <p role="status">{catalogNotice}</p>
    </div> : <div className="bf-layout">
      <div className="bf-main">
        <nav className="bf-tabs" aria-label="Planner views">
          {[['catalog', 'Electives', courses.length, BookOpen], ['plan', 'My plan', plan.primary.length + plan.backup.length, ListChecks], ['saved', 'Saved plans', saved.length, Bookmark]].map(([id, label, count, Icon]) =>
            <button key={id} type="button" aria-pressed={view === id} onClick={() => selectView(id)}>
              <Icon size={15} aria-hidden="true" /> {label} <span>{count}</span>
            </button>)}
        </nav>

        <div className="bf-body">
          <div className="bf-view-head">
            <h2 ref={viewHeading} tabIndex={-1}>{viewTitle}</h2>
            <details className="bf-rules"><summary>Planning rules</summary>
              <p>{rulesText || 'Only primary choices count toward credit targets.'}</p>
              <p>Follow the institute’s published instructions when submitting official choices.</p>
            </details>
          </div>

          {storageError && <p role="status" className="bf-notice">Browser storage is unavailable. Export your plan to keep a copy.</p>}
          {unavailable > 0 && <div className="bf-notice">
            <span>{unavailable} saved {unavailable === 1 ? 'choice is' : 'choices are'} unavailable in the current catalog.</span>
            {missing.some(id => workspace.labels[id]) && <ul>{missing.filter(id => workspace.labels[id]).map(id => <li key={id}>{workspace.labels[id]}</li>)}</ul>}
            <button className="bf-quiet" type="button" onClick={() => setDraft(plan)}>Remove unavailable choices</button>
          </div>}

          {view === 'catalog' ? <>
            <div className="bf-catalog-tools">
              <div className="bf-filters" data-expanded={showFilters}>
                <label className="bf-search-field">
                  <Search size={16} aria-hidden="true" />
                  <input
                    ref={searchInputRef}
                    type="search"
                    aria-label="Search electives"
                    placeholder="Search electives"
                    value={search}
                    onChange={event => setSearch(event.target.value)}
                    onKeyDown={event => {
                      if (event.key === 'Escape' && search) {
                        event.stopPropagation();
                        setSearch('');
                      }
                    }}
                  />
                  {search
                    ? <button type="button" className="bf-search-clear" aria-label="Clear search" onClick={() => { setSearch(''); searchInputRef.current?.focus(); }}><X size={14} aria-hidden="true" /></button>
                    : <kbd className="bf-search-shortcut" aria-hidden="true">/</kbd>}
                </label>
                <button className="bf-quiet bf-filter-switch" type="button" aria-expanded={showFilters}
                  onClick={() => setShowFilters(open => !open)}><SlidersHorizontal size={15} aria-hidden="true" /> Filters{filterCount > 0 && <span>{filterCount}</span>}</button>
                {showFilters && <div className="bf-filter-options">
                  <label>Faculty<select value={faculty} onChange={event => setFaculty(event.target.value)}><option value="">All faculty</option>{facultyList.map(item => <option key={item}>{item}</option>)}</select></label>
                  {facultyTypes.length > 1 && <label>Faculty type<select value={facultyTypeFilter} onChange={event => setFacultyTypeFilter(event.target.value)}><option value="">All types</option>{facultyTypes.map(item => <option key={item}>{item}</option>)}</select></label>}
                  <label>Credits<select value={creditFilter} onChange={event => setCreditFilter(event.target.value)}><option value="">All credits</option>{creditValues.map(item => <option key={item} value={item}>{item} cr</option>)}</select></label>
                </div>}
              </div>
              <div className="bf-catalog-refine">
                {terms.length > 1 && <div className="bf-term-filters" role="group" aria-label="Filter by term">
                  {['', ...terms].map(label => <button key={label || 'all'} type="button" className="bf-quiet" aria-pressed={termFilter === label}
                    data-term={termKey(label)} onClick={() => setTermFilter(label)}>{termDisplayLabel(label) || 'All terms'}</button>)}
                </div>}
                <div className="bf-pick-filters" role="group" aria-label="Filter by pick status">
                  {[['all', 'All'], ['picked', 'Picked'], ['unpicked', 'Unpicked']].map(([id, label]) => (
                    <button key={id} type="button" className="bf-quiet" aria-pressed={pickFilter === id} onClick={() => setPickFilter(id)}>{label}</button>
                  ))}
                </div>
                <label className="bf-area-filter">
                  Area
                  <select value={area} data-area={area} onChange={event => setArea(event.target.value)}>
                    <option value="">All areas</option>
                    {areas.map(item => <option key={item}>{item}</option>)}
                  </select>
                </label>
              </div>
              <div className="bf-results">
                <div className="bf-result-count">
                  <span role="status">{visible.length} of {catalog.length} electives</span>
                  {hasFilters && <button className="bf-quiet" type="button" onClick={resetFilters}>Clear filters</button>}
                  {!hasActiveFilters && visibleTerms.length > 1 && (
                    <button
                      className="bf-quiet"
                      type="button"
                      onClick={() => setCollapsedTerms(allTermsCollapsed ? {} : Object.fromEntries(visibleTerms.map(label => [label, true])))}
                    >
                      {allTermsCollapsed ? 'Expand all' : 'Collapse all'}
                    </button>
                  )}
                </div>
                <div className="bf-catalog-view-controls">
                  <label className="bf-sort-control">
                    <span>Sort</span>
                    <select aria-label="Sort electives" value={sortBy} onChange={event => setSortBy(event.target.value)}>
                      <option value="default">Default</option>
                      <option value="name">Title A–Z</option>
                      <option value="area">Area</option>
                      <option value="credits-desc">Credits high–low</option>
                      <option value="credits-asc">Credits low–high</option>
                      {hasSlots && <option value="slots-desc">Most seats</option>}
                    </select>
                  </label>
                  <div className="bf-layout-picker" role="group" aria-label="Catalog layout">
                    <button type="button" className="bf-quiet" aria-pressed={catalogLayout === 'list'} onClick={() => setCatalogLayout('list')}>
                      <List size={15} aria-hidden="true" /> List
                    </button>
                    <button type="button" className="bf-quiet" aria-pressed={catalogLayout === 'grid'} onClick={() => setCatalogLayout('grid')}>
                      <LayoutGrid size={15} aria-hidden="true" /> Grid
                    </button>
                  </div>
                </div>
              </div>
            </div>
            {visible.length ? <div className="bf-catalog-groups">{visibleTerms.map(label => {
              const tKey = termKey(label);
              const isCollapsed = !hasActiveFilters && !!collapsedTerms[label];
              const courseList = grouped.get(label);
              const termRange = termCreditRanges[tKey] || { min: minCredits, max: maxCredits };
              const primaryCredits = termTotals[label] || 0;
              const backupInTerm = plan.backup.filter(id => courseMap[id] && termKey(courseMap[id].term) === tKey).length;
              const termTarget = termRange.min != null && termRange.max != null ? creditStatus(primaryCredits, termRange.min, termRange.max) : null;
              return (
              <section className="bf-catalog-group" aria-label={termDisplayLabel(label) + ' electives'} data-term={tKey} data-collapsed={isCollapsed || undefined} key={label}>
                <button
                  type="button"
                  className="bf-catalog-group-head"
                  aria-expanded={!isCollapsed}
                  onClick={() => setCollapsedTerms(prev => ({ ...prev, [label]: !prev[label] }))}
                >
                  <span className="bf-term-badge" aria-hidden="true">{termDisplayLabel(label).replace('Term ', '')}</span>
                  <span className="bf-term-head-info">
                    <span className="bf-term-title">{termDisplayLabel(label)}</span>
                    <span className="bf-term-meta">
                      <span className="bf-term-chip">{courseList.length} {courseList.length === 1 ? 'elective' : 'electives'}</span>
                      {termTarget ? (
                        <span className="bf-term-chip bf-term-chip--target" data-status={termTarget.kind} data-nonzero={primaryCredits > 0 || undefined}>
                          {formatCredits(primaryCredits)} / {termRange.min === termRange.max ? termRange.min : `${termRange.min}–${termRange.max}`} cr
                        </span>
                      ) : primaryCredits > 0 && (
                        <span className="bf-term-chip bf-term-chip--picked">{formatCredits(primaryCredits)} cr primary</span>
                      )}
                      {backupInTerm > 0 && <span className="bf-term-chip bf-term-chip--backup">+{backupInTerm} backup</span>}
                    </span>
                  </span>
                  <span className="bf-term-chevron" aria-hidden="true"><ChevronDown size={17} /></span>
                </button>
                <div className="bf-catalog-group-body">
                  <div className="bf-catalog" data-layout={catalogLayout}>{courseList.map(course => {
                  const primary = primarySet.has(course.id);
                  const backup = backupSet.has(course.id);
                  const officialCode = officialCourseCode(course.code);
                  return <article className="bf-course" key={course.id} data-choice={primary ? 'primary' : backup ? 'backup' : undefined}>
                    <div className="bf-course-copy">
                      <div className="bf-course-title-row">
                        {officialCode && <span className="bf-course-code">{officialCode}</span>}
                        <h4>{course.name}</h4>
                      </div>
                      <div className="bf-course-context">
                        <span className="bf-course-area" data-area={course.area}>Area <strong>{course.area}</strong></span>
                        <CourseFaculty faculty={course.faculty} facultyType={course.facultyType} area={course.area} />
                      </div>
                      {(course.description || course.slots != null) && <details className="bf-details">
                        <summary>Course details</summary>
                        {course.description && <p>{course.description}</p>}
                        {course.slots != null && <p>{course.slots} seats listed in the catalog</p>}
                      </details>}
                    </div>
                    <span className="bf-course-credit">{course.credits} cr</span>
                    <div className="bf-course-actions">
                      {[['primary', 'Primary', primary], ['backup', 'Backup', backup]].map(([kind, name, chosen]) =>
                        <button key={kind} type="button" data-kind={kind} aria-pressed={chosen}
                          aria-label={name + ' ' + (officialCode || course.name) + ' · ' + termDisplayLabel(course.term)} onClick={() => toggle(course.id, kind)}>
                          {chosen ? <Check size={15} aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}{name}
                        </button>)}
                    </div>
                  </article>;
                })}</div>
                </div>
              </section>
              );
            })}
              {hasPicks && (
                <div className="bf-catalog-quickbar" role="region" aria-label="Catalog selection progress">
                  <div className="bf-catalog-quickbar-meta">
                    <strong>{formatCredits(credits)} cr</strong>
                    <span>{plan.primary.length} primary · {plan.backup.length} backup</span>
                    {termSummary.length > 1 && (
                      <div className="bf-catalog-quickbar-terms">
                        {termSummary.map(({ term: termName, credits: amount, min, max }) => {
                          const tStatus = min != null && max != null ? creditStatus(amount, min, max) : null;
                          return (
                            <span key={termName} className="bf-quickbar-term" data-status={tStatus?.kind}>
                              {termDisplayLabel(termName)}: {formatCredits(amount)}{tStatus ? `/${min === max ? min : `${min}–${max}`}` : ''} cr
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  <button type="button" className="bf-primary" onClick={() => selectView('plan', true)}>
                    Review &amp; rank <ArrowRight size={15} aria-hidden="true" />
                  </button>
                </div>
              )}
            </div> : <div className="bf-empty bf-empty-state">
                <BookOpen size={22} aria-hidden="true" />
                <strong>{catalog.length ? 'No matching electives' : 'No electives in this catalog yet'}</strong>
                {hasFilters && <button className="bf-quiet" type="button" onClick={resetFilters}>Reset search and filters</button>}
              </div>}
          </> : view === 'plan' ? <>
            {(hasPicks || unavailable > 0) && <div className="bf-plan-toolbar">
              {hasPicks && <p className="bf-plan-hint">Drag rows or use arrows to set your preference order.</p>}
              <button type="button" className="bf-quiet bf-reset-plan" onClick={resetPlan}>
                <RotateCcw size={15} aria-hidden="true" /> Clear all &amp; start over
              </button>
            </div>}
            <div className="bf-plan">
              {[['primary', 'Primary choices'], ['backup', 'Backup choices']].map(([list, title]) => (
                <BidFlowPlanList
                  key={list}
                  list={list}
                  title={title}
                  ids={plan[list]}
                  courseMap={courseMap}
                  onMove={move}
                  onReorder={reorder}
                  onMoveToList={moveToList}
                  onRemove={toggle}
                  onBrowse={() => selectView('catalog', true)}
                />
              ))}
            </div>
            <BidFlowTimetableReview review={handoff} onSection={(code, section) => setSectionChoices(previous => ({ ...previous, [code]: section }))}
              onApply={onApply} />
            {plan.primary.length > 0 && plan.backup.length > 0 && <section className="bf-review-panel bf-swap-panel" aria-label="Preview a backup swap">
              <div className="bf-review-head">
                <h3>Preview a backup swap</h3>
                <p className="bf-review-sub">Check credit totals, term caps, and timetable clashes before swapping picks.</p>
              </div>
              <div className="bf-compare-grid">
                {[[ 'primary', 'Replace primary choice' ], [ 'backup', 'Use backup choice' ]].map(([kind, label]) => <label key={kind}>
                  <span className="bf-review-label">{label}</span>
                  <select value={swap[kind]} onChange={event => {
                    setSwapNotice('');
                    setSwap(previous => ({ ...previous, [kind]: event.target.value }));
                  }}>
                    <option value="">Choose an elective</option>
                    {plan[kind].map((id, index) => <option key={id} value={id}>#{index + 1} · {courseMap[id].name} · {termDisplayLabel(courseMap[id].term)}</option>)}
                  </select>
                </label>)}
              </div>
              {swapPreview && (() => {
                const delta = addCredits(swapPreview.credits, -credits);
                const sign = delta > 0 ? 'pos' : delta < 0 ? 'neg' : 'zero';
                const deltaLabel = delta > 0
                  ? `+${formatCredits(delta)} cr`
                  : delta < 0
                    ? `−${formatCredits(Math.abs(delta))} cr`
                    : 'No credit change';
                return <div className="bf-swap-preview">
                  <div className="bf-swap-head-row">
                    <p className="bf-swap-summary">Primary rank {plan.primary.indexOf(swap.primary) + 1} · {formatCredits(credits)} → {formatCredits(swapPreview.credits)} cr
                      {hasTotalRange && ' · ' + creditStatus(swapPreview.credits, minTotal, maxTotal).label}</p>
                    <span className="bf-swap-delta" data-sign={sign}>{deltaLabel}</span>
                  </div>
                  <ul>{termSummary.filter(item => [courseMap[swap.primary].term, courseMap[swap.backup].term].includes(item.term)).map(item => {
                    const amount = Object.fromEntries(swapPreview.byTerm)[item.term] || 0;
                    return <li key={item.term}>{termDisplayLabel(item.term)} · {formatCredits(item.credits)} → {formatCredits(amount)} cr · {creditStatus(amount, item.min, item.max).label}</li>;
                  })}</ul>
                  {swapReview && (() => {
                    const incoming = swapReview.rows.find(row => row.course.id === swap.backup);
                    const note = incoming.note || (!incoming.section ? 'Choose a timetable section after applying the swap.'
                      : !swapReview.scheduledCodes.has(incoming.course.code) ? 'Class times are unavailable for the backup elective.' : '');
                    return <>
                      {note && <p className="bf-swap-note" data-tone="warn">{note}</p>}
                      {swapReview.clashes.length > 0 && <p className="bf-swap-note" data-tone="warn">Timetable clashes · {swapReview.clashes.join(', ')}</p>}
                      {!note && !swapReview.clashes.length && <p className="bf-swap-note" data-tone="ok">Eligible for setup. No overlap found in the published timetable.</p>}
                    </>;
                  })()}
                  <button type="button" className="bf-quiet bf-swap-apply" onClick={() => {
                    const fromName = courseMap[swap.primary]?.name;
                    const toName = courseMap[swap.backup]?.name;
                    setDraft(current => swapBidflowChoices(current, swap.primary, swap.backup));
                    setSwap({ primary: '', backup: '' });
                    if (fromName && toName) setSwapNotice(`Swapped ${fromName} with ${toName}.`);
                  }}><ArrowLeftRight size={14} aria-hidden="true" /> Apply swap</button>
                </div>;
              })()}
              {!swapPreview && swapNotice && (
                <p className="bf-swap-feedback" role="status">
                  <Check size={14} aria-hidden="true" /> {swapNotice}
                </p>
              )}
            </section>}
            {byArea.length > 0 && <section className="bf-area-summary" aria-label="Primary credits by area">
              <div className="bf-area-summary-head">
                <h3>Primary credits by area</h3>
                <span>{byArea.length} {byArea.length === 1 ? 'area' : 'areas'}</span>
              </div>
              <ul>{byArea.map(([label, total]) => <li key={label}><span className="bf-course-area" data-area={label}>{label}</span><strong>{formatCredits(total)} cr</strong></li>)}</ul>
            </section>}
          </> : <><BidFlowSavedPlans
            saved={saved} plan={plan} courseMap={courseMap}
            onSave={name => setSaved(previous => [...previous, { id: crypto.randomUUID(), name, plan: draft }])}
            onLoad={current => {
              if ((hasPicks || unavailable) && !window.confirm('Replace the working draft with this saved plan?')) return;
              setDraft(current);
              selectView('plan', true);
            }}
            onRename={(id, name) => setSaved(previous => previous.map(item => item.id === id ? { ...item, name } : item))}
            onUpdate={id => {
              if (window.confirm('Update this saved plan with your working draft?')) setSaved(previous => previous.map(item => item.id === id ? { ...item, plan: draft } : item));
            }}
            onDelete={id => setSaved(previous => previous.filter(item => item.id !== id))}
          />
            {accountId && storageKey && <BidFlowBackup accountId={accountId} cycle={JSON.stringify([cohort.trim().toUpperCase(), termKey(term)])}
              workspace={workspace} onRestore={restore} />}
            {restorePoint && <div className="bf-undo-bar">
              <button type="button" className="bf-quiet" onClick={() => restore(restorePoint, true)}>
                <RotateCcw size={14} aria-hidden="true" /> Undo last account restore
              </button>
            </div>}
          </>}
        </div>
      </div>
      <BidFlowPlanSummary key={view} credits={credits} minTotal={minTotal} maxTotal={maxTotal} termSummary={termSummary}
        primaryCount={plan.primary.length} backupCount={plan.backup.length} specialization={specialization} onReview={view === 'plan' ? undefined : () => selectView('plan', true)}
        actions={actions} actionNote={handoffNote} />
    </div>}
  </>;
}
