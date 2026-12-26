import { Value, describe, kinds, shortColumns } from './cells';

/** True when the reader marked some text instead of choosing the row. */
export const marking = () => String(getSelection()).length > 0;

/** A few rows of a table with its main columns. A click on a row shows all of it in the panel. The roles stay when phones show each row as a small entry. */
export default function MiniTable({ table, rows, sides, chosen, onRow }) {
  const columns = describe(table, sides), [first, ...rest] = shortColumns(table, columns);
  return (
    <div className="mini-box">
      <table className="mini" role="table">
        <caption className="sr">{table.title}</caption>
        <thead role="rowgroup"><tr role="row">{[first, ...rest].map((i) => <th key={i} role="columnheader" scope="col" className={kinds(columns[i])}>{columns[i].name}</th>)}</tr></thead>
        <tbody role="rowgroup">{rows.map((r, n) => (
          <tr key={n} role="row" className={r === chosen ? 'on' : undefined} onClick={() => marking() || onRow(r)}>
            <th role="rowheader" scope="row"><button type="button" className="row-open"><Value v={r[first]} c={columns[first]} sides={sides} /></button></th>
            {rest.map((i) => <td key={i} role="cell" data-label={columns[i].name} className={kinds(columns[i])} title={columns[i].desc ? r[i] : undefined}><Value v={r[i]} c={columns[i]} sides={sides} /></td>)}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
