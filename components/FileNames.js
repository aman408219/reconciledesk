// The files behind a report: "Sales.xlsx and Bank.csv", or "Sales.xlsx, Bank.csv and 3 more".
// When space runs out only the names are cut short, never the words around them.
export default function FileNames({ files, max = 2 }) {
  const names = files.length > 2 ? files.slice(0, max) : files;
  const more = files.length - names.length;
  return (
    <span className="file-names">
      {names.map((n, i) => [
        i > 0 && <i key="and" className="and">{more ? ', ' : ' and '}</i>,
        <span key={n + i} dir="auto" title={n}>{n}</span>,
      ])}
      {/* The stored list keeps the first 8 names, so with 8 there may have been more files. */}
      {more > 0 && <i className="others"> and {files.length === 8 && 'at least '}{more} more</i>}
    </span>
  );
}
