'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Check, ChevronDown, ChevronUp, Copy, X } from 'lucide-react';
import { Status, Value, blank, describe, int, shortColumns, some } from './cells';
import { detailTables, isOk, statusCol } from './findings';
import { meaning } from './meanings';
import { codeOf, related } from './related';

const NAMES = ['SKU', 'Item number', 'Statement', 'Payout', 'Reference'];

/** Everything about one row: all its columns, what its status means, and the same product, item or day in the other tables. */
export default function RowPanel({ report, table, row, rows, sides, onRow, onClose, onOpen }) {
  const title = useRef(null), columns = useMemo(() => describe(table, sides), [table, sides]), links = useMemo(() => related(report, table, row), [report, table, row]);
  const place = rows.indexOf(row), s = statusCol(table), known = NAMES.find((n) => codeOf(table, row, n));
  const id = known ? table.cols.findIndex((c) => c.name === known) : 0, desc = columns.findIndex((c) => c.desc), named = desc >= 0 && !blank(row[desc]);

  // The keyboard moves into the panel when it opens, and back to the row when it closes.
  useEffect(() => {
    const from = document.activeElement;
    title.current.focus({ preventScroll: true });
    return () => { if (from?.isConnected) from.focus({ preventScroll: true }); };
  }, []);
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);

  return (
    <aside className="row-panel" aria-labelledby="row-title">
      <header>
        <p className="muted">{int(place + 1)} of {some(rows.length, 'row')}</p>
        <button type="button" className="icon" aria-label="Previous row" aria-disabled={place < 1} onClick={() => place > 0 && onRow(rows[place - 1])}><ChevronUp size={18} /></button>
        <button type="button" className="icon" aria-label="Next row" aria-disabled={place > rows.length - 2} onClick={() => place < rows.length - 1 && onRow(rows[place + 1])}><ChevronDown size={18} /></button>
        <button type="button" className="icon" aria-label="Close" onClick={onClose}><X size={18} /></button>
      </header>
      <div className="row-body">
        <div className="row-name">
          <h2 id="row-title" ref={title} tabIndex={-1} dir="auto">{named ? row[desc] : blank(row[id]) ? columns[id].name : row[id]}</h2>
          <p className="muted">{columns[id].name}{named && <> <b dir="auto">{row[id]}</b></>}{known && <CopyCode key={row[id]} code={row[id]} />}</p>
        </div>
        {s >= 0 && <div className="row-status"><Status v={row[s]} sides={sides} />{!isOk(row[s]) && meaning(row[s]) && <p>{meaning(row[s])}</p>}</div>}
        <dl className="pairs">{columns.map((c, i) => i !== s && i !== id && !(named && i === desc) && <div key={i}><dt>{c.name}</dt><dd><Value v={row[i]} c={c} sides={sides} /></dd></div>)}</dl>
        {links.length > 0 && <section>
          <h3>In the other tables</h3>
          <ul className="links">{links.map((x) => <Link key={x.table} x={x} table={detailTables(report)[x.table]} sides={sides} onOpen={onOpen} />)}</ul>
        </section>}
      </div>
    </aside>
  );
}

function Link({ x, table, sides, onOpen }) {
  const columns = describe(table, sides), [row] = x.rows, s = statusCol(table), show = shortColumns(table, columns).filter((i) => i !== s && !columns[i].desc && !blank(row[i]) && row[i] !== x.find && table.cols[i].name !== 'SKU');
  return (
    <li>
      <button type="button" onClick={() => onOpen(x.table, '', { find: x.find })}>{x.title}<ArrowUpRight size={15} aria-hidden="true" /></button>
      {x.rows.length > 1 ? <p className="muted">{some(x.rows.length, 'row')}</p> : <>
        <dl className="pairs">{show.map((i) => <div key={i}><dt>{columns[i].name}</dt><dd><Value v={row[i]} c={columns[i]} sides={sides} /></dd></div>)}</dl>
        {s >= 0 && <Status v={row[s]} sides={sides} />}
      </>}
    </li>
  );
}

function CopyCode({ code }) {
  const [done, setDone] = useState(false);
  useEffect(() => { if (!done) return; const t = setTimeout(() => setDone(false), 2000); return () => clearTimeout(t); }, [done]);
  return <button type="button" className="copy" onClick={() => navigator.clipboard?.writeText(code).then(() => setDone(true), () => {})}>{done ? <Check size={14} strokeWidth={3} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}<span role="status">{done ? 'Copied' : 'Copy'}</span></button>;
}
