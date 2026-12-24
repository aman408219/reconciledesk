import See from './See';
import { gapParts, named } from './findings';

const money = (v) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Each kind of record that differs, and the total they add up to. Comparisons only.
export default function Gap({ report, sides, onOpen }) {
  const gap = gapParts(report);
  if (!gap) return null;
  const [a, b] = sides ?? ['the first file', 'the second file'], total = report.checks[0];
  const why = { 'Only in first file': <>not in <bdi>{b}</bdi></>, 'Only in second file': <>not in <bdi>{a}</bdi></>, 'Amount differs': 'in both files, with different amounts' };
  const blanks = report.notes.some((n) => /could not be matched/.test(n));
  return (
    <section className="panel findings">
      <header><h2>{total.ok ? 'How the differences cancel out' : 'Where the difference comes from'}</h2></header>
      <ul>
        {gap.parts.map((p) => {
          const label = named(p.status, sides);
          return (
            <li key={p.status} className="part">
              <div><h3 dir="auto">{label}</h3><p>{p.count.toLocaleString('en-US')} {p.count === 1 ? 'record' : 'records'}, {why[p.status]}{p.count > 1 && Math.abs(p.amount) < 0.005 && ' that cancel out'}</p></div>
              <b>{money(p.amount)}</b>
              <See count={p.count} what="record" about={label} onClick={() => onOpen(p.table, p.status)} />
            </li>
          );
        })}
        {gap.rest !== 0 && <li className="part">
          <div><h3>{blanks ? 'Small differences counted as matched, and rows with no reference' : 'Small differences counted as matched'}</h3></div>
          <b>{money(gap.rest)}</b>
        </li>}
        <li className={total.ok ? 'part total' : 'part total off'}><div><h3>Difference in total</h3><p>{sides ? <><bdi>{a}</bdi> minus <bdi>{b}</bdi></> : 'The first file minus the second file'}</p></div><b>{total.diff}</b></li>
      </ul>
    </section>
  );
}
