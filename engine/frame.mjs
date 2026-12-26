// A small table (columns of values) and the grouping helpers the reports need.
import { valid } from './util.mjs';

export class Frame {
  /** cols: Map of column name to array of values. kinds: Map of column name to 'text' | 'id' | 'num' | 'date'. */
  constructor(names, cols, n, kinds = new Map(), attrs = {}) {
    this.names = names;
    this.cols = cols;
    this.n = n;
    this.kinds = kinds;
    this.attrs = attrs;
  }

  static fromRows(names, rows) {
    const cols = new Map();
    names.forEach((c, j) => cols.set(c, rows.map((r) => r[j])));
    return new Frame([...cols.keys()], cols, rows.length);
  }

  has(c) { return this.cols.has(c); }
  col(c) { return this.cols.get(c); }
  kind(c) { return this.kinds.get(c); }

  /** Rows as objects. Only for the small Noon files, where reading by column name is clearer. */
  recs() {
    return Array.from({ length: this.n }, (_, i) => {
      const r = {};
      for (const c of this.names) r[c] = this.cols.get(c)[i];
      return r;
    });
  }
}

/** Stacks tables with the same columns. */
export function concat(frames) {
  if (frames.length === 1) return frames[0];
  const names = [...new Set(frames.flatMap((f) => f.names))];
  const cols = new Map(names.map((c) => [c, []]));
  let n = 0;
  for (const f of frames) {
    for (const c of names) {
      const a = cols.get(c);
      if (f.has(c)) for (const v of f.col(c)) a.push(v);
      else for (let i = 0; i < f.n; i++) a.push(null);
    }
    n += f.n;
  }
  return new Frame(names, cols, n, frames[0].kinds, {});
}

export const cmp = (a, b) => (typeof a === 'number' && typeof b === 'number' ? a - b : a < b ? -1 : a > b ? 1 : 0);

/** Sorts a copy, keeping equal items in their original order. */
export const sortBy = (a, f) => a.map((v, i) => [v, i]).sort((x, y) => f(x[0], y[0]) || x[1] - y[1]).map((p) => p[0]);

/** Sum per key, keys in order, blank keys dropped. Adds with compensation, as pandas does. */
export function groupSum(keys, vals) {
  const m = new Map();
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (!valid(k)) continue;
    let g = m.get(k);
    if (!g) m.set(k, (g = { s: 0, c: 0 }));
    const v = vals[i];
    if (!valid(v)) continue;
    const y = v - g.c, t = g.s + y;
    g.c = t - g.s - y;
    g.s = t;
  }
  return [...m].map(([k, g]) => [k, g.s]).sort((a, b) => cmp(a[0], b[0]));
}

/** Number of rows per key, keys in order. */
export function groupSize(keys) {
  const m = new Map();
  for (const k of keys) if (valid(k)) m.set(k, (m.get(k) || 0) + 1);
  return [...m].sort((a, b) => cmp(a[0], b[0]));
}

/** Count of each value, most common first, ties in order of first appearance. */
export function valueCounts(vals) {
  const m = new Map();
  for (const v of vals) if (valid(v)) m.set(v, (m.get(v) || 0) + 1);
  return sortBy([...m], (a, b) => b[1] - a[1]);
}

export const nunique = (vals) => new Set(vals.filter(valid)).size;

/** Combines several [key, value] lists on their keys. Keys keep the order of the first list, then new ones in the order they appear. */
export function outerJoin(...lists) {
  const maps = lists.map((l) => new Map(l));
  const keys = [];
  const seen = new Set();
  for (const l of lists) for (const [k] of l) if (!seen.has(k)) { seen.add(k); keys.push(k); }
  return { keys, get: (k, i) => (maps[i].has(k) ? maps[i].get(k) : null) };
}

/** First row with each value of the key column. */
export function dropDuplicates(rows, key) {
  const seen = new Set();
  return rows.filter((r) => (seen.has(r[key]) ? false : (seen.add(r[key]), true)));
}

/** Rows in groups, in the order the keys first appear. */
export function groupBy(rows, key) {
  const g = new Map();
  for (const r of rows) { const k = key(r); if (!g.has(k)) g.set(k, []); g.get(k).push(r); }
  return g;
}
