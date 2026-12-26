// Small helpers shared by the engine: errors, number and date formatting, number parsing.

/** A problem to show to the person uploading. */
export class UserError extends Error {}

export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const p2 = (n) => String(n).padStart(2, '0');

export const blank = (v) => v == null || (typeof v === 'number' && Number.isNaN(v)) || String(v).trim() === '';
export const valid = (v) => v != null && !(typeof v === 'number' && Number.isNaN(v));

// ---------- text ----------
export function isoDateTime(d) {
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`;
}

/** Text of any cell value. null is "None", as the old Python engine showed it. */
export function str(v) {
  if (v == null) return 'None';
  if (typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? 'True' : 'False';
  if (typeof v === 'number') return Number.isInteger(v) && Math.abs(v) >= 1e21 ? BigInt(v).toString() : String(v);
  if (v instanceof Date) return isoDateTime(v);
  return String(v);
}

// ---------- number formatting ----------
const group = (s) => s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** Like Python's f'{v:,.{d}f}': exact decimal rounding, and exact halves go to the even digit. */
export function fixed(v, d) {
  if (!Number.isFinite(v)) return Number.isNaN(v) ? 'nan' : v > 0 ? 'inf' : '-inf';
  const a = Math.abs(v);
  let s = a.toFixed(d);
  const t = a * 2 ** (d + 1);
  if (a < 1e15 && Number.isInteger(t) && t % 2 === 1) {
    const n = Math.floor(a * 10 ** d);
    s = ((n % 2 === 0 ? n : n + 1) / 10 ** d).toFixed(d);
  }
  const [i, f] = s.split('.');
  return (v < 0 && /[1-9]/.test(s) ? '-' : '') + group(i) + (f ? '.' + f : '');
}
export const money = (v) => fixed(v, 2);
export const num = (v) => (Math.abs(v - Math.round(v)) < 1e-9 ? fixed(v, 0) : fixed(v, 2));
export const int = (n) => group(String(Math.trunc(n)));

// ---------- reading numbers ----------
const CUR = /^(aed|inr|usd|sar|rs\.?|₹|\$|€|£)\s*|\s*(aed|inr|usd|sar|%)$/gi;
const PLAIN = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

/** "1,200.50", "(300)", "AED 40", "12%" all become numbers. Anything else is null. */
export function toNumber(v) {
  if (typeof v === 'boolean' || blank(v)) return null;
  if (typeof v === 'number') return v;
  if (v instanceof Date) return null;
  let s = String(v).trim();
  const neg = s.startsWith('(') && s.endsWith(')');
  s = s.replace(/^[()]+|[()]+$/g, '').replace(CUR, '').trim();
  // "1.234,50" and "12,5": a comma with one or two digits after it is a decimal comma. Thousands always have three.
  s = /^[+-]?(\d{1,3}(\.\d{3})+|\d+),\d{1,2}$/.test(s) ? s.replaceAll('.', '').replace(',', '.') : s.replaceAll(',', '');
  if (!PLAIN.test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return neg ? -n : n;
}

// ---------- reading dates ----------
function make(y, m, d, H = 0, M = 0, S = 0) {
  if (m < 1 || m > 12 || d < 1 || d > 31 || H > 23 || M > 59 || S > 60) return null;
  const t = new Date(Date.UTC(y, m - 1, d, H, M, S));
  return t.getUTCMonth() === m - 1 ? t : null;
}
const year = (s) => {
  const y = +s;
  if (s.length > 2) return y;
  const now = new Date().getUTCFullYear();
  let full = Math.floor(now / 100) * 100 + y;
  if (full > now + 50) full -= 100;
  else if (full <= now - 50) full += 100;
  return full;
};
const clock = (h, mi, s, ap) => {
  let H = +(h || 0);
  if (ap) H = (H % 12) + (/p/i.test(ap) ? 12 : 0);
  return [H, +(mi || 0), +(s || 0)];
};
const TIME = '(?:[ T]+(\\d{1,2}):(\\d{2})(?::(\\d{2})(?:[.,]\\d+)?)?\\s*([AP]M)?)?';
const ISO = new RegExp(`^(\\d{4})[-/.](\\d{1,2})[-/.](\\d{1,2})${TIME}\\s*(?:Z|[+-]\\d{2}:?\\d{2})?$`, 'i');
const NUMERIC = new RegExp(`^(\\d{1,2})[-/.](\\d{1,2})[-/.](\\d{2,4})${TIME}$`, 'i');
const NAMED = new RegExp(`^(\\d{1,2})[- ]+([A-Za-z]{3,9})\\.?[- ,]+(\\d{2,4})${TIME}$`, 'i');
const US_NAMED = new RegExp(`^([A-Za-z]{3,9})\\.? +(\\d{1,2}),? +(\\d{2,4})${TIME}$`, 'i');
const monthOf = (name) => MON.findIndex((x) => x.toLowerCase() === name.slice(0, 3).toLowerCase()) + 1;

/** Reads the date formats people use in sheets. Returns a Date in UTC, or null. */
export function parseDate(v, dayfirst) {
  if (v instanceof Date) return v;
  const s = String(v).trim();
  let m;
  if ((m = ISO.exec(s))) return make(+m[1], +m[2], +m[3], ...clock(m[4], m[5], m[6], m[7]));
  if ((m = NUMERIC.exec(s))) {
    let day = +(dayfirst ? m[1] : m[2]), mon = +(dayfirst ? m[2] : m[1]);
    if (mon > 12 && day <= 12) [day, mon] = [mon, day];
    return make(year(m[3]), mon, day, ...clock(m[4], m[5], m[6], m[7]));
  }
  if ((m = NAMED.exec(s)) && monthOf(m[2])) return make(year(m[3]), monthOf(m[2]), +m[1], ...clock(m[4], m[5], m[6], m[7]));
  if ((m = US_NAMED.exec(s)) && monthOf(m[1])) return make(year(m[3]), monthOf(m[1]), +m[2], ...clock(m[4], m[5], m[6], m[7]));
  return null;
}

export const fmtDay = (d, withYear = true) => `${p2(d.getUTCDate())}-${MON[d.getUTCMonth()]}${withYear ? '-' + d.getUTCFullYear() : ''}`;
export const dayMon = (d) => `${p2(d.getUTCDate())} ${MON[d.getUTCMonth()]}`;
export const monYear = (d) => `${MON[d.getUTCMonth()]} ${p2(d.getUTCFullYear() % 100)}`;

// ---------- sums, the way numpy and pandas add ----------
function pairwise(a, lo, n) {
  if (n < 8) {
    let r = 0;
    for (let i = 0; i < n; i++) r += a[lo + i];
    return r;
  }
  if (n <= 128) {
    const r = a.slice(lo, lo + 8);
    let i = 8;
    for (; i < n - (n % 8); i += 8) for (let j = 0; j < 8; j++) r[j] += a[lo + i + j];
    let res = r[0] + r[1] + (r[2] + r[3]) + (r[4] + r[5] + (r[6] + r[7]));
    for (; i < n; i++) res += a[lo + i];
    return res;
  }
  let n2 = Math.floor(n / 2);
  n2 -= n2 % 8;
  return pairwise(a, lo, n2) + pairwise(a, lo + n2, n - n2);
}

/** Sum that skips blanks, adding in the same order as pandas so totals match to the last digit. */
export function sum(a) {
  const x = new Float64Array(a.length);
  for (let i = 0; i < a.length; i++) x[i] = valid(a[i]) ? a[i] : 0;
  return pairwise(x, 0, x.length);
}
export const count = (a) => a.reduce((n, v) => n + (valid(v) ? 1 : 0), 0);
export const mean = (a) => sum(a) / count(a);
export const minOf = (a) => a.reduce((m, v) => (valid(v) && (m === null || v < m) ? v : m), null);
export const maxOf = (a) => a.reduce((m, v) => (valid(v) && (m === null || v > m) ? v : m), null);
