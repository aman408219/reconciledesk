// Turns the checks and tables of a Noon report into things to check: what is wrong, by how much, what to do, and where the rows are.
import { detailTables, isOk, problemCount, statusCol, tableForCheck, toNum } from './findings';

const more = (c, yes, no) => (toNum(c.diff) > 0 ? yes : no);
// The boxes to fill in are under "Change", so the advice comes with a button that opens them.
const BALANCES = { label: 'Type in the balances', field: 'soa_open' };

// [check, group, unit, sentence, tables that belong to it and get a link of their own, what to do about it, a button for it]
const CHECKS = [
  [/^Weekly statements vs/, 'money', '', (c) => `Noon’s statements are ${more(c, 'higher', 'lower')} than the transactions`, ['Statement charges by item'], 'Check that both files cover the same days, then look at the lines that differ.'],
  [/^Closing receivable/, 'money', '', (c) => `Your books say Noon owes ${more(c, 'more', 'less')} than Noon’s files show`, ['Why the receivable differs'], 'Ask the bookkeeper to add or correct the entries that differ.'],
  [/^Noon closing balance/, 'money', '', (c) => `Noon’s account should close ${more(c, 'higher', 'lower')} than the SOA shows`, ['Noon account roll-forward'], 'Check the balances you typed in against the SOA, and that both cover the same period.', { ...BALANCES, label: 'Check the balances' }],
  [/^FBN closing balance/, 'money', '', (c) => `The FBN account should close ${more(c, 'higher', 'lower')} than the SOA shows`, ['Noon account roll-forward'], 'Check the balances you typed in against the SOA, and that both cover the same period.', { label: 'Check the balances', field: 'fbn_open' }],
  [/^Books stock lines/, 'stock', 'unit', () => 'The stock lines in your books do not add up to their total', [], 'Ask the bookkeeper to check the stock file.'],
  [/^Opening stock, /, 'stock', 'unit', (c) => `Your books start with ${more(c, 'more', 'less')} stock than Noon`, [], 'Compare your stock list with Noon’s inventory for that day, and correct the side that is wrong.'],
  [/^Opening stock \+/, 'stock', 'unit', (c) => more(c, 'Units are missing from the closing stock', 'Closing stock is higher than the movements explain'), ['Stock by date', 'Stock differences by date and SKU'], 'Ask Noon what happened to these units. Its stock movements do not explain them.'],
  [/^Deliveries vs/, 'stock', 'unit', (c) => `Noon received ${more(c, 'less', 'more')} than you delivered`, [], 'Compare your delivery notes with what Noon received.'],
  [/^Items shipped/, 'stock', 'item', (c) => `${more(c, 'More', 'Fewer')} items were shipped than billed`, [], 'Look for these orders in the next statement. If they are not there, ask Noon.'],
  [/^Items returned/, 'stock', 'item', (c) => `${more(c, 'More', 'Fewer')} items came back than were refunded`, [], 'Look for the refund in the next statement. If it is not there, ask Noon.'],
  [/^Stock used/, 'stock', 'unit', (c) => `${more(c, 'More', 'Fewer')} units left the stock than were sold`, [], 'Look for shipped items that were not billed yet, and for lost units, in these products.'],
];

const TODO = 'Open the rows and check them one by one.';
const col = (t, name) => t.cols.findIndex((c) => c.name.startsWith(name));
const total = (t, rows, name) => rows.reduce((n, r) => n + toNum(r[col(t, name)]), 0);
const money = (v) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), int = (v) => v.toLocaleString('en-US');
const some = (n, word) => `${int(n)} ${word}${n === 1 ? '' : 's'}`;

/** How many rows have each status. */
function byStatus(t, rows) {
  const s = statusCol(t), counts = new Map();
  if (s < 0) return [['Rows to check', int(rows.length)]];
  rows.forEach((r) => counts.set(r[s], (counts.get(r[s]) ?? 0) + 1));
  return [...counts].map(([k, n]) => [k, int(n)]);
}

// Rows can differ while their totals agree, because a plus and a minus cancel out.
const hidden = (group, what, diff, plus, minus, todo) => (t, rows) => {
  const each = rows.map((r) => toNum(r[col(t, diff)])), up = each.filter((d) => d > 0).reduce((n, d) => n + d, 0), down = -each.filter((d) => d < 0).reduce((n, d) => n + d, 0);
  return { group, title: `${some(rows.length, 'product')} ${rows.length === 1 ? 'differs' : 'differ'} ${what}`, detail: 'The totals agree, but these products do not.', todo, facts: [['Products', int(rows.length)], [plus, some(up, 'unit')], [minus, some(down, 'unit')]] };
};

// Tables that no failed check leads to. rows: the ones that need attention.
const TABLES = {
  'Opening stock differences by SKU': hidden('stock', 'in the opening stock', 'Diff.', 'More in your books', 'More at Noon', 'Compare your stock list with Noon’s inventory for that day, and correct the side that is wrong.'),
  'Unexplained stock movement by SKU': hidden('stock', 'in the closing stock', 'Unexpl.', 'Missing', 'Too many', 'Ask Noon what happened to these units. Its stock movements do not explain them.'),
  'Delivery differences by SKU': hidden('stock', 'between delivered and received', 'Diff.', 'Not received', 'Received, not delivered', 'Check if a delivery was booked under the wrong product.'),
  'Stock used vs units sold by SKU': hidden('stock', 'between stock used and units sold', 'Diff.', 'Used, not sold', 'Sold, not used', 'Look for shipped items that were not billed yet, and for lost units, in these products.'),
  'Shipments and sales that do not match': () => ({ group: 'stock', title: 'Some items were shipped or billed, but not both', detail: 'The totals agree, but these items do not.', todo: 'Look for these orders in the next statement. If they are not there, ask Noon.' }),
  'Returns and refunds that do not match': () => ({ group: 'stock', title: 'Some items were returned or refunded, but not both', detail: 'The totals agree, but these items do not.', todo: 'Look for the refund in the next statement. If it is not there, ask Noon.' }),
  'Sales without a product cost': (t, rows) => {
    const amount = money(total(t, rows, 'Sales')), blank = rows.filter((r) => r[statusCol(t)] === 'No SKU').length, n = rows.length - blank;
    const facts = [...(n ? [['Products', int(n)]] : []), ['Units sold', int(total(t, rows, 'Units'))], ['Sales', amount], ['Net from Noon', money(total(t, rows, 'Net from Noon'))]];
    if (!n) return { group: 'money', title: 'Some sales have no SKU', detail: 'They are left out of the profit, because the app cannot tell which product was sold.', todo: 'Find these orders in Noon, and fill in the SKU in the file.', amount, facts };
    return { group: 'money', title: `${some(n, 'product')} ${n === 1 ? 'has' : 'have'} no confirmed cost`, detail: `These sales${blank ? ', and some with no SKU,' : ''} are left out of the profit until their cost is confirmed.`, todo: 'Ask the bookkeeper for the purchase price, under the same SKU that Noon uses.', amount, facts };
  },
  'Bank payouts vs statements': (t, rows) => {
    const unpaid = rows.filter((r) => r[statusCol(t)] === 'Not matched to payout'), loose = rows.filter((r) => !unpaid.includes(r)), open = money(total(t, unpaid, 'Statement total')), paid = money(total(t, loose, 'Paid'));
    const facts = [...(unpaid.length ? [[`${some(unpaid.length, 'statement')} without a payout`, open]] : []), ...(loose.length ? [[`${some(loose.length, 'payout')} without a statement`, paid]] : [])], todo = 'Type in the opening balance from Noon’s Statement of Account. It shows what each payout pays.';
    if (unpaid.length && loose.length) return { group: 'money', title: 'Some payouts and statements do not match', detail: 'Their amounts are not the same, so the app cannot tell which payout pays which statement.', todo, act: BALANCES, facts };
    return unpaid.length ? { group: 'money', title: `${some(unpaid.length, 'statement')} ${unpaid.length === 1 ? 'has' : 'have'} no payout yet`, detail: 'No bank payout in these files matches the statement total.', todo: 'Look for this money in your bank account, or wait for Noon’s next payout.', amount: open, facts }
      : { group: 'money', title: `${some(loose.length, 'payout')} ${loose.length === 1 ? 'matches' : 'match'} no statement`, detail: 'A payout can cover an earlier period or several statements.', todo, act: BALANCES, amount: paid, facts };
  },
  'Statement charges by item': (t, rows) => {
    const each = rows.map((r) => toNum(r[col(t, 'Difference')])), sum = (some) => money(Math.abs(some.reduce((n, d) => n + d, 0)));
    return { group: 'money', title: `${some(rows.length, 'charge')} ${rows.length === 1 ? 'differs' : 'differ'} between statement and transactions`, detail: 'The totals agree, but these lines do not.', todo: 'Ask Noon which amount is right.', facts: [['Lines', int(rows.length)], ['Higher in the statement', sum(each.filter((d) => d > 0))], ['Lower in the statement', sum(each.filter((d) => d < 0))]] };
  },
  'Lost and found by SKU': (t, rows) => {
    const known = rows.filter((r) => r[col(t, 'Value at cost')] !== ''), gone = total(t, rows, 'Still missing'), worth = known.length ? money(total(t, known, 'Value at cost')) : 'Not known';
    return { group: 'stock', title: 'Lost units have no full compensation', detail: known.length && known.length < rows.length ? `${some(rows.length - known.length, 'product')} of these ${rows.length - known.length === 1 ? 'has' : 'have'} no known cost.` : '', todo: 'Check Noon’s rules, then ask Noon to pay for these units.', amount: int(gone), unit: 'unit', facts: [['Still missing', some(gone, 'unit')], ['What they cost you', worth], ['Paid by Noon', money(total(t, rows, 'Compensation'))]] };
  },
};

/** The report says in a note when another cost method would give another profit. That is a choice for the accountant, so it belongs with the things to check. */
export const COST_NOTE = /^Check the cost method: ([\d,]+) products? .* With "(.+?)" the gross profit would be (-?[\d,.]+)\. /;

function costChoice(report, tables) {
  const [, n, other, profit] = report.notes.map((x) => x.match(COST_NOTE)).find(Boolean) ?? [];
  if (!n || report.flow?.profit === undefined) return [];
  return [{ step: 'cost', group: 'money', unit: '', also: [], title: 'Two ways to count the cost give different profits', detail: `${n} ${n === '1' ? 'product was' : 'products were'} in stock at one price, and bought again at another.`, todo: 'Ask your accountant which way is right, then choose it here.', act: { label: 'Change the cost method', field: 'cost' },
    choice: [[report.controls?.cost ?? 'Purchase price', money(report.flow.profit), true], [other, profit, false]], amount: '', table: tables.findIndex((t) => t.title === 'Profit by item'), count: 0 }];
}

/**
 * { open, agreed }. agreed: the checks that are fine. Each thing in open has a title, a detail, what to do (todo) and sometimes a button for it (act),
 * the table with its rows and how many need attention (count), more tables (also), and its figures: sides for a check, else facts or choice.
 */
export function issues(report, v) {
  const tables = detailTables(report), open = [], used = new Set(), canType = report.controls?.account?.length > 0;
  for (const c of report.checks.filter((x) => !x.ok)) {
    const [, group, unit, say, extra, todo, act] = CHECKS.find(([re]) => re.test(c.name)) ?? [null, 'money', '', (x) => x.name, [], TODO];
    const table = tableForCheck(report, c);
    const also = extra.map((title) => tables.findIndex((t) => t.title === title)).filter((i) => i >= 0 && (problemCount(tables[i]) || statusCol(tables[i]) < 0)).map((i) => ({ table: i, title: tables[i].title, count: problemCount(tables[i]) }));
    also.forEach((a) => used.add(a.table));
    open.push({ check: c.name, group, unit, todo, act, title: say(c), detail: '', sides: c, amount: c.diff.replace('-', ''), table, count: table < 0 ? 0 : problemCount(tables[table]), also });
  }
  for (const o of v.others.filter((x) => !used.has(x.table))) {
    const t = tables[o.table], s = statusCol(t), rows = s < 0 ? t.rows : t.rows.filter((r) => !isOk(r[s]));
    const own = TABLES[o.title]?.(t, rows) ?? { group: /stock|deliver|ship|return|lost/i.test(o.title) ? 'stock' : 'money', title: o.title, detail: `${some(o.count, 'row')} ${o.count === 1 ? 'needs' : 'need'} attention` };
    open.push({ source: o.title, unit: '', also: [], todo: TODO, facts: byStatus(t, rows), ...own, table: o.table, count: o.count });
  }
  open.push(...costChoice(report, tables));
  return { open: open.map((x) => (canType || x.act?.field === 'cost' ? x : { ...x, act: undefined })).sort((a, b) => toNum(b.amount) - toNum(a.amount)), agreed: report.checks.filter((c) => c.ok) };
}
