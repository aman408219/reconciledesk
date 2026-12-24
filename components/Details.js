'use client';
import { useEffect, useMemo, useRef } from 'react';
import { Check } from 'lucide-react';
import DataTable from './DataTable';
import { detailTables, problemCount, sideNames } from './findings';

const n = (x) => x.toLocaleString('en-US');
const NEED = 'Records that need attention', MATCHED = 'Matched records';

/** What a table holds, in words, so the red is never the only sign. */
function tally(table) {
  const rows = table.rows.length, bad = problemCount(table);
  if (!rows) return 'None';
  if (!bad || table.title === NEED) return `${n(rows)} ${rows === 1 ? 'row' : 'rows'}`;
  return `${bad < rows ? `${n(bad)} of ${n(rows)}` : n(rows)} ${bad === 1 ? 'needs' : 'need'} attention`;
}

// table: which of detailTables() is open. status: '' for all rows, 'attention', or one exact status.
// jump goes up each time the reader follows a link to these rows, and is 0 when they opened the tab themselves.
export default function Details({ report, files, table, status, jump = 0, onTable }) {
  const tables = useMemo(() => detailTables(report), [report]);
  const sides = useMemo(() => sideNames(report, files), [report, files]);
  const heading = useRef(null), follow = useRef(false);
  const toHeading = () => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start' });
  };
  useEffect(() => { if (jump) toHeading(); }, [jump]);
  // The link in an empty table disappears with that table, so focus goes on to the next one.
  useEffect(() => { if (follow.current) toHeading(); follow.current = false; }, [table]);
  const open = tables[table];
  if (!open) return null;
  return (
    <div className="details">
      {tables.length > 1 && <>
        <nav className="tables" aria-label="Tables">
          {tables.map((t, i) => (
            <button key={t.title} aria-current={i === table ? 'true' : undefined} onClick={() => onTable(i)}>
              <span>{t.title}</span><small className={problemCount(t) ? 'off' : undefined}>{tally(t)}</small>
            </button>
          ))}
        </nav>
        <TableSelect tables={tables} table={table} onTable={onTable} />
      </>}
      <DataTable key={`${table}-${status}-${jump}`} table={open} status={status} sides={sides} heading={heading}
        empty={<Empty title={open.title} tables={tables} onTable={(i) => { follow.current = true; onTable(i); }} />} />
    </div>
  );
}

// The same list for narrow screens, where seven buttons would push the rows off the screen.
function TableSelect({ tables, table, onTable }) {
  const list = tables.map((t, i) => ({ i, title: t.title, bad: problemCount(t), rows: t.rows.length }));
  const bad = list.filter((t) => t.bad), rest = list.filter((t) => !t.bad);
  const options = (some) => some.map((t) => <option key={t.i} value={t.i}>{t.title} ({n(t.bad || t.rows)})</option>);
  return (
    <label className="pick table-pick"><span>Table</span>
      <select value={table} onChange={(e) => onTable(+e.target.value)}>
        {bad.length && rest.length ? <><optgroup label="Needs attention">{options(bad)}</optgroup><optgroup label="Other tables">{options(rest)}</optgroup></> : options(list)}
      </select>
    </label>
  );
}

function Empty({ title, tables, onTable }) {
  const at = tables.findIndex((t) => t.title === { [NEED]: MATCHED, [MATCHED]: NEED }[title]);
  const rows = tables[at]?.rows.length;
  if (!rows) return <p>{/differ|unexplained/i.test(title) ? 'No differences were found here.' : 'This table has no rows.'}</p>;
  if (title === MATCHED) return <>
    <p><b>None of the records matched</b></p>
    <button className="btn quiet" onClick={() => onTable(at)}>See the {n(rows)} {rows === 1 ? 'record that needs' : 'records that need'} attention</button>
  </>;
  return <>
    <p className="good"><Check size={20} strokeWidth={3} /><b>{rows === 1 ? 'The only record matched' : `All ${n(rows)} records matched`}</b></p>
    <p>Every record is in both files, and no amount differs by more than you allowed.</p>
    <button className="btn quiet" onClick={() => onTable(at)}>See the {rows === 1 ? 'matched record' : `${n(rows)} matched records`}</button>
  </>;
}
