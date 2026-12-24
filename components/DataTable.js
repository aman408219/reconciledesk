'use client';
import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Search } from 'lucide-react';

const PAGE = 25;
const num = (s) => { const v = parseFloat(String(s).replaceAll(',', '')); return Number.isNaN(v) ? -Infinity : v; };

export default function DataTable({ table, status: first = '' }) {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState(first);
  const [sort, setSort] = useState(null);
  const [page, setPage] = useState(0);
  const sc = table.cols.findIndex((c) => c.kind === 'status');
  const counts = useMemo(() => {
    const m = new Map();
    if (sc >= 0) table.rows.forEach((r) => m.set(r[sc], (m.get(r[sc]) || 0) + 1));
    return [...m];
  }, [table, sc]);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    const out = table.rows.filter((r) => (!status || r[sc] === status) && (!s || r.some((v) => String(v).toLowerCase().includes(s))));
    if (sort) {
      const isNum = table.cols[sort.i].kind === 'num';
      out.sort((a, b) => sort.dir * (isNum ? num(a[sort.i]) - num(b[sort.i]) || 0 : String(a[sort.i]).localeCompare(String(b[sort.i]), 'en', { numeric: true })));
    }
    return out;
  }, [table, q, status, sort, sc]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE)), at = Math.min(page, pages - 1);

  return (
    <section className="data">
      <h2>{table.title}</h2>
      {table.note && <p className="muted">{table.note}</p>}
      {!table.rows.length ? <p className="empty">Nothing to show. No differences were found here.</p> : <>
        <div className="tools">
          <label className="search"><Search size={17} /><span className="sr">Search this table</span><input type="search" placeholder="Search this table" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} /></label>
          {counts.length > 1 && <div className="chips" role="group" aria-label="Filter by status">
            {[['', table.rows.length], ...counts].map(([s, c]) => <button key={s} aria-pressed={status === s} onClick={() => { setStatus(s); setPage(0); }}>{s || 'All'} <small>{c.toLocaleString('en-US')}</small></button>)}
          </div>}
        </div>
        <div className="scroll" tabIndex={0} role="region" aria-label={table.title}>
          <table>
            <thead><tr>{table.cols.map((c, i) => {
              const on = sort?.i === i;
              return <th key={i} className={c.kind === 'num' ? 'num' : ''} aria-sort={on ? (sort.dir > 0 ? 'ascending' : 'descending') : undefined}>
                <button onClick={() => { setSort(on && sort.dir > 0 ? { i, dir: -1 } : { i, dir: 1 }); setPage(0); }}>{c.name}{on && (sort.dir > 0 ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}</button></th>;
            })}</tr></thead>
            <tbody>{rows.slice(at * PAGE, at * PAGE + PAGE).map((r, i) => (
              <tr key={at * PAGE + i}>{r.map((v, j) => {
                const k = table.cols[j].kind;
                return <td key={j} className={k === 'num' ? 'num' : ''}>{k === 'status' ? <span className={`status ${v === 'Matched' ? 'ok' : 'off'}`}>{v}</span> : v}</td>;
              })}</tr>
            ))}</tbody>
          </table>
          {!rows.length && <p className="empty">No rows match. Clear the search or choose another status.</p>}
        </div>
        <div className="pager"><span>{rows.length.toLocaleString('en-US')} {rows.length === 1 ? 'row' : 'rows'}</span>
          {pages > 1 && <><button className="btn quiet small" disabled={!at} onClick={() => setPage(at - 1)}>Previous</button><span>Page {at + 1} of {pages}</span><button className="btn quiet small" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>Next</button></>}</div>
      </>}
    </section>
  );
}
