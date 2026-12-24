import { Check } from 'lucide-react';
import See from './See';
import { checkName, detailTables, gapParts, named, problemCount, tableForCheck, toNum } from './findings';

// Each check: its name, both sides, the difference, and a way to the rows behind it.
export default function Checks({ report, v, sides, onOpen }) {
  const tables = detailTables(report), what = report.controls?.kind === 'compare' ? 'record' : 'row';
  // In a comparison the breakdown below already leads to every one of these rows.
  const others = gapParts(report) ? [] : v.others;
  return (
    <section className="panel findings">
      <header><h2>Checks</h2><p>{report.checks.length - v.failed} of {report.checks.length} agree</p></header>
      <ul className="checks" aria-label="Checks">
        {report.checks.map((c) => {
          const name = checkName(report, c.name), at = c.ok ? -1 : tableForCheck(report, c);
          return (
            <li key={c.name} className="check">
              <h3>{name}</h3>
              <div className="check-side"><span><bdi>{named(c.la, sides)}</bdi></span><b>{c.a}</b></div>
              <div className="check-side"><span><bdi>{named(c.lb, sides)}</bdi></span><b>{c.b}</b></div>
              <div className={c.ok ? 'check-diff agrees' : 'check-diff'}><span>{c.ok ? 'Agrees' : 'Difference'}</span><b>{c.ok && <Check size={18} strokeWidth={3} aria-hidden="true" />}{(!c.ok || toNum(c.diff) !== 0) && c.diff}</b></div>
              {at >= 0 && <See count={problemCount(tables[at])} what={what} about={name} onClick={() => onOpen(at, 'attention')} />}
            </li>
          );
        })}
      </ul>
      {others.length > 0 && <ul className="others" aria-label="Other tables that need attention">
        {others.map((o) => (
          <li key={o.title} className="other">
            <h3>{o.title}</h3>
            <p><b>{o.count.toLocaleString('en-US')}</b> of {tables[o.table].rows.length.toLocaleString('en-US')} rows {o.count === 1 ? 'needs' : 'need'} attention</p>
            <See count={o.count} about={o.title} onClick={() => onOpen(o.table, 'attention')} />
          </li>
        ))}
      </ul>}
    </section>
  );
}
