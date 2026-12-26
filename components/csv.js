// Excel reads a text that starts like this as a formula and would run it. The files of a report are not to be trusted with that.
const FORMULA = /^[=+\-@\t\r]/;

function cell(v, kind) {
  if (kind === 'num') return String(v).replaceAll(',', ''); // 1,200.50 as a number
  const s = FORMULA.test(v) && v !== '-' ? `'${v}` : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

export const toCsv = (columns, rows) => [columns.map((c) => cell(c.name)), ...rows.map((r) => r.map((v, i) => cell(v, columns[i].kind)))].map((r) => r.join(',')).join('\r\n');

/** Saves the rows as a file that Excel opens. The first character tells Excel that the text is UTF-8. */
export function saveCsv(name, columns, rows) {
  const url = URL.createObjectURL(new Blob([`\ufeff${toCsv(columns, rows)}`], { type: 'text/csv;charset=utf-8' }));
  Object.assign(document.createElement('a'), { href: url, download: `${name.replace(/[\\/:*?"<>|]+/g, ' ').trim()}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
