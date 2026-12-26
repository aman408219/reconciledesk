// The Noon and books report: statements, payouts, receivables, stock, and the profit of each item.
import { cmp, concat, Frame, groupBy, groupSize, groupSum, outerJoin, sortBy, valueCounts } from './frame.mjs';
import { cellText, col, plus, table, topOther } from './parts.mjs';
import { COSTS, DAILY, makeProfit, soldUnits, VATS } from './profit.mjs';
import { receivables } from './receivables.mjs';
import { oldestFirst, rollForward, SOA, typed } from './soa.mjs';
import { dayMon, fixed, fmtDay, money, num, parseDate, str, sum, valid } from './util.mjs';

const DAY = 86400000;
/** The client asked for tables only until the figures are validated. Set to true to bring the charts back on the page and in the PDF. */
const GRAPHICS = false;
const nice = (s) => (str(s).slice(0, 1).toUpperCase() + str(s).slice(1)).replaceAll('_', ' ');
const text = (v) => (valid(v) ? str(v).trim() : '');
/** Stock is compared without the ending of a SKU, such as -1 or -1A. */
const base = (s) => text(s).replace(/-\d{1,2}[A-Z]?$/, '') || '(no SKU)';
const time = (v) => (valid(v) && v !== '' ? (parseDate(v, false)?.getTime() ?? NaN) : NaN);
const dayOf = (v) => Math.floor(time(v) / DAY) * DAY;
const isoDay = (t) => new Date(t).toISOString().slice(0, 10);

// ---------- kinds of stock movement ----------
export const MOVES = ['shipment', 'customer return', 'received', 'lost and found', 'damaged', 'transfer', 'relabel', 'removed', 'adjustment', 'other'];
const MOVE_WORDS = [
  ['relabel', /re-?label/i],
  ['lost and found', /lost|found|missing/i], ['removed', /vendor|supplier|\brtv\b|remov|dispos/i], ['customer return', /return|refund/i], ['shipment', /shipment|shipped|\bsale|\border/i],
  ['received', /inbound|receiv|receipt|put ?away|\bgrn\b|\basn\b/i], ['damaged', /damag|expir|broken|defect/i], ['transfer', /transfer/i], ['adjustment', /adjust|cycle|count|correct/i],
];
const byWords = (s) => MOVE_WORDS.find(([, re]) => re.test(s))?.[0] ?? 'other';
export const moveKey = (r) => [r.transaction_type, r.reason_code, r.reason_text].map(text).join(' | ');

/** The type says what happened. The reason decides when the type is not clear, and always for lost and found. */
export function moveKind(r) {
  const words = (s) => byWords(s.replaceAll('_', ' ')), reason = words(`${text(r.reason_code)} ${text(r.reason_text)}`), type = words(text(r.transaction_type));
  if (reason === 'lost and found') return reason;
  return ['other', 'adjustment'].includes(type) && reason !== 'other' ? reason : type;
}

/** files: { kind: [tables] }. opt: from, to, cost, vat. learned: Map of moveKey to a kind of movement, from the AI. */
export function noon(given, tol, opt = {}, learned = new Map()) {
  const checks = [], sides = [], charts = [], tables = [], notes = [], kpis = [];
  const files = withoutRepeats(given, notes);
  const check = (name, la, a, lb, b, f = num, t = 0, whole = true) => {
    const ok = whole && Math.abs(a - b) <= t + 1e-9; // whole: false when one side lacks a record, which no limit may hide
    sides.push({ name, la, a: f(a), lb, b: f(b), diff: f(a - b), ok });
    checks.push([name, `${la}: ${f(a)}`, `${lb}: ${f(b)}`, f(a - b), ok ? 'Matched' : 'Difference']);
  };
  const get = (k) => (files[k]?.length ? concat(files[k]) : null);
  const [stm, txn, led, inb, inv, books, dlv, buy] = oneSku(['statement', 'transactions', 'ledger', 'inbound', 'inventory', 'books', 'delivery', 'purchase'].map(get), notes);

  // ---------- period ----------
  const from = opt.from ? Date.parse(opt.from) : null, to = opt.to ? Date.parse(opt.to) : null, limited = from !== null || to !== null;
  const within = (t) => !limited || (Number.isFinite(t) && (from === null || t >= from) && (to === null || t <= to));
  const saleDay = (r) => { const t = dayOf(r['Transaction Date']); return Number.isFinite(t) ? t : dayOf(r['Order Date']); };

  const names = new Map();
  for (const [d, c, k] of [[books, 'item', 'sku'], [dlv, 'item', 'sku'], [buy, 'title', 'sku'], [txn ?? stm, 'Title', 'Partner SKU'], [inv, 'title', 'sku'], [led, 'title', 'sku']]) {
    if (!d || !d.has(c) || !d.has(k)) continue;
    d.col(k).forEach((s, i) => { const t = text(d.col(c)[i]); if (text(s) && t) names.set(base(s), t); });
  }
  const name = (k) => names.get(k) ?? '';

  const src = txn ?? stm;
  const S = src ? src.recs().map((r) => ({ ...r, day: saleDay(r) })) : [];
  const isPay = (r) => r['Transaction Type'] === 'payment';
  const allSales = S.filter((r) => !isPay(r)), sales = allSales.filter((r) => within(r.day));
  const moves = led ? led.recs().map((r) => ({ ...r, day: dayOf(r.posted_date), is: moveKind(r) })) : [];
  for (const m of moves) if (m.is === 'other' && learned.has(moveKey(m))) m.is = learned.get(moveKey(m));
  if (limited) {
    const lost = [...S, ...moves].filter((r) => !Number.isFinite(r.day)).length;
    if (lost) notes.push(`${num(lost)} rows have no date and could not be matched to the period, so they are left out.`);
  }
  const currencies = [...new Set(S.map((r) => text(r.Currency).toUpperCase()).filter(Boolean))];
  if (currencies.length > 1) notes.push(`The sales lines are in more than one currency (${currencies.join(', ')}). They are added up without conversion, so the money totals are not right. Make one report for each currency.`);
  const cur = currencies.length > 1 ? 'mixed currencies' : S.length ? text(S.find((r) => text(r.Currency))?.Currency) : '', money_ = (label) => (cur ? `${label} (${cur})` : label);
  const colSum = (rows, c) => sum(rows.map((r) => r[c]));

  // Item number to SKU, for sales files without a SKU column.
  const skuOf = new Map(), shippedUnits = new Map();
  for (const m of moves) {
    const item = text(m.item_nr);
    if (!item) continue;
    if (text(m.sku) && !skuOf.has(item)) skuOf.set(item, text(m.sku));
    if (m.is === 'shipment') shippedUnits.set(item, (shippedUnits.get(item) ?? 0) - m.quantity);
  }
  for (const r of S) r.sku = text(r['Partner SKU']) || skuOf.get(text(r['Item Nr'])) || '';

  const charges = src ? chargeColumns(src, allSales) : [];
  const profit = (buy || books) && src ? makeProfit({ sales, charges, buy, books, shippedUnits, name: (s) => name(base(s)), money_, opt, to, notes }) : null;
  let ref = [], flow = null;
  if (src) {
    const paid = S.filter(isPay), paidIn = paid.filter((r) => within(r.day));
    const netP = colSum(sales, 'Net Proceeds');
    kpis.push([money_('Net proceeds'), money(netP)], [money_('Noon fees'), money(sum(charges.map((c) => colSum(sales, c))))], [money_('Paid to bank'), money(-colSum(paidIn, 'Total'))]);
    if (profit) { kpis.push(...profit.kpis); tables.push(...profit.tables.filter((t) => t.title !== DAILY)); charts.push(...profit.charts); }
    const f = new Map(charges.map((c) => [c.replace(' including VAT', '').replace('Fullfilment', 'Fulfilment'), -colSum(sales, c)]));
    if (src.has('Family')) charts.push({ type: 'pie', title: money_('Net proceeds by product family'), data: topOther(groupSum(sales.map((r) => r.Family), sales.map((r) => r['Net Proceeds'])).map(([a, b]) => [nice(a), b])) });
    // A statement that touches the period is compared as a whole, because its total covers the whole week.
    const refsIn = new Set(sales.map((r) => r['Reference Nr']));
    const refRows = allSales.filter((r) => refsIn.has(r['Reference Nr']));
    ref = groupSum(refRows.map((r) => r['Reference Nr']), refRows.map((r) => r.Total));
    charts.push({ type: 'bar', title: money_('Statement total by week'), data: ref.map(([r, v]) => [`${String(r).slice(-4, -2)}-${String(r).slice(-2)}`, v]) });
    tables.push(table('Fees charged by Noon', [col('Fee', 'text', 3), col(money_('Amount'), 'num'), col('Share of net proceeds', 'num')],
      [...f].filter(([, v]) => Math.abs(v) > 0.004).map(([a, v]) => [a, money(v), netP ? `${fixed((100 * v) / netP, 2)}%` : '-'])));
    const rest = colSum(sales, 'Total') - netP - sum(charges.map((c) => colSum(sales, c)));
    if (Math.abs(rest) > 0.004) tables.at(-1).rows.push(['Other amounts, such as storage and compensation', money(-rest), netP ? `${fixed((-100 * rest) / netP, 2)}%` : '-']);
    // How the sales become the profit, for the first page. Without a product cost it ends at the net amount from Noon.
    flow = { currency: money_('').match(/\((.+)\)/)?.[1] ?? '', ...(profit?.flow ?? { units: plus(soldUnits(sales, shippedUnits).map(([, u]) => u)), sales: netP, fees: colSum(sales, 'Total') - netP - rest, other: rest, net: colSum(sales, 'Total') }) };
    if (txn && stm) {
      const stmRows = stm.recs().filter((r) => !isPay(r) && (!limited || refsIn.has(r['Reference Nr']) || within(saleDay(r))));
      const s2 = groupSum(stmRows.map((r) => r['Reference Nr']), stmRows.map((r) => r.Total));
      const m2 = new Map(s2), refTotals = new Map(ref);
      const alone = (r) => (!m2.has(r) && Math.abs(refTotals.get(r)) > 0.004 ? 'Only in transactions' : !refTotals.has(r) && Math.abs(m2.get(r)) > 0.004 ? 'Only in statement' : '');
      const all = [...new Set([...refTotals.keys(), ...m2.keys()])].sort(cmp);
      check('Weekly statements vs transaction report', 'Statements', sum(s2.map((x) => x[1])), 'Transactions', sum(ref.map((x) => x[1])), money, tol, !all.some(alone));
      tables.push(table('Statement reconciliation', [col('Statement', 'text', 2), col('Statement file', 'num'), col('Transaction report', 'num'), col('Difference', 'num'), col('Status', 'status', 1.3)],
        all.map((r) => {
          const x = m2.get(r) ?? 0, y = refTotals.get(r) ?? 0;
          return [r, money(x), money(y), money(x - y), alone(r) || (Math.abs(x - y) <= tol ? 'Matched' : 'Difference')];
        })));
      const lines = chargeLines(stmRows, refRows, ['Net Proceeds', ...new Set([...charges, ...chargeColumns(stm, stmRows)])], (item) => skuOf.get(item) ?? '');
      if (lines.rows.length) {
        tables.push(table('Statement charges by item', [col('Statement', 'text', 1.6), col('Item number', 'text', 1.4), col('SKU', 'text', 1.2), col('Charge', 'text', 1.7), col('Statement file', 'num'), col('Transaction report', 'num'), col('Difference', 'num'), col('Status', 'status', 1.5)], lines.rows,
          `Every sale price and charge of ${num(lines.items)} item lines was compared to the cent. Only the ones that differ are listed.`));
      } else notes.push(`Every sale price and charge of ${num(lines.items)} item lines is the same in the statements and the transaction report.`);
    }
    const soa = typed(opt);
    rollForward({ t: soa, sales: netP, fees: sum(charges.map((c) => colSum(sales, c))), other: rest, paid: -colSum(paidIn, 'Total'), lines: plus(charges.map((c) => sales.filter((r) => r[c]).length)), cur: money_, tol, check, tables, notes });
    if (paid.length && soa.soa_open !== null) {
      const total = new Map(limited ? groupSum(allSales.map((r) => r['Reference Nr']), allSales.map((r) => r.Total)) : ref), day = new Map(refRows.map((r) => [r['Reference Nr'], r.day]));
      tables.push(table('Bank payouts vs statements', [col('Payout', 'text', 1.8), col('Paid', 'num'), col('Statement', 'text', 1.9), col('Statement total', 'num'), col('Difference', 'num'), col('Status', 'status', 1.5)],
        oldestFirst(paidIn.map((p) => ({ ref: p['Reference Nr'], amount: -p.Total, day: p.day })), [...refsIn].map((r) => ({ ref: r, total: total.get(r), day: day.get(r) })), soa.soa_open, tol),
        'Each payout pays the oldest open amount first, starting with the opening balance you typed in. A payout that covers two amounts has two rows. Statement total is what was still open when the payout came.'));
    } else if (paid.length) {
      const allRefs = limited ? groupSum(allSales.map((r) => r['Reference Nr']), allSales.map((r) => r.Total)) : ref;
      const when = new Map();
      for (const r of allSales) if (!when.has(r['Reference Nr'])) when.set(r['Reference Nr'], time(r['Transaction Date']));
      const open = new Map(allRefs), rows = [];
      for (const p of sortBy(paid, (a, b) => (time(a['Transaction Date']) || 0) - (time(b['Transaction Date']) || 0))) {
        const amt = -p.Total, day = time(p['Transaction Date']);
        let m = null;
        for (const [r, v] of open) if (Math.abs(v - amt) <= tol && when.get(r) <= day) { m = r; break; }
        if (within(p.day) || refsIn.has(m)) rows.push([p['Reference Nr'], money(amt), m ?? '-', m !== null ? money(open.get(m)) : '', m !== null ? money(amt - open.get(m)) : '', m !== null ? 'Matched' : 'No match']);
        if (m !== null) open.delete(m);
      }
      for (const r of [...open.keys()].filter((r) => refsIn.has(r)).sort(cmp)) rows.push(['-', '', r, money(open.get(r)), '', 'Not matched to payout']);
      tables.push(table('Bank payouts vs statements', [col('Payout', 'text', 1.8), col('Paid', 'num'), col('Statement', 'text', 1.9), col('Statement total', 'num'), col('Difference', 'num'), col('Status', 'status', 1.5)], rows,
        'A payout with no match may include a balance from an earlier month or cover more than one statement. Type in the opening balance from the Statement of Account, under "Change" at the top of the report, to see what each payout pays.'));
    }
    const account = get('account');
    if (account) receivables({ account, allSales, paid, within, from, limited, tol, check, tables, notes });
  }

  // ---------- stock ----------
  const days = inv ? [...new Set(inv.col('close_date').map(dayOf).filter(Number.isFinite))].sort((a, b) => a - b) : [];
  let span2 = ''; // the days of the stock tables, when they are not the chosen period
  let window = null; // the days between the two stock counts that are compared
  if (inv && days.length) {
    const I = inv.recs().map((r) => ({ ...r, d: dayOf(r.close_date) }));
    const last = days.filter((d) => to === null || d <= to).at(-1) ?? days[0];
    const first = (from === null ? days[0] : days.filter((d) => d < from).at(-1) ?? days.find((d) => d >= from)) ?? days[0];
    const at = (d) => I.filter((r) => r.d === d), op = at(first), cl = at(last);
    const dn = (t) => dayMon(new Date(t));
    const by = (rows, c = 'qty') => groupSum(rows.map((r) => base(r.sku)), rows.map((r) => r[c]));
    const qty = (rows, c = 'qty') => sum(rows.map((r) => r[c]));
    kpis.push([`Noon stock on ${dn(last)}`, num(qty(cl))]);
    // Counts exist only on some days, so the stock tables can cover other days than the chosen period. That must be said.
    const full = (t) => fmtDay(new Date(t)), other = limited && ((from !== null && first !== from && first !== from - DAY) || (to !== null && last !== to));
    if (other && last > first) { span2 = `, ${dn(first)} to ${dn(last)}`; notes.push(`The stock figures are for ${full(first)} to ${full(last)}, not for the chosen period, because the files have stock counts only on ${days.length > 4 ? `${days.length} days` : days.map(full).join(' and ')}.`); }
    else if (other) notes.push(`Stock could not be compared for the chosen period, because the files have stock counts only on ${days.length > 4 ? `${days.length} days` : days.map(full).join(' and ')}.`);
    charts.push({ type: 'pie', title: `Noon stock by condition, ${dn(last)} (units)`, data: topOther(groupSum(cl.map((r) => r.inventory_type), cl.map((r) => r.qty)).map(([a, b]) => [nice(a), b])) });
    if (books && first !== days[0]) notes.push('Books stock is for the start of the files, so it is not compared for this period.');
    else if (books) {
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
    if (led && last > first) {
      const unexplained = (L) => {
        const J = outerJoin(by(op), by(L, 'quantity'), by(cl));
        return J.keys.map((k) => { const o = J.get(k, 0) ?? 0, m = J.get(k, 1) ?? 0, c = J.get(k, 2) ?? 0; return { k, o, m, c, d: o + m - c }; });
      };
      const off = (rows) => plus(rows.map((r) => Math.abs(r.d)));
      // The files do not say whether the first count was taken before or after that day's movements, so the reading that leaves less unexplained is used.
      const upTo = moves.filter((m) => !(m.day > last)), after = upTo.filter((m) => !(m.day <= first)), whole = upTo.filter((m) => !(m.day < first));
      const [a, b] = [unexplained(whole), unexplained(after)], includeFirst = off(a) <= off(b);
      const L = includeFirst ? whole : after, j = includeFirst ? a : b;
      if (whole.length !== after.length) notes.push(`The stock count of ${dn(first)} was read as taken ${includeFirst ? 'before' : 'after'} the movements of that day, because that leaves fewer units unexplained.`);
      window = { first, last, L, op, cl, by };
      check(`Opening stock + movements vs closing stock${span2}`, 'Expected', qty(op) + qty(L, 'quantity'), 'Noon closing', qty(cl));
      const sizes = new Map(groupSize(L.map((r) => r.transaction_type)));
      tables.push(table('Stock movements in Noon', [col('Movement', 'text', 3), col('Lines', 'num'), col('Units', 'num')],
        groupSum(L.map((r) => r.transaction_type), L.map((r) => r.quantity)).map(([k, v]) => [k, num(sizes.get(k)), num(v)])));
      tables.push(table('Unexplained stock movement by SKU', [col('SKU', 'text', 1.3), col('Product', 'text', 3.4), col('Opening', 'num', 0.8), col('Moved', 'num', 0.8), col('Closing', 'num', 0.8), col('Unexpl.', 'num', 0.8)],
        sortBy(j.filter((r) => r.d !== 0), (p, q) => Math.abs(q.d) - Math.abs(p.d)).map((r) => [r.k, name(r.k), num(r.o), num(r.m), num(r.c), num(r.d)]),
        'Positive: units missing from Noon closing stock. Negative: more units than expected. Pluses and minuses partly cancel in the total.'));
      const counts = days.filter((d) => d >= first && d <= last);
      if (counts.length > 2) tables.push(...stockByDay({ counts, at, by, qty, L, name }));
    }
  }

  // ---------- movements by reason, lost and found ----------
  const mv = window ? window.L : moves.filter((m) => within(m.day));
  if (mv.some((m) => text(m.reason_code) || text(m.reason_text))) {
    const g = new Map();
    for (const m of mv) { const k = moveKey(m), x = g.get(k) ?? { m, n: 0, q: 0 }; x.n++; x.q += m.quantity; g.set(k, x); }
    const both = mv.some((m) => text(m.reason_code)) && mv.some((m) => text(m.reason_text));
    tables.push(table('Stock movements by reason code', [col('Movement', 'text', 1.8), col('Reason code', 'text', 1.4), ...(both ? [col('Reason', 'text', 2)] : []), col('Counted as', 'text', 1.4), col('Lines', 'num', 0.7), col('Units', 'num', 0.7)],
      sortBy([...g.values()], (a, b) => cmp(text(a.m.transaction_type), text(b.m.transaction_type)) || a.q - b.q)
        .map(({ m, n, q }) => [text(m.transaction_type), text(m.reason_code) || (both ? '-' : text(m.reason_text) || '-'), ...(both ? [text(m.reason_text) || '-'] : []), nice(m.is), num(n), num(q)])));
    const unknown = [...g.values()].filter((x) => x.m.is === 'other').length;
    if (unknown) notes.push(`${unknown} reason ${unknown === 1 ? 'code is' : 'codes are'} not known to the app and counted as "Other".`);
  }
  const lf = mv.filter((m) => m.is === 'lost and found');
  if (lf.length) {
    const paidFor = allSales.filter((r) => /compensat|reimburs|\blost\b/i.test(text(r['Transaction Type'])) && within(r.day));
    const comp = groupSum(paidFor.map((r) => base(r.sku)), paidFor.map((r) => r.Total));
    const compOf = new Map(comp), lines = groupBy(lf, (m) => base(m.sku));
    const rows = [...lines].map(([k, ms]) => {
      const out = -plus(ms.filter((m) => m.quantity < 0).map((m) => m.quantity)), back = plus(ms.filter((m) => m.quantity > 0).map((m) => m.quantity));
      const gone = Math.max(0, out - back), unit = profit?.costOf(ms.find((m) => text(m.sku))?.sku ?? '')?.unit ?? null, got = compOf.get(k) ?? 0;
      return { k, out, back, gone, unit, value: unit === null ? null : gone * unit, got, st: !gone || (unit !== null && got >= gone * unit - 0.005) ? 'Matched' : got > 0 ? 'Compensation to check' : 'No compensation found' };
    });
    const missing = plus(rows.map((r) => r.gone)), worth = plus(rows.map((r) => r.value ?? 0));
    kpis.push(['Lost units not found', num(missing)]);
    tables.push(table('Lost and found by SKU', [col('SKU', 'text', 1.3), col('Product', 'text', 2.6), col('Lost', 'num', 0.7), col('Found', 'num', 0.7), col('Still missing', 'num', 0.8), col('Unit cost', 'num', 0.8), col('Value at cost', 'num', 0.9), col('Compensation', 'num', 1.1), col('Status', 'status', 1.6)],
      sortBy(rows, (a, b) => (b.value ?? 0) - (a.value ?? 0) || b.gone - a.gone).map((r) => [r.k, name(r.k), num(r.out), num(r.back), num(r.gone), r.unit === null ? '' : money(r.unit), r.value === null ? '' : money(r.value), money(r.got), r.st]),
      `${num(missing)} units are still missing${worth ? `, worth ${money(worth)} at cost` : ''}. The files do not say which ones Noon must pay for, so check them against Noon's rules.`));
    tables.push(table('Lost and found movements', [col('Date', 'text', 1), col('SKU', 'text', 1.2), col('Product', 'text', 2.6), col('Movement', 'text', 1.6), col('Reason', 'text', 1.6), col('Units', 'num', 0.7)],
      sortBy(lf, (a, b) => (a.day || 0) - (b.day || 0)).map((m) => [Number.isFinite(m.day) ? fmtDay(new Date(m.day)) : '', text(m.sku) || '(no SKU)', name(base(m.sku)), text(m.transaction_type), text(m.reason_text) || text(m.reason_code) || '-', num(m.quantity)])));
  }

  // ---------- deliveries ----------
  if (dlv && inb) {
    const dr = dlv.recs().filter((r) => within(dayOf(r.date)));
    const ir = inb.recs().filter((r) => within(dayOf(r.received_date)));
    check('Deliveries vs received by Noon', 'Books', sum(dr.map((r) => r.qty)), 'Noon', sum(ir.map((r) => r.received_qty)));
    const qc = sum(ir.map((r) => r.qc_failed_qty));
    if (qc) notes.push(`Noon marked ${num(qc)} received units as failed quality check.`);
    const J = outerJoin(groupSum(dr.map((r) => base(r.sku)), dr.map((r) => r.qty)), groupSum(ir.map((r) => base(r.sku)), ir.map((r) => r.received_qty)));
    const x = J.keys.map((k) => ({ k, a: J.get(k, 0) ?? 0, b: J.get(k, 1) ?? 0 })).filter((r) => r.a !== r.b);
    if (x.length) {
      tables.push(table('Delivery differences by SKU', [col('SKU', 'text', 1.2), col('Product', 'text', 3.6), col('Books', 'num', 0.8), col('Received', 'num', 0.9), col('Diff.', 'num', 0.8)],
        x.map((r) => [r.k, name(r.k), num(r.a), num(r.b), num(r.a - r.b)]), 'Units that Noon received without a readable SKU are shown as (no SKU).'));
    }
  }

  // ---------- shipments, sales, returns and refunds ----------
  if (led && src) {
    const once = (rows, key) => [...groupBy(rows.filter((r) => text(r[key])), (r) => text(r[key])).values()].map((g) => g[0]);
    const isRefund = (r) => /return|refund/i.test(r['Transaction Type']) || r['Net Proceeds'] < 0;
    const shipAll = once(moves.filter((m) => m.is === 'shipment' && m.quantity), 'item_nr'), billAll = once(allSales.filter((r) => r['Transaction Type'] === 'order'), 'Item Nr');
    const compare = (moved, booked) => {
      const inBooked = new Set(booked.map((r) => text(r['Item Nr']))), inMoved = new Set(moved.map((r) => text(r.item_nr)));
      const a = moved.filter((r) => within(r.day)), b = booked.filter((r) => within(r.day));
      const onlyA = a.filter((r) => !inBooked.has(text(r.item_nr))), onlyB = b.filter((r) => !inMoved.has(text(r['Item Nr'])));
      // An item moved in the period and booked outside it is matched, so it counts on both sides.
      const same = limited ? new Set([...a.map((r) => text(r.item_nr)).filter((x) => inBooked.has(x)), ...b.map((r) => text(r['Item Nr'])).filter((x) => inMoved.has(x))]).size : a.length - onlyA.length;
      return { onlyA, onlyB, a: same + onlyA.length, b: same + onlyB.length };
    };
    const rowsOf = (x, sa, sb) => [...x.onlyA.map((r) => [cellText(r.item_nr), cellText(r.posted_date), cellText(r.title), sa]), ...x.onlyB.map((r) => [cellText(r['Item Nr']), cellText(r['Order Date']), cellText(r.Title), sb])];
    const cols = [col('Item number', 'text', 1.7), col('Date', 'text', 1), col('Product', 'text', 3.4), col('Status', 'status', 1.5)];
    const s = compare(shipAll, billAll);
    check('Items shipped vs items billed', 'Shipped', s.a, 'Billed', s.b);
    kpis.push(['Shipped, no sale line', `${s.onlyA.length}`]);
    if (s.onlyA.length + s.onlyB.length) {
      tables.push(table('Shipments and sales that do not match', cols, rowsOf(s, 'Shipped, not billed', 'Billed, no shipment'),
        'Some of these can be timing: an item shipped near month end may be billed in the next month, and one billed early may have shipped the month before.'));
    }
    const back = once(moves.filter((m) => m.is === 'customer return' && m.quantity), 'item_nr'), refunds = once(allSales.filter(isRefund), 'Item Nr');
    if (back.length || refunds.length) {
      // Noon bills some orders at 0.00 when the item comes back before the sale is settled. Nothing was paid, so no refund is missing.
      const lines = groupBy(allSales, (r) => text(r['Item Nr'])), came = new Map(back.map((m) => [text(m.item_nr), m]));
      const zero = billAll.filter((r) => came.has(text(r['Item Nr'])) && lines.get(text(r['Item Nr'])).every((x) => !x['Net Proceeds']));
      const r = compare(back, [...refunds, ...zero]);
      check('Items returned vs items refunded', 'Back in stock', r.a, zero.length ? 'Refunded or billed at zero' : 'Refunded', r.b);
      const shown = zero.filter((x) => within(x.day) || within(came.get(text(x['Item Nr'])).day));
      if (shown.length) {
        tables.push(table('Returned items billed at zero', [col('Item number', 'text', 1.7), col('Order date', 'text', 1), col('Returned', 'text', 1), col('SKU', 'text', 1.2), col('Product', 'text', 3), col('Billed', 'num', 0.7), col('Net from Noon', 'num', 1)],
          shown.map((x) => { const item = text(x['Item Nr']); return [item, cellText(x['Order Date']), cellText(came.get(item).posted_date), x.sku || '(no SKU)', cellText(x.Title), money(0), money(sum(lines.get(item).map((l) => l.Total)))]; }),
          'The item came back and Noon billed the order at 0.00, so there was no payment to refund. A minus in the last column is a charge that Noon kept.'));
      }
      if (r.onlyA.length + r.onlyB.length) {
        tables.push(table('Returns and refunds that do not match', cols, rowsOf(r, 'Returned, not refunded', 'Refunded, not returned'),
          'Refunded, not returned: the customer got the money back, but Noon shows no unit back in stock. It can still be on its way.'));
      }
    }
  }

  // ---------- units sold against stock used ----------
  if (window && src && (inb || window.L.some((m) => m.is === 'received'))) {
    const { L, op, cl, by } = window, inWindow = (t) => t >= window.first && t <= window.last;
    const dated = inb?.has('received_date');
    const received = inb && (dated || !limited)
      ? groupSum(inb.col('sku').map(base), inb.col('received_qty').map((q, i) => (!dated || inWindow(dayOf(inb.col('received_date')[i])) ? q : 0)))
      : by(L.filter((m) => m.is === 'received'), 'quantity');
    const inPeriod = allSales.filter((r) => inWindow(r.day));
    const sold = soldUnits(inPeriod, shippedUnits).map(([sku, u]) => [base(sku), u]);
    const J = outerJoin(by(op), received, by(cl), groupSum(sold.map((x) => x[0]), sold.map((x) => x[1])));
    const rows = J.keys.map((k) => { const [o, r, c, s] = [0, 1, 2, 3].map((i) => J.get(k, i) ?? 0); return { k, o, r, c, s, u: o + r - c, d: o + r - c - s }; });
    check(`Stock used vs units sold${span2}`, 'Used', plus(rows.map((r) => r.u)), 'Sold', plus(rows.map((r) => r.s)));
    const bad = rows.filter((r) => r.d);
    if (bad.length) {
      tables.push(table('Stock used vs units sold by SKU', [col('SKU', 'text', 1.2), col('Product', 'text', 3), col('Opening', 'num', 0.8), col('Received', 'num', 0.8), col('Closing', 'num', 0.8), col('Used', 'num', 0.7), col('Sold', 'num', 0.7), col('Diff.', 'num', 0.7)],
        sortBy(bad, (p, q) => Math.abs(q.d) - Math.abs(p.d)).map((r) => [r.k, name(r.k), num(r.o), num(r.r), num(r.c), num(r.u), num(r.s), num(r.d)]),
        'Used is opening stock plus received units less closing stock. Sold is billed units less refunded units. Lost, damaged and removed units, and sales billed in another period, explain most differences.'));
    }
  }

  tables.push(...(profit?.tables ?? []).filter((t) => t.title === DAILY));
  if (checks.length) {
    tables.unshift(table('Reconciliation checks', [col('Check', 'text', 2.6), col('Side A', 'text', 1.9), col('Side B', 'text', 1.9), col('Difference', 'num', 1.1), col('Status', 'status', 1.2)], checks));
    notes.push(`Money differences up to ${money(tol)} count as matched. Stock is compared exactly.`);
  }
  const all = [...S, ...moves].map((r) => r.day).filter(Number.isFinite).concat(days);
  const range = all.length ? all.reduce(([a, b], t) => [Math.min(a, t), Math.max(b, t)], [Infinity, -Infinity]) : null;
  const span = limited ? `, ${from === null ? 'up to' : `${fmtDay(new Date(from))} to`} ${fmtDay(new Date(to ?? range?.[1] ?? from))}` : '';
  return {
    title: 'Noon reconciliation report', subtitle: `Books vs Noon${span}`, kpis: kpis.slice(0, 12), graphics: GRAPHICS, charts: GRAPHICS ? charts : [], tables, notes, checks: sides, flow,
    controls: range && {
      kind: 'noon', from: opt.from ?? '', to: opt.to ?? '', min: isoDay(range[0]), max: isoDay(range[1]),
      cost: profit ? (COSTS.includes(opt.cost) ? opt.cost : COSTS[0]) : null, vat: profit ? (VATS.includes(opt.vat) ? opt.vat : VATS[0]) : null,
      costs: profit?.choices ? COSTS : [], vats: profit ? VATS : [],
      account: S.some(isPay) ? SOA.map(([k, label]) => [k, label, opt[k] ?? '']) : [],
    },
  };
}

// Which column holds the partner SKU and which one Noon's own SKU, in the order of the files in oneSku.
const SKU_COLS = [['Partner SKU', 'noon_sku'], ['Partner SKU', 'noon_sku'], ['sku', 'noon_sku'], ['sku', 'source_sku'], ['sku'], ['sku'], ['sku'], ['sku']];

/**
 * An item has two codes: the seller's (partner SKU) and Noon's. Stock counts and books use the one from Noon, other files hold both or only the
 * seller's. Every file is brought to the Noon SKU, using the rows that hold both. Files that know only one code stay as they are.
 */
function oneSku(files, notes) {
  const code = (v) => (text(v) === '-' ? '' : text(v)), up = (v) => code(v).toUpperCase(), toNoon = new Map();
  files.forEach((d, n) => {
    const [partner, own] = SKU_COLS[n];
    if (d?.has(partner) && own && d.has(own)) d.col(partner).forEach((v, i) => { const a = up(v), b = code(d.col(own)[i]); if (a && b) toNoon.set(a, (toNoon.get(a) ?? new Map()).set(up(b), b)); });
  });
  // A partner SKU that stands for two items at Noon cannot say which one is meant.
  const unclear = [...toNoon].filter(([, x]) => x.size > 1).map(([k]) => k);
  if (unclear.length) notes.push(`${unclear.length} partner ${unclear.length === 1 ? 'SKU stands' : 'SKUs stand'} for more than one Noon SKU (${unclear.slice(0, 5).join(', ')}), so rows that hold only the partner SKU could not be matched to one of them.`);
  const noonOf = (v) => { const x = toNoon.get(up(v)); return x?.size === 1 ? [...x.values()][0] : code(v); };
  return files.map((d, n) => {
    const [partner, own] = SKU_COLS[n];
    if (!d || !(d.has(partner) || (own && d.has(own)))) return d;
    const sku = Array.from({ length: d.n }, (_, i) => code(own && d.has(own) ? d.col(own)[i] : '') || noonOf(d.has(partner) ? d.col(partner)[i] : ''));
    return new Frame([...new Set([...d.names, partner])], new Map(d.cols).set(partner, sku), d.n, d.kinds, d.attrs);
  });
}

const lineKey = (r) => [r['Reference Nr'], r['Item Nr'], r['Transaction Type']].map(text).join('\n');

/** The same sale can be in two files: in a statement and in the transaction report, or in two exports that overlap. It must count once. */
function withoutRepeats(given, notes) {
  const files = { ...given };
  // A statement file for several weeks looks like a transaction report. It has no payouts, and its lines are in the other file as well.
  const pays = (f) => f.col('Transaction Type').some((v) => v === 'payment');
  const reports = sortBy(files.transactions ?? [], (a, b) => pays(b) - pays(a) || b.n - a.n);
  if (reports.length > 1) {
    const seen = new Set(), main = [], statements = [...(files.statement ?? [])];
    for (const f of reports) {
      const keys = f.recs().map(lineKey), same = keys.filter((k) => seen.has(k)).length;
      if (!pays(f) && same >= 0.5 * f.n) { statements.push(f); continue; }
      main.push(f); keys.forEach((k) => seen.add(k));
    }
    files.transactions = main;
    if (statements.length) files.statement = statements;
  }
  const rowsOf = (f) => f.recs().map((r) => JSON.stringify(Object.values(r))), same = (a, b) => { const x = [...a].sort(), y = [...b].sort(); return x.length === y.length && x.every((v, i) => v === y[i]); };
  // Two warehouses can hold the same units of an item, so equal lines are not enough: the books stock is a repeat only when the whole list is.
  if (files.books?.length > 1) {
    const kept = [];
    for (const f of files.books) { const rows = rowsOf(f); if (!kept.some((k) => same(k.rows, rows))) kept.push({ f, rows }); }
    if (kept.length < files.books.length) notes.push('The same books stock list was uploaded more than once and was counted once.');
    files.books = kept.map((k) => k.f);
  }
  // A delivery is known by its document number. The same number with other lines can be a correction or a mistake, so it is kept and reported.
  if (files.delivery?.length > 1) {
    const before = new Map(), again = new Set(), differ = new Set();
    files.delivery = files.delivery.map((f) => {
      const all = rowsOf(f), docs = groupBy(all.map((row, i) => ({ row, i, doc: text(f.col('doc')[i]) })), (x) => x.doc), drop = new Set();
      for (const [doc, list] of docs) {
        const rows = list.map((x) => x.row), old = doc ? before.get(doc) : null;
        if (!old) before.set(doc, rows);
        else if (same(old, rows)) { again.add(doc); list.forEach((x) => drop.add(x.i)); } else differ.add(doc);
      }
      return drop.size ? new Frame(f.names, new Map(f.names.map((c) => [c, f.col(c).filter((_, i) => !drop.has(i))])), f.n - drop.size, f.kinds, f.attrs) : f;
    });
    if (again.size) notes.push(`${num(again.size)} ${again.size === 1 ? 'delivery is' : 'deliveries are'} in more than one file and ${again.size === 1 ? 'was' : 'were'} counted once.`);
    if (differ.size) notes.push(`${[...differ].slice(0, 5).join(', ')}: the same delivery number is in more than one file with different lines. Both were counted, so check which one is right.`);
  }
  for (const [kind, list] of Object.entries(files)) {
    if (list.length < 2 || kind === 'delivery' || kind === 'books') continue;
    const before = new Map();
    let dropped = 0;
    files[kind] = list.map((f) => {
      const rows = f.recs().map((r) => JSON.stringify(Object.entries(r).filter(([, v]) => v !== '' && valid(v)).sort((a, b) => cmp(a[0], b[0])))), left = new Map(before);
      const again = rows.map((k) => { const n = left.get(k) ?? 0; if (n) left.set(k, n - 1); return n > 0; }), count = again.filter(Boolean).length;
      const repeat = count >= 0.2 * f.n; // a few equal lines can be real, a large share means that the exports overlap
      rows.forEach((k, i) => { if (!(repeat && again[i])) before.set(k, (before.get(k) ?? 0) + 1); });
      if (!repeat || !count) return f;
      dropped += count;
      return new Frame(f.names, new Map(f.names.map((c) => [c, f.col(c).filter((_, i) => !again[i])])), f.n - count, f.kinds, f.attrs);
    });
    if (dropped) notes.push(`${num(dropped)} lines are in more than one file and were counted once.`);
  }
  return files;
}

/** Files can show a charge both with and without VAT. Only the set that leads from the sale price to the total is used, so nothing counts twice. */
function chargeColumns(d, rows) {
  const all = d.attrs.charges ?? d.names.filter((c) => /Fee|Credits|Subsidies/.test(c) && typeof d.col(c)[0] === 'number');
  const sets = [all, all.filter((c) => !/exclud|excl\b/i.test(c)), all.filter((c) => !/includ|incl\b/i.test(c)), all.filter((c) => !/\bvat\b/i.test(c) || /includ|incl\b/i.test(c))];
  const off = (set) => plus(rows.map((r) => Math.abs(r.Total - r['Net Proceeds'] - plus(set.map((c) => r[c] ?? 0)))));
  return sets.reduce((best, s) => (s.length && off(s) < off(best) - 0.01 ? s : best), all);
}

/** Compares two files line by line and charge by charge. */
function chargeLines(a, b, columns, skuOf) {
  const key = (r) => `${text(r['Reference Nr'])}\n${text(r['Item Nr'])}`, A = groupBy(a, key), B = groupBy(b, key), rows = [];
  const total = (g, c) => sum(g.map((r) => r[c] ?? 0));
  const keys = [...new Set([...A.keys(), ...B.keys()])];
  for (const k of keys) {
    const [ref, item] = k.split('\n'), x = A.get(k), y = B.get(k), sku = text((x ?? y)[0]['Partner SKU']) || skuOf(item), row = (c, p, q, st) => rows.push([ref, item || '-', sku, c, p === null ? '' : money(p), q === null ? '' : money(q), money((p ?? 0) - (q ?? 0)), st]);
    if (!x || !y) { row('Whole line', x ? total(x, 'Total') : null, y ? total(y, 'Total') : null, x ? 'Only in statement' : 'Only in transactions'); continue; }
    let found = false;
    for (const c of columns) {
      const p = total(x, c), q = total(y, c);
      if (Math.abs(p - q) >= 0.005) { found = true; row(c === 'Net Proceeds' ? 'Sale price' : c.replace('Fullfilment', 'Fulfilment'), p, q, 'Amount differs'); }
    }
    const p = total(x, 'Total'), q = total(y, 'Total');
    if (!found && Math.abs(p - q) >= 0.005) row('Net amount', p, q, 'Amount differs');
  }
  return { rows: sortBy(rows, (p, q) => Math.abs(Number(q[6].replaceAll(',', ''))) - Math.abs(Number(p[6].replaceAll(',', '')))), items: keys.length };
}

/** Rolls the stock forward from each count to the next, so a difference shows on the day it appeared. */
function stockByDay({ counts, at, by, qty, L, name }) {
  const days = [], items = [];
  for (let i = 1; i < counts.length; i++) {
    const [d1, d2] = [counts[i - 1], counts[i]], a = at(d1), b = at(d2);
    const m = L.filter((x) => (i === 1 ? x.day >= d1 : x.day > d1) && x.day <= d2);
    const J = outerJoin(by(a), by(m, 'quantity'), by(b));
    const bad = J.keys.map((k) => { const [o, v, c] = [0, 1, 2].map((n) => J.get(k, n) ?? 0); return { k, o, v, c, d: o + v - c }; }).filter((r) => r.d);
    const moved = qty(m, 'quantity'), label = fmtDay(new Date(d2));
    days.push([label, num(qty(a)), num(moved), num(qty(a) + moved), num(qty(b)), num(qty(a) + moved - qty(b)), num(bad.length), bad.length ? 'Difference' : 'Matched']);
    for (const r of bad) items.push([label, r.k, name(r.k), num(r.o), num(r.v), num(r.o + r.v), num(r.c), num(r.d)]);
  }
  const out = [table('Stock by date', [col('Date', 'text', 1.1), col('Opening', 'num'), col('Moved', 'num'), col('Expected', 'num'), col('Closing', 'num'), col('Difference', 'num'), col('SKUs that differ', 'num', 1.2), col('Status', 'status', 1.1)], days,
    'Each count is compared with the count before it plus the movements in between. Items can differ even when the total agrees.')];
  if (items.length) {
    out.push(table('Stock differences by date and SKU', [col('Date', 'text', 1.1), col('SKU', 'text', 1.2), col('Product', 'text', 2.8), col('Opening', 'num', 0.8), col('Moved', 'num', 0.8), col('Expected', 'num', 0.8), col('Closing', 'num', 0.8), col('Diff.', 'num', 0.7)], items,
      'A difference that appears one day and reverses the next is usually a late posting.'));
  }
  return out;
}
