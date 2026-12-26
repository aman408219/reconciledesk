// Turns tables into report content: KPIs, charts, tables, notes.
import { groupSize, groupSum, nunique, outerJoin, sortBy, valueCounts } from './frame.mjs';
import { noon } from './noon.mjs';
import { cellText, col, table, topOther } from './parts.mjs';
import { UserError, count, dayMon, fixed, int, maxOf, mean, minOf, money, monYear, num, str, sum, valid } from './util.mjs';

const RATE = /rate|price|%|percent|\bavg|average|\bage\b|margin|weight|_side/i;
const MONEY = ['net amount', 'total amount', 'grand total', 'net proceeds', 'net sales', 'amount', 'total', 'sales', 'revenue', 'value', 'net', 'balance', 'debit', 'credit', 'qty', 'quantity'];
const GROUP = ['category', 'family', 'department', 'region', 'type', 'status', 'brand', 'customer', 'vendor', 'supplier', 'city', 'product', 'mode', 'name'];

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

/** items: [{ name, parts: [[kind, table]], tabs: [[label, table, totals]], unread: [sheet], warn }] */
export function build(items, mode, opt, tol, learned) {
  const warn = items.flatMap((i) => i.warn.map((w) => `${i.name}: ${w}`));
  const kinds = {};
  for (const i of items) for (const [kind, t] of i.parts) (kinds[kind] ??= []).push(t);
  const pairs = [['statement', 'transactions'], ['books', 'inventory'], ['ledger', 'inventory'], ['delivery', 'inbound'], ['ledger', 'transactions'], ['ledger', 'statement'],
    ['purchase', 'transactions'], ['purchase', 'statement'], ['account', 'transactions'], ['account', 'statement']];
  const canNoon = pairs.some((p) => p.every((k) => kinds[k]));
  const tabs = items.flatMap((i) => i.tabs);
  let out;
  if ((mode === 'auto' || mode === 'noon') && canNoon) {
    const rep = noon(kinds, tol, opt, learned);
    rep.notes.push(...items.flatMap((i) => (i.parts.length ? i.unread.map((s) => `Sheet ${s} of ${i.name}`) : [i.name])).map((n) => `${n} was not recognised as a Noon or books file and was not used.`));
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
