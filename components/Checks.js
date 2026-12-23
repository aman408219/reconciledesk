import { Check } from 'lucide-react';

const val = (s) => Math.abs(Number(s.replaceAll(',', ''))) || 0;

// Both sides of each check meet at a centre line. A tick means they agree; a red figure is the gap.
export default function Checks({ checks }) {
  const good = checks.filter((c) => c.ok).length;
  return (
    <section className="checks">
      <header><h2>{good === checks.length ? 'Everything agrees' : `${good} of ${checks.length} checks agree`}</h2></header>
      <ul>
        {checks.map((c) => {
          const m = Math.max(val(c.a), val(c.b)) || 1;
          return (
            <li key={c.name} className={c.ok ? 'ok' : 'off'}>
              <h3>{c.name}</h3>
              <div className="a"><i style={{ width: `${(val(c.a) / m) * 100}%` }} /><span>{c.la}</span><b>{c.a}</b></div>
              <strong>{c.ok ? <><Check size={17} strokeWidth={3} /><span className="sr">Matched</span></> : <><span className="sr">Difference </span>{c.diff}</>}</strong>
              <div className="b"><i style={{ width: `${(val(c.b) / m) * 100}%` }} /><b>{c.b}</b><span>{c.lb}</span></div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
