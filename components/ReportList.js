'use client';
import { useRef, useState } from 'react';
import Link from 'next/link';
import { ChartNoAxesColumn, Plus, Scale, Search } from 'lucide-react';
import DeleteButton from './DeleteButton';
import FileNames from './FileNames';
import When from './When';

/** Reports made before the list kept results have none. */
function Result({ brief }) {
  if (!brief?.text) return <span className="muted">Open to see</span>;
  return <><b>{brief.text}</b>{brief.open > 0 ? <small className="off">{brief.open.toLocaleString('en-US')} to check</small> : brief.open === 0 && <small>Nothing to check</small>}</>;
}

export default function ReportList({ reports }) {
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  // The stored list can lag behind for a while, so a deleted report is hidden here at once.
  const [gone, setGone] = useState([]);
  const heading = useRef(null), search = useRef(null);

  const left = reports.filter((r) => !gone.includes(r.id));
  const types = [...new Set(left.map((r) => r.title))];
  const find = q.trim().toLowerCase();
  const shown = left.filter((r) => (!types.includes(type) || r.title === type) && (!find || [r.title, ...r.files].some((x) => x.toLowerCase().includes(find))));
  return (
    <>
      <header className="top">
        <div><h1 ref={heading} tabIndex={-1}>All reports</h1><p className="lead">Open a past report, or download its PDF and Excel files.</p></div>
        <Link className="btn" href="/"><Plus size={16} strokeWidth={2.5} />New report</Link>
      </header>
      <div className="page">
        <p className="sr" role="status">{gone.length > 0 && `Report deleted. ${left.length} left.`}</p>
        <section className="panel" aria-label="Reports">
          {!left.length ? <div className="empty"><p>No reports yet. Add an Excel or CSV file to create the first one.</p><Link className="btn" href="/">New report</Link></div> : <>
            <div className="finder">
              <label className="search"><Search size={16} /><span className="sr">Search by file name</span><input ref={search} type="search" dir="auto" placeholder="Search by file name" value={q} onChange={(e) => setQ(e.target.value)} /></label>
              {types.length > 1 && <select aria-label="Type of report" value={type} onChange={(e) => setType(e.target.value)}><option value="">All types</option>{types.map((t) => <option key={t}>{t}</option>)}</select>}
              <p className="muted" role="status">{shown.length === left.length ? `${left.length} ${left.length === 1 ? 'report' : 'reports'}` : `${shown.length} of ${left.length} reports`}</p>
            </div>
            {shown.length ? (
              <table className="all">
                <thead><tr><th>Report</th><th>Result</th><th>Created</th><th><span className="sr">Delete</span></th></tr></thead>
                <tbody>{shown.map((r) => {
                  const Type = /reconciliation/i.test(r.title) ? Scale : ChartNoAxesColumn;
                  return (
                    <tr key={r.id}>
                      <td><Link className="open" href={`/reports/${r.id}`}><span className="tile"><Type size={17} /></span><span className="what"><FileNames files={r.files} /><small>{r.title}</small></span></Link></td>
                      <td><Result brief={r.brief} /></td>
                      <td><When time={r.time} /></td>
                      <td><DeleteButton report={r} onDeleted={() => { setGone([...gone, r.id]); heading.current.focus(); }} /></td>
                    </tr>
                  );
                })}</tbody>
              </table>
            ) : <div className="empty"><p>No report matches your search.</p><button className="btn quiet" onClick={() => { setQ(''); setType(''); search.current.focus(); }}>Clear search</button></div>}
          </>}
        </section>
      </div>
    </>
  );
}
