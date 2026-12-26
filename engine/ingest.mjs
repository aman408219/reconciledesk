// Reads any Excel/CSV file into tables and recognises Noon / books files.
import fs from 'node:fs/promises';
import path from 'node:path';
import * as XLSX from 'xlsx';
import { findKind, KINDS } from './fields.mjs';
import { Frame } from './frame.mjs';
import { blank, parseDate, str, toNumber } from './util.mjs';

// ---------- reading files ----------
function decode(buf) {
  if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf.subarray(2));
  if (buf[0] === 0xfe && buf[1] === 0xff) return new TextDecoder('utf-16be').decode(buf.subarray(2));
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder('windows-1252').decode(buf);
  }
}

/** Splits CSV text into rows. Handles quotes, doubled quotes and line breaks inside quotes. */
export function parseCsv(text, sep) {
  const rows = [];
  let row = [], f = '', quoted = false, had = false;
  const end = () => {
    if (row.length || f !== '' || had) rows.push([...row, f]);
    else rows.push([]);
    row = []; f = ''; had = false;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') f += c;
      else if (text[i + 1] === '"') { f += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && f === '') { quoted = true; had = true; }
    else if (c === sep) { row.push(f); f = ''; had = true; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; end(); }
    else f += c;
  }
  if (row.length || f !== '' || had) end();
  return rows;
}

function readCsv(buf) {
  const text = decode(buf);
  const first = text.split(/\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/).slice(0, 20).join('\n');
  const count = (c) => first.split(c).length - 1;
  const sep = [',', ';', '\t', '|'].reduce((best, c) => (count(c) > count(best) ? c : best));
  return parseCsv(text, sep);
}

function cellValue(c, date1904) {
  if (!c) return null;
  if (c.t === 'n') {
    if (!(c.z && XLSX.SSF.is_date(c.z))) return c.v;
    const p = XLSX.SSF.parse_date_code(c.v, { date1904 });
    if (!p) return c.v;
    if (c.v >= 0 && c.v < 1) return [p.H, p.M, Math.round(p.S)].map((x) => String(x).padStart(2, '0')).join(':');
    return new Date(Date.UTC(p.y, p.m - 1, p.d, p.H, p.M, Math.round(p.S)));
  }
  if (c.t === 'd') return c.v;
  if (c.t === 's' || c.t === 'b') return c.v;
  if (c.t === 'e') return c.w ?? '#ERROR';
  return null;
}

function readExcel(buf) {
  const wb = XLSX.read(buf, { type: 'buffer', cellNF: true, cellFormula: true, dense: true });
  const date1904 = !!wb.Workbook?.WBProps?.date1904;
  const sheets = [];
  let lost = 0;
  wb.SheetNames.forEach((name, i) => {
    if (wb.Workbook?.Sheets?.[i]?.Hidden) return;
    const ws = wb.Sheets[name];
    const data = ws['!data'] || [];
    const rows = [];
    // Rows and columns count from A1, as the sheet shows them, because some layouts depend on the column position.
    const last = ws['!ref'] ? XLSX.utils.decode_range(ws['!ref']).e : { r: -1, c: -1 };
    for (let r = 0; r <= last.r; r++) {
      const src = data[r] || [], out = new Array(last.c + 1);
      for (let c = 0; c <= last.c; c++) {
        const cell = src[c];
        out[c] = cellValue(cell, date1904);
        if (cell && cell.f != null && cell.t !== 'e' && (cell.v === undefined || cell.v === null)) lost++;
      }
      rows.push(out);
    }
    sheets.push([name, rows]);
  });
  const warn = lost
    ? [`${lost} formula cells have no saved value and were read as blank. Open the file in Excel, save it, and upload it again.`]
    : [];
  return [sheets, warn];
}

/** Returns [[sheet name, rows]], warnings. */
export async function readRows(file) {
  const ext = path.extname(file).toLowerCase();
  const buf = await fs.readFile(file);
  if (['.csv', '.tsv', '.txt'].includes(ext)) return [[['', readCsv(buf)]], []];
  // SheetJS reads any text as a sheet, so check that a new Excel file really is one (a zip file).
  if (ext !== '.xls' && !(buf[0] === 0x50 && buf[1] === 0x4b)) throw new Error('Not an Excel file');
  return readExcel(buf);
}

// ---------- finding the table ----------
const DATE = /^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}([ T].*)?$|^\d{1,2}[- ][A-Za-z]{3,9}[- ,]+\d{2,4}$/;
const IDNAME = /\b(id|no|nr|number|code|barcode|sku|phone|mobile|invoice|ref|reference|awb|pin|zip|year)\b/i;
const TOTAL = /^(grand\s*|sub\s*-?)?totals?\b\s*:?$/i;
const isDate = (v) => v instanceof Date;
const isText = (v) => typeof v === 'string' && !blank(v) && toNumber(v) === null;

export function cleanKey(v) {
  if (blank(v)) return null;
  return str(v).trim();
}

/** Finds the header row, drops blanks and total lines, and sets each column's type. Returns [Frame | null, total lines dropped]. */
export function toTable(allRows) {
  const rows = allRows.filter((r) => r.some((v) => !blank(v)));
  if (rows.length < 2) return [null, 0];
  const counts = rows.slice(0, 30).map((r) => r.filter(isText).length);
  const most = Math.max(...counts);
  if (most < 1) return [null, 0];
  const h = counts.findIndex((c) => c >= 0.8 * most);
  const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
  const pad = (r) => (r.length < width ? [...r, ...new Array(width - r.length).fill(null)] : r);
  const head = pad(rows[h]);
  const keep = [];
  let totals = 0;
  for (let i = h + 1; i < rows.length; i++) {
    const r = pad(rows[i]);
    if (TOTAL.test(str(r.find((v) => !blank(v))).trim())) totals++;
    else keep.push(r);
  }
  // a last line with no text whose numbers equal the sums above it is a total without a label
  if (keep.length > 2 && !keep[keep.length - 1].some(isText)) {
    const last = keep[keep.length - 1].map((v, i) => [i, toNumber(v)]).filter(([, n]) => n);
    const above = keep.slice(0, -1);
    if (last.length && last.every(([i, n]) => Math.abs(above.reduce((s, r) => s + (toNumber(r[i]) || 0), 0) - n) < 0.05)) {
      keep.pop();
      totals++;
    }
  }
  const names = [], seen = new Map();
  head.forEach((v, i) => {
    const n = blank(v) ? `Column ${i + 1}` : str(v).replace(/\s+/g, ' ').trim();
    seen.set(n, (seen.get(n) || 0) + 1);
    names.push(seen.get(n) === 1 ? n : `${n} (${seen.get(n)})`);
  });

  const cols = new Map(), kinds = new Map(), order = [];
  names.forEach((c, j) => {
    const vals = keep.map((r) => (blank(r[j]) ? null : r[j]));
    const present = vals.filter((v) => v !== null);
    if (!present.length) return;
    order.push(c);
    const L = present.length;
    if (present.every(isDate) || present.filter((v) => isDate(v) || DATE.test(str(v).trim())).length >= 0.9 * L) {
      const iso = present.every((v) => isDate(v) || /^\d{4}/.test(str(v)));
      const dates = vals.map((v) => (v === null ? null : parseDate(isDate(v) ? v : str(v), !iso)));
      if (dates.filter((d) => d !== null).length >= 0.9 * L) {
        cols.set(c, dates);
        kinds.set(c, 'date');
        return;
      }
    }
    const nums = present.map(toNumber);
    if (nums.filter((n) => n !== null).length >= 0.9 * L) {
      if (IDNAME.test(c) || nums.every((n) => n !== null && Number.isInteger(n) && Math.abs(n) > 1e9)) kinds.set(c, 'id');
      else {
        cols.set(c, vals.map(toNumber));
        kinds.set(c, 'num');
        return;
      }
    }
    if (!kinds.has(c)) kinds.set(c, 'text');
    cols.set(c, vals.map(cleanKey));
  });
  if (!keep.length) return [null, totals];
  return [new Frame(order, cols, keep.length, kinds), totals];
}

// ---------- Noon + books recognition ----------
const CHARGE = /fee|credit|subsid|charge|commission|logistic|shipping|ful+fil|penalt|compensat|reimburs/i;

const unread = (bad, column, what) => `${bad.length} ${bad.length === 1 ? 'cell' : 'cells'} in the column "${column}" ${bad.length === 1 ? 'is' : 'are'} not a number ("${str(bad[0]).trim().slice(0, 30)}") and ${bad.length === 1 ? 'was' : 'were'} ${what}. Correct the file and upload it again.`;

/** Makes the table of a sheet whose header is known. Known columns get their usual name; the others keep theirs. */
export function readKnown(rows, { kind, row, at }) {
  const head = rows[row].map((v) => (v != null ? str(v).trim() : ''));
  for (const [field, i] of Object.entries(at)) {
    head.forEach((h, j) => { if (h === field && j !== i) head[j] = `${h} (${j + 1})`; });
    head[i] = field;
  }
  const body = rows.slice(row + 1).filter((r) => r.some((v) => !blank(v)))
    .map((r) => { const x = r.slice(0, head.length); while (x.length < head.length) x.push(''); return x; });
  const f = Frame.fromRows(head, body);
  const spec = KINDS[kind], nums = new Set(spec.num);
  if (kind === 'transactions') {
    // Every other column of numbers here is a charge or a part of the total.
    head.forEach((c, j) => {
      const vals = f.col(c).filter((v) => !blank(v));
      const good = vals.filter((v) => toNumber(v) !== null).length;
      // One wrong cell must not take a whole charge out of the fees, so it is reported below instead.
      if (!(c in at) && (good === vals.length ? CHARGE.test(c) || j > at['Net Proceeds'] : CHARGE.test(c) && good >= 0.8 * vals.length)) nums.add(c);
    });
  }
  for (const c of nums) {
    const vals = f.has(c) ? f.col(c) : new Array(f.n).fill(null);
    if (!f.has(c)) { if (kind !== 'inbound' && kind !== 'transactions') continue; f.names.push(c); }
    const bad = vals.filter((v) => !blank(v) && toNumber(v) === null);
    if (bad.length) (f.attrs.unread ??= []).push(unread(bad, c, kind === 'purchase' ? 'left out' : 'read as 0'));
    f.cols.set(c, vals.map((v) => toNumber(v) ?? (kind === 'purchase' ? null : 0)));
  }
  if (kind === 'transactions') {
    const refs = new Set(f.col('Reference Nr').filter((v) => !blank(v)));
    const multi = refs.size > 1 || f.col('Transaction Type').some((v) => v === 'payment');
    f.attrs.charges = head.filter((c) => nums.has(c) && !(c in at) && CHARGE.test(c));
    return [multi ? 'transactions' : 'statement', f];
  }
  return [kind, f];
}

/** Returns [kind, Frame] or [null, null]. */
export function recognise(sheets, name = '') {
  const rows = sheets[0][1];
  if (!rows.length) return [null, null];
  const known = findKind(rows, `${name} ${sheets[0][0]}`);
  if (known) return readKnown(rows, known);

  const top = rows.slice(0, 14).flatMap((r) => r.filter((v) => !blank(v)).map(str)).join(' ');
  if (top.includes('Stock Group Summary')) {
    const out = [];
    let total = null, on = false;
    for (const row of rows) {
      const r = [...row, null, null, null, null, null];
      if (!on) on = str(r[2]).trim() === 'Quantity';
      else if (str(r[0]).trim() === 'Grand Total') total = toNumber(r[2]);
      else if (!blank(r[0])) out.push([str(r[0]).trim().replace(/^"+|"+$/g, ''), str(r[1] || '').trim(), r[2], r[4]]);
    }
    const d = Frame.fromRows(['item', 'sku', 'qty', 'value'], out.map(([item, sku, qty, value]) => [item, sku, toNumber(qty) || 0, toNumber(value) || 0]));
    d.attrs.total = total;
    for (const [i, c] of [[2, 'Quantity'], [3, 'Value']]) {
      const bad = out.map((r) => r[i]).filter((v) => !blank(v) && toNumber(v) === null);
      if (bad.length) (d.attrs.unread ??= []).push(unread(bad, c, 'read as 0'));
    }
    d.kinds = new Map([['item', 'text'], ['sku', 'id'], ['qty', 'num'], ['value', 'num']]);
    return ['books', d];
  }
  if (top.includes('Consignment Delivery Order')) {
    const out = [];
    for (const [, rs] of sheets) {
      const docRow = rs.find((r) => str(r[0]).trim() === 'No.:');
      const doc = docRow ? str(docRow[1]) : '';
      const date = docRow ? parseDate(docRow[5], false) : null;
      for (const r of rs) {
        const nums = r.slice(3).map(toNumber).filter((n) => n !== null);
        if (r.length > 5 && !blank(r[0]) && !blank(r[2]) && nums.length >= 3 && Math.abs(nums[0] * nums[1] - nums[2]) < 1)
          out.push([doc, date, str(r[0]).trim(), str(r[2]).trim(), nums[0], nums[1], nums[2]]);
      }
    }
    const d = Frame.fromRows(['doc', 'date', 'item', 'sku', 'qty', 'unit_cost', 'amount'], out);
    d.kinds = new Map([['doc', 'text'], ['date', 'date'], ['item', 'text'], ['sku', 'id'], ['qty', 'num'], ['unit_cost', 'num'], ['amount', 'num']]);
    return ['delivery', d];
  }
  return [null, null];
}
