// Compares the account of Noon in the books with what Noon's files say: statements add to the balance, payouts take from it.
import { sortBy } from './frame.mjs';
import { col, plus, table } from './parts.mjs';
import { fmtDay, money, parseDate, str, sum, valid } from './util.mjs';

const DAY = 86400000, NEAR = 31 * DAY;
const text = (v) => (valid(v) ? str(v).trim() : '');
const norm = (s) => text(s).toLowerCase().replace(/[^a-z0-9]+/g, '');
const dayOf = (v) => (text(v) ? Math.floor((parseDate(v, !/^\d{4}/.test(str(v)))?.getTime() ?? NaN) / DAY) * DAY : NaN);

export function receivables({ account, allSales, paid, within, from, limited, tol, check, tables, notes }) {
  // ---------- the books ----------
  const words = account.names.filter((c) => !['date', 'debit', 'credit', 'balance'].includes(c));
  let opening = 0, stated = null, undated = 0;
  const books = [];
  for (const r of account.recs()) {
    const all = words.map((c) => text(r[c])).filter(Boolean).join(' '), amount = r.debit - r.credit, day = dayOf(r.date);
    if (/opening\s*bal|balance\s*(b\/?f|brought)/i.test(all)) { opening += amount || r.balance || 0; continue; }
    if (/closing\s*bal|balance\s*(c\/?f|carried)/i.test(all)) { stated = Math.abs(amount || r.balance || 0); continue; }
    if (/^(grand\s*)?totals?\b/i.test(all) || (!amount && !all)) continue;
    if (!Number.isFinite(day)) { if (limited || !amount) { if (amount) undated++; continue; } }
    if (from !== null && day < from) { opening += amount; continue; }
    if (!within(day)) continue;
    books.push({ day, amount, all, label: text(r.voucher) || text(r.particulars) || all });
  }
  if (undated) notes.push(`${undated} entries in the Noon account have no date and could not be matched to the period.`);

  // ---------- Noon ----------
  const refs = new Map(), itemRef = new Map();
  for (const r of allSales) {
    const ref = text(r['Reference Nr']);
    if (!ref) continue;
    const x = refs.get(ref) ?? { label: ref, id: norm(ref), day: -Infinity, amounts: [], rows: [], what: 'Statement' };
    x.amounts.push(r.Total); if (r.day > x.day) x.day = r.day;
    refs.set(ref, x);
    if (norm(r['Item Nr'])) itemRef.set(norm(r['Item Nr']), x);
  }
  for (const x of refs.values()) x.amount = sum(x.amounts);
  const statements = [...refs.values()], payouts = paid.map((p) => ({ label: text(p['Reference Nr']) || 'Payout', id: norm(p['Reference Nr']), day: p.day, amount: p.Total, rows: [], what: 'Payout' }));
  const inPeriod = [...statements, ...payouts].filter((x) => within(x.day));
  const names = (list, all) => { const t = norm(all); return list.find((x) => x.id.length >= 4 && t.includes(x.id)); };
  const close = (x, b) => Math.abs(x.amount - b.amount) <= tol + 1e-9;

  // First by the reference written in the entry, then by the item number, then by the same amount near the same date.
  let rest = [];
  for (const b of books) {
    const st = () => names(inPeriod.filter((x) => x.what === 'Statement'), b.all) ?? b.all.split(/[\s,;|/]+/).map((w) => itemRef.get(norm(w))).find((x) => x && inPeriod.includes(x));
    // A receipt often quotes the statement it pays, so money coming in is tried as a payout first.
    const hit = names(inPeriod.filter((x) => x.what === 'Payout'), b.all) ?? (b.amount < 0 ? payouts.find((x) => inPeriod.includes(x) && !x.rows.length && close(x, b) && Math.abs(x.day - b.day) <= NEAR) : null) ?? st();
    if (hit) hit.rows.push(b); else rest.push(b);
  }
  rest = rest.filter((b) => {
    const near = sortBy(inPeriod.filter((x) => !x.rows.length && close(x, b) && Math.abs(x.day - b.day) <= NEAR), (p, q) => Math.abs(p.day - b.day) - Math.abs(q.day - b.day))[0];
    if (near) near.rows.push(b);
    return !near;
  });

  const rows = [
    ...inPeriod.map((x) => {
      const a = x.rows.length ? plus(x.rows.map((b) => b.amount)) : null, d = (a ?? 0) - x.amount;
      return { day: x.day, label: x.label, what: x.what, a, b: x.amount, d, st: a === null ? 'Missing in books' : Math.abs(d) <= tol + 1e-9 ? 'Matched' : 'Amount differs' };
    }),
    ...rest.map((b) => ({ day: b.day, label: b.label, what: 'Books entry', a: b.amount, b: null, d: b.amount, st: 'Not in Noon files' })),
  ];
  const moved = plus(inPeriod.map((x) => x.amount)), closing = opening + plus(books.map((b) => b.amount));
  check('Closing receivable from Noon', 'Books', closing, 'Noon', opening + moved, money, tol);
  if (stated !== null && !limited && Math.abs(stated - Math.abs(closing)) > tol) notes.push(`The Noon account shows a closing balance of ${money(stated)}, but its entries add up to ${money(closing)}. Check that the export is complete.`);
  notes.push(`Noon's files hold no opening balance, so the receivable starts from the books opening balance of ${money(opening)} on both sides.`);

  const why = [['Missing in books', 'Noon has it, the books do not'], ['Not in Noon files', 'The books have it, the Noon files do not'], ['Amount differs', 'Both have it, with different amounts'], ['Matched', 'Small differences within the limit']];
  tables.push(table('Why the receivable differs', [col('Reason', 'text', 1.6), col('Meaning', 'text', 2.8), col('Entries', 'num', 0.8), col('Effect on the difference', 'num', 1.4)],
    why.map(([st, m]) => { const g = rows.filter((r) => r.st === st); return [st, m, String(g.length), money(plus(g.map((r) => r.d)))]; }).filter((r) => r[0] !== 'Matched' || r[3] !== '0.00'),
    `The effects add up to the difference of ${money(closing - opening - moved)}.`));
  tables.push(table('Receivable entries: books vs Noon', [col('Date', 'text', 1), col('Reference', 'text', 2), col('Entry', 'text', 1), col('Books', 'num'), col('Noon', 'num'), col('Difference', 'num'), col('Status', 'status', 1.4)],
    sortBy(rows, (a, b) => (a.st === 'Matched') - (b.st === 'Matched') || Math.abs(b.d) - Math.abs(a.d)).map((r) => [Number.isFinite(r.day) ? fmtDay(new Date(r.day)) : '', r.label, r.what, r.a === null ? '' : money(r.a), r.b === null ? '' : money(r.b), money(r.d), r.st]),
    'Plus: Noon owes more. Minus: Noon has paid. An entry near the start or end of the period can belong to the next one.'));
}
