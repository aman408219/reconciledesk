'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, ChevronsUpDown, Search } from 'lucide-react';
import { isOk, named, statusCol, toNum } from './findings';

const PAGE = 25;
const SHORT = 5; // so few rows need no search box
const SPELLED = { 'Unexpl.': 'Unexplained', 'Diff.': 'Difference' };
const DAY = /^(\d\d-[A-Z][a-z]{2}-\d{4}|\d{4}-\d\d-\d\d)/;
const ORDER = { num: ['largest first', 'smallest first'], date: ['oldest first', 'newest first'], text: ['A to Z', 'Z to A'] };

const words = new Intl.Collator('en', { numeric: true });
const n = (x) => x.toLocaleString('en-US');
const blank = (v) => v === '' || v === '-';
const plain = (v) => String(v).toLowerCase().replaceAll(',', '');

function describe(table, sides) {
  return table.cols.map((c, i) => {
    const name = SPELLED[c.name] ?? named(c.name, sides);
    const isDay = c.kind === 'text' && DAY.test(table.rows.find((r) => !blank(r[i]))?.[i]);
    return {
      name, kind: c.kind,
      sort: isDay ? 'date' : c.kind === 'num' ? 'num' : 'text',
      gap: c.kind === 'num' && /^(Difference|Unexplained)$/.test(name),
      desc: i > 0 && c.kind === 'text' && c.w >= 3, // a product name next to its code
    };
  });
}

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
  return [['attention', 'Needs attention', table.rows.length - good[0][2]], ...(bad.length > 1 ? bad : []), ...good, all];
}

function firstFilter(filters, status) {
  const has = (s) => filters.some(([x]) => x === s);
  if (has(status)) return status;
  return status && has('attention') ? 'attention' : '';
}

export default function DataTable({ table, status: wanted = '', sides = null, heading, empty }) {
  const columns = useMemo(() => describe(table, sides), [table, sides]);
  const filters = useMemo(() => filtersFor(table, sides), [table, sides]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState(() => firstFilter(filters, wanted));
  const [sort, setSort] = useState(null); // { i, back }: the column, and whether it is the second, reversed order
  const [page, setPage] = useState(0);
  const search = useRef(null), top = useRef(null);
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

  const pages = Math.max(1, Math.ceil(rows.length / PAGE)), at = Math.min(page, pages - 1), from = at * PAGE;
  const change = (set) => (value) => { set(value); setPage(0); };
  const find = change(setQ), show = change(setStatus), order = change(setSort);
  const press = (i) => order(sort?.i !== i ? { i, back: false } : sort.back ? null : { i, back: true });
  const turn = (to) => {
    if (to < 0 || to >= pages) return;
    setPage(to);
    if (top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView({ block: 'start' });
  };
  const clear = () => { find(''); show(''); search.current?.focus(); };

  return (
    <section className="data">
      <h2 ref={heading} tabIndex={-1}>{table.title}</h2>
      {table.note && <p className="muted">{table.note}</p>}
      {!table.rows.length ? <div className="nothing">{empty}</div> : <>
        <div className="tools" ref={top}>
          {table.rows.length > SHORT && <label className="search"><Search size={17} /><span className="sr">Search this table</span><input ref={search} type="search" dir="auto" placeholder="Search this table" value={q} onChange={(e) => find(e.target.value)} /></label>}
          {filters.length > 0 && <>
            <div className="chips" role="group" aria-label="Filter by status">
              {filters.map(([s, label, count]) => <button key={s} aria-pressed={status === s} onClick={() => show(s)}><span dir="auto">{label}</span> <small>{n(count)}</small></button>)}
            </div>
            <label className="pick"><span>Show</span><select value={status} onChange={(e) => show(e.target.value)}>{filters.map(([s, label, count]) => <option key={s} value={s}>{label} ({n(count)})</option>)}</select></label>
          </>}
          {table.rows.length > 2 && <label className="pick"><span>Sort by</span>
            <select value={sort ? `${sort.i} ${sort.back}` : ''} onChange={(e) => { const [i, back] = e.target.value.split(' '); order(i ? { i: +i, back: back === 'true' } : null); }}>
              <option value="">Report order</option>
              {columns.flatMap((c, i) => ORDER[c.sort].map((label, back) => <option key={`${i} ${back}`} value={`${i} ${!!back}`}>{c.name}, {label}</option>))}
            </select>
          </label>}
        </div>
        {rows.length ? <Sheet label={table.title} page={at}>
          <table role="table">
            <thead role="rowgroup"><tr role="row">{columns.map((c, i) => {
              const on = sort?.i === i, up = on && (c.sort === 'num') === sort.back;
              const Icon = !on ? ChevronsUpDown : up ? ArrowUp : ArrowDown, sign = <Icon size={14} aria-hidden="true" />;
              return (
                <th key={i} role="columnheader" scope="col" className={kinds(c)} aria-sort={on ? (up ? 'ascending' : 'descending') : undefined}>
                  <button className={c.name.length <= 22 ? 'nowrap' : undefined} onClick={() => press(i)}>{c.kind === 'num' && sign}<span dir="auto">{c.name}</span>{c.kind !== 'num' && sign}</button>
                </th>
              );
            })}</tr></thead>
            <tbody role="rowgroup">{rows.slice(from, from + PAGE).map((r, i) => (
              <tr key={from + i} role="row">{r.map((v, j) => <Cell key={j} v={v} c={columns[j]} first={!j} sides={sides} />)}</tr>
            ))}</tbody>
          </table>
        </Sheet> : <div className="nothing">
          <p><b>No rows match “<bdi>{q.trim()}</bdi>”</b></p>
          {status && <p>Only rows under “<bdi>{filters.find(([s]) => s === status)[1]}</bdi>” were searched.</p>}
          <button className="btn quiet" onClick={clear}>Clear search and filters</button>
        </div>}
        <div className="pager">
          <span role="status">{pages > 1 ? `${n(from + 1)} to ${n(Math.min(from + PAGE, rows.length))} of ` : rows.length < table.rows.length ? `${n(rows.length)} of ` : ''}{n(pages > 1 ? rows.length : table.rows.length)} {table.rows.length === 1 ? 'row' : 'rows'}</span>
          {/* aria-disabled, because a button that turns disabled under the reader's finger drops the focus */}
          {pages > 1 && <><button className="btn quiet small" aria-disabled={!at} onClick={() => turn(at - 1)}>Previous</button><span>Page {n(at + 1)} of {n(pages)}</span><button className="btn quiet small" aria-disabled={at >= pages - 1} onClick={() => turn(at + 1)}>Next</button></>}
        </div>
      </>}
    </section>
  );
}

const kinds = (c) => [c.kind === 'num' && 'num', c.kind === 'status' && 'state', c.gap && 'gap', c.desc && 'desc'].filter(Boolean).join(' ');
// Short codes such as INV-2045 must not break at the hyphen.
const isCode = (v) => v.length <= 30 && !/\s/.test(v);

// The label is part of the cell because phones show each row as a small list, without the header row.
function Cell({ v, c, first, sides }) {
  const Tag = first ? 'th' : 'td';
  const empty = blank(v), quiet = c.gap && !toNum(v);
  const look = c.kind === 'status' ? (isOk(v) ? 'ok' : 'off') : [quiet && 'quiet', c.kind === 'text' && isCode(v) && 'nowrap'].filter(Boolean).join(' ');
  return (
    <Tag role={first ? 'rowheader' : 'cell'} scope={first ? 'row' : undefined} className={`${kinds(c)}${empty ? ' none' : ''}`}>
      <span className="label" dir="auto">{c.name}</span>
      <span className={look || undefined} dir="auto">{look === 'ok' && <Check size={15} strokeWidth={2.5} aria-hidden="true" />}{empty ? '–' : c.kind === 'status' ? named(v, sides) : v}</span>
    </Tag>
  );
}

// Scrolls sideways when the columns do not fit, and marks each side that still has columns out of sight.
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
