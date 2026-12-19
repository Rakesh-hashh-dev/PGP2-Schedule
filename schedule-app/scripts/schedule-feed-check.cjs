const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const source = readFileSync(process.env.TEST_FEED_SOURCE || resolve(__dirname, '../../google_apps_script.js'), 'utf8');
const parser = vm.createContext({ Date, console });
vm.runInContext(source, parser);

function parse(rows, merges = []) {
  const range = {
    getDisplayValues: () => rows,
    getValues: () => rows,
    getMergedRanges: () => merges.map(([row, col, height, width]) => ({
      getRow: () => row, getColumn: () => col,
      getNumRows: () => height, getNumColumns: () => width,
    })),
  };
  const legend = Object.fromEntries(['DM', 'AOA', 'CRM', 'SDM', 'AAIM', 'GTSDM', 'BOM'].map(code => [code, { name: code }]));
  // Term V fixtures: pass its source start (the live default is now Term VI).
  return parser.parseTimetable({ getSheets: () => [{ getDataRange: () => range }] }, legend, '2026-09-01');
}

const rows = [
  ['22-Oct', 'Thu', 'Section A', '', 'DM-10', '', 'Lunch Break', '', '', '', ''],
  ['', '', 'Section B', '', '', 'DM-10', '', '', '', '', ''],
  ['', '', 'Single Section', '', '', '', '', '', 'AOA-13', 'AOA-14', ''],
  ['23-Ot', 'Fri', 'Section A', '', '', '', 'Lunch Break', '', 'CRM Extra Session\n5 PM-6 PM', '', 'SDM-Extra Session\n8.30 PM to 9.30 PM'],
  ['', '', 'Section B', '', '', '', '', '', '', 'B', ''],
  ['', '', 'Single Section', '', 'AAIM-10', 'GTSDM-8', '', 'BOM-10', '', '', ''],
];
const merges = [[4, 9, 3, 1], [4, 11, 3, 1]];

test('October 23 typo keeps all five courses on Friday and preserves Thursday sections', () => {
  const classes = parse(rows, merges);
  const friday = classes.filter(c => c.date === '2026-10-23' && c.type === 'class');
  assert.deepEqual(Array.from(friday, c => c.code).sort(), ['AAIM', 'BOM', 'CRM', 'GTSDM', 'SDM']);
  assert.ok(friday.every(c => c.day === 'Fri' && c.section === 'Single'));
  assert.equal(classes.find(c => c.code === 'AAIM').start, '10:00');
  const thursday = classes.filter(c => c.date === '2026-10-22' && c.type === 'class');
  assert.deepEqual(Array.from(thursday, c => `${c.code}:${c.section}:${c.start}`), ['DM:A:10:00', 'DM:B:12:00', 'AOA:Single:16:30', 'AOA:Single:18:30']);
});

test('cell notes override slot times while merged sections remain combined', () => {
  const classes = parse(rows, merges);
  for (const [code, start, end] of [['CRM', '17:00', '18:00'], ['SDM', '20:30', '21:30']]) {
    const item = classes.find(c => c.code === code);
    assert.equal(item.start, start);
    assert.equal(item.end, end);
    assert.equal(item.section, 'Single');
  }
});

test('invalid nonempty dates fail a rebuild rather than inherit October 22', () => {
  const bad = rows.map(row => [...row]);
  bad[3][0] = '23-Unknown';
  assert.throws(() => parse(bad, merges), /Invalid timetable date at row 4/);
});

test('impossible calendar dates also fail', () => {
  assert.equal(parser.parseDate('31-Feb', '31-Feb'), null);
  assert.equal(parser.parseDate('0-Oct', '0-Oct'), null);
  assert.equal(parser.parseDate('29-Feb', '29-Feb'), null);
});

test('blank section rows still inherit their valid date', () => {
  const classes = parse(rows, merges);
  assert.equal(classes.find(c => c.code === 'DM' && c.section === 'B').date, '2026-10-22');
});

test('time ranges support noon, midnight, dotted minutes and en dashes', () => {
  for (const [label, start, end] of [
    ['12 AM - 1 AM', '00:00', '01:00'],
    ['11:30 AM – 1:00 PM', '11:30', '13:00'],
    ['12 PM to 1.30 PM', '12:00', '13:30'],
  ]) {
    const value = parser.parseSessionTimes(label);
    assert.equal(value.start, start);
    assert.equal(value.end, end);
  }
  assert.equal(parser.parseSessionTimes('AOA-13 (Prof. Example)'), null);
  assert.throws(() => parser.parseSessionTimes('13 PM-14 PM'), /Invalid session time/);
  assert.throws(() => parser.parseSessionTimes('6 PM-5 PM'), /Invalid session time range/);
});

test('merged columns retain their end time when no explicit time is written', () => {
  const classes = parse([['24-Oct', 'Sat', 'Single Section', 'AAIM-11 & 12', '', '', '', '', '', '', '']], [[1, 4, 1, 2]]);
  assert.equal(classes[0].start, '08:00');
  assert.equal(classes[0].end, '11:30');
});

// ---- Term VI handover (Dec 2026 – Feb 2027) -------------------------------

const VI_FROM = '2026-12-01';
function parseVI(rows, legend, merges = [], clashNotes) {
  const range = {
    getDisplayValues: () => rows, getValues: () => rows,
    getMergedRanges: () => merges.map(([row, col, height, width]) => ({
      getRow: () => row, getColumn: () => col, getNumRows: () => height, getNumColumns: () => width,
    })),
  };
  return parser.parseTimetable({ getSheets: () => [{ getDataRange: () => range }] }, legend, VI_FROM, clashNotes);
}
const viLegend = {
  SA: { name: 'Sports Analytics', sections: ['A', 'B'] },
  FRM: { name: 'Financial Risk Management', sections: ['A', 'B'] },
  FT: { name: 'Financial Technology', sections: ['Single'] },
  IMC: { name: 'Integrated Marketing Communication', sections: ['Single'] },
};

test('dates before the source start roll into the next year, checked by weekday', () => {
  assert.equal(parser.parseDate('1-Jan', '1-Jan', VI_FROM).iso, '2027-01-01');
  assert.equal(parser.parseDate('21-Dec', '21-Dec', VI_FROM).iso, '2026-12-21');
  // The sheet stores January as 2026; the stored year is ignored.
  const d = parser.parseDate(new Date(2026, 0, 1), '1-Jan', VI_FROM);
  assert.equal(d.iso, '2027-01-01');
  assert.equal(d.day, 'Friday');
  assert.equal(parser.parseDate('29-Feb', '29-Feb', VI_FROM), null); // 2027 is not a leap year
  // Term V (single calendar year) is unaffected.
  assert.equal(parser.parseDate(new Date(2026, 9, 22), '22-Oct', '2026-09-01').iso, '2026-10-22');
});

test('clash notes never reach students and FinTech maps to FT', () => {
  const classes = parseVI([
    ['1-Jan', 'Fri', 'Section A', 'SA-5 (Prof. R. Vivekanand) CLASHING (12,72,73, 76)', 'FRM-6 (Prof. Jitendra Arora) (26,35,38) CLASHING', '', 'Lunch Break', '', '', '', ''],
    ['', '', 'Single Section', 'FinTech-2 (Prof. Harshvardhan Singh)', '', '', '', '', '', '', ''],
  ], viLegend);
  const text = JSON.stringify(classes);
  assert.ok(!/CLASH|72,73/.test(text), text);
  assert.equal(classes.find(c => c.code === 'SA').session, '5 (Prof. R. Vivekanand)');
  assert.equal(classes.find(c => c.code === 'FRM').session, '6 (Prof. Jitendra Arora)');
  const ft = classes.find(c => c.code === 'FT');
  assert.equal(ft.name, 'Financial Technology');
  assert.equal(ft.date, '2027-01-01');
});

test('a single-section course typed in an A/B row is published as Single', () => {
  const classes = parseVI([['3-Jan', 'Sun', 'Section B', '', '', '', 'Lunch Break', '', '', '', 'IMC-7 (Prof.Prakash Dharmarajan)']], viLegend);
  assert.equal(classes.find(c => c.code === 'IMC').section, 'Single');
});

test('Republic Day is a holiday', () => {
  assert.equal(parser.classify('REPUBLIC DAY'), 'holiday');
  assert.equal(parser.classify('MAA MID TERM'), 'class'); // kept as class so ExamsPanel filters by code
});

test('roster tabs resolve to course codes by name, alias or title', () => {
  const tab = (name, title, emails) => ({
    getName: () => name,
    getDataRange: () => ({ getValues: () => [[title], ['Prof. X'], ['SN', 'Registration Id', 'Student Name', 'Student Email', 'Section'],
      ...emails.map((e, i) => [i + 1, 'ID' + i, 'N' + i, e, 'Section A'])] }),
  });
  parser.Utilities = { DigestAlgorithm: {}, Charset: {}, computeDigest: (_a, s) => Array.from(require('node:crypto').createHash('sha256').update(s).digest()) };
  const out = parser.parseStudentEnrollments({ getSheets: () => [
    tab('Sports Analytics', 'Sports Analytics', ['a@x.in']),
    tab('FRM', 'Financial Risk Management', ['a@x.in']),
  ] }, viLegend);
  assert.equal(JSON.stringify(Object.values(out)[0]), JSON.stringify({ SA: 'A', FRM: 'A' }));
});

test('clash notes become private per-student flags; typos and PhD ids do not', () => {
  const tab = (name, title, rows) => ({
    getName: () => name,
    getDataRange: () => ({ getValues: () => [[title], ['Prof. X'], ['SN', 'Registration Id', 'Student Name', 'Student Email', 'Section'], ...rows] }),
  });
  parser.Utilities = { DigestAlgorithm: {}, Charset: {}, computeDigest: (_a, s) => Array.from(require('node:crypto').createHash('sha256').update(s).digest()) };
  const registrations = {};
  const students = parser.parseStudentEnrollments({ getSheets: () => [
    tab('Sports Analytics', 'Sports Analytics', [
      [1, '2025MBA003', 'S3', 's3@x.in', 'Section A'],
      [2, '2025MBA057', 'S57', 's57@x.in', 'Section B'],
      [3, '2025PHD03', 'P3', 'p3@x.in', 'Section A'],
      [4, '2025MBA010', 'S10', 's10@x.in', 'Section A'],
    ]),
  ] }, viLegend, registrations);
  const notes = [];
  const rows = [['23-Dec', 'Wed', 'Section A', '', 'SA-1 (Prof. R. Vivekanand) CLASHING (3,57, 99)', '', 'Lunch Break', '', '', '', '']];
  const classes = parseVI(rows, viLegend, [], notes);
  assert.equal(classes[0].session, '1 (Prof. R. Vivekanand)');
  assert.equal(JSON.stringify(notes.map(n => n.nums)), JSON.stringify([[3, 57, 99]]));
  const flags = {};
  parser.resolveClashFlags(notes, registrations, students, flags);
  const hash = Object.keys(students).find(h => students[h].SA === 'A' && Object.keys(flags).includes(h));
  // #3 → the MBA student (not the PhD id ending 03); #57 is Section B, #99 unknown: both dropped.
  assert.equal(Object.keys(flags).length, 1);
  assert.equal(JSON.stringify(flags[hash]), JSON.stringify([{ date: '2026-12-23', code: 'SA', session: '1 (Prof. R. Vivekanand)', section: 'A' }]));
  assert.equal(JSON.stringify(parser.clashNumbers('FRM-6 (Prof. Y) (26,35, 38) CLASHING')), JSON.stringify([26, 35, 38]));
  assert.equal(parser.clashNumbers('SA-2 (Prof. R. Vivekanand)'), null);
});
