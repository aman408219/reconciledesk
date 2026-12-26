'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown, Download, Search } from 'lucide-react';
import RowPanel from './RowPanel';
import { Value, blank, describe, int, kinds, layout, some } from './cells';
import { saveCsv } from './csv';
import { isOk, named, statusCol } from './findings';
import { marking } from './MiniTable';
import { totalsOf } from './totals';

const PAGE = 50;
const SHORT = 5; // so few rows need no search box
const ORDER = { num: ['largest first', 'smallest first'], date: ['oldest first', 'newest first'], text: ['A to Z', 'Z to A'] };

const words = new Intl.Collator('en', { numeric: true });
const stay = (right) => (right === undefined ? undefined : { right });
const plain = (v) => String(v).toLowerCase().replaceAll(',', '');

/** Null sorts last. A difference counts by its size, so -900 comes before 12. */
function sortKey(text, column) {
  if (blank(text)) return null;
  if (column.sort === 'text') return String(text);
  const v = column.sort === 'date' ? Date.parse(/^\d{4}/.test(text) ? text : text.replaceAll('-', ' ')) : parseFloat(String(text).replaceAll(',', ''));
  return Number.isNaN(v) ? null : column.gap ? Math.abs(v) : v;
}

function sortRows(rows, key, down) {
  const keyed = rows.map((r) => [key(r), r]);
  keyed.sort(([a], [b]) => {
    if (a === null || b === null) return (a === null) - (b === null);
    return (down ? -1 : 1) * (typeof a === 'number' ? a - b : words.compare(a, b));
  });
  return keyed.map(([, r]) => r);
}

/** [status, words, count] for each filter. A table where every row has the same status needs none. */
function filtersFor(table, sides) {
  const s = statusCol(table), counts = new Map();
  if (s >= 0) table.rows.forEach((r) => counts.set(r[s], (counts.get(r[s]) || 0) + 1));
  if (counts.size < 2) return [];
  const each = [...counts].map(([status, count]) => [status, named(status, sides), count]);
  const all = ['', 'All', table.rows.length];
  const good = each.filter(([status]) => isOk(status)), bad = each.filter(([status]) => !isOk(status));
  if (!good.length) return [all, ...bad];
  return [['attention', 'To check', table.rows.length - good[0][2]], ...(bad.length > 1 ? bad : []), ...good, all];
}

function firstFilter(filters, status) {
  const has = (s) => filters.some(([x]) => x === s);
  if (has(status)) return status;
  return status && has('attention') ? 'attention' : '';
}

/** One table with search, filters, sorting, totals and a panel for each row. status, find and sort only say how it opens. */
export default function DataTable({ report, table, status: wanted = '', find: text = '', sort: order1 = null, sides = null, heading, empty, onOpen }) {
  const columns = useMemo(() => describe(table, sides), [table, sides]), { px, pins, free, all } = useMemo(() => layout(table, columns, sides, totalsOf(table, table.rows, report.flow)), [table, columns, sides, report]);
  const filters = useMemo(() => filtersFor(table, sides), [table, sides]);
  const [q, setQ] = useState(text);
  const [status, setStatus] = useState(() => firstFilter(filters, wanted));
  const [sort, setSort] = useState(() => (columns[order1?.i] ? order1 : null)); // { i, back }: the column, and whether it is the second, reversed order
  const [page, setPage] = useState(0);
  const [chosen, setChosen] = useState(null); // the row in the panel
  const search = useRef(null), top = useRef(null), body = useRef(null);
  const sc = statusCol(table);

  const ordered = useMemo(() => {
    if (!sort) return table.rows;
    const c = columns[sort.i];
    return sortRows(table.rows, (r) => sortKey(c.kind === 'status' ? named(r[sort.i], sides) : r[sort.i], c), (c.sort === 'num') !== sort.back);
  }, [table, columns, sides, sort]);
  const rows = useMemo(() => {
    const s = plain(q.trim());
    if (!s && !status) return ordered;
    const inStatus = (r) => !status || (status === 'attention' ? !isOk(r[sc]) : r[sc] === status);
    return ordered.filter((r) => inStatus(r) && (!s || r.some((v, j) => plain(j === sc ? named(v, sides) : v).includes(s))));
  }, [ordered, q, status, sc, sides]);
  const totals = useMemo(() => totalsOf(table, rows, report.flow), [table, rows, report]);

  const pages = Math.max(1, Math.ceil(rows.length / PAGE)), at = Math.min(page, pages - 1), from = at * PAGE;
  const change = (set) => (value) => { set(value); setPage(0); setChosen(null); };
  const find = change(setQ), show = change(setStatus), order = change(setSort);
  const press = (i) => order(sort?.i !== i ? { i, back: false } : sort.back ? null : { i, back: true });
  const turn = (to) => {
    if (to < 0 || to >= pages) return;
    setPage(to);
    if (top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView({ block: 'start' });
  };
  const clear = () => { find(''); show(''); search.current?.focus(); };
  // The panel can go on past the last row of this page.
  const choose = (r) => { setChosen(r); setPage(Math.floor(rows.indexOf(r) / PAGE)); };
  const close = useCallback(() => setChosen(null), []);
  const arrows = (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key], buttons = [...body.current.querySelectorAll('.row-open')], next = buttons.indexOf(e.target) + step;
    if (!step || !buttons.includes(e.target) || !buttons[next]) return;
    e.preventDefault(); buttons[next].focus();
    if (chosen) setChosen(rows[from + next]);
  };
  useEffect(() => { body.current?.querySelector('tr.on')?.scrollIntoView({ block: 'nearest' }); }, [chosen]);

  return (
    <section className="data" aria-labelledby="data-title">
      <header className="data-head">
        <div><h2 id="data-title" ref={heading} tabIndex={-1}>{table.title}</h2>{table.note && <Note text={table.note} />}</div>
        {table.rows.length > 0 && <div className="data-acts">
          {table.rows.length > SHORT && <label className="search"><Search size={16} /><span className="sr">Search this table</span><input ref={search} type="search" dir="auto" placeholder="Search this table" value={q} onChange={(e) => find(e.target.value)} /></label>}
          {rows.length > 0 && <button type="button" className="btn quiet small" onClick={() => saveCsv(`${table.title}${status ? `, ${filters.find(([s]) => s === status)[1]}` : ''}`, columns, rows)}><Download size={15} /><span>Download {some(rows.length, 'row')}</span></button>}
        </div>}
      </header>
      {!table.rows.length ? <div className="nothing">{empty}</div> : <>
        <div className="tools" ref={top}>
          {filters.length > 0 && <>
            <div className="chips" role="group" aria-label="Filter by status">
              {filters.map(([s, label, count]) => <button key={s} type="button" aria-pressed={status === s} onClick={() => show(s)}><span dir="auto">{label}</span> <small>{int(count)}</small></button>)}
            </div>
            <label className="pick"><span>Show</span><select value={status} onChange={(e) => show(e.target.value)}>{filters.map(([s, label, count]) => <option key={s} value={s}>{label} ({int(count)})</option>)}</select></label>
          </>}
          {table.rows.length > 2 && <label className="pick"><span>Sort by</span>
            <select value={sort ? `${sort.i} ${sort.back}` : ''} onChange={(e) => { const [i, back] = e.target.value.split(' '); order(i ? { i: +i, back: back === 'true' } : null); }}>
              <option value="">Report order</option>
              {columns.flatMap((c, i) => ORDER[c.sort].map((label, back) => <option key={`${i} ${back}`} value={`${i} ${!!back}`}>{c.name}, {label}</option>))}
            </select>
          </label>}
        </div>
        {rows.length ? <Sheet label={table.title} page={at}>
          <table role="table" style={{ minWidth: all }}>
            <colgroup>{px.map((w, i) => <col key={i} style={i === free ? undefined : { width: w }} />)}{free < 0 && <col />}</colgroup>
            <thead role="rowgroup"><tr role="row">{columns.map((c, i) => {
              const on = sort?.i === i, up = on && (c.sort === 'num') === sort.back;
              const Icon = !on ? ChevronsUpDown : up ? ArrowUp : ArrowDown, sign = <Icon size={14} aria-hidden="true" />;
              return (
                <th key={i} role="columnheader" scope="col" className={kinds(c, pins[i])} style={stay(pins[i])} aria-sort={on ? (up ? 'ascending' : 'descending') : undefined}>
                  <button type="button" onClick={() => press(i)}>{c.kind === 'num' && sign}<span dir="auto">{c.name}</span>{c.kind !== 'num' && sign}</button>
                </th>
              );
            })}{free < 0 && <td aria-hidden="true" className="fill" />}</tr></thead>
            <tbody role="rowgroup" ref={body} onKeyDown={arrows}>{rows.slice(from, from + PAGE).map((r, i) => (
              <tr key={from + i} role="row" className={r === chosen ? 'on' : undefined} onClick={() => marking() || setChosen(r)}>
                {r.map((v, j) => <Cell key={j} v={v} c={columns[j]} pin={pins[j]} first={!j} sides={sides} />)}{free < 0 && <td aria-hidden="true" className="fill" />}
              </tr>
            ))}</tbody>
            {totals && <tfoot role="rowgroup"><tr role="row">{columns.map((c, i) => (
              i ? <td key={i} role="cell" className={`${kinds(c, pins[i]) ?? ''}${totals[i] ? '' : ' none'}`} style={stay(pins[i])}>{totals[i] && <><span className="label" dir="auto">{c.name}</span><span className={c.loss && totals[i].startsWith('-') ? 'loss' : undefined}>{totals[i]}</span></>}</td> : <th key={i} role="rowheader" scope="row">Total</th>
            ))}{free < 0 && <td aria-hidden="true" className="fill" />}</tr></tfoot>}
          </table>
        </Sheet> : <div className="nothing">
          <p><b>No rows match “<bdi>{q.trim()}</bdi>”</b></p>
          {status && <p>Only rows under “<bdi>{filters.find(([s]) => s === status)[1]}</bdi>” were searched.</p>}
          <button type="button" className="btn quiet" onClick={clear}>Clear search and filters</button>
        </div>}
        <div className="pager">
          <span role="status">{pages > 1 ? `${int(from + 1)} to ${int(Math.min(from + PAGE, rows.length))} of ` : rows.length < table.rows.length ? `${int(rows.length)} of ` : ''}{some(pages > 1 ? rows.length : table.rows.length, 'row')}</span>
          {/* aria-disabled, because a button that turns disabled under the reader's finger drops the focus */}
          {pages > 1 && <><button type="button" className="icon" aria-label="Previous page" aria-disabled={!at} onClick={() => turn(at - 1)}><ChevronLeft size={18} /></button><span>Page {int(at + 1)} of {int(pages)}</span><button type="button" className="icon" aria-label="Next page" aria-disabled={at >= pages - 1} onClick={() => turn(at + 1)}><ChevronRight size={18} /></button></>}
        </div>
      </>}
      {chosen && <RowPanel report={report} table={table} row={chosen} rows={rows} sides={sides} onRow={choose} onClose={close} onOpen={onOpen} />}
    </section>
  );
}

/** The explanation of a table. A long one starts with its first sentence only. */
function Note({ text }) {
  const [open, setOpen] = useState(false);
  const [, first, rest] = (text.length > 130 && text.match(/^(.+?\.)\s+(?=[A-Z"“])(.+)$/s)) || [null, text, ''];
  return <p className="muted">{first}{rest && <>{open && ` ${rest}`} <button type="button" className="see" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Less' : 'More'}<span className="sr"> about this table</span></button></>}</p>;
}

// The label is part of the cell because phones show each row as a small list, without the header row.
function Cell({ v, c, pin, first, sides }) {
  const Tag = first ? 'th' : 'td', value = <Value v={v} c={c} sides={sides} />;
  return (
    <Tag role={first ? 'rowheader' : 'cell'} scope={first ? 'row' : undefined} className={`${kinds(c, pin) ?? ''}${blank(v) ? ' none' : ''}`} style={stay(pin)} title={c.kind === 'text' && v.length > 28 ? v : undefined}>
      <span className="label" dir="auto">{c.name}</span>
      {first ? <button type="button" className="row-open">{value}</button> : value}
    </Tag>
  );
}

// Scrolls inside its frame, and marks each side that still has columns out of sight.
function Sheet({ label, page, children }) {
  const sheet = useRef(null), box = useRef(null);
  const mark = () => {
    if (!box.current) return; // the size watcher fires once more when the table is taken off the page
    const { scrollLeft: x, clientWidth: w, scrollWidth: all } = box.current;
    sheet.current.toggleAttribute('data-before', x > 1);
    sheet.current.toggleAttribute('data-after', x + w < all - 1);
  };
  useEffect(() => {
    const watch = new ResizeObserver(mark);
    watch.observe(box.current);
    watch.observe(box.current.firstElementChild);
    return () => watch.disconnect();
  }, []);
  useEffect(() => { box.current.scrollTop = 0; }, [page]);
  return <div className="sheet" ref={sheet}><div className="scroll" ref={box} onScroll={mark} tabIndex={0} role="region" aria-label={label}>{children}</div></div>;
}
