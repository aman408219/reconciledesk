'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Download, FileSpreadsheet, LoaderCircle } from 'lucide-react';
import Chart from './Charts';
import Checks from './Checks';
import Details from './Details';
import FilesNotes from './FilesNotes';
import PdfTab from './PdfTab';

export default function ReportView({ id, files, reports, version }) {
  const [which, setWhich] = useState(0);
  const [tab, setTab] = useState('overview');
  const [at, setAt] = useState({ table: 0, status: '' });
  const r = reports[which];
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
      {reports.length > 1 && <label className="which">Sheet<select value={which} onChange={(e) => { setWhich(+e.target.value); setAt({ table: 0, status: '' }); }}>{reports.map((x, i) => <option key={i} value={i}>{x.subtitle}</option>)}</select></label>}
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
        {tab === 'details' && <Details key={`${version}${which}`} report={r} files={files} table={at.table} status={at.status} onTable={(table) => setAt({ table, status: '' })} />}
        {tab === 'pdf' && <PdfTab url={url} version={version} />}
        {tab === 'files' && <FilesNotes files={files} notes={r.notes} />}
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
