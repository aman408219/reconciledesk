'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FileSpreadsheet, LoaderCircle, Upload, X } from 'lucide-react';

const OK = /\.(xlsx|xlsm|xls|csv|tsv|txt)$/i;
const MODES = [
  ['auto', 'Automatic', 'Picks the right report from your files'],
  ['summary', 'Summary', 'Totals, charts and top records for each file'],
  ['compare', 'Compare two files', 'Matches orders or invoices and finds differences'],
  ['noon', 'Noon and books', 'Stock, statements, payouts and shipments'],
];
const size = (n) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`);

export default function Uploader() {
  const [files, setFiles] = useState([]);
  const [mode, setMode] = useState('auto');
  const [tol, setTol] = useState('1');
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef(null);
  const router = useRouter();

  function add(list) {
    const all = [...list], bad = all.filter((f) => !OK.test(f.name));
    setError(bad.length ? `Not added: ${bad.map((f) => f.name).join(', ')}. Only Excel and CSV files can be read.` : '');
    setFiles((old) => [...old, ...all.filter((f) => OK.test(f.name) && !old.some((o) => o.name === f.name && o.size === f.size))]);
  }

  async function samples() {
    const names = ['Sample sales.xlsx', 'Sample bank receipts.csv'];
    add(await Promise.all(names.map(async (n) => new File([await (await fetch(`/samples/${encodeURIComponent(n)}`)).blob()], n))));
  }

  async function create(e) {
    e.preventDefault();
    if (mode === 'compare' && files.length !== 2) return setError('To compare, add exactly two files.');
    setBusy(true); setError('');
    const post = async (url, body) => {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      return data;
    };
    try {
      // The files go straight to Cloudinary, then the app makes the report from them.
      const sign = await post('/api/uploads', { files: files.map((f) => ({ name: f.name, size: f.size })) });
      await Promise.all(files.map(async (f, i) => {
        const body = new FormData();
        for (const [k, v] of Object.entries({ ...sign.uploads[i], api_key: sign.api_key })) body.append(k, v);
        body.append('file', f);
        const res = await fetch(sign.url, { method: 'POST', body });
        if (!res.ok) throw new Error(`${f.name} could not be uploaded: ${(await res.json().catch(() => ({}))).error?.message || res.status}`);
      }));
      const data = await post('/api/reports', { id: sign.id, names: files.map((f) => f.name), mode, tolerance: tol });
      router.push(`/reports/${data.id}`); router.refresh();
    } catch (err) {
      setError(err instanceof TypeError ? 'The app or the file storage is not responding. Check your connection and try again.' : err.message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={create}>
      <div className={`pad${over ? ' over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); }}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (!busy) add(e.dataTransfer.files); }}>
        <input ref={input} type="file" multiple hidden accept=".xlsx,.xlsm,.xls,.csv,.tsv,.txt" onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
        {files.length > 0 && (
          <ul>{files.map((f, i) => (
            <li key={f.name + f.size}><FileSpreadsheet size={18} /><span>{f.name}</span><small>{size(f.size)}</small>
              <button type="button" className="icon" disabled={busy} aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}><X size={17} /></button></li>
          ))}</ul>
        )}
        <div className="invite">
          {files.length === 0 && <Upload size={30} strokeWidth={1.6} />}
          <p>{files.length ? 'Drop more files here' : 'Drop Excel or CSV files here'}</p>
          <button type="button" className="btn quiet" disabled={busy} onClick={() => input.current.click()}>{files.length ? 'Add files' : 'Choose files'}</button>
          {files.length === 0 && <button type="button" className="link" onClick={samples}>Try it with sample files</button>}
        </div>
      </div>
      <fieldset className="modes" disabled={busy}><legend>Report</legend>
        {MODES.map(([v, t, d]) => (
          <label key={v}><input type="radio" name="mode" value={v} checked={mode === v} onChange={() => setMode(v)} /><b>{t}</b><span>{d}</span></label>
        ))}
      </fieldset>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="go">
        <label>Count as matched up to a difference of<input type="number" min="0" step="0.01" required value={tol} disabled={busy} onChange={(e) => setTol(e.target.value)} /></label>
        <button className="btn main" disabled={busy || !files.length}>{busy ? <><LoaderCircle size={18} className="spin" />Creating report</> : 'Create report'}</button>
      </div>
      <p className="sr" role="status">{busy ? 'Creating report' : ''}</p>
    </form>
  );
}
