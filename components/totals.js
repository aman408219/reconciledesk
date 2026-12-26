// The last line of a table: the sum of the rows that are shown. Only for columns where a sum means something.
import { blank } from './cells';
import { toNum } from './findings';

// Balances that follow each other, such as the stock of one day and the next, do not add up to anything.
const NEVER = /^(Noon account roll-forward|Stock by date|Stock differences by date and SKU|Number columns|Top \d+ records by .*)$/;
const ONLY = { 'Bank payouts vs statements': ['Paid'] };
const NOT = /%|^Unit cost$|^Share/;
// The report added these up before rounding. The rounded rows can be a cent away, and then the table would not agree with the first page.
const EXACT = { Units: 'units', Sales: 'sales', 'Net from Noon': 'net', 'Product cost': 'cost', 'Gross profit': 'profit' };

/** One text for each column, empty where there is no sum. Null when the table has no sums at all. */
export function totalsOf(table, rows, flow) {
  if (rows.length < 2 || NEVER.test(table.title)) return null;
  const whole = rows.length === table.rows.length && /^Profit by /.test(table.title) ? flow : null;
  const sums = table.cols.map((c, i) => {
    if (c.kind !== 'num' || NOT.test(c.name) || (ONLY[table.title] && !ONLY[table.title].includes(c.name))) return '';
    const filled = rows.filter((r) => !blank(r[i])), digits = filled.some((r) => r[i].includes('.')) ? 2 : 0;
    if (!filled.length) return '';
    const sum = whole?.[EXACT[c.name]] ?? filled.reduce((n, r) => n + toNum(r[i]), 0);
    return (Math.round(sum * 100) / 100 || 0).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  });
  return sums.some(Boolean) ? sums : null;
}
