// Sales, charges, product cost and gross profit for each item and each day.
import { groupBy, sortBy } from './frame.mjs';
import { col, plus, table } from './parts.mjs';
import { fixed, fmtDay, money, monYear, num, parseDate, str, valid } from './util.mjs';

export const DAILY = 'Profit by date and item'; // the longest table, so the report puts it last
export const COSTS = ['Average purchase price', 'Latest purchase price', 'Average with opening stock'];
export const VATS = ['As in the files', 'Take out 5% VAT', 'Take out 15% VAT'];
const LIMIT = 5000; // rows by date and item, before days are joined into months

const text = (s) => (valid(s) ? str(s).trim() : ''), key = (s) => text(s).toUpperCase();
const stem = (s) => key(s).replace(/-\d{1,2}[A-Z]?$/, '');
const REFERRAL = /referral|commission/i, SHIPPING = /ful+fil|logistic|shipping|deliver|\bfbn\b|storage|warehous|handling/i;

/** Storage sizes in a product name, in GB: "8+256GB" and "1TB". Memory is smaller than 64 GB, so it is not read as storage. */
const storage = (s) => (/\d\s?[GT]B\b/i.test(s) ? [...[...s.matchAll(/(?<![\w.])(64|128|256|512|1024)(?=\s?GB\b|\b)/gi)].map((m) => +m[1]), ...[...s.matchAll(/(?<![\w.])([1-8])\s?TB\b/gi)].map((m) => m[1] * 1024)] : []);

/**
 * Finds the cost of one unit of a SKU: from the purchase report first, then from the value of the books stock.
 * Only the exact SKU counts, and only when the books and Noon speak of the same product. why() says what is wrong for the other SKUs.
 */
function costTable(buy, books, method, to, name) {
  const lines = new Map(), prices = new Map(), stock = new Map(), called = new Map(), bought = new Map();
  const call = (sku, title) => { if (sku && text(title)) called.set(sku, [...(called.get(sku) ?? []), text(title)]); };
  if (buy) {
    const n = buy.n, at = (c, i) => (buy.has(c) ? buy.col(c)[i] : null);
    for (let i = 0; i < n; i++) {
      const sku = key(at('sku', i)), qty = at('qty', i), amount = at('amount', i);
      const unit = at('unit_cost', i) ?? (qty > 0 && amount !== null ? amount / qty : null);
      if (!sku || unit === null || !(unit > 0) || qty < 0) continue;
      if (!lines.has(sku)) lines.set(sku, []);
      call(sku, at('title', i) ?? at('item', i));
      lines.get(sku).push({ unit, qty: qty > 0 ? qty : 1, day: valid(at('date', i)) ? parseDate(at('date', i), !/^\d{4}/.test(str(at('date', i))))?.getTime() ?? null : null });
    }
  }
  for (const [sku, all] of lines) {
    // A price from after the period is used only when there is no earlier one.
    const early = to === null ? all : all.filter((x) => x.day === null || x.day <= to), use = early.length ? early : all;
    bought.set(sku, use.map((x) => x.qty));
    const last = use.reduce((a, b) => ((b.day ?? -Infinity) >= (a.day ?? -Infinity) ? b : a));
    prices.set(sku, { unit: method === COSTS[1] ? last.unit : plus(use.map((x) => x.unit * x.qty)) / plus(use.map((x) => x.qty)), from: 'Purchases' });
  }
  books?.col('sku').forEach((s, i) => {
    const sku = key(s), qty = books.col('qty')[i], value = books.col('value')[i];
    if (!sku || !(qty > 0 && value > 0)) return;
    stock.set(sku, [...(stock.get(sku) ?? []), { unit: value / qty, qty }]);
    call(sku, books.col('item')?.[i]);
    if (!prices.has(sku)) prices.set(sku, { unit: value / qty, from: 'Books stock' });
  });
  // One average over the units on hand at the start and the units bought.
  if (method === COSTS[2]) for (const [sku, held] of stock) {
    const p = prices.get(sku), all = [...held, ...(p.from === 'Purchases' ? [{ unit: p.unit, qty: plus(bought.get(sku)) }] : [])];
    prices.set(sku, { ...p, unit: plus(all.map((x) => x.unit * x.qty)) / plus(all.map((x) => x.qty)) });
  }
  const stems = groupBy([...prices.keys()], stem), seen = new Map();
  const problem = (sku) => {
    if (!prices.has(sku)) {
      const near = stems.get(stem(sku)) ?? [];
      return near.length ? ['Similar SKU only', near.map((k) => `${k} at ${money(prices.get(k).unit)}`).join(', ')] : ['No cost found', ''];
    }
    const own = storage(name(sku)), other = (called.get(sku) ?? []).find((t) => storage(t).length && !storage(t).some((x) => own.includes(x)));
    if (own.length && other) return ['Different product', other];
    const costs = stock.get(sku) ?? [], units = costs.map((x) => x.unit);
    if (Math.max(...units) > Math.min(...units) * 1.1) return ['Two costs for one SKU', costs.map((x) => `${num(x.qty)} at ${money(x.unit)}`).join(', ')];
    return null;
  };
  const why = (s) => { const k = key(s); if (!k) return ['No SKU', '']; if (!seen.has(k)) seen.set(k, problem(k)); return seen.get(k); };
  // Bought again at another price than the stock on hand: the purchase price then stands for all units.
  const replaced = (s) => method !== COSTS[2] && prices.get(key(s))?.from === 'Purchases' && !why(s) && (stock.get(key(s)) ?? []).some((x) => Math.abs(x.unit - prices.get(key(s)).unit) >= 0.01);
  return { why, replaced, costOf: (s) => (why(s) ? null : prices.get(key(s))) };
}

/** Units billed less units refunded, for each SKU. An item number stands for one unit unless its shipment says more. */
export function soldUnits(sales, shippedUnits) {
  const seen = new Set(), out = [];
  for (const r of sales) {
    if (!r['Net Proceeds']) continue;
    const item = key(r['Item Nr']), sign = r['Net Proceeds'] > 0 ? 1 : -1;
    if (item && seen.has(`${sign}${item}`)) continue;
    seen.add(`${sign}${item}`);
    out.push([r.sku, sign * Math.max(1, shippedUnits.get(str(r['Item Nr']).trim()) ?? 1), r]);
  }
  return out;
}

export function makeProfit({ sales, charges, buy, books, shippedUnits, name, money_, opt, to, notes }) {
  const { costOf, why, replaced } = costTable(buy, books, opt.cost, to, name);
  const vat = { [VATS[1]]: 1.05, [VATS[2]]: 1.15 }[opt.vat] ?? 1;
  const units = new Map(soldUnits(sales, shippedUnits).map(([, u, r]) => [r, u]));
  const lines = sales.map((r) => {
    const part = (re) => plus(charges.filter((c) => re(c)).map((c) => r[c] ?? 0)) / vat, u = units.get(r) ?? 0, net = r.Total / vat, sale = r['Net Proceeds'] / vat;
    const referral = part((c) => REFERRAL.test(c)), shipping = part((c) => !REFERRAL.test(c) && SHIPPING.test(c));
    // A line without units, such as a late fee, still belongs to an item. Without a cost for that item it stays out of the profit as well.
    // Charges for the whole account have no item and no cost, so they always count.
    const c = costOf(r.sku) ?? (u || (key(r.sku) && r.Total) ? null : { unit: 0 });
    return { day: r.day, sku: r.sku, u, sale, referral, shipping, other: net - sale - referral - shipping, net, cost: c ? u * c.unit : null, from: u && c ? c.from : '' };
  });
  const add = (rows) => {
    const s = (f) => plus(rows.map((r) => r[f]));
    const known = rows.filter((r) => r.cost !== null), open = rows.filter((r) => r.cost === null);
    return { u: s('u'), sale: s('sale'), referral: s('referral'), shipping: s('shipping'), other: s('other'), net: s('net'), cost: plus(known.map((r) => r.cost)), gp: plus(known.map((r) => r.net - r.cost)), knownSale: plus(known.map((r) => r.sale)), openNet: plus(open.map((r) => r.net)), openSale: plus(open.map((r) => r.sale)), open: open.length > 0 };
  };
  const pct = (a, b) => (b > 0 ? `${fixed((100 * a) / b, 1)}%` : '-');
  const all = add(lines), items = [...groupBy(lines, (l) => key(l.sku))].map(([k, rows]) => ({ k, sku: rows[0].sku, rows, ...add(rows) }));
  const tables = [];
  const NONE = '(not linked to an item)';
  // Fees alone are not a profit: without one sale that has a cost, no profit is shown at all.
  const products = items.filter((x) => key(x.sku)), costed = products.filter((x) => !x.open), any = costed.some((x) => x.rows.some((l) => l.u)), gpOf = (x) => (any && !x.open ? money(x.gp) : '');
  const share = pct(all.knownSale, all.sale), NO = 'Not available';
  // The cost is all or nothing for one item, so an item with no cost shows no profit rather than a wrong one.
  tables.push(table('Profit by item', [col('SKU', 'text', 1.3), col('Product', 'text', 2.2), col('Units', 'num', 0.7), col('Sales', 'num', 1.1), col('Referral fees', 'num', 1), col('Fulfilment and shipping', 'num', 1.1), col('Other charges', 'num', 1), col('Net from Noon', 'num', 1.1), col('Unit cost', 'num', 0.9), col('Product cost', 'num', 1.1), col('Gross profit', 'num', 1.1), col('GP %', 'num', 0.8)],
    sortBy(items, (a, b) => b.sale - a.sale).map((x) => [x.sku || NONE, x.sku ? name(x.sku) : '', num(x.u), money(x.sale), money(x.referral), money(x.shipping), money(x.other), money(x.net),
      x.open || !x.sku ? '' : money(costOf(x.sku)?.unit ?? 0), x.open ? '' : money(x.cost), gpOf(x), any && !x.open ? pct(x.gp, x.sale) : '']),
    `Gross profit is the net amount from Noon less the product cost. Refunded units are taken off units and cost, as if they went back into stock.${all.open ? ' Items with no cost show no profit.' : ''}`));

  const missing = items.filter((x) => x.open);
  if (missing.length) {
    tables.push(table('Sales without a product cost', [col('SKU', 'text', 1.4), col('Product', 'text', 3), col('Units', 'num', 0.8), col('Sales', 'num'), col('Net from Noon', 'num'), col('Found in the books', 'text', 2.4), col('Status', 'status', 1.6)],
      sortBy(missing, (a, b) => b.sale - a.sale).map((x) => [x.sku || '(no SKU)', x.sku ? name(x.sku) : '', num(x.u), money(x.openSale), money(x.openNet), why(x.sku)[1], why(x.sku)[0]]),
      'These items are left out of the gross profit until they have a cost that is sure. Similar SKU only: the books have the code with another ending. Different product: the storage size in the books is not the one at Noon. Confirm these, then use the same SKU in the books.'));
    notes.push(`Sales of ${money(all.openSale)} could not be matched to a product cost, so they are not in the gross profit.${any ? '' : ' No sale has a cost, so there is no gross profit to show.'}`);
  }

  // Lines without a date get a row of their own at the end, so that the table adds up to the whole report.
  const undated = lines.filter((l) => !Number.isFinite(l.day)), LAST = Number.MAX_SAFE_INTEGER, dated = lines.map((l) => (Number.isFinite(l.day) ? l : { ...l, day: LAST }));
  if (undated.length) notes.push(`${num(undated.length)} sales ${undated.length === 1 ? 'line' : 'lines'} with a net amount of ${money(plus(undated.map((l) => l.net)))} have no date. They count in the totals and are shown as "(no date)" in the profit by date.`);
  const dayKeys = new Set(dated.map((l) => l.day)), start = (t) => (t === LAST ? t : Date.UTC(new Date(t).getUTCFullYear(), new Date(t).getUTCMonth(), 1));
  const byMonth = dayKeys.size > 62, when = (l) => (byMonth ? start(l.day) : l.day), label = (t) => (t === LAST ? '(no date)' : byMonth ? monYear(new Date(t)) : fmtDay(new Date(t)));
  if (dated.length) {
    const rows = sortBy([...groupBy(dated, when)], (a, b) => a[0] - b[0]).map(([t, r]) => [t, add(r)]);
    tables.push(table(`Profit by ${byMonth ? 'month' : 'date'}`, [col(byMonth ? 'Month' : 'Date', 'text', 1.2), col('Units', 'num', 0.7), col('Sales', 'num'), col('Charges', 'num'), col('Net from Noon', 'num'), ...(all.open ? [col('Net without a cost', 'num')] : []), col('Product cost', 'num'), col('Gross profit', 'num'), col('GP %', 'num', 0.7)],
      rows.map(([t, x]) => [label(t), num(x.u), money(x.sale), money(x.net - x.sale), money(x.net), ...(all.open ? [money(x.openNet)] : []), any ? money(x.cost) : '', any ? money(x.gp) : '', any ? pct(x.gp, x.knownSale) : '']),
      `By transaction date.${all.open ? ' Gross profit is the net from Noon, less the net without a cost, less the product cost.' : ''}`));
    const pick = groupBy(dated, (l) => `${when(l)}\n${key(l.sku)}`), joined = pick.size > LIMIT && !byMonth;
    const groups = joined ? groupBy(dated, (l) => `${start(l.day)}\n${key(l.sku)}`) : pick;
    tables.push(table(DAILY, [col(byMonth || joined ? 'Month' : 'Date', 'text', 1.1), col('SKU', 'text', 1.3), col('Product', 'text', 2.4), col('Units', 'num', 0.7), col('Sales', 'num'), col('Charges', 'num'), col('Net from Noon', 'num'), col('Product cost', 'num'), col('Gross profit', 'num')],
      sortBy([...groups].map(([k, r]) => [Number(k.split('\n')[0]), r[0].sku, add(r)]), (a, b) => a[0] - b[0] || b[2].sale - a[2].sale)
        .map(([t, sku, x]) => [joined && t !== LAST ? monYear(new Date(t)) : label(t), sku || NONE, sku ? name(sku) : '', num(x.u), money(x.sale), money(x.net - x.sale), money(x.net), x.open ? '' : money(x.cost), gpOf(x)]),
      joined ? 'Shown by month, because there are too many days and items for one table. Choose a shorter period to see days.' : ''));
  }

  const used = new Set(lines.map((l) => l.from).filter(Boolean));
  if (used.has('Books stock')) notes.push(`${used.has('Purchases') ? 'Items that are not in the purchase report use' : 'There is no purchase report, so product cost uses'} the value per unit in the books stock.`);
  const otherCost = () => { const t = costTable(buy, books, COSTS[2], to, name); return plus(lines.filter((l) => l.cost !== null && l.u).map((l) => l.u * t.costOf(l.sku).unit)); };
  const twice = costed.filter((x) => x.rows.some((l) => l.u) && replaced(x.sku)).length;
  if (twice) notes.push(`Check the cost method: ${num(twice)} ${twice === 1 ? 'product' : 'products'} sold had opening stock at one cost and ${twice === 1 ? 'was' : 'were'} bought again at another. The purchase price is used for all their units. With "${COSTS[2]}" the gross profit would be ${money(all.net - all.openNet - otherCost())}. Ask the accountant which one is right.`);
  if (vat > 1) notes.push(`Sales and charges in the profit tables are divided by ${vat} to take out VAT. Product cost is used as it is in the file. The other tables show the amounts as in the files.`);
  else notes.push('Profit uses sales, charges and costs as they are in the files, with any VAT they include.');
  return {
    costOf, tables, choices: used.has('Purchases'), charts: [],
    flow: { units: all.u, sales: all.sale, fees: all.referral + all.shipping, other: all.other, net: all.net, share, costed: costed.length, products: products.length, ...(any ? { noCost: all.openNet, cost: all.cost, profit: all.gp, percent: pct(all.gp, all.knownSale) } : { noProfit: true }) },
    kpis: [[money_('Product cost'), any ? money(all.cost) : NO], [money_(all.open && any ? 'Gross profit, items with a cost' : 'Gross profit'), any ? money(all.gp) : NO], [all.open && any ? 'GP % of sales with a cost' : 'GP % of sales', any ? pct(all.gp, all.knownSale) : NO], ['Share of sales with a cost', share]],
  };
}
