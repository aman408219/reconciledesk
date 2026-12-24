'use client';
import DataTable from './DataTable';
import { detailTables } from './findings';

// table: which of detailTables() is open. status: the filter it opens with ('' for all rows).
export default function Details({ report, files, table, status, onTable }) {
  const tables = detailTables(report);
  return (
    <div className="details">
      {tables.length > 1 && <nav aria-label="Tables">{tables.map((x, i) => <button key={x.title} aria-current={i === table ? 'true' : undefined} onClick={() => onTable(i)}><span>{x.title}</span><small>{x.rows.length.toLocaleString('en-US')}</small></button>)}</nav>}
      {tables[table] && <DataTable key={`${table}-${status}`} table={tables[table]} status={status} />}
    </div>
  );
}
