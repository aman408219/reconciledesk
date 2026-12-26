// Works out what needs attention in a finished report, from the rows the engine already sent.
// The checks compare totals only, and a +50 and a -50 cancel out in a total, so the rows have the last word.

export const toNum = (s) => Number(String(s ?? '').replaceAll(',', '')) || 0;
export const isOk = (status) => status === 'Matched';
export const statusCol = (table) => table.cols.findIndex((c) => c.kind === 'status');

// These have no status column: every row in them is a difference.
const ALL_ROWS_DIFFER = ['Unexplained stock movement by SKU', 'Delivery differences by SKU', 'Stock differences by date and SKU', 'Stock used vs units sold by SKU'];

// The checks are drawn on the overview, so their table is not repeated under Details.
export const detailTables = (report) => report.tables.filter((t) => t.title !== 'Reconciliation checks');

export function problemCount(table) {
  const s = statusCol(table);
  if (s >= 0) return table.rows.filter((r) => !isOk(r[s])).length;
  return ALL_ROWS_DIFFER.includes(table.title) ? table.rows.length : 0;
}

const isCompare = (report) => report.controls?.kind === 'compare';

const TABLE_FOR = [
  [/^Weekly statements vs/, 'Statement reconciliation'],
  [/^Opening stock, /, 'Opening stock differences by SKU'],
  [/^Opening stock \+/, 'Unexplained stock movement by SKU'],
  [/^Deliveries vs/, 'Delivery differences by SKU'],
  [/^Items shipped/, 'Shipments and sales that do not match'],
  [/^Items returned/, 'Returns and refunds that do not match'],
  [/^Closing receivable/, 'Receivable entries: books vs Noon'],
  [/^Stock used/, 'Stock used vs units sold by SKU'],
];

/** The place in detailTables() of the rows behind a check, or -1 when the report has none. */
export function tableForCheck(report, check) {
  const title = isCompare(report) ? 'Records that need attention' : TABLE_FOR.find(([re]) => re.test(check.name))?.[1];
  return detailTables(report).findIndex((t) => t.title === title && problemCount(t) > 0);
}

/** The names a comparison uses for its two sides. For a workbook with several sheets they include the sheet, as in "Sales.xlsx - October". */
export const comparedNames = (report) => (isCompare(report) ? report.subtitle.split('  vs  ') : []);

/**
 * What limits the result: rows and files that were left out. The engine puts the notes about whole files on the first report only.
 */
export function cautions(reports, report, files) {
  const list = [...reports[0].notes, ...report.notes].filter((n) => /could not be matched|was not used|read as blank|(is|are) not a number|have no date|^Check the cost method|check which one is right|more than one currency|^The stock figures are for|^Stock could not be compared|rounding can explain it/.test(n));
  const names = comparedNames(report), sheets = names.filter((n) => !files.some((f) => f.name === n));
  if (names.length === 2 && sheets.length) list.unshift(`Only one sheet of each file is compared. This report covers ${names[0]} and ${names[1]}. The other sheets were left out.`);
  return [...new Set(list)];
}

/**
 * state: 'none' (nothing was reconciled), 'clean', 'partial' (no differences, but something was left out),
 * 'rows' (totals agree, rows do not) or 'off' (a check disagrees). limits: the list from cautions().
 * others: tables with problems that no failed check leads to, such as unmatched bank payouts.
 */
export function verdict(report, limits = []) {
  const tables = detailTables(report), checks = report.checks;
  if (!checks.length && !tables.some((t) => statusCol(t) >= 0)) return { state: 'none', failed: 0, checks: 0, rows: 0, total: 0, others: [] };
  const failed = checks.filter((c) => !c.ok);
  const linked = new Set(failed.map((c) => tableForCheck(report, c)));
  const others = tables.map((t, i) => ({ table: i, title: t.title, count: problemCount(t) })).filter((x) => x.count && !linked.has(x.table));
  const rows = tables.reduce((n, t) => n + problemCount(t), 0);
  // Only a comparison lists every record once, so only there does "8 of 141" make sense.
  const total = isCompare(report) ? tables.reduce((n, t) => n + t.rows.length, 0) : 0;
  return { state: failed.length ? 'off' : rows ? 'rows' : limits.length ? 'partial' : 'clean', failed: failed.length, checks: checks.length, rows, total, others };
}

/** For a comparison: which kinds of record add up to the difference. Null for other reports. */
export function gapParts(report) {
  if (!isCompare(report)) return null;
  const at = detailTables(report).findIndex((t) => t.title === 'Records that need attention');
  const table = detailTables(report)[at];
  if (!table?.rows.length) return null;
  const s = statusCol(table), d = s - 1;
  const parts = ['Only in first file', 'Only in second file', 'Amount differs'].map((status) => {
    const rows = table.rows.filter((r) => r[s] === status);
    return { status, table: at, count: rows.length, amount: rows.reduce((n, r) => n + toNum(r[d]), 0) };
  }).filter((p) => p.count);
  const total = toNum(report.checks[0].diff);
  // Differences small enough to count as matched, and rows without a key, are in the totals but not in the list.
  const rest = total - parts.reduce((n, p) => n + p.amount, 0);
  return { parts, rest: Math.abs(rest) < 0.005 ? 0 : rest, total };
}

const cut = (s, n) => (s.length > n ? `${s.slice(0, Math.ceil(n * 0.6)).trimEnd()}…${s.slice(-Math.floor(n * 0.3)).trimStart()}` : s);

/** Short names for the two files of a comparison, so nobody has to remember which one was first. Null for other reports. */
export function sideNames(report, files) {
  if (!isCompare(report) || files.length !== 2) return null;
  const full = files.map((f) => f.name), bare = full.map((n) => n.replace(/\.[^.]+$/, ''));
  const use = (bare[0] === bare[1] ? full : bare).map((n) => cut(n, 28));
  return use[0] === use[1] ? null : use;
}

/** Puts those names into the engine's words: "Only in first file" becomes "Only in Sample sales". */
export function named(text, sides) {
  if (!sides || typeof text !== 'string') return text;
  return text.replace(/^(Only in |Total, )?(first|second) file$/i, (_, before = '', which) => before + sides[which.toLowerCase() === 'first' ? 0 : 1]);
}

/** Plainer names for the checks of a comparison. */
export function checkName(report, name) {
  if (!isCompare(report)) return name;
  // The engine counts each value once, so with repeated values this is not the number of rows.
  if (/^Different .* values$/.test(name)) return name.replace(/^Different/, 'Number of different');
  const m = name.match(/^Total: (.*) and (.*)$/);
  return m && m[1] === m[2] ? `Total ${m[1]}` : name;
}
