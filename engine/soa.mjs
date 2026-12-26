// The account Noon keeps for the seller. The balances are on the Statement of Account (SOA), a PDF, so a person types them in.
import { sortBy } from './frame.mjs';
import { col, table } from './parts.mjs';
import { money, toNumber } from './util.mjs';

/** The figures a person can type in, with their labels. */
export const SOA = [['soa_open', 'Noon opening balance'], ['soa_close', 'Noon closing balance'], ['fbn_open', 'FBN opening balance'], ['fbn_fees', 'FBN charges'], ['fbn_close', 'FBN closing balance']];
export const typed = (opt) => Object.fromEntries(SOA.map(([k]) => [k, toNumber(opt[k])]));

/**
 * Uses each payout on the oldest open amount first: the opening balance, then the statements by date.
 * payouts: [{ ref, amount, day }], statements: [{ ref, total, day }]. A rest within the limit is rounding and is not carried to the next one.
 */
export function oldestFirst(payouts, statements, opening, tol) {
  const open = [...(opening ? [{ ref: 'Opening balance', left: opening, day: -Infinity }] : []), ...sortBy(statements, (a, b) => a.day - b.day).map((s) => ({ ref: s.ref, left: s.total, day: s.day }))], rows = [];
  for (const p of sortBy(payouts, (a, b) => a.day - b.day)) {
    let rest = p.amount, done = false;
    while (!done && open.length && open[0].day <= p.day) {
      const [x] = open, whole = Math.abs(rest - x.left) <= tol, used = whole ? rest : Math.min(rest, x.left);
      rows.push([p.ref, money(used), x.ref, money(x.left), whole ? money(rest - x.left) : '', 'Matched']);
      rest -= used; x.left -= used;
      done = whole || rest < 0.005;
      if (whole || x.left < 0.005) open.shift();
    }
    if (!done) rows.push([p.ref, money(rest), '-', '', '', 'Paid more than was open']);
  }
  for (const x of open) rows.push(['-', '', x.ref, money(x.left), '', 'Not matched to payout']);
  return rows;
}

/** From the opening to the closing balance, for the Noon account and for FBN. lines: number of amounts that Noon rounded one by one. */
export function rollForward({ t, sales, fees, other, paid, lines, cur, tol, check, tables, notes }) {
  const { soa_open: a, soa_close: z, fbn_open: fa, fbn_fees: ff, fbn_close: fz } = t;
  if (a === null && fa === null) return;
  const noon = a === null ? null : a + sales + fees + other - paid, charge = Math.abs(ff ?? 0), fbn = fa === null ? null : fa - charge, show = (v) => (v === null ? '' : money(v));
  const row = (name, x, y) => [name, show(x), show(y)], on = (v) => (noon === null ? null : v), diff = (x, y) => (x === null || y === null ? null : x - y);
  tables.push(table('Noon account roll-forward', [col('Line', 'text', 3), col(cur('Noon account'), 'num'), col(cur('FBN account'), 'num')], [
    row('Opening balance, from the SOA', a, fa), row('Net proceeds', on(sales), null), row('Noon fees', on(fees), null), ...(Math.abs(other) > 0.004 ? [row('Storage, compensation and other', on(other), null)] : []),
    row('FBN charges, from the SOA', null, fa === null ? null : -charge), row('Paid to bank', on(-paid), null), row('Expected closing balance', noon, fbn), row('Closing balance on the SOA', z, fz), row('Difference', diff(noon, z), diff(fbn, fz)),
  ], 'The balances from the SOA were typed in by a person. The other lines come from the transaction report. VAT is already in its amounts, so it is not a line of its own.'));
  if (noon !== null && z !== null) {
    check('Noon closing balance', 'Expected', noon, 'SOA', z, money, tol);
    const d = Math.abs(noon - z), most = lines * 0.005;
    if (d > 0.004 && d <= most) notes.push(`The expected Noon closing balance is ${money(d)} away from the SOA. Noon rounds VAT on each line in the files and once on the SOA. For ${lines} charges that can add up to ${money(most)}, so rounding can explain it.`);
  }
  if (fbn !== null && fz !== null) check('FBN closing balance', 'Expected', fbn, 'SOA', fz, money, tol);
  if (charge) notes.push(`FBN charges of ${money(charge)} are only on the SOA, without an item. They are not in the gross profit.`);
}
