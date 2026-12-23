// Turns tables into report content: KPIs, charts, tables, notes.
import { concat, cmp, dropDuplicates, groupSize, groupSum, nunique, outerJoin, sortBy, valueCounts } from './frame.mjs';
import {
  UserError, count, dayMon, fixed, fmtDay, int, maxOf, mean, minOf, money, monYear, num, parseDate, str, sum, valid,
} from './util.mjs';

const RATE = /rate|price|%|percent|\bavg|average|\bage\b|margin|weight|_side/i;
const MONEY = ['net amount', 'total amount', 'grand total', 'net proceeds', 'net sales', 'amount', 'total', 'sales', 'revenue', 'value', 'net', 'balance', 'debit', 'credit', 'qty', 'quantity'];
const GROUP = ['category', 'family', 'department', 'region', 'type', 'status', 'brand', 'customer', 'vendor', 'supplier', 'city', 'product', 'mode', 'name'];

const col = (name, kind = 'text', w = 1) => ({ name, kind, w });
const table = (title, cols, rows, note = '') => ({ title, cols, rows, note });
const plus = (a) => a.reduce((s, v) => s + v, 0);

/** Largest n slices plus Other. Pies cannot show negatives, so those are left out. */
export function topOther(pairs, n = 5) {
  const p = sortBy(pairs.filter(([, v]) => v > 0).map(([k, v]) => [String(k), Number(v)]), (a, b) => b[1] - a[1]);
  if (p.length <= n + 1) return p;
  return [...p.slice(0, n), ['Other', plus(p.slice(n).map((x) => x[1]))]];
}

function pick(names, words) {
  for (const w of words) {
    const re = new RegExp(`(?<![a-z])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z])`, 'i');
    for (const n of names) if (re.test(n.replaceAll('_', ' '))) return n;
  }
  return null;
}

const argmax = (items, f) => items.reduce((best, c) => (best === null || f(c) > f(best) ? c : best), null);

function choices(df) {
  const vals = df.names.filter((c) => df.kind(c) === 'num' && !RATE.test(c));
  let groups = df.names.filter((c) => ['text', 'id'].includes(df.kind(c)) && nunique(df.col(c)) >= 2 && nunique(df.col(c)) <= Math.max(2, 0.6 * df.n));
  if (!groups.length) groups = df.names.filter((c) => df.kind(c) === 'text' && nunique(df.col(c)) > 1).slice(0, 1); // every row is different, so chart the largest items
  return { groups, vals };
}

const cellText = (v) => (!valid(v) ? '' : v instanceof Date ? fmtDay(v) : typeof v === 'number' ? num(v) : String(v));

function duplicates(df) {
  const seen = new Set();
  let d = 0;
  for (let i = 0; i < df.n; i++) {
    const k = JSON.stringify(df.names.map((c) => { const v = df.col(c)[i]; return v instanceof Date ? v.getTime() : v; }));
    if (seen.has(k)) d++;
    else seen.add(k);
  }
  return d;
}

const startOf = (t, f) => {
  const d = new Date(t), y = d.getUTCFullYear(), m = d.getUTCMonth(), day = d.getUTCDate();
  if (f === 'Y') return Date.UTC(y, 0, 1);
  if (f === 'M') return Date.UTC(y, m, 1);
  if (f === 'W') return Date.UTC(y, m, day - ((d.getUTCDay() + 6) % 7));
  return Date.UTC(y, m, day);
};

// ---------- one file ----------
function summary(name, df, totals, opt) {
  const { groups, vals } = choices(df);
  const abs = (c) => sum(df.col(c).map((v) => (valid(v) ? Math.abs(v) : 0)));
  const val = vals.includes(opt.value) ? opt.value : pick(vals, MONEY) || (vals.length ? argmax(vals, abs) : null);
  const few = groups.filter((g) => nunique(df.col(g)) <= 30);
  const grp = groups.includes(opt.group) ? opt.group : pick(few.filter((g) => df.kind(g) === 'text'), GROUP) || (few.length ? few[0] : groups.length ? groups[0] : null);
  const dates = df.names.filter((c) => df.kind(c) === 'date');
  const missing = df.names.reduce((n, c) => n + df.col(c).filter((v) => !valid(v)).length, 0);

  const kpis = [['Records', int(df.n)]];
  if (val) kpis.push([`Total ${val}`, num(sum(df.col(val)))], [`Average ${val}`, money(mean(df.col(val)))]);
  if (grp) kpis.push([`Unique ${grp}`, int(nunique(df.col(grp)))]);
  kpis.push(['Blank cells', int(missing)], ['Duplicate rows', int(duplicates(df))]);

  const charts = [], tables = [], notes = [];
  if (grp) {
    const keys = df.col(grp).map((v) => v ?? '(blank)');
    const s = val ? groupSum(keys, df.col(val)) : groupSize(keys);
    const sizes = new Map(groupSize(keys));
    const measure = val || 'Records';
    const neg = s.filter(([, v]) => v < 0).length;
    if (neg) notes.push(`${neg} ${grp} groups have a negative total. They are left out of the pie chart but included in the table.`);
    charts.push({ type: 'pie', title: `${measure} by ${grp}`, data: topOther(s) });
    const t = sortBy(s.map(([k, v]) => [k, v, sizes.get(k)]), (a, b) => b[1] - a[1]);
    const tot = sum(t.map((x) => x[1]));
    tables.push(table(`${measure} by ${grp}`, [col(grp, 'text', 3), col(measure, 'num'), col('Records', 'num'), col('Share', 'num')],
      t.map(([k, v, n]) => [k, num(v), int(n), tot ? `${fixed((100 * v) / tot, 1)}%` : '-'])));
  }
  if (dates.length) {
    const d = dates.includes(opt.date) ? opt.date : dates[0];
    const idx = [];
    df.col(d).forEach((v, i) => { if (valid(v)) idx.push(i); });
    if (idx.length) {
      let lo = Infinity, hi = -Infinity;
      for (const i of idx) { const t = df.col(d)[i].getTime(); if (t < lo) lo = t; if (t > hi) hi = t; }
      const span = Math.floor((hi - lo) / 86400000);
      const [f, lab, what] = span > 730 ? ['Y', (t) => String(new Date(t).getUTCFullYear()), 'year']
        : span > 62 ? ['M', (t) => monYear(new Date(t)), 'month']
          : span > 12 ? ['W', (t) => dayMon(new Date(t)), 'week starting'] : ['D', (t) => dayMon(new Date(t)), 'day'];
      const keys = idx.map((i) => startOf(df.col(d)[i].getTime(), f));
      const s = val ? groupSum(keys, idx.map((i) => df.col(val)[i])) : groupSize(keys);
      charts.push({ type: 'bar', title: `${val || 'Records'} by ${what} (${d})`, data: s.map(([k, v]) => [lab(k), Number(v)]) });
    }
  } else if (few.length > 1) {
    const g2 = few.find((g) => g !== grp);
    charts.push({ type: 'pie', title: `Records by ${g2}`, data: topOther(valueCounts(df.col(g2))) });
  }
  const numeric = df.names.filter((c) => df.kind(c) === 'num');
  if (numeric.length) {
    tables.push(table('Number columns', [col('Column', 'text', 2.4), col('Total', 'num'), col('Average', 'num'), col('Lowest', 'num'), col('Highest', 'num'), col('Blank', 'num', 0.7)],
      numeric.map((c) => [c, RATE.test(c) ? '-' : num(sum(df.col(c))), money(mean(df.col(c))), num(minOf(df.col(c))), num(maxOf(df.col(c))), int(df.n - count(df.col(c)))])));
  }
  if (val) {
    const show = sortBy(df.names.filter((c) => c !== val && ['date', 'text', 'id'].includes(df.kind(c))),
      (a, b) => (a !== grp) - (b !== grp) || (df.kind(a) !== 'date') - (df.kind(b) !== 'date')).slice(0, 4);
    const v = df.col(val);
    const order = sortBy(v.map((x, i) => i), (a, b) => (valid(v[a]) ? 0 : 1) - (valid(v[b]) ? 0 : 1) || (valid(v[a]) ? Math.abs(v[b]) - Math.abs(v[a]) : 0)).slice(0, 20);
    tables.push(table(`Top 20 records by ${val}`, [...show.map((c) => col(c, 'text', 1.5)), col(val, 'num')],
      order.map((i) => [...show.map((c) => cellText(df.col(c)[i])), valid(v[i]) ? num(v[i]) : ''])));
  }
  if (totals) notes.push(`${totals} total line(s) in the file were left out so that amounts are not counted twice.`);
  if (dates.length) notes.push('Dates such as 03/04/2026 are read as day/month/year.');
  return {
    title: 'Summary report', subtitle: name, kpis, charts, tables, notes,
    controls: { kind: 'summary', group: grp, value: val, groups, values: vals },
  };
}

// ---------- comparing any two files ----------
const normKeys = (f, c) => f.col(c).filter(valid).map((v) => str(v).trim().toUpperCase());

export function findKey(a, b) {
  let best = [0, null, null];
  const prep = (f) => f.names.filter((c) => ['text', 'id'].includes(f.kind(c))).map((c) => [c, new Set(normKeys(f, c))]);
  const B = prep(b);
  for (const [ca, sx] of prep(a)) {
    for (const [cb, sy] of B) {
      if (!sx.size || !sy.size) continue;
      let hit = 0;
      for (const v of sx) if (sy.has(v)) hit++;
      let score = (hit / Math.min(sx.size, sy.size)) * Math.min(sx.size / a.n, sy.size / b.n);
      if (score) score += ca.toLowerCase() === cb.toLowerCase() ? 0.05 : 0;
      if (score > best[0]) best = [score, ca, cb];
    }
  }
  return best;
}

function compare(na, a, nb, b, opt, tol) {
  const [, k1, k2] = findKey(a, b);
  const ka = a.has(opt.key_a) ? opt.key_a : k1, kb = b.has(opt.key_b) ? opt.key_b : k2;
  if (!ka || !kb) throw new UserError('These two files have no column with matching values (such as an order or invoice number), so they cannot be compared.');
  const va = a.names.filter((c) => a.kind(c) === 'num'), vb = b.names.filter((c) => b.kind(c) === 'num');
  if (!va.length || !vb.length) throw new UserError('Each file needs at least one number column to compare.');

  const memo = new Map();
  const grouped = (f, key, v) => {
    const id = `${f === a ? 'a' : 'b'}\0${key}\0${v}`;
    if (!memo.has(id)) memo.set(id, groupSum(f.col(key).map((s) => (valid(s) ? str(s).trim().toUpperCase() : null)), f.col(v)));
    return memo.get(id);
  };
  let xa, xb;
  if (va.includes(opt.val_a) && vb.includes(opt.val_b)) [xa, xb] = [opt.val_a, opt.val_b];
  else {
    const score = ([pa, pb]) => {
      const A = new Map(grouped(a, ka, pa));
      let n = 0, hit = 0, nz = 0;
      for (const [k, y] of grouped(b, kb, pb)) {
        if (!A.has(k)) continue;
        n++;
        if (Math.abs(A.get(k) - y) <= tol) hit++;
        if (A.get(k) !== 0) nz++;
      }
      const m = MONEY.findIndex((w) => pa.toLowerCase().includes(w));
      return (n ? hit / n : 0) * (n ? nz / n : 0) + (pa.toLowerCase() === pb.toLowerCase() ? 0.3 : 0) + (m >= 0 ? 0.2 - 0.01 * m : 0) - (RATE.test(pa) ? 0.3 : 0);
    };
    [xa, xb] = argmax(va.flatMap((i) => vb.map((j) => [i, j])), score);
  }
  const J = outerJoin(grouped(a, ka, xa), grouped(b, kb, xb));
  const rows = J.keys.map((k) => {
    const x = J.get(k, 0), y = J.get(k, 1);
    let st = 'Matched';
    if (x !== null && y !== null && Math.abs(x - y) > tol + 1e-9) st = 'Amount differs';
    if (y === null) st = 'Only in first file';
    if (x === null) st = 'Only in second file';
    return { k, a: x, b: y, d: (x ?? 0) - (y ?? 0), st };
  });
  const c = valueCounts(rows.map((r) => r.st));
  const n = (s) => c.find(([k]) => k === s)?.[1] || 0;
  const ta = sum(a.col(xa)), tb = sum(b.col(xb));
  const kpis = [['Matched', int(n('Matched'))], ['Amount differs', int(n('Amount differs'))], ['Only in one file', int(n('Only in first file') + n('Only in second file'))],
    ['Total, first file', money(ta)], ['Total, second file', money(tb)], ['Difference', money(ta - tb)]];
  const cols = [col(ka, 'text', 2.2), col('First file', 'num'), col('Second file', 'num'), col('Difference', 'num'), col('Status', 'status', 1.4)];
  const row = (r) => [r.k, r.a === null ? '' : money(r.a), r.b === null ? '' : money(r.b), money(r.d), r.st];
  const bad = sortBy(rows.filter((r) => r.st !== 'Matched'), (p, q) => Math.abs(q.d) - Math.abs(p.d));
  const notes = [`First file: ${na}. Second file: ${nb}.`, `Matched on "${ka}" and "${kb}", comparing "${xa}" with "${xb}".`,
    `Differences up to ${money(tol)} count as matched. Repeated keys are added together before comparing.`];
  for (const [d, key, name] of [[a, ka, na], [b, kb, nb]]) {
    const z = d.col(key).filter((v) => !valid(v)).length;
    if (z) notes.push(`${z} rows in ${name} have no "${key}" and could not be matched, but they are in the file total.`);
  }
  const na_ = rows.filter((r) => r.a !== null).length, nb_ = rows.filter((r) => r.b !== null).length;
  const sides = [
    { name: `Total: ${xa} and ${xb}`, la: 'First file', a: money(ta), lb: 'Second file', b: money(tb), diff: money(ta - tb), ok: Math.abs(ta - tb) <= tol },
    { name: `Different ${ka} values`, la: 'First file', a: num(na_), lb: 'Second file', b: num(nb_), diff: num(na_ - nb_), ok: na_ === nb_ },
  ];
  return {
    title: 'Reconciliation report', checks: sides, subtitle: `${na}  vs  ${nb}`, kpis,
    charts: [{ type: 'pie', title: 'Records by status', data: c.map(([s, k]) => [s, k]) }, { type: 'bar', title: 'Total by file', data: [['First file', ta], ['Second file', tb]] }],
    tables: [table('Records that need attention', cols, bad.map(row)), table('Matched records', cols, rows.filter((r) => r.st === 'Matched').map(row))], notes,
    controls: {
      kind: 'compare', key_a: ka, key_b: kb, val_a: xa, val_b: xb,
      cols_a: a.names.filter((c) => ['text', 'id'].includes(a.kind(c))), cols_b: b.names.filter((c) => ['text', 'id'].includes(b.kind(c))), vals_a: va, vals_b: vb,
    },
  };
}

// ---------- Noon + books ----------
const nice = (s) => (str(s).slice(0, 1).toUpperCase() + str(s).slice(1)).replaceAll('_', ' ');
const base = (s) => (valid(s) ? str(s).trim() : '').replace(/-\d+[A-Z]?$/, '') || '(no SKU)';
const time = (v) => (valid(v) && v !== '' ? (parseDate(v, false)?.getTime() ?? NaN) : NaN);

/** files: { kind: [tables] } */
function noon(files, tol) {
  const checks = [], sides = [], charts = [], tables = [], notes = [], kpis = [];
  const check = (name, la, a, lb, b, f = num, t = 0) => {
    const ok = Math.abs(a - b) <= t + 1e-9;
    sides.push({ name, la, a: f(a), lb, b: f(b), diff: f(a - b), ok });
    checks.push([name, `${la}: ${f(a)}`, `${lb}: ${f(b)}`, f(a - b), ok ? 'Matched' : 'Difference']);
  };
  const get = (k) => (files[k]?.length ? concat(files[k]) : null);
  const [stm, txn, led, inb, books, dlv] = ['statement', 'transactions', 'ledger', 'inbound', 'books', 'delivery'].map(get);
  const inv = get('inventory');
  const names = new Map();
  for (const [d, c] of [[books, 'item'], [dlv, 'item'], [inv, 'title'], [led, 'title']]) {
    if (!d || !d.has(c) || !d.has('sku')) continue;
    d.col('sku').forEach((s, i) => {
      const t = d.col(c)[i];
      if (valid(s) && String(s).trim() && valid(t) && String(t).trim()) names.set(base(s), t);
    });
  }
  const name = (k) => (names.has(k) ? str(names.get(k)) : '');
  const src = txn ?? stm;
  const S = src ? src.recs() : [];
  let ref = [];
  if (src) {
    const fee = src.names.filter((c) => /Fee|Credits|Subsidies/.test(c));
    const sales = S.filter((r) => r['Transaction Type'] !== 'payment'), paid = S.filter((r) => r['Transaction Type'] === 'payment');
    const cur = S.length ? (S[0].Currency ?? '') : '';
    const colSum = (rows, c) => sum(rows.map((r) => r[c]));
    const netP = colSum(sales, 'Net Proceeds');
    kpis.push([`Net proceeds (${cur})`, money(netP)], [`Noon fees (${cur})`, money(sum(fee.map((c) => colSum(sales, c))))], [`Paid to bank (${cur})`, money(-colSum(paid, 'Total'))]);
    const f = new Map(fee.map((c) => [c.replace(' including VAT', '').replace('Fullfilment', 'Fulfilment'), -colSum(sales, c)]));
    charts.push({ type: 'pie', title: `Net proceeds by product family (${cur})`, data: topOther(groupSum(sales.map((r) => r.Family), sales.map((r) => r['Net Proceeds'])).map(([a, b]) => [nice(a), b])) });
    ref = groupSum(sales.map((r) => r['Reference Nr']), sales.map((r) => r.Total));
    charts.push({ type: 'bar', title: `Statement total by week (${cur})`, data: ref.map(([r, v]) => [`${String(r).slice(-4, -2)}-${String(r).slice(-2)}`, v]) });
    tables.push(table('Fees charged by Noon', [col('Fee', 'text', 3), col(`Amount (${cur})`, 'num'), col('Share of net proceeds', 'num')],
      [...f].filter(([, v]) => Math.abs(v) > 0.004).map(([a, v]) => [a, money(v), netP ? `${fixed((100 * v) / netP, 2)}%` : '-'])));
    const refTotals = new Map(ref);
    if (txn && stm) {
      const s2 = groupSum(stm.col('Reference Nr'), stm.col('Total'));
      const m2 = new Map(s2);
      check('Weekly statements vs transaction report', 'Statements', sum(s2.map((x) => x[1])), 'Transactions', sum(ref.map((x) => x[1])), money, tol);
      const all = [...new Set([...refTotals.keys(), ...m2.keys()])].sort(cmp);
      tables.push(table('Statement reconciliation', [col('Statement', 'text', 2), col('Statement file', 'num'), col('Transaction report', 'num'), col('Difference', 'num'), col('Status', 'status')],
        all.map((r) => {
          const x = m2.get(r) ?? 0, y = refTotals.get(r) ?? 0;
          return [r, money(x), money(y), money(x - y), Math.abs(x - y) <= tol ? 'Matched' : 'Difference'];
        })));
    }
    if (paid.length) {
      const when = new Map(ref.map(([r]) => [r, time(sales.find((x) => x['Reference Nr'] === r)['Transaction Date'])]));
      const open = new Map(ref), rows = [];
      for (const p of sortBy(paid, (a, b) => (time(a['Transaction Date']) || 0) - (time(b['Transaction Date']) || 0))) {
        const amt = -p.Total, day = time(p['Transaction Date']);
        let m = null;
        for (const [r, v] of open) if (Math.abs(v - amt) <= tol && when.get(r) <= day) { m = r; break; }
        rows.push([p['Reference Nr'], money(amt), m ?? '-', m !== null ? money(open.get(m)) : '', m !== null ? money(amt - open.get(m)) : '', m !== null ? 'Matched' : 'No match']);
        if (m !== null) open.delete(m);
      }
      for (const r of [...open.keys()].sort(cmp)) rows.push(['-', '', r, money(open.get(r)), '', 'Not matched to payout']);
      tables.push(table('Bank payouts vs statements', [col('Payout', 'text', 1.8), col('Paid', 'num'), col('Statement', 'text', 1.9), col('Statement total', 'num'), col('Difference', 'num'), col('Status', 'status', 1.5)], rows,
        'A payout with no match may include a balance from an earlier month or cover more than one statement.'));
    }
  }
  const days = inv ? [...new Set(inv.col('close_date').map(time).filter(Number.isFinite))].sort((a, b) => a - b) : [];
  if (inv && days.length) {
    const I = inv.recs().map((r) => ({ ...r, d: time(r.close_date) }));
    const first = days[0], last = days[days.length - 1];
    const op = I.filter((r) => r.d === first), cl = I.filter((r) => r.d === last);
    const dn = (t) => dayMon(new Date(t));
    const by = (rows, c = 'qty') => groupSum(rows.map((r) => base(r.sku)), rows.map((r) => r[c]));
    const qty = (rows, c = 'qty') => sum(rows.map((r) => r[c]));
    kpis.push([`Noon stock on ${dn(last)}`, num(qty(cl))]);
    charts.push({ type: 'pie', title: `Noon stock by condition, ${dn(last)} (units)`, data: topOther(groupSum(cl.map((r) => r.inventory_type), cl.map((r) => r.qty)).map(([a, b]) => [nice(a), b])) });
    if (books) {
      let total = books.attrs.total ?? null;
      if (total === null && files.books[0].attrs.total != null) total = plus(files.books.map((b) => b.attrs.total || 0));
      const bq = sum(books.col('qty'));
      if (total !== null) check('Books stock lines vs their grand total', 'Lines', bq, 'Grand total', total);
      check(`Opening stock, ${dn(first)}`, 'Books', bq, 'Noon', qty(op));
      const J = outerJoin(groupSum(books.col('sku').map(base), books.col('qty')), by(op));
      const j = J.keys.map((k) => { const a = J.get(k, 0) ?? 0, b = J.get(k, 1) ?? 0; return { k, a, b, d: a - b }; }).filter((r) => r.a !== 0 || r.b !== 0);
      const stat = (r) => (r.d === 0 ? 'Matched' : r.a === 0 ? 'Only in Noon' : r.b === 0 ? 'Only in books' : 'Quantity differs');
      const real = j.filter((r) => r.k !== '(no SKU)').map(stat);
      kpis.push(['SKUs with stock difference', `${real.filter((s) => s !== 'Matched').length} of ${real.length}`]);
      charts.push({ type: 'pie', title: 'Opening stock by SKU: books vs Noon', data: valueCounts(real).map(([a, b]) => [a, b]) });
      tables.push(table('Opening stock differences by SKU', [col('SKU', 'text', 1.2), col('Product', 'text', 3.6), col('Books', 'num', 0.7), col('Noon', 'num', 0.7), col('Diff.', 'num', 0.7), col('Status', 'status', 1.4)],
        sortBy(j.filter((r) => r.d !== 0), (p, q) => Math.abs(q.d) - Math.abs(p.d)).map((r) => [r.k, name(r.k), num(r.a), num(r.b), num(r.d), stat(r)]),
        'SKU endings such as -1 and -1A are ignored when matching. Units that Noon holds without a SKU are shown as (no SKU).'));
    }
    if (led && days.length > 1) {
      const L = led.recs();
      check('Opening stock + movements vs closing stock', 'Expected', qty(op) + qty(L, 'quantity'), 'Noon closing', qty(cl));
      const J = outerJoin(by(op), by(L, 'quantity'), by(cl));
      const j = J.keys.map((k) => { const o = J.get(k, 0) ?? 0, m = J.get(k, 1) ?? 0, c = J.get(k, 2) ?? 0; return { k, o, m, c, d: o + m - c }; });
      const sizes = new Map(groupSize(L.map((r) => r.transaction_type)));
      tables.push(table('Stock movements in Noon', [col('Movement', 'text', 3), col('Lines', 'num'), col('Units', 'num')],
        groupSum(L.map((r) => r.transaction_type), L.map((r) => r.quantity)).map(([k, v]) => [k, num(sizes.get(k)), num(v)])));
      tables.push(table('Unexplained stock movement by SKU', [col('SKU', 'text', 1.3), col('Product', 'text', 3.4), col('Opening', 'num', 0.8), col('Moved', 'num', 0.8), col('Closing', 'num', 0.8), col('Unexpl.', 'num', 0.8)],
        sortBy(j.filter((r) => r.d !== 0), (p, q) => Math.abs(q.d) - Math.abs(p.d)).map((r) => [r.k, name(r.k), num(r.o), num(r.m), num(r.c), num(r.d)]),
        'Positive: units missing from Noon closing stock. Negative: more units than expected. Pluses and minuses partly cancel in the total.'));
    }
  }
  if (dlv && inb) {
    check('Deliveries vs received by Noon', 'Books', sum(dlv.col('qty')), 'Noon', sum(inb.col('received_qty')));
    const qc = sum(inb.col('qc_failed_qty'));
    if (qc) notes.push(`Noon marked ${num(qc)} received units as failed quality check.`);
    const J = outerJoin(groupSum(dlv.col('sku').map(base), dlv.col('qty')), groupSum(inb.col('sku').map(base), inb.col('received_qty')));
    const x = J.keys.map((k) => ({ k, a: J.get(k, 0) ?? 0, b: J.get(k, 1) ?? 0 })).filter((r) => r.a !== r.b);
    if (x.length) {
      tables.push(table('Delivery differences by SKU', [col('SKU', 'text', 1.2), col('Product', 'text', 3.6), col('Books', 'num', 0.8), col('Received', 'num', 0.9), col('Diff.', 'num', 0.8)],
        x.map((r) => [r.k, name(r.k), num(r.a), num(r.b), num(r.a - r.b)]), 'Units that Noon received without a readable SKU are shown as (no SKU).'));
    }
  }
  if (led && src) {
    const sh = dropDuplicates(led.recs().filter((r) => r.transaction_type === 'Customer Shipment'), 'item_nr');
    const so = dropDuplicates(S.filter((r) => r['Transaction Type'] === 'order'), 'Item Nr');
    const billed = new Set(so.map((r) => r['Item Nr'])), shipped = new Set(sh.map((r) => r.item_nr));
    const ns = sh.filter((r) => !billed.has(r.item_nr)), nb = so.filter((r) => !shipped.has(r['Item Nr']));
    check('Items shipped vs items billed', 'Shipped', sh.length, 'Billed', so.length);
    kpis.push(['Shipped, no sale line', `${ns.length}`]);
    const rows = [...ns.map((r) => [cellText(r.item_nr), cellText(r.posted_date), cellText(r.title), 'Shipped, not billed']),
      ...nb.map((r) => [cellText(r['Item Nr']), cellText(r['Order Date']), cellText(r.Title), 'Billed, no shipment'])];
    if (rows.length) {
      tables.push(table('Shipments and sales that do not match', [col('Item number', 'text', 1.7), col('Date', 'text', 1), col('Product', 'text', 3.4), col('Status', 'status', 1.5)], rows,
        'Some of these can be timing: an item shipped near month end may be billed in the next month, and one billed early may have shipped the month before.'));
    }
  }
  if (checks.length) {
    tables.unshift(table('Reconciliation checks', [col('Check', 'text', 2.6), col('Side A', 'text', 1.9), col('Side B', 'text', 1.9), col('Difference', 'num', 1.1), col('Status', 'status', 1.2)], checks));
    notes.push(`Money differences up to ${money(tol)} count as matched. Stock is compared exactly.`);
  }
  return { title: 'Noon reconciliation report', subtitle: 'Books vs Noon', kpis: kpis.slice(0, 6), charts, tables, notes, controls: null, checks: sides };
}

/** items: [{ name, kind, special, tabs: [[label, table, totals]], warn }] */
export function build(items, mode, opt, tol) {
  const warn = items.flatMap((i) => i.warn.map((w) => `${i.name}: ${w}`));
  const kinds = {};
  for (const i of items) if (i.kind) (kinds[i.kind] ??= []).push(i.special);
  const pairs = [['statement', 'transactions'], ['books', 'inventory'], ['ledger', 'inventory'], ['delivery', 'inbound'], ['ledger', 'transactions'], ['ledger', 'statement']];
  const canNoon = pairs.some((p) => p.every((k) => kinds[k]));
  const tabs = items.flatMap((i) => i.tabs);
  let out;
  if ((mode === 'auto' || mode === 'noon') && canNoon) {
    const rep = noon(kinds, tol);
    rep.notes.push(...items.filter((i) => !i.kind).map((i) => `${i.name} was not recognised as a Noon or books file and was not used.`));
    out = [rep];
  } else if (mode === 'noon') {
    throw new UserError('These files do not include two Noon or books files that can be compared.');
  } else if (mode === 'compare' || (mode === 'auto' && items.length === 2 && items[0].tabs.length && items[1].tabs.length && tabs.length >= 2
    && findKey(items[0].tabs[0][1], items[1].tabs[0][1])[0] >= 0.2)) {
    if (items.length !== 2 || !items[0].tabs.length || !items[1].tabs.length) throw new UserError('To compare, upload exactly two files that contain tables.');
    const [a, b] = [items[0].tabs[0], items[1].tabs[0]];
    out = [compare(a[0], a[1], b[0], b[1], opt, tol)];
  } else {
    if (!tabs.length) throw new UserError('No table was found. The file needs a header row with data rows below it.');
    out = tabs.map(([n, d, t]) => summary(n, d, t, tabs.length === 1 ? opt : {}));
    if (out.length > 1) for (const r of out) r.controls = null;
  }
  out[0].notes.push(...warn);
  return out;
}
