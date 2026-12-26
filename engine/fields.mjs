// The Noon and books files the app knows: which columns each one needs, and the other names those columns go by.
import { blank, parseDate, str, toNumber } from './util.mjs';

// The seller's own code. Noon's code for the same item, such as N70350004V-1, is read next to it: noon_sku or source_sku.
const SKU = ['partner_sku', 'partner skus', 'psku', 'seller_sku', 'sku', 'sku code', 'item code', 'article', 'article no', 'article number', 'article code', 'material code', 'product code'];
const TITLE = ['title', 'product', 'product name', 'product title', 'item name', 'item description', 'description'];

// need: fields that must be there. For a purchase report, one of the pairs in "either" is needed as well.
export const KINDS = {
  transactions: {
    about: 'Noon transaction report or weekly statement: one line for each item sold, refunded or paid out, with the sale price, each charge and the net amount',
    need: ['Reference Nr', 'Transaction Type', 'Item Nr', 'Net Proceeds', 'Total'],
    num: ['Net Proceeds', 'Total'], date: ['Transaction Date', 'Order Date'],
    fields: {
      'Reference Nr': ['reference number', 'reference no', 'statement reference', 'statement reference number', 'statement nr', 'statement number', 'statement no'],
      'Transaction Type': [], 'Item Nr': ['item number', 'item no'], 'Net Proceeds': [], Total: ['total amount', 'net amount'],
      'Transaction Date': ['statement date'], 'Order Date': [], 'Partner SKU': SKU, noon_sku: ['skus', 'noon skus'], Title: TITLE, Family: ['product family'], Currency: ['currency code'],
    },
  },
  inventory: {
    about: 'Noon stock count: units held for each item at the end of a day',
    need: ['close_date', 'inventory_type', 'qty', 'sku'], num: ['qty'], date: ['close_date'],
    fields: { close_date: ['closing date', 'snapshot date'], inventory_type: ['stock type'], qty: ['quantity', 'closing qty', 'closing quantity'], sku: SKU, title: TITLE },
  },
  ledger: {
    about: 'Noon stock movements: one line for each shipment, return, receipt, adjustment or lost and found item',
    need: ['posted_date', 'transaction_type', 'quantity', 'sku'], num: ['quantity'], date: ['posted_date'],
    fields: {
      posted_date: ['posting date', 'movement date'], transaction_type: ['movement type'], quantity: ['qty'], sku: SKU, noon_sku: ['sku'], title: TITLE,
      item_nr: ['item number', 'item no'], reason_code: ['reason', 'movement reason'], reason_text: ['reason description', 'reason code description', 'reason name'],
    },
  },
  inbound: {
    about: 'Noon received stock: units expected and accepted for each delivery to the warehouse',
    need: ['asn', 'received_qty', 'qty_expected'], num: ['received_qty', 'qty_expected', 'qc_failed_qty'], date: ['received_date'],
    fields: {
      asn: ['asn number', 'asn nr'], received_qty: ['received quantity', 'accepted qty', 'accepted quantity'], qty_expected: ['expected qty', 'expected quantity'],
      qc_failed_qty: ['qc failed quantity', 'rejected qty'], sku: SKU, source_sku: ['sku'], title: TITLE,
      received_date: ['asn_completed_at', 'received at', 'grn date', 'completed date', 'receiving date', 'asn date'],
    },
  },
  purchase: {
    about: 'Purchase report: what each item cost to buy, as a price for one unit, or as a quantity with an amount',
    need: ['sku'], either: [['unit_cost'], ['qty', 'amount']], num: ['unit_cost', 'qty', 'amount'], date: ['date'],
    fields: {
      sku: SKU, title: TITLE,
      unit_cost: ['unit cost', 'cost price', 'purchase price', 'purchase rate', 'landed cost', 'cost per unit', 'unit purchase price', 'average cost', 'cost', 'rate', 'price', 'unit price'],
      qty: ['quantity', 'units', 'purchase qty', 'purchased qty', 'purchase quantity', 'received qty'],
      amount: ['purchase amount', 'purchase value', 'total cost', 'net amount', 'total amount', 'value', 'total'],
      date: ['purchase date', 'invoice date', 'bill date', 'voucher date', 'grn date', 'document date'],
    },
    // Words such as "rate" and "amount" are in many files, so the file must also speak of buying.
    hint: /purchas|supplier|vendor|\bgrn\b|landed|cost/i,
  },
  account: {
    about: 'The account of Noon in the books (accounts receivable ledger): dated entries with debit and credit',
    need: ['date', 'debit', 'credit'], num: ['debit', 'credit', 'balance'], date: ['date'],
    fields: {
      date: ['posting date', 'voucher date', 'document date', 'transaction date'], debit: ['debit amount', 'dr'], credit: ['credit amount', 'cr'],
      balance: ['running balance', 'cumulative balance'], voucher: ['voucher no', 'voucher number', 'vch no', 'document no', 'document number', 'doc no', 'reference', 'reference no', 'ref'],
      particulars: ['description', 'narration', 'details', 'remarks', 'memo', 'account'], kind: ['voucher type', 'vch type', 'document type'],
    },
    // A bank statement has the same columns.
    hint: /noon|receivable|ledger|debtor|customer account/i,
  },
};

const norm = (s) => (blank(s) ? '' : str(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''));

/** Finds each field of a kind in a header row. Returns { field: column number }. The exact name wins, then the other names in order. */
function match(head, kind) {
  const names = head.map(norm), used = new Set(), at = {};
  const take = (field, name) => {
    const i = names.findIndex((x, j) => x && x === norm(name) && !used.has(j));
    if (i >= 0) { at[field] = i; used.add(i); }
    return i >= 0;
  };
  const { fields } = KINDS[kind];
  // SKU first: a file can hold Noon's own SKU next to the partner SKU, and a plain "sku" is the partner SKU only when there is no other.
  for (const f of Object.keys(fields)) if (fields[f] === SKU) SKU.some((n) => take(f, n));
  for (const f of Object.keys(fields)) if (!(f in at)) take(f, f);
  for (const f of Object.keys(fields)) if (!(f in at)) fields[f].some((n) => take(f, n));
  return at;
}

export const complete = (at, kind) => KINDS[kind].need.every((f) => f in at) && (KINDS[kind].either?.some((g) => g.every((f) => f in at)) ?? true);

/** Looks for a known header in the first rows of a sheet. Returns { kind, row, at } or null. */
export function findKind(rows, name) {
  const top = rows.slice(0, 15);
  const around = [name, ...top.flat().filter((v) => typeof v === 'string')].join(' ');
  for (const kind of Object.keys(KINDS)) {
    if (KINDS[kind].hint && !KINDS[kind].hint.test(around)) continue;
    for (let row = 0; row < top.length; row++) {
      const at = match(top[row], kind);
      if (complete(at, kind)) return { kind, row, at };
    }
  }
  return null;
}

/** Checks a match that did not come from the names above, against the values in the file. Returns the problem, or ''. */
export function problemWith(rows, { kind, row, at }) {
  if (!KINDS[kind]) return 'an unknown kind of file';
  if (!complete(at, kind)) return 'some of the columns it needs are missing';
  const body = rows.slice(row + 1).filter((r) => r.some((v) => !blank(v)));
  const good = (field, ok) => {
    const vals = body.map((r) => r[at[field]]).filter((v) => !blank(v));
    return vals.length > 0 && vals.filter(ok).length >= 0.8 * vals.length;
  };
  const { need, either = [], num, date } = KINDS[kind], must = [...need, ...either.flat()];
  for (const f of Object.keys(at)) {
    const bad = num.includes(f) ? !good(f, (v) => toNumber(v) !== null) : date.includes(f) ? !good(f, (v) => parseDate(v, true) !== null) : false;
    if (bad && must.includes(f)) return `the values under "${str(rows[row][at[f]])}" do not fit`;
    if (bad) delete at[f];
  }
  return '';
}
