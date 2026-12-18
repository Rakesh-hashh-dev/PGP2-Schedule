import { bidflowCourseKey, generatedCourseCode, officialCourseCode, termKey } from './bidflowPlan.js';

const normalizedTitle = name => name.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
const titleKey = (course, term) => JSON.stringify([termKey(course.term || term), normalizedTitle(course.name)]);
const scopeKey = ({ cohort, term }) => JSON.stringify([cohort.trim().toUpperCase(), termKey(term)]);
const stableId = /^bf:[0-9a-f-]{36}$/;
const fields = ['code', 'name', 'credits', 'area', 'faculty', 'facultyType', 'slots', 'description'];

export function reviewBidflowImport(previous, incoming, term) {
  const beforeByKey = new Map(previous.map(course => [bidflowCourseKey(course, term), course]));
  const previousTitles = Map.groupBy(previous, course => titleKey(course, term));
  const nextTitles = Map.groupBy(incoming, course => titleKey(course, term));
  const consumed = new Set();
  const matches = new Map();
  for (const course of incoming) {
    const match = beforeByKey.get(bidflowCourseKey(course, term));
    if (!match) continue;
    const oldTitle = titleKey(match, term);
    const titleMoved = oldTitle !== titleKey(course, term) && previousTitles.get(oldTitle).length === 1
      && nextTitles.get(oldTitle)?.length === 1;
    if (!titleMoved) {
      matches.set(course, match);
      consumed.add(match);
    }
  }
  const added = [], changed = [];
  for (const course of incoming) {
    let before = matches.get(course);
    if (!before) {
      const key = titleKey(course, term);
      const candidates = previousTitles.get(key);
      if (candidates?.length === 1 && nextTitles.get(key).length === 1 && !consumed.has(candidates[0])) {
        before = candidates[0];
        matches.set(course, before);
        consumed.add(before);
      }
    }
    if (!before) added.push(course);
    else {
      const differences = fields.filter(field => (before[field] ?? '') !== (course[field] ?? ''));
      if (differences.length) changed.push({ before, course, differences });
    }
  }
  return { added, changed, removed: previous.filter(course => !consumed.has(course)), matches };
}

export function prepareBidflowIdentity(config, incoming = config.courses, matches = new Map(incoming.map(course => [course, course]))) {
  const scope = scopeKey(config);
  const previous = config.catalogIdentity?.scope === scope ? config.catalogIdentity.entries : {};
  const titles = Map.groupBy(incoming, course => titleKey(course, config.term));
  return {
    scope,
    entries: Object.fromEntries(incoming.map(course => {
      const key = bidflowCourseKey(course, config.term);
      const before = matches.get(course);
      const oldKey = before && bidflowCourseKey(before, config.term);
      const old = oldKey && previous[oldKey];
      const generatedAlias = titles.get(titleKey(course, config.term)).length === 1 && officialCourseCode(course.code)
        ? bidflowCourseKey({ ...course, code: generatedCourseCode(course.name) }, config.term) : null;
      const aliases = [...new Set([oldKey, generatedAlias, ...(old?.aliases || [])].filter(alias => alias && alias !== key))].slice(0, 30);
      return [key, { id: old?.id || 'bf:' + crypto.randomUUID(), aliases }];
    })),
  };
}

export function readBidflowIdentity(value, config) {
  if (value?.scope !== scopeKey(config) || !value.entries || typeof value.entries !== 'object') return undefined;
  const usedIds = new Set();
  const entries = Object.fromEntries(config.courses.flatMap(course => {
    const key = bidflowCourseKey(course, config.term);
    const entry = value.entries[key];
    if (!entry || typeof entry.id !== 'string' || !stableId.test(entry.id) || usedIds.has(entry.id) || !Array.isArray(entry.aliases)) return [];
    usedIds.add(entry.id);
    return [[key, { id: entry.id, aliases: entry.aliases.slice(0, 30).filter(alias => typeof alias === 'string' && alias.length <= 110) }]];
  }));
  return { scope: value.scope, entries };
}

export function bidflowCatalog(config) {
  const identity = readBidflowIdentity(config.catalogIdentity, config);
  const claims = new Map();
  const current = new Map();
  const courses = config.courses.map(course => {
    const term = course.term || config.term;
    const normalized = termKey(term);
    const key = bidflowCourseKey(course, config.term);
    const entry = identity?.entries[key];
    const id = entry?.id || key;
    current.set(key, id);
    for (const alias of entry?.aliases || []) {
      if (claims.has(alias) && claims.get(alias) !== id) claims.set(alias, null);
      else claims.set(alias, id);
    }
    return { ...course, term: /^[IVX]+$/.test(normalized) ? 'Term ' + normalized : term, id };
  });
  for (const [key, id] of current) claims.set(key, claims.has(key) && claims.get(key) !== id ? null : id);
  return { courses, aliases: claims };
}

export function reconcileBidflowPlan(plan, aliases) {
  const resolve = ids => [...new Set(ids.map(id => aliases.get(id) || id))];
  const primary = resolve(plan.primary);
  return { primary, backup: resolve(plan.backup).filter(id => !primary.includes(id)) };
}
