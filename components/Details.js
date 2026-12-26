'use client';
import { useEffect, useMemo, useRef } from 'react';
import { Check } from 'lucide-react';
import DataTable from './DataTable';
import { int } from './cells';
import { detailTables, problemCount, sideNames } from './findings';
import { STEPS, stepOfTable } from './steps';

const NEED = 'Records that need attention', MATCHED = 'Matched records';
const FEW = 4; // so few tables fit in one row of tabs above the table

/** The tables of a Noon report under the names of its steps. Other reports get one list. */
function groupsOf(report, tables) {
  const all = tables.map((t, i) => ({ t, i }));
  if (report.controls?.kind !== 'noon') return [['', all]];
  return [['profit', report.flow ? 'Profit' : 'Other'], ...STEPS.map((s) => [s.key, s.name])].map(([key, name]) => [name, all.filter(({ t }) => stepOfTable(t.title) === key)]).filter(([, list]) => list.length);
}

/** How many rows a table has, or how many of them need a look. The words are for screen readers, so the colour is not the only sign. */
function Tally({ table }) {
  const rows = table.rows.length, bad = problemCount(table);
  if (bad && table.title !== NEED) return <small className="warn">{int(bad)}<span className="sr"> to check</span></small>;
  return <small className={bad ? 'warn' : undefined}>{int(rows)}<span className="sr"> {rows === 1 ? 'row' : 'rows'}</span></small>;
}

// table: which of detailTables() is open. status: '' for all rows, 'attention', or one exact status. find and sort: the search text and order it opens with.
// jump goes up each time the reader follows a link to these rows, and is 0 when they opened the tab themselves.
export default function Details({ report, files, table, status, find, sort, jump = 0, onTable, onOpen }) {
  const tables = useMemo(() => detailTables(report), [report]);
  const sides = useMemo(() => sideNames(report, files), [report, files]);
  const heading = useRef(null), follow = useRef(false), list = useRef(null);
  const toHeading = () => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'nearest' });
  };
  useEffect(() => { if (jump) toHeading(); }, [jump]);
  // The link in an empty table disappears with that table, so focus goes on to the next one.
  useEffect(() => { if (follow.current) toHeading(); follow.current = false; }, [table]);
  // A link from the first page can lead to a table far down the list.
  useEffect(() => { const box = list.current, now = box?.querySelector('[aria-current]'); if (now) box.scrollTop = Math.max(0, now.offsetTop - box.clientHeight / 2); }, [jump]);
  const open = tables[table];
  if (!open) return null;
  const many = tables.length > FEW;
  return (
    <div className={many ? 'details many' : 'details'}>
      {tables.length > 1 && <>
        <nav className="tables" aria-label="Tables" ref={list}>
          {groupsOf(report, tables).map(([name, group]) => <div key={name}>
            {name && <p>{name}</p>}
            {group.map(({ t, i }) => (
              // The group already says what the table is about, so the ending that most of them share is left out here.
              <button key={t.title} type="button" title={t.title} aria-current={i === table ? 'true' : undefined} onClick={() => onTable(i)}><span dir="auto">{many ? t.title.replace(/ by SKU$/, '') : t.title}</span><Tally table={t} /></button>
            ))}
          </div>)}
        </nav>
        <TableSelect tables={tables} table={table} onTable={onTable} />
      </>}
      <DataTable key={`${table}-${status}-${find}-${jump}`} report={report} table={open} status={status} find={find} sort={sort} sides={sides} heading={heading} onOpen={onOpen}
        empty={<Empty title={open.title} tables={tables} onTable={(i) => { follow.current = true; onTable(i); }} />} />
    </div>
  );
}

// The same list for narrow screens, where so many buttons would push the rows off the screen.
function TableSelect({ tables, table, onTable }) {
  const list = tables.map((t, i) => ({ i, title: t.title, bad: problemCount(t), rows: t.rows.length }));
  const bad = list.filter((t) => t.bad), rest = list.filter((t) => !t.bad);
  const options = (some) => some.map((t) => <option key={t.i} value={t.i}>{t.title} ({int(t.bad || t.rows)})</option>);
  return (
    <label className="pick table-pick"><span>Table</span>
      <select value={table} onChange={(e) => onTable(+e.target.value)}>
        {bad.length && rest.length ? <><optgroup label="To check">{options(bad)}</optgroup><optgroup label="Other tables">{options(rest)}</optgroup></> : options(list)}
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
    <button type="button" className="btn quiet" onClick={() => onTable(at)}>See the {int(rows)} {rows === 1 ? 'record that needs' : 'records that need'} attention</button>
  </>;
  return <>
    <p className="good"><Check size={20} strokeWidth={3} /><b>{rows === 1 ? 'The only record matched' : `All ${int(rows)} records matched`}</b></p>
    <p>Every record is in both files, and no amount differs by more than you allowed.</p>
    <button type="button" className="btn quiet" onClick={() => onTable(at)}>See the {rows === 1 ? 'matched record' : `${int(rows)} matched records`}</button>
  </>;
}
