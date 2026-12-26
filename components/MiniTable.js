import { Value, describe, kinds, shortColumns } from './cells';

/** True when the reader marked some text instead of choosing the row. */
export const marking = () => String(getSelection()).length > 0;

/** A few rows of a table with its main columns. A click on a row shows all of it in the panel. */
export default function MiniTable({ table, rows, sides, chosen, onRow }) {
  const columns = describe(table, sides), [first, ...rest] = shortColumns(table, columns);
  return (
    <div className="mini-box">
      <table className="mini">
        <caption className="sr">{table.title}</caption>
        <thead><tr>{[first, ...rest].map((i) => <th key={i} scope="col" className={kinds(columns[i])}>{columns[i].name}</th>)}</tr></thead>
        <tbody>{rows.map((r, n) => (
          <tr key={n} className={r === chosen ? 'on' : undefined} onClick={() => marking() || onRow(r)}>
            <th scope="row"><button type="button" className="row-open"><Value v={r[first]} c={columns[first]} sides={sides} /></button></th>
            {rest.map((i) => <td key={i} className={kinds(columns[i])} title={columns[i].desc ? r[i] : undefined}><Value v={r[i]} c={columns[i]} sides={sides} /></td>)}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
