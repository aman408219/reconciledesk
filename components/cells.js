// How the values of a report table are read, sized and written.
// Shared by the full tables, the short ones on the first page, and the panel that shows one row.
import { Check } from 'lucide-react';
import { isOk, named, statusCol, toNum } from './findings';

const SPELLED = { 'Unexpl.': 'Unexplained', 'Diff.': 'Difference' };
const DAY = /^(\d\d-[A-Z][a-z]{2}-\d{4}|\d{4}-\d\d-\d\d)/;

export const int = (x) => x.toLocaleString('en-US');
export const money = (v) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const some = (n, word) => `${int(n)} ${word}${n === 1 ? '' : 's'}`;
export const blank = (v) => v === '' || v === '-';

/** What each column holds. desc: a name next to its code. gap: a difference. loss: a minus is bad news, not only a charge. */
export function describe(table, sides) {
  return table.cols.map((c, i) => {
    const name = SPELLED[c.name] ?? named(c.name, sides), isDay = c.kind === 'text' && DAY.test(table.rows.find((r) => !blank(r[i]))?.[i]);
    return {
      name, kind: c.kind,
      sort: isDay ? 'date' : c.kind === 'num' ? 'num' : 'text',
      gap: c.kind === 'num' && /^(Difference|Unexplained)$/.test(name),
      loss: /^(Gross profit|GP %)$/.test(name),
      desc: i > 0 && c.kind === 'text' && (c.w >= 3 || /^(Product|Meaning)$/.test(name)),
    };
  });
}

// About how many pixels a text needs. Every digit has the same width in a table, capitals are wider than small letters, and points and spaces much narrower.
const WIDTH = Array.from({ length: 128 }, (_, i) => { const ch = String.fromCharCode(i); return /\d/.test(ch) ? 8.8 : /[MWmw@]/.test(ch) ? 13.4 : /[A-Z%+=&]/.test(ch) ? 10 : /[\s.,:;'"!|()/ijl]/.test(ch) ? 4.4 : /[-rt]/.test(ch) ? 6.4 : 8.2; });
const wide = (s) => { let n = 0; for (let i = 0; i < s.length; i++) n += WIDTH[s.charCodeAt(i)] ?? 9; return n; };
// A heading can take two lines, so this is the shorter way to break it.
const twoLines = (name) => { const w = name.split(' '); return Math.min(...w.map((_, k) => Math.max(wide(w.slice(0, k + 1).join(' ')), wide(w.slice(k + 1).join(' '))))); };

/**
 * The width of each column in pixels, from the longest value in all rows and in the totals. So the columns stay where they are when the reader turns the page or searches.
 * free: the column that takes the room that is left, or -1 when none should, because figures are easier to read close to their names.
 * pins: how far from the right edge a column stays when the table scrolls sideways. That is the answer of a row: its status, or its profit.
 */
export function layout(table, columns, sides, totals) {
  const px = columns.map((c, i) => {
    if (c.desc) return 200;
    const head = twoLines(c.name) * 0.94 + 18, edge = 23 + (i === 0 || i === columns.length - 1 ? 9 : 0);
    if (c.kind === 'status') return Math.max(head, ...[...new Set(table.rows.map((r) => r[i]))].map((v) => wide(named(v, sides)) * 0.94 + (isOk(v) ? 36 : 18))) + edge; // the label has its own edges, and a tick when all is well
    const long = table.rows.reduce((n, r) => Math.max(n, wide(r[i])), totals ? wide(i ? totals[i] : 'Total') : 0);
    return Math.min(300, Math.max(long, head) + edge);
  }).map(Math.ceil);
  const desc = columns.findIndex((c) => c.desc), last = columns.length - 1;
  const pins = columns.map(() => undefined);
  if (desc >= 0 || columns[last].kind === 'status') for (let i = last, right = 0; i > 1 && (columns[i].kind === 'status' || columns[i].loss); right += px[i], i -= 1) pins[i] = right;
  return { px, pins, free: desc >= 0 ? desc : columns[last].kind === 'num' ? -1 : last, all: px.reduce((n, w) => n + w, 0) };
}

export const kinds = (c, pin) => [c.kind === 'num' && 'num', c.kind === 'status' && 'state', c.desc && 'desc', pin !== undefined && 'pin'].filter(Boolean).join(' ') || undefined;

export const Status = ({ v, sides }) => <span className={isOk(v) ? 'tag ok' : 'tag warn'}>{isOk(v) && <Check size={13} strokeWidth={3} aria-hidden="true" />}<bdi>{named(v, sides)}</bdi></span>;

/** One value, written the same way everywhere. */
export function Value({ v, c, sides }) {
  if (blank(v)) return <span className="none">–</span>;
  if (c.kind === 'status') return <Status v={v} sides={sides} />;
  const look = [c.gap && (toNum(v) ? 'gap' : 'quiet'), c.loss && v.startsWith('-') && 'loss'].filter(Boolean).join(' ');
  return <span className={look || undefined} dir="auto">{v}</span>;
}

// The figures that matter most, for places with room for only a few.
const SHORT = {
  'Profit by item': ['Units', 'Sales', 'Product cost', 'Gross profit'],
  'Sales without a product cost': ['Units', 'Sales'],
  'Bank payouts vs statements': ['Paid', 'Statement', 'Statement total'],
  'Statement charges by item': ['Charge', 'Statement file', 'Transaction report', 'Difference'],
  'Receivable entries: books vs Noon': ['Reference', 'Books', 'Noon', 'Difference'],
  'Lost and found by SKU': ['Still missing', 'Value at cost', 'Compensation'],
  'Stock used vs units sold by SKU': ['Used', 'Sold', 'Diff.'],
  'Stock differences by date and SKU': ['SKU', 'Expected', 'Closing', 'Diff.'],
  'Stock by date': ['Expected', 'Closing', 'Difference', 'SKUs that differ'],
};

/** Which columns to show in a short table: the first one, the product, the main figures and the status. */
export function shortColumns(table, columns) {
  const main = SHORT[table.title], s = statusCol(table);
  return table.cols.map((c, i) => i).filter((i) => i === 0 || i === s || columns[i].desc || !main || main.includes(table.cols[i].name));
}
