/**
 * Live timetable feed for the schedule website.
 * Reads the college Google Sheet (privately, as you) and serves ONLY the
 * timetable, course names and aggregate section metadata as JSON. Individual
 * allocations are sent only to the separate, authenticated roster importer.
 *
 * HOW THE "DELAY" WORKS:
 *   Results are cached for CACHE_MINUTES. After someone edits the sheet, the
 *   change appears in the website within at most CACHE_MINUTES. Set it to
 *   whatever delay you're comfortable with (e.g. 10).
 *
 * SETUP (once):
 *   1. Open script.google.com → New project. Paste this file in.
 *   2. Set SOURCES below (one entry per sheet; the long id from the sheet URL).
 *   3. Deploy → New deployment → type "Web app"
 *        Execute as: Me      Who has access: Anyone
 *      Authorize when prompted. Copy the /exec URL → that's your feed URL.
 *   4. (Optional) Run installTrigger() once so the cache stays warm and the
 *      site never waits on a cold parse.
 */

// Timetable sheets. The FIRST entry is the live term (its `term` becomes
// TERM.number). Usually one; during a term handover a second sheet can be
// published alongside as ONE merged timeline (course codes must not repeat).
// `from`: earliest date the sheet can contain. Sheet dates carry no reliable
// year (Term VI's January rows are stored as 2026), so each day/month is placed
// in from's year and rolled into the next year when it would fall before `from`.
const SOURCES = [
  { id: '1H69o0MKst_-Wqv3axAOckOxUrUOpMY23BZYwb1Km8uI', term: 'VI', from: '2026-12-01' }, // Term VI, 21 Dec 2026 – Feb 2027
  // Term V (archived in the app 2026-12-18): { id: '1AB9tNharptnkuYGtBCAsadEwKU0fCnbvav5cTDrR1Ak', term: 'V', from: '2026-09-01' }
];
const TERM_START = '2026-12-21'; // stable allocation key; set when rolling over to a new term
// The term the app treats as live. While a second sheet rides along (handover
// bridge) its classes are published, but TERM keeps the live term's own end so
// progress, Wrapped and re-onboarding still follow the live term. Leave '' to
// use the last timetable date.
const TERM_END = '';
const CACHE_MINUTES = 10;      // <-- your acceptable delay

// Change tracking: which entry types are worth recording as changes.
const CHANGES_ENABLED = true;
const ALERT_TYPES = { class: true, exam: true, holiday: true, break: false };
const MAX_CHANGES = 200;       // keep the most recent N change events

const SLOTS = [
  ['08:00', '09:30'], ['10:00', '11:30'], ['12:00', '13:30'], ['13:30', '14:30'],
  ['14:30', '16:00'], ['16:30', '18:00'], ['18:30', '20:00'], ['20:30', '22:00']
];
const SECTION_MAP = {
  'section a': 'A',
  'section b': 'B',
  'single section': 'Single',
  // Joint sessions — both sections attend the same slot:
  'section a/b': 'AB',
  'section ab': 'AB',
  'a/b': 'AB',
  'ab': 'AB',
};
// Known typos in the live sheet — normalize so legend lookup and student
// enrollment matching don't silently miss. Keys are UPPERCASE. Term-specific.
// Term VI: the grid writes "FinTech-1…10" for course code FT.
const CODE_ALIASES = { FINTECH: 'FT' };
// Roster tabs not named by their course code. Tabs whose name is a legend code
// need nothing; others are also matched by their title row against the legend
// name, so this is only for titles that do not match either.
const TAB_ALIASES = { 'Sports Analytics': 'SA' };
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
// Typo corrections for month abbreviations seen in admin-entered sheet data.
// Maps the mistyped token (lowercase) to the correct 3-letter key in MONTHS.
const MONTH_ALIASES = { ot: 'oct', jn: 'jan', fb: 'feb', mr: 'mar', jl: 'jul', ag: 'aug', nv: 'nov', dc: 'dec' };

const FORCE_TOKEN = "admin_force_123";

function doGet(e) {
  const lastTs = PropertiesService.getScriptProperties().getProperty('last_build_ts');

  if (e && e.parameter && e.parameter.force === FORCE_TOKEN) {
    try {
      const json = refresh();
      return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      return ContentService.createTextOutput(JSON.stringify({ error: String(err) })).setMimeType(ContentService.MimeType.JSON);
    }
  }

  if (e && e.parameter && e.parameter.since && lastTs && parseInt(e.parameter.since) >= parseInt(lastTs)) {
    return ContentService.createTextOutput(JSON.stringify({ unchanged: true })).setMimeType(ContentService.MimeType.JSON);
  }

  let json = getCache();
  if (!json) {
    try { json = refresh(); }
    catch (err) { json = JSON.stringify({ error: String(err) }); }
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

/** Trigger entry point: always recompute + diff against the baseline. */
function buildAndCache() { refresh(true); }

/**
 * Build the schedule, diff it against the stored baseline, append any
 * human-readable changes to the persistent log, then cache + return the
 * payload — now including a CHANGES array. Returns a JSON string.
 */
function refresh(importAllocations) {
  const { data, allocations, clashFlags } = buildSchedule();
  if (CHANGES_ENABLED) {
    const baseline = loadChunked('baseline');     // previous { key: signature }
    const current = signatureMap(data.CLASSES);
    if (baseline) {                               // skip on very first run
      const events = diff(baseline, current);
      if (events.length) appendChanges(events);
    }
    saveChunked('baseline', current);             // becomes next run's baseline
    data.CHANGES = loadChanges();                 // recent log → into the feed
  }

  data.buildTs = Date.now();
  const allocationRevision = identifyAllocationRevision(data.TERM.start, allocations, clashFlags);
  data.ALLOCATION_VERSION = allocationRevision?.version ?? null;
  // Outcome of the last roster import attempt (no secrets), so a broken
  // auto-import shows up in the feed instead of failing silently.
  try { data.ALLOCATION_IMPORT = JSON.parse(PropertiesService.getScriptProperties().getProperty('allocation_import_status') || 'null'); } catch (_) { data.ALLOCATION_IMPORT = null; }
  PropertiesService.getScriptProperties().setProperty('last_build_ts', data.buildTs.toString());

  const json = JSON.stringify(data);
  putCache(json);   // gzipped — the raw payload is larger than CacheService allows per entry
  if (importAllocations && allocationRevision) syncStudentAllocations(data.TERM.start, allocationRevision, allocations, clashFlags);
  return json;
}

function summarizeAllocations(allocations) {
  const byCourse = Object.create(null);
  const bySection = Object.create(null);
  const students = Object.values(allocations);
  students.forEach(courses => Object.entries(courses).forEach(([code, section]) => {
    const counts = byCourse[code] || (byCourse[code] = Object.create(null));
    counts[section] = (counts[section] || 0) + 1;
    bySection[section] = (bySection[section] || 0) + 1;
  }));
  return {
    combined: Object.keys(byCourse).filter(code => Object.keys(byCourse[code]).join('') === 'Single'),
    summary: { studentCount: students.length, byCourse, bySection },
  };
}

function identifyAllocationRevision(termStart, allocations, clashFlags) {
  const fingerprint = sha256(JSON.stringify([termStart, allocations, clashFlags || {}]));
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(3000)) return null;
  try {
    const props = PropertiesService.getScriptProperties();
    const previous = JSON.parse(props.getProperty('allocation_revision') || 'null');
    if (previous?.fingerprint === fingerprint) return previous;
    const current = { fingerprint, version: Math.max(Date.now(), (previous?.version || 0) + 1) };
    props.setProperty('allocation_revision', JSON.stringify(current));
    return current;
  } finally {
    lock.releaseLock();
  }
}

function syncStudentAllocations(termStart, revision, allocations, clashFlags) {
  const props = PropertiesService.getScriptProperties();
  const url = props.getProperty('ALLOCATION_IMPORT_URL');
  const secret = props.getProperty('ALLOCATION_IMPORT_KEY');
  const status = (ok, detail) => props.setProperty('allocation_import_status',
    JSON.stringify({ at: Date.now(), version: revision.version, ok: ok, detail: detail }));
  if (!url || !secret) { status(false, 'missing ' + (!url ? 'ALLOCATION_IMPORT_URL' : 'ALLOCATION_IMPORT_KEY')); return; }
  if (!termStart || !Object.keys(allocations).length) return;
  if (props.getProperty('allocation_import_fingerprint') === revision.fingerprint) return;
  try {
    const response = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      headers: { 'x-allocation-import-key': secret },
      payload: JSON.stringify({ termStart, sourceVersion: revision.version, allocations, clashFlags: clashFlags || {} }),
      muteHttpExceptions: true,
      followRedirects: false,
    });
    if (response.getResponseCode() === 200) {
      props.setProperty('allocation_import_fingerprint', revision.fingerprint);
      status(true, 'HTTP 200');
    } else {
      console.warn('Allocation import failed with HTTP ' + response.getResponseCode());
      status(false, 'HTTP ' + response.getResponseCode());
    }
  } catch (e) {
    console.warn('Allocation import unavailable. The next scheduled refresh will retry.');
    status(false, 'fetch failed: ' + String(e && e.message || e).slice(0, 120));
  }
}

/* ---------- change detection ---------- */
// signature index map: 0 type, 1 code, 2 session, 3 room, 4 faculty, 5 name, 6 start

function signatureMap(classes) {
  const map = {};
  classes.forEach(c => {
    if (!ALERT_TYPES[c.type]) return;
    const key = c.date + '|' + c.section + '|' + c.slot;
    map[key] = [c.type, c.code, c.session, c.room, c.faculty, c.name, c.start].join('\u0001');
  });
  return map;
}
function field(sig, i) { return String(sig).split('\u0001')[i] || ''; }

function diff(oldMap, newMap) {
  const events = [], removed = [], added = [];
  Object.keys(newMap).forEach(k => {
    if (!(k in oldMap)) added.push(k);
    else if (newMap[k] !== oldMap[k]) events.push(changedEvent(k, oldMap[k], newMap[k]));
  });
  Object.keys(oldMap).forEach(k => { if (!(k in newMap)) removed.push(k); });

  // pair a removal + an addition of the same course on the same day+section → "moved"
  const usedAdd = {};
  removed.forEach(rk => {
    const parts = rk.split('|'), date = parts[0], section = parts[1];
    const code = field(oldMap[rk], 1);
    const match = added.find(ak => {
      if (usedAdd[ak]) return false;
      const p = ak.split('|');
      return p[0] === date && p[1] === section && field(newMap[ak], 1) === code && code;
    });
    if (match) {
      usedAdd[match] = true;
      events.push(moveEvent(date, code, field(oldMap[rk], 5), field(oldMap[rk], 6), field(newMap[match], 6), section));
    } else {
      events.push(removeEvent(rk, oldMap[rk]));
    }
  });
  added.forEach(ak => { if (!usedAdd[ak]) events.push(addEvent(ak, newMap[ak])); });
  return events;
}

function changedEvent(key, oldSig, newSig) {
  const [date, section] = key.split('|'), lbl = isoToLabel(date);
  const code = field(newSig, 1);
  const start = field(newSig, 6), name = field(newSig, 5), oName = field(oldSig, 5);
  if (oName !== name) return mk(date, start, 'course', lbl + ' · ' + start + ' — ' + oName + ' → ' + name, code, false, section);
  const bits = [];
  let adminOnly = false;
  const oldStart = field(oldSig, 6), newStart = field(newSig, 6);
  if (oldStart !== newStart) {
    bits.push('time ' + oldStart + '→' + newStart);
  }
  const oldRoom = field(oldSig, 3), newRoom = field(newSig, 3);
  if (oldRoom !== newRoom) {
    // If either side is blank it's a data-quality gap — hide from regular users
    if (!oldRoom || !newRoom) adminOnly = true;
    bits.push('room ' + (oldRoom || '?') + '→' + (newRoom || '?'));
  }
  const oldFac = field(oldSig, 4), newFac = field(newSig, 4);
  if (oldFac !== newFac) {
    if (!oldFac || !newFac) adminOnly = true;
    bits.push('faculty changed');
  }
  return mk(date, start, 'update', lbl + ' · ' + start + ' — ' + name + ' ' + (bits.join(', ') || 'updated'), code, adminOnly, section, oldStart);
}
function moveEvent(date, code, name, oldStart, newStart, section) {
  return mk(date, newStart, 'moved', name + ' moved ' + oldStart + '→' + newStart + ' (' + isoToLabel(date) + ')', code, false, section, oldStart);
}
function addEvent(key, sig) {
  const [date, section] = key.split('|'), code = field(sig, 1), start = field(sig, 6), name = field(sig, 5), room = field(sig, 3);
  return mk(date, start, 'added', isoToLabel(date) + ' · ' + start + ' — ' + name + ' added' + (room ? ' (' + room + ')' : ''), code, false, section);
}
function removeEvent(key, sig) {
  const [date, section] = key.split('|'), code = field(sig, 1), start = field(sig, 6), name = field(sig, 5);
  return mk(date, start, 'removed', isoToLabel(date) + ' · ' + start + ' — ' + name + ' cancelled', code, false, section);
}
function mk(date, start, kind, text, code, adminOnly, section, originalStart) {
  return { id: Utilities.getUuid().slice(0, 8), ts: new Date().toISOString(), date, start, kind, text, code: code || '', admin_only: !!adminOnly, section: section || '', originalStart: originalStart || start };
}

/* ---------- payload cache (gzipped to fit CacheService's per-entry limit) ---------- */

function putCache(json) {
  try {
    const gz = Utilities.gzip(Utilities.newBlob(json, 'application/json'));
    const b64 = Utilities.base64Encode(gz.getBytes());
    CacheService.getScriptCache().put('schedule_public_gz', b64, CACHE_MINUTES * 60);
  } catch (e) {
    // caching is best-effort; the request still returns fresh data even if this fails
  }
}
function getCache() {
  const b64 = CacheService.getScriptCache().get('schedule_public_gz');
  if (!b64) return null;
  try {
    const blob = Utilities.newBlob(Utilities.base64Decode(b64), 'application/x-gzip');
    return Utilities.ungzip(blob).getDataAsString();
  } catch (e) {
    return null;
  }
}

/* ---------- persistence (Google Drive file) ---------- */
// This eliminates the 500KB limit by storing the system data in a tiny JSON file in Google Drive.
// Check drive_app_migration_plan.md in your project folder to implement this.

/* ---------- persistence (ScriptProperties, chunked) ---------- */


function loadChanges() {
  const s = PropertiesService.getScriptProperties().getProperty('changes');
  return s ? JSON.parse(s) : [];
}
function appendChanges(events) {
  const log = events.concat(loadChanges()).slice(0, MAX_CHANGES);
  PropertiesService.getScriptProperties().setProperty('changes', JSON.stringify(log));
}
function saveChunked(prefix, obj) {
  const props = PropertiesService.getScriptProperties();
  const str = JSON.stringify(obj), size = 9000, n = Math.ceil(str.length / size);
  const all = props.getProperties();
  Object.keys(all).forEach(k => { if (k.indexOf(prefix + '_') === 0) props.deleteProperty(k); });
  const batch = {}; batch[prefix + '_n'] = String(n);
  for (let i = 0; i < n; i++) batch[prefix + '_' + i] = str.substr(i * size, size);
  props.setProperties(batch);
}
function loadChunked(prefix) {
  const props = PropertiesService.getScriptProperties();
  const n = parseInt(props.getProperty(prefix + '_n') || '0', 10);
  if (!n) return null;
  let str = '';
  for (let i = 0; i < n; i++) str += props.getProperty(prefix + '_' + i) || '';
  try { return JSON.parse(str); } catch (e) { return null; }
}
function isoToLabel(iso) {
  const p = iso.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2]);
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()];
  const mo = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()];
  return wd + ' ' + (+p[2]) + ' ' + mo;
}
/** Run once if you ever want to wipe the baseline + change log and start fresh. */
function resetChangeTracking() {
  const props = PropertiesService.getScriptProperties(), all = props.getProperties();
  Object.keys(all).forEach(k => { if (k.indexOf('baseline_') === 0 || k === 'changes') props.deleteProperty(k); });
}

function installTrigger() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('buildAndCache').timeBased().everyMinutes(Math.max(5, CACHE_MINUTES)).create();
}

/* ---------------------------------------------------------------- */

function buildSchedule() {
  const legend = {};                              // code -> {name, faculty, room, credits, sections}
  const classes = [];
  const allocations = {};
  const clashFlags = {};
  const terms = [];
  SOURCES.forEach(src => {
    const ss = SpreadsheetApp.openById(src.id);
    const own = parseLegend(ss);
    // Each sheet's grid is read against its own legend so a code from one term
    // can never pick up another term's course name or faculty.
    const clashNotes = [];
    const rows = parseTimetable(ss, own, src.from, clashNotes);
    Object.keys(own).forEach(k => {
      if (legend[k]) throw new Error('Course code ' + k + ' appears in more than one source sheet');
      legend[k] = own[k];
    });
    rows.forEach(r => classes.push(r));
    const registrations = {};
    const students = parseStudentEnrollments(ss, own, registrations);
    Object.keys(students).forEach(h => { allocations[h] = Object.assign(allocations[h] || {}, students[h]); });
    resolveClashFlags(clashNotes, registrations, students, clashFlags);
    const d = rows.map(c => c.date).sort();
    terms.push({ number: src.term, start: d[0] || '', end: d[d.length - 1] || '' });
  });
  const dates = classes.map(c => c.date).sort();
  const LEGEND = {};
  Object.keys(legend).forEach(k => { LEGEND[k] = { name: legend[k].name, credits: legend[k].credits }; });

  const { combined, summary } = summarizeAllocations(allocations);

  const sanitizedData = sanitize({
    TERM: { number: SOURCES[0].term, start: TERM_START, end: TERM_END || dates[dates.length - 1] || '' },
    // Later terms published alongside the live one during a handover.
    ...(terms.length > 1 ? { NEXT_TERMS: terms.slice(1) } : {}),
    LEGEND,
    CLASSES: classes,
    COMBINED_SECTIONS: combined,
    ROSTER_SUMMARY: summary
  });

  return { data: sanitizedData, allocations, clashFlags };
}

// Clash notes list registration numbers ("CLASHING (3,57,…)" = 2025MBA003,
// 2025MBA057, …). Each becomes a private flag for that student — only when they
// really are in that course and section, which drops the admin's typos.
function resolveClashFlags(notes, registrations, students, out) {
  // The numbers are MBA serials; a PhD id ("2025PHD03") can share one. On a
  // collision keep the batch's main prefix (the most common one).
  const prefixCount = {};
  Object.keys(registrations).forEach(n => registrations[n].forEach(x => { prefixCount[x.prefix] = (prefixCount[x.prefix] || 0) + 1; }));
  const main = Object.keys(prefixCount).sort((a, b) => prefixCount[b] - prefixCount[a])[0];
  notes.forEach(n => {
    n.nums.forEach(num => {
      let matches = registrations[num] || [];
      if (matches.length > 1) matches = matches.filter(x => x.prefix === main);
      if (matches.length !== 1) return; // unknown or ambiguous number
      const h = matches[0].hash;
      const section = students[h] && students[h][n.code];
      if (n.sections.indexOf(section) === -1 || (section !== 'A' && section !== 'B')) return;
      const list = out[h] || (out[h] = []);
      if (list.some(f => f.date === n.date && f.code === n.code && f.session === n.session)) return;
      list.push({ date: n.date, code: n.code, session: n.session, section: section });
    });
  });
}

// Numbers from a cell's clash note, or null when it has none.
function clashNumbers(cell) {
  const m = String(cell).match(/CLASHING\s*\(([\d,\s]*)\)/i) || String(cell).match(/\(([\d,\s]*)\)\s*CLASHING/i);
  if (!m) return null;
  const nums = m[1].split(/[,\s]+/).filter(Boolean).map(Number).filter(n => n > 0);
  return nums.filter((n, i) => nums.indexOf(n) === i);
}

function parseTimetable(ss, legend, from, clashNotes) {
  // find the sheet/region that has a "Section" column with section labels
  let grid = null;
  ss.getSheets().forEach(sh => {
    if (grid) return;
    const range = sh.getDataRange();
    const v = range.getDisplayValues();
    const hit = v.some(r => r.some(c => SECTION_MAP[String(c).trim().toLowerCase()]));
    if (hit) {
      // Merged-cell map: "row,col" (0-based top-left) -> span. Used to tell
      // combined guest sessions (merged across the section rows) apart from
      // section-wise ones, and to detect cells spanning multiple time slots.
      const merges = {};
      range.getMergedRanges().forEach(r => {
        merges[(r.getRow() - 1) + ',' + (r.getColumn() - 1)] = { rows: r.getNumRows(), cols: r.getNumColumns() };
      });
      grid = { values: v, raw: range.getValues(), merges: merges };
    }
  });
  if (!grid) return [];

  const out = [];
  let curDate = '', curDay = '';
  for (let i = 0; i < grid.values.length; i++) {
    const row = grid.values[i];
    const rawRow = grid.raw[i];
    const section = SECTION_MAP[String(row[2]).trim().toLowerCase()];
    // Only blank date cells inherit the previous date. A malformed date must
    // fail the rebuild rather than silently moving a whole day backwards.
    const d = parseDate(rawRow[0], row[0], from || SOURCES[0].from);
    if (section && String(row[0] || '').trim() && !d) {
      throw new Error('Invalid timetable date at row ' + (i + 1) + ': ' + row[0]);
    }
    if (d) {
      curDate = d.iso;
      curDay = String(row[1]).trim() || d.day;
      // The sheet's own Day column cross-checks the year rollover (Term VI's
      // "1-Jan" is a Friday only in 2027). Warn rather than fail: a typo in the
      // Day column must not take the whole feed down.
      if (curDay && d.day && curDay.slice(0, 3).toLowerCase() !== d.day.slice(0, 3).toLowerCase()) {
        console.warn('Day mismatch at row ' + (i + 1) + ': sheet says ' + curDay + ', ' + d.iso + ' is a ' + d.day);
      }
    }
    if (!section || !curDate) continue;
    for (let s = 0; s < SLOTS.length; s++) {
      // Admin clash notes list student serial numbers ("SA-1 (Prof. X) CLASHING (3,57,122)",
      // "FRM-6 (Prof. Y) (26,35) CLASHING"). They are not for students: drop them.
      const clashNums = clashNotes ? clashNumbers(row[3 + s] || '') : null;
      const cell = String(row[3 + s] || '')
        .replace(/\s*CLASHING\s*\([\d,\s]*\)/gi, '')
        .replace(/\s*\([\d,\s]*\)\s*CLASHING\b/gi, '')
        .replace(/\s*\bCLASHING\b/gi, '')
        .trim();
      if (!cell) continue;
      let type = classify(cell);
      let code = '', session = '', name = cell, faculty = '', room = '';
      if (type === 'class') {
        // Collapse line breaks first — guest cells look like "DVB-9\n(Guest Session)"
        // and `.` won't cross the newline, making the match fail entirely.
        const m = cell.replace(/\s+/g, ' ').match(/^([A-Za-z]+)[\s\-]*(.*)$/);
        code = m ? m[1] : cell;
        code = CODE_ALIASES[code.toUpperCase()] || code;
        session = m ? m[2].trim() : '';
        const info = legend[code];
        if (info) {
          name = info.name;
          faculty = info.faculty || '';
          room = info.room || '';
        }
      }
      const span = grid.merges[i + ',' + (3 + s)] || { rows: 1, cols: 1 };
      // Cell merged across slot columns = one session spanning those slots.
      const end = (SLOTS[Math.min(s + span.cols - 1, SLOTS.length - 1)])[1];
      const explicitTimes = parseSessionTimes(cell);
      const isGuest = session && session.toLowerCase().includes('guest');
      if (isGuest) {
        // Room is often written inline, e.g. "BM 6 &7 Guest Session ( Seminar Hall)"
        const rm = (session.match(/\(([^)]*)\)/g) || [])
          .map(x => x.slice(1, -1).trim())
          // A parenthetical like "( 11:30 AM - 1:00 PM)" is a time note, not a room
          .find(x => x && !/guest/i.test(x) && !/\d{1,2}[:.]\d{2}|\b[ap]m\b/i.test(x));
        if (rm) room = rm;
      }
      // A "class" whose code isn't a real course (not in the legend) isn't a
      // class: the sheet has festival/event banners (NUAKHAI, Dussehra,
      // Foundation Day, …) and the odd stray token in a slot. Wide merges or
      // multi-letter cells become holidays; stray 1–2 char tokens are skipped.
      if (type === 'class' && !isGuest && code && !legend[code]) {
        const label = cell.replace(/\s+/g, ' ').trim();
        if (span.cols > 1 || label.replace(/[^A-Za-z]/g, '').length >= 3) {
          type = 'holiday'; name = label; code = ''; session = '';
        } else {
          continue;
        }
      }
      // A cell merged vertically across section rows applies to every section
      // it spans — read each spanned row's own Section-column label rather
      // than trusting just the top row (where the merged value actually
      // lives; the other rows read blank and would otherwise be dropped).
      // Spans reaching the Single Section row mean everyone attends → 'Single'.
      // 'AB' = joint session attended by both sections — emit one entry per section.
      let sectionsToEmit;
      if (span.rows > 1) {
        const covered = new Set();
        for (let r = 0; r < span.rows; r++) {
          const rowSectionRaw = grid.values[i + r] ? grid.values[i + r][2] : '';
          const rowSection = SECTION_MAP[String(rowSectionRaw).trim().toLowerCase()];
          if (rowSection) covered.add(rowSection);
        }
        if (covered.has('Single')) sectionsToEmit = ['Single'];
        else if (covered.size > 1) sectionsToEmit = Array.from(covered);
        else sectionsToEmit = section === 'AB' ? ['A', 'B'] : [section];
      } else {
        sectionsToEmit = section === 'AB' ? ['A', 'B'] : [section];
      }
      // A course the allotment teaches only as a single section is Single
      // wherever the admin typed it (Term VI has IMC-7, AIM-3, … in A/B rows).
      const taught = type === 'class' && legend[code] ? legend[code].sections : null;
      if (taught && taught.length === 1 && taught[0] === 'Single') sectionsToEmit = ['Single'];
      if (clashNums && clashNums.length && type === 'class' && code) {
        clashNotes.push({ date: curDate, code: code, session: session, sections: sectionsToEmit, nums: clashNums });
      }
      for (const sec of sectionsToEmit) {
        out.push({
          date: curDate, day: curDay, section: sec, slot: s,
          start: explicitTimes ? explicitTimes.start : SLOTS[s][0],
          end: explicitTimes ? explicitTimes.end : end,
          type, code, session, name, faculty, room
        });
      }
    }
  }
  return out;
}

function parseLegend(ss) {
  const legend = {};
  ss.getSheets().forEach(sh => {
    const rows = sh.getDataRange().getDisplayValues();
    for (let i = 0; i < rows.length; i++) {
      // Collapse internal whitespace/newlines: some header cells wrap across two
      // lines (e.g. "Course\nCode"), which would otherwise fail an exact match.
      const header = rows[i].map(c => String(c).replace(/\s+/g, ' ').trim().toLowerCase());
      const codeCol = header.findIndex(h => h === 'course code' || h === 'code');
      if (codeCol === -1) continue;
      const nameCol = header.findIndex(h => ['elective details', 'course name', 'course', 'elective'].indexOf(h) > -1);
      const facCol = header.findIndex(h => ['professor', 'faculty', 'professor name', 'faculty name'].indexOf(h) > -1);
      const roomCol = header.findIndex(h => ['classroom', 'class room', 'room', 'venue'].some(x => h.includes(x)));
      const credCol = header.findIndex(h => h.includes('credit'));
      const secCol = header.findIndex(h => h === 'section');
      // read rows under this header until the code cell goes blank
      let consecutiveBlanks = 0;
      for (let j = i + 1; j < rows.length; j++) {
        const r = rows[j];
        const code = String(r[codeCol] || '').trim();
        if (!code) {
          consecutiveBlanks++;
          if (consecutiveBlanks > 15) break; // End of table
          continue;
        }
        consecutiveBlanks = 0;
        if (!/^[A-Za-z]{1,8}$/.test(code)) continue;
        const e = legend[code] || { name: '', faculty: '', room: '', credits: '', sections: [] };
        if (nameCol > -1 && r[nameCol] && !e.name) e.name = String(r[nameCol]).trim();
        if (facCol > -1 && r[facCol] && !e.faculty) e.faculty = stripPII(String(r[facCol]).trim());
        if (roomCol > -1 && r[roomCol] && !e.room) e.room = String(r[roomCol]).trim();
        if (credCol > -1 && r[credCol] && !e.credits) e.credits = String(r[credCol]).trim();
        // Class Allotment lists one row per taught section (A / B / Single);
        // Faculty Details' "Section" holds a count (1 / 2) and is ignored.
        const secRaw = secCol > -1 ? String(r[secCol]).trim().toLowerCase() : '';
        const sec = SECTION_MAP[secRaw] || ({ a: 'A', b: 'B', single: 'Single' })[secRaw] || '';
        if (sec && sec !== 'AB' && e.sections.indexOf(sec) === -1) e.sections.push(sec);
        legend[code] = e;
      }
    }
  });
  return legend;
}

/* ---------- student enrollment parsing ---------- */

function parseStudentEnrollments(ss, legend, registrations) {
  legend = legend || {};
  const squash = x => String(x || '').toLowerCase().replace(/[^a-z]/g, '');
  const byName = {};
  Object.keys(legend).forEach(code => { if (legend[code].name) byName[squash(legend[code].name)] = code; });
  const sheets = ss.getSheets();
  const students = {}; // Format: { "email@example.com": { "BM": "A", "CS": "B" } }

  // Names of tabs that should be completely ignored (not course tabs)
  const ignoreSheets = ["Master", "CHANGES", "TERM", "LEGEND", "Schedule", "Changes", "Term", "Legend",
    "Faculty Details", "CR Details", "Class Allotment", "Group E-Mail ID"];

  for (let i = 0; i < sheets.length; i++) {
    const sheet = sheets[i];
    const sheetName = sheet.getName().trim();

    // Skip non-course sheets
    if (ignoreSheets.includes(sheetName)) continue;

    // Read the whole sheet
    const data = sheet.getDataRange().getValues();
    if (data.length === 0) continue;
    // Course code for this roster: the tab name when it is a code, else an
    // explicit alias, else the tab's title row matched against legend names.
    const tabCode = legend[sheetName] ? sheetName
      : TAB_ALIASES[sheetName] || byName[squash(data[0] && data[0][0])] || byName[squash(sheetName)] || sheetName;

    // Find the header row (assume it's in the first 10 rows, looking for "Student Email" and "Section")
    let headerRowIdx = -1;
    let emailColIdx = -1;
    let sectionColIdx = -1;
    let regColIdx = -1;

    for (let r = 0; r < Math.min(10, data.length); r++) {
      for (let c = 0; c < data[r].length; c++) {
        const cellText = String(data[r][c]).trim().toLowerCase();

        // Find the email column
        if (cellText.includes("student email") || cellText === "email") {
          headerRowIdx = r;
          emailColIdx = c;
        }

        // Find the section column
        if (cellText === "section" || cellText === "sec") {
          sectionColIdx = c;
        }

        // Registration Id ("2025MBA003"): clash notes cite its number
        if (cellText.replace(/\s+/g, ' ') === "registration id" || cellText === "roll no" || cellText === "roll number") {
          regColIdx = c;
        }
      }
      if (emailColIdx !== -1) break; // We found the header row
    }

    // Fallback for tabs with no header row (e.g. WAI): detect the email column
    // by content — the column where most "@"-containing cells live — and the
    // section column as the one whose values are A/B/Single on those same rows.
    if (emailColIdx === -1) {
      // Only trust the fallback on tabs named like a course code (WAI, SCM, …) —
      // it would otherwise pick up rosters like "Faculty Details" / "CR Details".
      if (!/^[A-Za-z]{1,8}$/.test(sheetName)) continue;
      const emailCounts = {};
      for (let r = 0; r < data.length; r++) {
        for (let c = 0; c < data[r].length; c++) {
          const v = String(data[r][c]).trim();
          if (v.indexOf("@") > 0 && v.indexOf(".") > 0) emailCounts[c] = (emailCounts[c] || 0) + 1;
        }
      }
      let best = -1, bestN = 0;
      Object.keys(emailCounts).forEach(c => { if (emailCounts[c] > bestN) { bestN = emailCounts[c]; best = +c; } });
      if (best === -1 || bestN < 5) continue; // not an enrollment tab
      emailColIdx = best;
      headerRowIdx = -1; // no header — scan from the first row
      // Find the section column: values are exactly A / B / Single on email rows
      const colScore = {};
      for (let r = 0; r < data.length; r++) {
        if (String(data[r][emailColIdx]).indexOf("@") === -1) continue;
        for (let c = 0; c < data[r].length; c++) {
          if (c === emailColIdx) continue;
          const v = String(data[r][c]).trim().toLowerCase();
          if (v === "a" || v === "b" || v === "single") colScore[c] = (colScore[c] || 0) + 1;
        }
      }
      let secBest = -1, secN = 0;
      Object.keys(colScore).forEach(c => { if (colScore[c] > secN) { secN = colScore[c]; secBest = +c; } });
      if (secBest !== -1 && secN >= bestN / 2) sectionColIdx = secBest;
    }

    // Loop through the data rows below the header
    for (let r = headerRowIdx + 1; r < data.length; r++) {
      const email = String(data[r][emailColIdx]).trim().toLowerCase();
      if (!email || !email.includes("@")) continue; // Skip empty rows or malformed emails

      // If there is no section column found, default to "Single" (e.g. for BBM if they don't add a column)
      let section = "Single";
      if (sectionColIdx !== -1) {
        section = String(data[r][sectionColIdx]).trim();
        // Normalize the sheet's full labels ("Single Section" / "Section A/B")
        // to the app's short forms ("Single" / "A" / "B") so autofill sections
        // match the timetable's section tags. Unmapped values pass through.
        section = SECTION_MAP[section.toLowerCase()] || section;
      }

      if (registrations && regColIdx !== -1) {
        const reg = String(data[r][regColIdx]).trim().toUpperCase().match(/^(.*?)(\d+)$/);
        if (reg) {
          const num = Number(reg[2].slice(-3)); // batch-wide serial: 2025MBA003 → 3
          const hash = sha256(email);
          const list = registrations[num] || (registrations[num] = []);
          if (!list.some(x => x.hash === hash)) list.push({ hash: hash, prefix: reg[1] });
        }
      }

      // Only record valid sections (blank = not yet assigned by admin → skip)
      if (section) {
        const hash = sha256(email);
        if (!students[hash]) students[hash] = {};
        students[hash][tabCode] = section;
      }
    }
  }

  return students;
}

function sha256(str) {
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, str, Utilities.Charset.UTF_8);
  return digest.map(b => (b < 0 ? b + 256 : b).toString(16).padStart(2, '0')).join('');
}

/* ---------- helpers ---------- */

// Place a day/month in the source's term: from's year, or the next year when
// that would fall before `from`. The sheet's own year is never trusted.
function termDate(month, day, from) {
  let y = +String(from).slice(0, 4);
  if (y + '-' + pad(month) + '-' + pad(day) < from) y++;
  const check = new Date(Date.UTC(y, month - 1, day));
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return {
    iso: y + '-' + pad(month) + '-' + pad(day),
    day: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][check.getUTCDay()],
  };
}

function parseDate(rawVal, dispVal, from) {
  from = from || SOURCES[0].from;
  if (rawVal instanceof Date) return termDate(rawVal.getMonth() + 1, rawVal.getDate(), from);
  // Accept 2–4 alpha chars so typos like "Ot" (missing 'c') are caught by MONTH_ALIASES.
  const m = String(dispVal || '').trim().match(/^(\d{1,2})[\s\-\/]([A-Za-z]{2,4})/);
  if (m) {
    const raw = m[2].toLowerCase();
    const mm = MONTHS[raw] || MONTHS[MONTH_ALIASES[raw]];
    if (mm) {
      const d = termDate(mm, +m[1], from);
      if (d) return { iso: d.iso, day: '' };
    }
  }
  return null;
}

// Explicit AM/PM ranges in a cell override its column's standard slot.
// Require both meridiems so course/session numbers cannot look like times.
function parseSessionTimes(cell) {
  const match = String(cell).match(/\b(\d{1,2})(?:[:.](\d{2}))?\s*([ap])\.?m\.?\s*(?:[-\u2013\u2014]|to)\s*(\d{1,2})(?:[:.](\d{2}))?\s*([ap])\.?m\.?\b/i);
  if (!match) return null;
  function clock(hour, minute, meridiem) {
    hour = +hour;
    minute = +(minute || 0);
    if (hour < 1 || hour > 12 || minute > 59) throw new Error('Invalid session time: ' + cell);
    return pad(hour % 12 + (meridiem.toLowerCase() === 'p' ? 12 : 0)) + ':' + pad(minute);
  }
  const start = clock(match[1], match[2], match[3]);
  const end = clock(match[4], match[5], match[6]);
  if (end <= start) throw new Error('Invalid session time range: ' + cell);
  return { start, end };
}

// Mid-terms stay type "class" on purpose: "MAA MID TERM" keeps code MAA and
// session "MID TERM", so ExamsPanel can filter them by enrolment.
function classify(raw) {
  const u = raw.toUpperCase();
  if (u.indexOf('LUNCH') > -1) return 'break';
  if (/YOGA|INDEPENDENCE|REPUBLIC|MILAD|HOLIDAY|TEACHER|GANDHI|DIWALI|DUSSEHRA|DASHERA|CHRISTMAS|NEW YEAR/.test(u)) return 'holiday';
  if (/EXAM|END[\s-]*TERM|REGISTRATION|DISTRIBUTION/.test(u)) return 'exam';
  return 'class';
}

function pad(n) { return (n < 10 ? '0' : '') + n; }
function stripPII(s) { return s.replace(/\S+@\S+/g, '').replace(/\+?\d[\d\s\-]{7,}\d/g, '').trim(); }

/** Belt-and-suspenders: remove anything email-shaped from every output string. */
function sanitize(obj) {
  if (typeof obj === 'string') return obj.indexOf('@') > -1 ? stripPII(obj) : obj;
  if (Array.isArray(obj)) return obj.map(sanitize);
  if (obj && typeof obj === 'object') { const o = {}; for (const k in obj) o[k] = sanitize(obj[k]); return o; }
  return obj;
}

