const isZero = (v) => /^-?0(\.0+)?$/.test(v);

// A comparison shows all of its figures in the result already.
export default function Figures({ report }) {
  if (report.controls?.kind === 'compare' || !report.kpis.length) return null;
  return (
    <section className="panel figures">
      <header><h2>Key figures</h2></header>
      <dl>{report.kpis.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className={isZero(v) ? 'zero' : undefined}>{v}</dd></div>)}</dl>
    </section>
  );
}
