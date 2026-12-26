'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CalendarDays, Check, CircleAlert, Clock, Download, FileSpreadsheet, Files, Minus } from 'lucide-react';
import AiReview from './AiReview';
import Cautions from './Cautions';
import Charts from './Charts';
import Checks from './Checks';
import Details from './Details';
import Figures from './Figures';
import FilesNotes from './FilesNotes';
import Gap from './Gap';
import { firstStop } from './Inbox';
import NoonOverview from './NoonOverview';
import PdfTab from './PdfTab';
import Settings, { period } from './Settings';
import Verdict from './Verdict';
import When from './When';
import { int, some } from './cells';
import { cautions, comparedNames, detailTables, problemCount, sideNames, verdict } from './findings';
import { COST_NOTE } from './issues';
import { steps, stops } from './steps';

const TABS = [['overview', 'Overview'], ['details', 'Details'], ['pdf', 'PDF'], ['files', 'Files and notes']];

const statusFor = (table) => (table && problemCount(table) ? 'attention' : '');

/** Reads the address, so that the Back button and a copied link lead to the same place. Anything that does not fit is ignored. */
function readPlace(params, reports) {
  const num = (k, max) => { const n = Number(params.get(k) ?? NaN); return Number.isInteger(n) && n >= 0 && n < max ? n : -1; };
  const which = Math.max(0, num('sheet', reports.length)), tables = detailTables(reports[which]);
  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'overview';
  // Details opens on the first table that needs attention, or on the first table when none does.
  const asked = num('table', tables.length), table = asked >= 0 ? asked : Math.max(0, tables.findIndex((t) => problemCount(t) > 0));
  const [, i, back] = params.get('sort')?.match(/^(\d{1,2})(-?)$/) ?? [];
  return { which, tab, table, status: params.get('show') ?? statusFor(tables[table]), find: params.get('find') ?? '', sort: i ? { i: +i, back: !!back } : null, check: num('check', 100) };
}

function writePlace({ which, tab, table, status, find, sort, check }, how) {
  const q = new URLSearchParams();
  if (which) q.set('sheet', which);
  if (tab !== 'overview') q.set('tab', tab);
  if (table !== undefined) { q.set('table', table); q.set('show', status); }
  if (find) q.set('find', find);
  if (sort) q.set('sort', `${sort.i}${sort.back ? '-' : ''}`);
  if (check >= 0) q.set('check', check);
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

/** The result in a few words, next to the title on every tab. */
function Sign({ list, v }) {
  const open = list ? list.reduce((n, s) => n + s.open.length, 0) : v.rows || v.failed, skipped = list?.filter((s) => s.state === 'none').length ?? 0;
  if (v.state === 'none') return null;
  if (open) return <span className="tag warn sign"><CircleAlert size={14} aria-hidden="true" />{list ? `Not final, ${int(open)} to check` : `${int(open)} to check`}</span>;
  if (skipped || v.state === 'partial') return <span className="tag sign"><Minus size={14} strokeWidth={3} aria-hidden="true" />{skipped ? `${some(skipped, 'step')} not checked` : 'Not everything was checked'}</span>;
  return <span className="tag ok sign"><Check size={14} strokeWidth={3} aria-hidden="true" />Everything agrees</span>;
}

export default function ReportView({ id, files, reports, version, created, ai, aiReady }) {
  const { which, tab, table, status, find, sort, check } = readPlace(useSearchParams(), reports);
  // Goes up each time a link leads to rows, so that Details moves there; 0 when the reader opened a tab.
  const [jump, setJump] = useState(0);
  const [ask, setAsk] = useState(null); // the setting to change, or null while the panel is closed
  const r = reports[which], limits = cautions(reports, r, files), v = verdict(r, limits), sides = sideNames(r, files), list = r.flow && steps(r, v), c = r.controls;
  const shared = reports.length > 1 ? sharedName(reports) : '';
  const url = `/api/reports/${id}/report`;

  const show = (k, how = 'pushState') => { setJump(0); if (k !== tab) writePlace({ which, tab: k, check }, how); };
  const open = (i, wanted, more = {}) => { setJump(jump + 1); writePlace({ which, tab: 'details', table: i, status: wanted, check, ...more }, 'pushState'); };
  const keys = (e) => {
    const now = TABS.findIndex(([k]) => k === tab);
    const i = { ArrowRight: (now + 1) % TABS.length, ArrowLeft: (now + TABS.length - 1) % TABS.length, Home: 0, End: TABS.length - 1 }[e.key];
    if (i === undefined) return;
    e.preventDefault();
    show(TABS[i][0], 'replaceState'); e.currentTarget.children[i].focus();
  };

  const compared = c?.kind === 'compare', result = v.state !== 'none', at = list && (check >= 0 && check < stops(list).length ? check : firstStop(list));
  const charts = <Charts report={r} sides={sides} onOpen={open} />, settings = <Settings id={id} report={r} version={version} ask={ask} onAsk={setAsk} />;
  return (
    <>
      <header className="top report-top">
        <div className="title">
          <div className="title-line"><p className="crumb"><Link href="/reports">All reports</Link><span aria-hidden="true">/</span></p><h1>{r.title}</h1><Sign list={list} v={v} /></div>
          <ul className="about-report">
            {compared ? <li><Files size={15} aria-hidden="true" /><span><bdi>{comparedNames(r)[0]}</bdi> and <bdi>{comparedNames(r)[1]}</bdi></span></li> : c?.kind === 'noon' ? <>
              <li><CalendarDays size={15} aria-hidden="true" /><span>{period(c.from || c.min, c.to || c.max)}</span></li>
              <li><Files size={15} aria-hidden="true" /><span>{some(files.length, 'file')}</span></li>
            </> : <li><Files size={15} aria-hidden="true" /><bdi>{shared ? shared.slice(0, -3) : r.subtitle}</bdi></li>}
            <li><Clock size={15} aria-hidden="true" /><span>Created <When time={created} /></span></li>
          </ul>
        </div>
        <div className="acts"><a className="btn quiet" href={`${url}.xlsx`}><FileSpreadsheet size={16} />Download Excel</a><a className="btn" href={`${url}.pdf`}><Download size={16} />Download PDF</a></div>
        <div className="bar-row">
          <div className="tabs" role="tablist" aria-label="Report sections" onKeyDown={keys}>
            {TABS.map(([k, l]) => <button key={k} role="tab" id={`tab-${k}`} aria-controls="panel" aria-selected={tab === k} tabIndex={tab === k ? 0 : -1} onClick={() => show(k)}>{l}{k === 'details' && <small aria-hidden="true">{detailTables(r).length}</small>}</button>)}
          </div>
          {reports.length > 1 && <label className="which">{shared ? 'Sheet' : 'File'}<select value={which} dir="auto" onChange={(e) => { setJump(0); writePlace({ which: +e.target.value, tab }, 'replaceState'); }}>{reports.map((x, i) => <option key={i} value={i}>{x.subtitle.slice(shared.length)}</option>)}</select></label>}
        </div>
      </header>
      <div className="page" role="tabpanel" id="panel" aria-labelledby={`tab-${tab}`}>
        {tab === 'overview' && list && <NoonOverview report={r} list={list} settings={settings} limits={limits.filter((n) => !/to a product cost/.test(n) && !COST_NOTE.test(n))} at={at} onAt={(i) => writePlace({ which, tab, check: i }, 'replaceState')}
          review={which === 0 && <AiReview id={id} ai={ai} ready={aiReady} report={r} onOpen={open} />} charts={charts} onOpen={open} onAsk={setAsk} />}
        {tab === 'overview' && !list && <div className="overview">
          {settings}
          {result && <Verdict report={r} v={v} sides={sides} onOpen={open} />}
          <Cautions list={limits} />
          {which === 0 && <AiReview id={id} ai={ai} ready={aiReady} report={r} onOpen={open} />}
          {!compared && <Figures report={r} />}
          {result && (compared ? <div className="split">
            <div><Checks report={r} v={v} sides={sides} onOpen={open} /><Gap report={r} sides={sides} onOpen={open} /></div>
            <aside aria-label="Records by status">{charts}</aside>
          </div> : <Checks report={r} v={v} sides={sides} onOpen={open} />)}
          {!compared && charts}
        </div>}
        {tab === 'details' && <Details key={`${version}${which}`} report={r} files={files} table={table} status={status} find={find} sort={sort} jump={jump} onOpen={open} onTable={(i) => { setJump(0); writePlace({ which, tab, table: i, status: statusFor(detailTables(r)[i]), check }, 'replaceState'); }} />}
        {tab === 'pdf' && <PdfTab url={url} version={version} />}
        {tab === 'files' && <FilesNotes files={files} notes={r.notes} />}
      </div>
    </>
  );
}
