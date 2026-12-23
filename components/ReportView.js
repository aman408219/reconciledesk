'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Download, FileSpreadsheet, LoaderCircle } from 'lucide-react';
import Chart from './Charts';
import Checks from './Checks';
import DataTable from './DataTable';

export default function ReportView({ id, files, reports, version }) {
  const [which, setWhich] = useState(0);
  const [tab, setTab] = useState('overview');
  const [t, setT] = useState(0);
  const r = reports[which];
  // The check list is drawn on the overview, so its table is not repeated here.
  const tables = r.tables.filter((x) => x.title !== 'Reconciliation checks');
  const url = `/api/reports/${id}/report`;
  const TABS = [['overview', 'Overview'], ['details', 'Details'], ['pdf', 'PDF'], ['files', 'Files and notes']];
  const keys = (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!d) return;
    const i = (TABS.findIndex(([k]) => k === tab) + d + TABS.length) % TABS.length;
    setTab(TABS[i][0]); e.currentTarget.children[i].focus();
  };
  return (
    <div className="report">
      <header className="head">
        <div><h1>{r.title}</h1><p className="muted">{r.subtitle}. Created {r.created}</p></div>
        <div className="acts"><a className="btn main" href={`${url}.pdf`}><Download size={18} />Download PDF</a><a className="btn quiet" href={`${url}.xlsx`}><FileSpreadsheet size={18} />Download Excel</a></div>
      </header>
      {reports.length > 1 && <label className="which">Sheet<select value={which} onChange={(e) => { setWhich(+e.target.value); setT(0); }}>{reports.map((x, i) => <option key={i} value={i}>{x.subtitle}</option>)}</select></label>}
      <div className="tabs" role="tablist" aria-label="Report sections" onKeyDown={keys}>
        {TABS.map(([k, l]) => <button key={k} role="tab" id={`tab-${k}`} aria-controls="panel" aria-selected={tab === k} tabIndex={tab === k ? 0 : -1} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      <div role="tabpanel" id="panel" aria-labelledby={`tab-${tab}`}>
        {tab === 'overview' && <>
          {r.controls && <Controls key={version} id={id} c={r.controls} />}
          {r.checks.length > 0 && <Checks checks={r.checks} />}
          <dl className="figures">{r.kpis.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          <div className="charts">{r.charts.map((c) => <Chart key={c.title} chart={c} />)}</div>
        </>}
        {tab === 'details' && <div className="details">
          {tables.length > 1 && <nav aria-label="Tables">{tables.map((x, i) => <button key={x.title} aria-current={i === t ? 'true' : undefined} onClick={() => setT(i)}><span>{x.title}</span><small>{x.rows.length.toLocaleString('en-US')}</small></button>)}</nav>}
          {tables[t] && <DataTable key={`${version}${which}-${t}`} table={tables[t]} />}
        </div>}
        {tab === 'pdf' && <iframe className="pdf" title="PDF report" src={`${url}.pdf?view&v=${encodeURIComponent(version)}`} />}
        {tab === 'files' && <div className="about">
          <section><h2>Files used</h2><ul className="used">{files.map((f, i) => <li key={i}><b>{f.name}</b><span>{f.kind}, {f.rows.toLocaleString('en-US')} {f.rows === 1 ? 'row' : 'rows'}</span></li>)}</ul></section>
          <section><h2>Notes</h2>{r.notes.length ? <ul className="notes">{r.notes.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="muted">No notes for this report.</p>}</section>
        </div>}
      </div>
    </div>
  );
}

function Controls({ id, c }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fields = (c.kind === 'summary'
    ? [['group', 'Group by', c.groups], ['value', 'Add up', c.values]]
    : [['key_a', 'Match, first file', c.cols_a], ['key_b', 'Match, second file', c.cols_b], ['val_a', 'Amount, first file', c.vals_a], ['val_b', 'Amount, second file', c.vals_b]]
  ).filter(([, , o]) => o.length);
  if (!fields.some(([, , o]) => o.length > 1)) return null;
  async function save(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const res = await fetch(`/api/reports/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(new FormData(e.target))) });
      if (!res.ok) throw new Error((await res.json()).error);
      router.refresh();
    } catch (err) {
      setError(err instanceof TypeError ? 'The app is not responding. Check that it is still running in the terminal.' : err.message);
    }
    setBusy(false);
  }
  return (
    <form className="controls" onSubmit={save}>
      {fields.map(([k, l, o]) => <label key={k}>{l}<select name={k} defaultValue={c[k]}>{o.map((x) => <option key={x}>{x}</option>)}</select></label>)}
      <button className="btn quiet" disabled={busy}>{busy && <LoaderCircle size={17} className="spin" />}{busy ? 'Updating report' : 'Update report'}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}
