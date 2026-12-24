'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, Download, FileSpreadsheet } from 'lucide-react';
import Cautions from './Cautions';
import Charts from './Charts';
import Checks from './Checks';
import Details from './Details';
import Figures from './Figures';
import FilesNotes from './FilesNotes';
import Gap from './Gap';
import PdfTab from './PdfTab';
import Settings from './Settings';
import Verdict from './Verdict';
import When from './When';
import { cautions, comparedNames, detailTables, problemCount, sideNames, verdict } from './findings';

const TABS = [['overview', 'Overview'], ['details', 'Details'], ['pdf', 'PDF'], ['files', 'Files and notes']];

const statusFor = (table) => (table && problemCount(table) ? 'attention' : '');

/** Reads the address, so that the Back button and a copied link lead to the same rows. Anything that does not fit is ignored. */
function readPlace(params, reports) {
  const num = (k, max) => { const n = Number(params.get(k) ?? NaN); return Number.isInteger(n) && n >= 0 && n < max ? n : -1; };
  const which = Math.max(0, num('sheet', reports.length)), tables = detailTables(reports[which]);
  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'overview';
  // Details opens on the first table that needs attention, or on the first table when none does.
  const asked = num('table', tables.length), table = asked >= 0 ? asked : Math.max(0, tables.findIndex((t) => problemCount(t) > 0));
  return { which, tab, table, status: params.get('show') ?? statusFor(tables[table]) };
}

function writePlace({ which, tab, table, status }, how) {
  const q = new URLSearchParams();
  if (which) q.set('sheet', which);
  if (tab !== 'overview') q.set('tab', tab);
  if (table !== undefined) { q.set('table', table); q.set('show', status); }
  window.history[how](null, '', `${window.location.pathname}${`?${q}`.replace(/^\?$/, '')}`);
}

// Sheets of one workbook are called "Sales.xlsx - October", "Sales.xlsx - November". This is the part they share.
function sharedName(reports) {
  const [first, ...rest] = reports.map((r) => r.subtitle);
  let n = 0;
  while (n < first.length && rest.every((s) => s[n] === first[n])) n++;
  const cut = first.lastIndexOf(' - ', n - 3);
  return cut < 0 ? '' : first.slice(0, cut + 3);
}

export default function ReportView({ id, files, reports, version, created }) {
  const { which, tab, table, status } = readPlace(useSearchParams(), reports);
  // Goes up each time a link leads to rows, so that Details moves there; 0 when the reader opened a tab.
  const [jump, setJump] = useState(0);
  const r = reports[which], limits = cautions(reports, r, files), v = verdict(r, limits), sides = sideNames(r, files);
  const shared = reports.length > 1 ? sharedName(reports) : '';
  const url = `/api/reports/${id}/report`;

  const show = (k, how = 'pushState') => { setJump(0); if (k !== tab) writePlace({ which, tab: k }, how); };
  const open = (i, wanted) => { setJump(jump + 1); writePlace({ which, tab: 'details', table: i, status: wanted }, 'pushState'); };
  const keys = (e) => {
    const now = TABS.findIndex(([k]) => k === tab);
    const i = { ArrowRight: (now + 1) % TABS.length, ArrowLeft: (now + TABS.length - 1) % TABS.length, Home: 0, End: TABS.length - 1 }[e.key];
    if (i === undefined) return;
    e.preventDefault();
    show(TABS[i][0], 'replaceState'); e.currentTarget.children[i].focus();
  };

  const compared = r.controls?.kind === 'compare', result = v.state !== 'none';
  const figures = <Figures report={r} />, charts = <Charts report={r} sides={sides} onOpen={open} />, settings = <Settings id={id} report={r} version={version} title={result && 'How this was worked out'} />;
  return (
    <>
      <header className="top report-top">
        <div className="title">
          <p className="crumb"><Link href="/reports"><ArrowLeft size={14} />All reports</Link></p>
          <h1>{r.title}</h1>
          <p className="lead">{compared ? <><bdi>{comparedNames(r)[0]}</bdi> and <bdi>{comparedNames(r)[1]}</bdi></> : <bdi>{shared ? shared.slice(0, -3) : r.subtitle}</bdi>}, created <When time={created} /></p>
        </div>
        <div className="acts"><a className="btn quiet" href={`${url}.xlsx`}><FileSpreadsheet size={16} />Download Excel</a><a className="btn" href={`${url}.pdf`}><Download size={16} />Download PDF</a></div>
        <div className="bar-row">
          <div className="tabs" role="tablist" aria-label="Report sections" onKeyDown={keys}>
            {TABS.map(([k, l]) => <button key={k} role="tab" id={`tab-${k}`} aria-controls="panel" aria-selected={tab === k} tabIndex={tab === k ? 0 : -1} onClick={() => show(k)}>{l}</button>)}
          </div>
          {reports.length > 1 && <label className="which">{shared ? 'Sheet' : 'File'}<select value={which} dir="auto" onChange={(e) => { setJump(0); writePlace({ which: +e.target.value, tab }, 'replaceState'); }}>{reports.map((x, i) => <option key={i} value={i}>{x.subtitle.slice(shared.length)}</option>)}</select></label>}
        </div>
      </header>
      <div className="page" role="tabpanel" id="panel" aria-labelledby={`tab-${tab}`}>
        {tab === 'overview' && <div className="overview">
          {result && <Verdict report={r} v={v} sides={sides} onOpen={open} />}
          <Cautions list={limits} />
          {result ? <div className="split">
            <div><Checks report={r} v={v} sides={sides} onOpen={open} /><Gap report={r} sides={sides} onOpen={open} /></div>
            <aside aria-label="Figures and settings">{compared ? charts : figures}{settings}</aside>
          </div> : <>{figures}{settings}</>}
          {!compared && charts}
        </div>}
        {tab === 'details' && <Details key={`${version}${which}`} report={r} files={files} table={table} status={status} jump={jump} onTable={(i) => { setJump(0); writePlace({ which, tab, table: i, status: statusFor(detailTables(r)[i]) }, 'replaceState'); }} />}
        {tab === 'pdf' && <PdfTab url={url} version={version} />}
        {tab === 'files' && <FilesNotes files={files} notes={r.notes} />}
      </div>
    </>
  );
}
