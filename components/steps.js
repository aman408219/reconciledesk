// The five questions a Noon report answers, in the order a person should go through them.
// Every check, problem and table of the report belongs to one of them.
import { issues } from './issues';
import { detailTables } from './findings';

// checks: names of the engine's checks. tables: its tables. proof: any of these means the step was really checked.
export const STEPS = [
  { key: 'sales', name: 'Sales and fees', ask: 'Do Noon’s weekly statements match its list of sales?', need: 'Add Noon’s weekly statements and its transaction report to check this.', good: 'Both show the same sales and fees.',
    checks: /^Weekly statements vs/, tables: ['Fees charged by Noon', 'Statement reconciliation', 'Statement charges by item'], proof: ['Statement reconciliation'] },
  { key: 'paid', name: 'Money from Noon', ask: 'Did Noon pay what its statements say?', need: 'Add Noon’s weekly statements and its transaction report to check this.', good: 'Every payout and balance agrees.',
    checks: /^(Closing receivable|Noon closing balance|FBN closing balance)/, tables: ['Bank payouts vs statements', 'Noon account roll-forward', 'Receivable entries: books vs Noon', 'Why the receivable differs'], proof: ['Bank payouts vs statements'] },
  { key: 'cost', name: 'Product cost', ask: 'Do we know what every sold product cost you?', need: 'Add your purchase report to check this and to see the profit.', good: 'Every product sold has a cost.',
    checks: /^$/, tables: ['Sales without a product cost'], proof: [] },
  { key: 'stock', name: 'Stock', ask: 'Is the right number of units in Noon’s warehouse?', need: 'Add Noon’s inventory for the first and the last day, and its stock movements, to check this.', good: 'The stock agrees.',
    checks: /^(Books stock lines|Opening stock|Deliveries vs)/, tables: ['Stock by date', 'Stock differences by date and SKU', 'Opening stock differences by SKU', 'Delivery differences by SKU', 'Stock movements in Noon', 'Unexplained stock movement by SKU', 'Stock movements by reason code', 'Lost and found by SKU', 'Lost and found movements'], proof: [] },
  { key: 'units', name: 'Shipped and returned items', ask: 'Was every item that left the warehouse billed, and every return refunded?', need: 'Add Noon’s stock movements and its transaction report to check this.', good: 'Shipped, billed and returned items agree.',
    checks: /^(Items shipped|Items returned|Stock used)/, tables: ['Shipments and sales that do not match', 'Returned items billed at zero', 'Returns and refunds that do not match', 'Stock used vs units sold by SKU'], proof: [] },
];

/** The step a table belongs to, or 'profit' for the tables of the result itself. */
export const stepOfTable = (title) => STEPS.find((s) => s.tables.includes(title))?.key ?? 'profit';

/** Each step with what is wrong (open), what agrees (agreed) and its state: 'look', 'ok' or 'none' when no file could answer it. */
export function steps(report, v) {
  const all = issues(report, v), titles = new Set(detailTables(report).map((t) => t.title));
  const keyOf = (x) => x.step ?? (x.check ? STEPS.find((s) => s.checks.test(x.check))?.key : STEPS.find((s) => s.tables.includes(x.source))?.key) ?? (x.group === 'stock' ? 'stock' : 'sales');
  return STEPS.map((s) => {
    const open = all.open.filter((x) => keyOf(x) === s.key), agreed = all.agreed.filter((c) => s.checks.test(c.name));
    const known = s.key === 'cost' ? report.flow?.profit !== undefined : agreed.length > 0 || s.proof.some((t) => titles.has(t));
    return { ...s, open, agreed, state: open.length ? 'look' : known ? 'ok' : 'none' };
  });
}

/** The steps as a list to go through: every thing to check is a stop of its own, and what agrees in a step is one stop. */
export const stops = (list) => list.flatMap((step, i) => {
  const at = (kind, title, x) => ({ kind, title, x, step, no: i + 1 }), n = step.agreed.length;
  if (step.state === 'none') return [at('none', 'Files are missing')];
  return [...step.open.map((x) => at('look', x.title, x)), ...(n || !step.open.length ? [at('ok', n ? `${n} ${n === 1 ? 'check agrees' : 'checks agree'}` : step.good.replace(/\.$/, ''))] : [])];
});
