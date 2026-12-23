// Reads the files of one job folder and works out the report content (no PDF or Excel yet).
import fs from 'node:fs/promises';
import path from 'node:path';
import { readRows, recognise, toTable } from './ingest.mjs';
import { build } from './reports.mjs';
import { UserError } from './util.mjs';

const KIND = {
  transactions: 'Noon transactions', statement: 'Noon weekly statement', inventory: 'Noon inventory', ledger: 'Noon stock movements',
  inbound: 'Noon received stock', books: 'Books stock', delivery: 'Books deliveries',
};

export async function makeReports(dir) {
  const job = JSON.parse(await fs.readFile(path.join(dir, 'job.json'), 'utf8'));
  const items = [];
  for (const f of job.files) {
    const name = f.name;
    let sheets, warn;
    try {
      [sheets, warn] = await readRows(path.join(dir, 'in', f.stored));
    } catch (e) {
      console.error(e);
      throw new UserError(`${name} could not be read. It may be damaged, password protected, or not a real Excel/CSV file.`);
    }
    sheets = sheets.filter((s) => s[1].length);
    const [kind, special] = sheets.length ? recognise(sheets) : [null, null];
    let tabs = [];
    for (const [sheet, rows] of sheets) {
      const [t, totals] = toTable(rows);
      if (t) tabs.push([sheets.length > 1 ? `${name} - ${sheet}` : name, t, totals]);
    }
    if ((kind === 'books' || kind === 'delivery') && special.n) tabs = [[name, special, 0]]; // these layouts have offset headers, so use the cleaned table
    items.push({ name, kind, special, tabs, warn });
  }
  const reports = build(items, job.mode, job.options, job.tolerance);
  for (const r of reports) {
    r.created = job.createdLabel;
    r.checks ??= [];
    for (const c of r.charts) c.data = c.data.map(([k, v]) => [k, Number.isNaN(v) ? 0 : v]);
  }
  const files = items.map((i) => ({ name: i.name, kind: KIND[i.kind] || 'Table', rows: i.special ? i.special.n : i.tabs.reduce((s, t) => s + t[1].n, 0) }));
  return { reports, files };
}
