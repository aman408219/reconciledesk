// Reads the files of one job folder and works out the report content (no PDF or Excel yet).
import fs from 'node:fs/promises';
import path from 'node:path';
import { learn } from './ai.mjs';
import { problemWith } from './fields.mjs';
import { readKnown, readRows, recognise, toTable } from './ingest.mjs';
import { moveKey, moveKind } from './noon.mjs';
import { build } from './reports.mjs';
import { UserError, str } from './util.mjs';

const KIND = {
  transactions: 'Noon transactions', statement: 'Noon weekly statement', inventory: 'Noon inventory', ledger: 'Noon stock movements',
  inbound: 'Noon received stock', purchase: 'Purchase report', account: 'Noon account in the books', books: 'Books stock', delivery: 'Books deliveries',
};

export async function makeReports(dir) {
  const job = JSON.parse(await fs.readFile(path.join(dir, 'job.json'), 'utf8'));
  const items = [], documents = [];
  let documentBytes = 0;
  for (const f of job.files) {
    const name = f.name;
    if (path.extname(f.stored).toLowerCase() === '.pdf') {
      const data = await fs.readFile(path.join(dir, 'in', f.stored));
      documentBytes += data.length;
      if (documentBytes > 20 * 1024 * 1024) throw new UserError('PDF reference files are too large for AI review. Keep their combined size under 20 MB.');
      documents.push({ name, data: data.toString('base64') });
      items.push({ name, parts: [], tabs: [], unread: [], sheets: [], warn: [], reference: true });
      continue;
    }
    let sheets, warn;
    try {
      [sheets, warn] = await readRows(path.join(dir, 'in', f.stored));
    } catch (e) {
      console.error(e);
      throw new UserError(`${name} could not be read. It may be damaged, password protected, or not a real Excel/CSV file.`);
    }
    sheets = sheets.filter((s) => s[1].length);
    const parts = [], unread = [];
    const [whole, all] = sheets.length ? recognise(sheets, name) : [null, null];
    if (whole === 'delivery') {
      parts.push([whole, all]); // one delivery on each sheet
      if (all.has('unit_cost')) parts.push(['purchase', all]);
    }
    else sheets.forEach((s, i) => { const [k, t] = i ? recognise([s], name) : [whole, all]; if (k) parts.push([k, t, s[0]]); else unread.push(s[0]); });
    warn = [...warn, ...new Set(parts.flatMap(([, t]) => t.attrs.unread ?? []))];
    let tabs = [];
    for (const [sheet, rows] of sheets) {
      const [t, totals] = toTable(rows);
      if (t) tabs.push([sheets.length > 1 ? `${name} - ${sheet}` : name, t, totals]);
    }
    const offset = parts.find(([k, t]) => (k === 'books' || k === 'delivery') && t.n);
    if (offset && parts.length === 1) tabs = [[name, offset[1], 0]]; // these layouts have offset headers, so use the cleaned table
    items.push({ name, parts, tabs, unread, sheets, warn });
  }
  const { learned, matched } = await withAi(job, items, documents);
  const reports = build(items.filter((i) => !i.reference), job.mode, job.options, job.tolerance, new Map(Object.entries(learned?.moves ?? {})));
  for (const m of matched) reports[0].notes.push(`AI read ${m.name} as "${m.kind}": ${m.columns.map(([f, c]) => `${f} = ${c}`).join(', ')}. Check that this is right.`);
  for (const r of reports) {
    r.created = job.createdLabel;
    r.checks ??= [];
    for (const c of r.charts) c.data = c.data.map(([k, v]) => [k, Number.isNaN(v) ? 0 : v]);
  }
  const files = items.map((i) => ({ name: i.name, kind: i.reference ? 'AI reference PDF' : [...new Set(i.parts.map(([k]) => KIND[k]))].join(', ') || 'Table', rows: i.reference ? 1 : i.parts.length ? [...new Set(i.parts.map(([, t]) => t))].reduce((s, t) => s + t.n, 0) : i.tabs.reduce((s, t) => s + t[1].n, 0) }));
  return { reports, files, learned, matched, documents };
}

/** Asks the AI about sheets and stock movements the app does not know, and adds the answers that fit the files. The answer is kept in the job, so an update does not ask again. */
async function withAi(job, items, documents) {
  const noon = job.mode === 'noon' || (job.mode === 'auto' && items.some((i) => i.parts.length));
  if (!noon || (!job.ai && !job.learned)) return { learned: null, matched: [] };
  let learned = job.learned?.error ? null : job.learned;
  if (!learned) {
    const sheets = items.flatMap((i) => i.sheets.filter(([s]) => i.unread.includes(s)).map(([sheet, rows]) => ({ file: i.name, sheet, rows }))).slice(0, 8);
    const moves = [...new Set(items.flatMap((i) => i.parts).filter(([k]) => k === 'ledger').flatMap(([, t]) => t.recs().filter((r) => moveKind(r) === 'other').map(moveKey)))].slice(0, 60);
    learned = sheets.length || moves.length ? await learn(sheets, moves, documents) : { sheets: [], moves: {} };
  }
  const matched = [];
  for (const s of learned.sheets) {
    const item = items.find((i) => i.name === s.file && i.unread.includes(s.sheet)), rows = item?.sheets.find(([n]) => n === s.sheet)?.[1];
    if (!rows?.[s.row] || problemWith(rows, s)) continue;
    const [kind, t] = readKnown(rows, s);
    item.parts.push([kind, t, s.sheet]);
    item.warn.push(...(t.attrs.unread ?? []));
    item.unread = item.unread.filter((n) => n !== s.sheet);
    matched.push({ name: item.sheets.length > 1 ? `${s.file} - ${s.sheet}` : s.file, kind: KIND[kind], columns: Object.entries(s.at).map(([f, c]) => [f.replaceAll('_', ' '), str(rows[s.row][c]).trim()]) });
  }
  return { learned, matched };
}
