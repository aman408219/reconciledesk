// Finds the rows about the same product, item, statement or day in the other tables of a report. Only by its code, never by its name.
import { blank } from './cells';
import { detailTables } from './findings';

// [the column with the code, the columns that hold the same code in other tables]
const CODES = [
  ['SKU', ['SKU']], ['Item number', ['Item number']], ['Statement', ['Statement', 'Reference']], ['Payout', ['Payout', 'Reference']], ['Reference', ['Reference', 'Statement', 'Payout']],
];
// Used only for rows that have none of the codes above.
const WIDE = [['Movement', ['Movement']], ['Date', ['Date']], ['Month', ['Month']]];

// The engine compares stock without the ending of a SKU, such as -1 or -1A, so its stock tables hold the short code.
const short = (sku) => sku.replace(/-\d{1,2}[A-Z]?$/, '');
const at = (table, name) => table.cols.findIndex((c) => c.name === name);
const usable = (v) => v !== undefined && !blank(v) && !v.startsWith('(');

/** The code in the column with this name, or '' when the row has none. */
export const codeOf = (table, row, name) => { const v = row[at(table, name)]; return usable(v) ? v : ''; };

/** [{ table, title, rows, find }]: find is the text to search for to get the same rows. */
export function related(report, table, row) {
  const out = [], has = ([name]) => codeOf(table, row, name), codes = CODES.filter(has);
  for (const [name, places] of codes.length ? codes : WIDE.filter(has)) {
    const code = codeOf(table, row, name);
    detailTables(report).forEach((t, i) => {
      if (t === table || out.some((x) => x.table === i)) return;
      const cols = places.map((p) => at(t, p)).filter((c) => c >= 0), holds = (same) => t.rows.filter((r) => cols.some((c) => usable(r[c]) && same(r[c])));
      let rows = holds((v) => v === code), find = code;
      if (!rows.length && name === 'SKU') { rows = holds((v) => short(v) === short(code)); find = short(code); }
      if (rows.length) out.push({ table: i, title: t.title, rows, find });
    });
  }
  return out;
}
