// Pieces that every report is built from: tables, their columns, and the text of a cell.
import { sortBy } from './frame.mjs';
import { fmtDay, num, valid } from './util.mjs';

export const col = (name, kind = 'text', w = 1) => ({ name, kind, w });
export const table = (title, cols, rows, note = '') => ({ title, cols, rows, note });
export const plus = (a) => a.reduce((s, v) => s + v, 0);
export const cellText = (v) => (!valid(v) ? '' : v instanceof Date ? fmtDay(v) : typeof v === 'number' ? num(v) : String(v));

/** Largest n slices plus Other. Pies cannot show negatives, so those are left out. */
export function topOther(pairs, n = 5) {
  const p = sortBy(pairs.filter(([, v]) => v > 0).map(([k, v]) => [String(k), Number(v)]), (a, b) => b[1] - a[1]);
  if (p.length <= n + 1) return p;
  return [...p.slice(0, n), ['Other', plus(p.slice(n).map((x) => x[1]))]];
}
