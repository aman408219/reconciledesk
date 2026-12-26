'use client';
import { useState } from 'react';
import { ArrowRight, ArrowUpRight, Boxes, Info, Landmark, ReceiptText, Tag, Wallet } from 'lucide-react';
import { Columns } from './Charts';
import Inbox from './Inbox';
import MiniTable from './MiniTable';
import RowPanel from './RowPanel';
import { Status, int, money, some } from './cells';
import { detailTables, problemCount, statusCol, toNum } from './findings';

const cents = (v) => Math.round(v * 100);
const TOP = 6;

/** The first page of a Noon report: the figures, the things to check, how the profit adds up, and the products. Bars and charts only show when report.graphics is on. */
export default function NoonOverview({ report, list, limits, settings, review, charts, at, onAt, onOpen, onAsk }) {
  const [row, setRow] = useState(null); // { table, row, rows }: the row in the panel
  const tables = detailTables(report), place = (...titles) => { for (const t of titles) { const i = tables.findIndex((x) => x.title === t); if (i >= 0) return i; } return -1; };
  const go = (i, ...more) => { setRow(null); onOpen(i, ...more); };
  return (
    <div className="overview noon">
      {settings}
      <Cards report={report} tables={tables} place={place} onOpen={go} />
      {limits.length > 0 && <section className="notice" aria-labelledby="notice-title"><Info size={18} aria-hidden="true" /><div><h2 id="notice-title">Before you use these figures</h2><ul>{limits.map((n) => <li key={n} dir="auto">{n}</li>)}</ul></div></section>}
      <Inbox report={report} list={list} at={at} onAt={(i) => { setRow(null); onAt(i); }} onOpen={go} onAsk={onAsk} onRow={setRow} chosen={row?.row} />
      {review}
      <div className="duo">
        <Sum flow={report.flow} graphics={report.graphics} />
        <Products report={report} tables={tables} place={place} onOpen={go} onRow={setRow} chosen={row?.row} />
      </div>
      {report.graphics && <><Days report={report} />{charts}</>}
      {row && <RowPanel report={report} table={tables[row.table]} row={row.row} rows={row.rows} sides={null} onRow={(r) => setRow({ ...row, row: r })} onClose={() => setRow(null)} onOpen={go} />}
    </div>
  );
}

// ---------- the main figures ----------
function Cards({ report, tables, place, onOpen }) {
  const { flow, kpis } = report;
  // noProfit: cost files were added, but no sale has a cost. Then no profit is claimed.
  // missing is 0 when the only sales without a cost are rows with no SKU.
  const profit = flow.profit !== undefined, partly = profit && (cents(flow.noCost ?? 0) !== 0 || flow.costed < flow.products), missing = flow.products - flow.costed, end = profit ? flow.profit : flow.net;
  const pick = (re) => kpis.find(([k]) => re.test(k))?.[1], paid = pick(/^Paid to bank/), stock = kpis.find(([k]) => /^Noon stock/.test(k)), payouts = new Set(tables[place('Bank payouts vs statements')]?.rows.map((r) => r[0]).filter((x) => x !== '-')).size;
  const cards = [
    ['Sales', money(flow.sales), `${some(flow.units, 'unit')} sold`, ReceiptText, place('Profit by date', 'Profit by month', 'Statement reconciliation')],
    ['Noon’s fees', money(Math.abs(flow.fees)), flow.sales > 0 ? `${((Math.abs(flow.fees) / flow.sales) * 100).toFixed(1)}% of sales` : 'charges on your orders', Wallet, place('Fees charged by Noon')],
    profit ? ['Product cost', money(flow.cost ?? 0), !partly ? 'for every product sold' : missing > 0 ? `for ${int(flow.costed)} of ${int(flow.products)} products` : 'for products with a cost', Tag, place('Profit by item')] : ['Net from Noon', money(flow.net), 'sales less all Noon charges', Tag, place('Statement reconciliation')],
    paid !== undefined && ['Paid to bank', paid, payouts ? some(payouts, 'payout') : 'payouts in these files', Landmark, place('Bank payouts vs statements')],
    stock && ['Units in stock', stock[1], stock[0].replace(/^Noon stock/, 'at Noon'), Boxes, place('Stock by date', 'Opening stock differences by SKU', 'Stock movements in Noon')],
  ].filter(Boolean);
  const name = flow.noProfit ? 'Gross profit' : profit ? `Gross ${end < 0 ? 'loss' : 'profit'}` : 'Net from Noon', to = place('Profit by item', 'Fees charged by Noon');
  return (
    <section className="cards" aria-label="Main figures">
      <Card main name={name} to={to} onOpen={onOpen}>
        {flow.noProfit ? <strong>Not available</strong> : <strong className={cents(end) < 0 ? 'loss' : undefined}>{money(end)}{flow.currency && <small> {flow.currency}</small>}</strong>}
        <span>{flow.noProfit ? 'No sale has a confirmed product cost yet.' : !profit ? 'Add a purchase report to see the profit.' : !partly ? `${flow.percent} margin. Every product sold has a cost.` : `${flow.percent} margin. Covers ${flow.share} of your sales.`}</span>
      </Card>
      {cards.map(([k, v, more, Icon, table]) => <Card key={k} name={k} Icon={Icon} to={table} onOpen={onOpen}><strong>{v}</strong><span>{more}</span></Card>)}
    </section>
  );
}

/** A figure that leads to its table. */
function Card({ name, main, Icon, to, onOpen, children }) {
  const body = <><span className="card-name">{Icon && <Icon size={15} aria-hidden="true" />}{name}{to >= 0 && <ArrowUpRight className="card-go" size={15} aria-hidden="true" />}</span>{children}</>, look = main ? 'card main' : 'card';
  return to < 0 ? <div className={look}>{body}</div> : <button type="button" className={look} onClick={() => onOpen(to, '')}>{body}</button>;
}

// ---------- from sales to profit ----------
const WHY = {
  Sales: 'Sale prices, less refunds', 'Noon’s fees': 'What Noon keeps from each order', 'Storage, compensation and other': 'Other charges and payments by Noon',
  'Product cost': 'What you paid for the units sold', 'Items without a cost': 'Left out until their cost is known',
};

function Sum({ flow, graphics }) {
  const profit = flow.profit !== undefined, end = profit ? flow.profit : flow.net, name = profit ? 'Gross profit' : 'Net from Noon';
  // In whole cents, so that the steps add up to the result exactly. What rounding leaves over goes to the other amounts.
  const [sales, fees, noCost, cost, last] = [flow.sales, flow.fees, -(flow.noCost ?? 0), -(flow.cost ?? 0), end].map(cents);
  const parts = [['Noon’s fees', fees], ['Storage, compensation and other', last - sales - fees - noCost - cost], ['Product cost', cost], ['Items without a cost', noCost]].filter(([, x]) => x);
  let at = sales;
  const rows = [['Sales', 0, sales, sales, 'whole'], ...parts.map(([k, x]) => [k, at, (at += x), x, 'step']), [name, 0, last, last, last < 0 ? 'whole end loss' : 'whole end']];
  const edges = rows.flatMap(([, a, b]) => [a, b]), low = Math.min(0, ...edges), span = Math.max(0, ...edges) - low || 1, spot = (x) => ((x - low) / span) * 100;
  return (
    <section className={graphics ? 'panel flow' : 'panel flow plain'} aria-labelledby="flow-title">
      <header><h2 id="flow-title">From sales to {profit ? 'profit' : 'your net amount'}</h2>{flow.currency && <p>{flow.currency}</p>}</header>
      <ul>{rows.map(([k, a, b, x, kind]) => (
        <li key={k} className={kind}>
          <span>{k}{WHY[k] && <small>{WHY[k]}</small>}</span>
          {graphics && <div className="flow-track" aria-hidden="true"><i style={{ left: `${spot(Math.min(a, b))}%`, width: `${(Math.abs(b - a) / span) * 100}%` }} /></div>}
          <b>{money(x / 100)}</b>
        </li>
      ))}</ul>
    </section>
  );
}

// ---------- the products ----------
function Products({ report, tables, place, onOpen, onRow, chosen }) {
  const [view, setView] = useState('top');
  const at = place('Profit by item'), lost = place('Sales without a product cost'), t = tables[at];
  if (!t) return <Fees report={report} tables={tables} at={place('Fees charged by Noon')} onOpen={onOpen} onRow={onRow} chosen={chosen} />;
  const c = (n) => t.cols.findIndex((x) => x.name === n), [sku, product, units, sales, gp, pct] = ['SKU', 'Product', 'Units', 'Sales', 'Gross profit', 'GP %'].map(c), profit = report.flow.profit !== undefined;
  const items = t.rows.filter((r) => !r[sku].startsWith('(')), losing = items.filter((r) => toNum(r[gp]) < 0).sort((a, b) => toNum(a[gp]) - toNum(b[gp])), none = lost < 0 ? [] : tables[lost].rows;
  const views = [['top', 'Highest sales', items], ...(losing.length ? [['loss', 'Sold at a loss', losing]] : []), ...(none.length ? [['none', 'No cost yet', none]] : [])];
  const [key, , all] = views.find(([k]) => k === view) ?? views[0], rows = all.slice(0, TOP), noCost = key === 'none', table = noCost ? tables[lost] : t;
  if (!rows.length) return null;
  const s = noCost ? statusCol(table) : -1, v = (r, i, name) => r[noCost ? table.cols.findIndex((x) => x.name === name) : i];
  const open = () => (noCost ? onOpen(lost, 'attention') : onOpen(at, '', key === 'loss' ? { sort: { i: gp, back: true } } : {}));
  const values = rows.map((r) => toNum(r[gp])), low = Math.min(0, ...values), span = Math.max(0, ...values) - low || 1;
  return (
    <section className="panel items" aria-labelledby="items-title">
      <header><h2 id="items-title">Products</h2>
        {views.length > 1 && <div className="chips" role="group" aria-label="Which products">{views.map(([k, name, list]) => <button key={k} type="button" aria-pressed={k === key} onClick={() => setView(k)}>{name}{k !== 'top' && <> <small>{int(list.length)}</small></>}</button>)}</div>}</header>
      <table className="mini">
        <thead><tr><th scope="col">Product</th><th scope="col" className="num wide">Units</th><th scope="col" className="num">Sales</th>{noCost ? <th scope="col">Why</th> : profit ? <><th scope="col" className="num">Profit</th><th scope="col" className="num wide">Margin</th></> : <th scope="col" className="num">Net from Noon</th>}</tr></thead>
        <tbody>{rows.map((r, i) => (
          <tr key={r[0]} className={r === chosen ? 'on' : undefined} onClick={() => onRow({ table: noCost ? lost : at, row: r, rows })}>
            <th scope="row"><button type="button" className="row-open"><span dir="auto">{v(r, product, 'Product') || v(r, sku, 'SKU')}</span>{v(r, product, 'Product') && <small>{v(r, sku, 'SKU')}</small>}</button>
              {report.graphics && !noCost && <div className="item-track" aria-hidden="true" style={{ '--zero': `${(-low / span) * 100}%` }}><i className={values[i] < 0 ? 'loss' : ''} style={{ left: `${((Math.min(values[i], 0) - low) / span) * 100}%`, width: `${(Math.abs(values[i]) / span) * 100}%` }} /></div>}</th>
            <td className="num wide">{v(r, units, 'Units')}</td><td className="num">{v(r, sales, 'Sales')}</td>
            {noCost ? <td><Status v={r[s]} /></td> : !profit ? <td className="num">{r[c('Net from Noon')]}</td> : r[gp] === '' ? <td className="num" colSpan={2}><span className="tag warn">No cost yet</span></td> : <><td className={values[i] < 0 ? 'num loss' : 'num'}><b>{r[gp]}</b></td><td className={values[i] < 0 ? 'num wide loss' : 'num wide'}>{r[pct]}</td></>}
          </tr>
        ))}</tbody>
      </table>
      <footer><button type="button" className="see" onClick={open}>{key === 'loss' ? 'Open the table, lowest profit first' : `See all ${int(all.length)} products`}<ArrowRight size={15} aria-hidden="true" /></button></footer>
    </section>
  );
}

// Without a product cost there is no profit for each product, so the fees take that place.
function Fees({ tables, at, onOpen, onRow, chosen }) {
  const t = tables[at];
  if (!t?.rows.length) return null;
  return (
    <section className="panel items" aria-labelledby="fees-title">
      <header><h2 id="fees-title">{t.title}</h2></header>
      <MiniTable table={t} rows={t.rows} chosen={chosen} onRow={(row) => onRow({ table: at, row, rows: t.rows })} />
      <footer><button type="button" className="see" onClick={() => onOpen(at, problemCount(t) ? 'attention' : '')}>Open the table<ArrowRight size={15} aria-hidden="true" /></button></footer>
    </section>
  );
}

function Days({ report }) {
  const t = report.tables.find((x) => /^Profit by (date|month)$/.test(x.title));
  if (!t || t.rows.length < 2) return null;
  const gp = t.cols.findIndex((c) => c.name === 'Gross profit'), month = t.title.endsWith('month');
  const data = t.rows.map((r) => [month ? r[0] : r[0].replace(/^0?(\d+)-(\w+)-\d+$/, '$1 $2'), toNum(r[gp])]), title = `Gross profit by ${month ? 'month' : 'day'}`;
  return <figure className="panel chart"><figcaption><h2>{title}{report.flow.currency && ` (${report.flow.currency})`}</h2></figcaption><Columns title={title} data={data} /></figure>;
}
