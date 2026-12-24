'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChartNoAxesColumn, Check, FileCheck2, FileDown, GitCompareArrows, ListChecks, Store, Upload, WandSparkles, X } from 'lucide-react';
import Working from './Working';

const OK = /\.(xlsx|xlsm|xls|csv|tsv|txt)$/i;
const MAX_FILES = 20, MAX_BYTES = 50 * 1024 * 1024;
const MODES = [
  ['auto', WandSparkles, 'Automatic', 'Picks the right report for your files'],
  ['summary', ChartNoAxesColumn, 'Summary', 'Totals, charts and top records for each file'],
  ['compare', GitCompareArrows, 'Compare two files', 'Matches orders or invoices and finds differences'],
  ['noon', Store, 'Noon and books', 'Checks stock, statements, payouts and shipments'],
];
const ASK = 'If this keeps happening, tell the person who set up the app.';
const size = (n) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`);
const count = (n) => `${n} ${n === 1 ? 'file' : 'files'}`;
const total = (files) => files.reduce((n, f) => n + f.size, 0);
const ext = (name) => name.split('.').pop().toUpperCase();
const same = (a) => (b) => a.name === b.name && a.size === b.size;

async function post(url, body, failed) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((res.status < 500 && data.error) || `${failed} ${ASK}`);
  return data;
}

// fetch cannot say how much of a file has been sent, so this uses XMLHttpRequest.
function send(url, fields, file, signal, onSent) {
  return new Promise((resolve, reject) => {
    const body = new FormData(), x = new XMLHttpRequest();
    for (const [k, v] of Object.entries(fields)) body.append(k, v);
    body.append('file', file);
    x.open('POST', url);
    x.upload.onprogress = (e) => e.lengthComputable && onSent(e.loaded / e.total);
    x.onload = () => {
      if (x.status >= 200 && x.status < 300) return resolve();
      console.error('Upload refused', x.status, x.responseText);
      reject(new Error(/too large/i.test(x.responseText)
        ? `${file.name} is too large for the file storage. Make it smaller, or split it into two files.`
        : `${file.name} could not be uploaded, because the file storage refused it. Try again. ${ASK}`));
    };
    x.onerror = () => reject(new TypeError('No connection'));
    signal.addEventListener('abort', () => x.abort());
    x.send(body);
  });
}

export default function Uploader() {
  const [files, setFiles] = useState([]);
  const [mode, setMode] = useState('auto');
  const [tol, setTol] = useState('1');
  const [over, setOver] = useState(false);
  const [step, setStep] = useState(0); // 0 filling in the form, 1 uploading, 2 making the report
  const [sent, setSent] = useState([]); // for each file: the part sent, from 0 to 1, then 'done'
  const [error, setError] = useState({}); // { at: 'files', 'tol' or 'go', text }
  const input = useRef(null), addButton = useRef(null), title = useRef(null), work = useRef(null);
  const router = useRouter();
  const tolOk = /^(\d{1,9}\.?\d*|\.\d+)$/.test(tol.trim());

  function add(list) {
    const next = [...files], wrong = [], twice = [], many = [], large = [];
    for (const f of list) {
      if (!OK.test(f.name)) wrong.push(f.name);
      else if (next.some(same(f))) twice.push(f.name);
      else if (next.length >= MAX_FILES) many.push(f.name);
      else if (total(next) + f.size > MAX_BYTES) large.push(f.name);
      else next.push(f);
    }
    const say = (names, why) => names.length > 0 && `Not added: ${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}. ${why}`;
    const text = [
      say(wrong, 'Only Excel and CSV files can be read.'), say(twice, 'Already in the list.'),
      say(many, `The limit is ${MAX_FILES} files.`), say(large, 'The limit is 50 MB in total.'),
    ].filter(Boolean).join(' ');
    setFiles(next);
    setError(text ? { at: 'files', text } : {});
  }

  function remove(f) {
    setFiles(files.filter((x) => x !== f)); setError({});
    addButton.current.focus();
  }

  async function samples() {
    try {
      add(await Promise.all(['Sample sales.xlsx', 'Sample bank receipts.csv'].map(async (n) => {
        const res = await fetch(`/samples/${encodeURIComponent(n)}`);
        if (!res.ok) throw new Error();
        return new File([await res.blob()], n);
      })));
    } catch {
      setError({ at: 'files', text: 'The sample files could not be loaded. Check your connection and try again.' });
    }
  }

  // Files can be dropped anywhere on the page. Without this, a near miss makes the browser open the file and the form is lost.
  useEffect(() => {
    const holdsFiles = (e) => e.dataTransfer.types.includes('Files') && (e.preventDefault(), !step);
    const on = {
      dragover: (e) => { if (holdsFiles(e)) setOver(true); },
      dragleave: (e) => { if (!e.relatedTarget) setOver(false); },
      drop: (e) => { setOver(false); if (holdsFiles(e)) add(e.dataTransfer.files); },
    };
    for (const [k, f] of Object.entries(on)) window.addEventListener(k, f);
    return () => { for (const [k, f] of Object.entries(on)) window.removeEventListener(k, f); };
  });

  // The form and the wait replace each other, so focus has to be moved by hand.
  useEffect(() => {
    if (step === 1) title.current.focus();
    if (!step && error.focus) document.getElementById(error.at === 'tol' ? 'tol' : `error-${error.at}`).focus();
  }, [step, error]);

  const waiting = step > 0;
  useEffect(() => {
    if (!waiting) return;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [waiting]);
  useEffect(() => () => work.current?.abort(), []);

  function problem() {
    if (!files.length) return { at: 'files', text: 'Add at least one Excel or CSV file first.' };
    if (mode === 'compare' && files.length !== 2) {
      return { at: 'files', text: `Compare two files needs exactly two files, and there ${files.length === 1 ? 'is 1. Add one more' : `are ${files.length}. Remove ${files.length - 2}`}, or choose another report type.` };
    }
    if (mode !== 'summary' && !tolOk) return { at: 'tol', text: 'Enter a number, 0 or more, such as 1 or 0.50.' };
  }

  async function create(e) {
    e.preventDefault();
    const p = problem();
    if (p) return setError({ ...p, focus: true });
    const { signal } = (work.current = new AbortController());
    let uploaded = false;
    setError({}); setSent(files.map(() => 0)); setStep(1); window.scrollTo(0, 0);
    try {
      // The files go straight to Cloudinary, then the app makes the report from them.
      const sign = await post('/api/uploads', { files: files.map((f) => ({ name: f.name, size: f.size })) }, 'The upload could not be started. Try again in a moment.');
      if (signal.aborted) return;
      const mark = (i, v) => setSent((old) => old.map((x, j) => (j === i ? v : x)));
      await Promise.all(files.map((f, i) => send(sign.url, { ...sign.uploads[i], api_key: sign.api_key }, f, signal, (v) => mark(i, v)).then(() => mark(i, 'done'))));
      if (signal.aborted) return;
      uploaded = true; setStep(2);
      const data = await post('/api/reports', { id: sign.id, names: files.map((f) => f.name), mode, tolerance: mode === 'summary' ? '1' : tol.trim() }, 'The report could not be made. Your files are still here, so you can try again.');
      if (signal.aborted) return;
      router.push(`/reports/${data.id}`); router.refresh();
    } catch (err) {
      if (signal.aborted) return;
      work.current.abort(); // stops the other uploads when one has failed
      const lost = uploaded ? 'The connection was lost while the report was being made. Look under All reports before you try again, because it may still arrive there.'
        : 'The connection was lost while uploading. Check it and try again.';
      setError({ at: 'go', text: err instanceof TypeError ? lost : err.message, focus: true });
      setStep(0);
    }
  }

  const note = (at) => error.at === at && <p className="error" id={`error-${at}`} tabIndex={-1} role={error.focus ? undefined : 'alert'}>{error.text}</p>;
  const limits = `Up to ${MAX_FILES} files, 50 MB in total`;
  const status = [files.length && !error.at ? `${count(files.length)} added` : '', `Step 1 of 2: uploading ${count(files.length)}`, 'Step 2 of 2: reading files and making the report. This usually takes 10 to 70 seconds.'][step];
  return (
    <>
      <header className="top"><div>
        <h1 ref={title} tabIndex={-1}>{waiting ? 'Creating your report' : 'New report'}</h1>
        <p className="lead">{waiting ? 'It opens here as soon as it is ready.' : 'Add one file for a summary, or two to compare them. Noon and books files can be checked together.'}</p>
      </div></header>
      <div className="page">
        <p className="sr" role="status">{status}</p>
        {waiting ? <Wait files={files} sent={sent} step={step} /> : (
          <form className="create" onSubmit={create} noValidate>
            <div>
              <section className="panel" aria-labelledby="files-title">
                <header><h2 id="files-title">Files</h2><p>{limits}</p></header>
                {files.length > 0 && (
                  <ol className="file-list">{files.map((f) => (
                    <li key={f.name + f.size}><span className="ext">{ext(f.name)}</span><span className="file-name" dir="auto">{f.name}</span><small>{size(f.size)}</small>
                      <button type="button" className="icon" aria-label={`Remove ${f.name}`} onClick={() => remove(f)}><X size={16} /></button></li>
                  ))}</ol>
                )}
                <div className={`drop${files.length ? '' : ' no-files'}${over ? ' over' : ''}`}>
                  <input ref={input} type="file" multiple hidden accept=".xlsx,.xlsm,.xls,.csv,.tsv,.txt" onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
                  <div className="invite">
                    {!files.length && <><span className="tile"><Upload size={20} /></span><h3><span className="mouse">Drag and drop your files here</span><span className="touch">Add your files</span></h3><p>Excel or CSV</p></>}
                    <div className="pick">
                      <button ref={addButton} type="button" className={files.length ? 'btn quiet small' : 'btn quiet'} onClick={() => input.current.click()}>{files.length ? 'Add files' : 'Choose files'}</button>
                      {!files.length && <button type="button" className="link" onClick={samples}>Try it with sample files</button>}
                    </div>
                    {files.length > 0 && <span className="mouse">or drop more here</span>}
                  </div>
                </div>
                {note('files')}
              </section>
              <section className="panel" aria-labelledby="type-title">
                <header><h2 id="type-title">Report type</h2></header>
                <fieldset className="modes" aria-labelledby="type-title">{MODES.map(([v, Icon, t, d]) => (
                  <label key={v}><span className="tile"><Icon size={18} /></span><b>{t}</b><span className="about-mode">{d}</span><input type="radio" name="mode" value={v} checked={mode === v} onChange={() => { setMode(v); setError({}); }} /></label>
                ))}</fieldset>
              </section>
            </div>
            <aside aria-label="Summary of your report">
              <section className="panel review">
                <header><h2>Your report</h2></header>
                <dl>
                  <div><dt>Files</dt><dd>{files.length ? files.length : 'None yet'}</dd></div>
                  {files.length > 0 && <div><dt>Total size</dt><dd>{size(total(files))}</dd></div>}
                  <div><dt>Type</dt><dd>{MODES.find(([v]) => v === mode)[2]}</dd></div>
                </dl>
                {mode !== 'summary' && (
                  <div className="field">
                    <label htmlFor="tol">Ignore differences up to</label>
                    <input id="tol" type="text" inputMode="decimal" autoComplete="off" value={tol} aria-invalid={error.at === 'tol'} aria-describedby={error.at === 'tol' ? 'error-tol tol-help' : 'tol-help'} onChange={(e) => { setTol(e.target.value); setError({}); }} />
                    {note('tol')}
                    <p className="muted" id="tol-help">With 1, amounts of 100.00 and 100.80 count as matched. Use 0 for an exact match.</p>
                  </div>
                )}
                <div className="send">
                  {note('go')}
                  <button className="btn main">Create report</button>
                  <p className="muted">Usually ready in 10 to 70 seconds</p>
                </div>
              </section>
              <section className="panel includes">
                <header><h2>What you get</h2></header>
                <ul>
                  <li><FileCheck2 size={18} />A clear answer: what matches, what does not, and by how much</li>
                  <li><ListChecks size={18} />Every row behind a difference, ready to search and sort</li>
                  <li><FileDown size={18} />PDF and Excel versions to download and share</li>
                </ul>
              </section>
            </aside>
          </form>
        )}
      </div>
    </>
  );
}

function Wait({ files, sent, step }) {
  const uploaded = step === 2;
  return (
    <ol className="panel steps">
      <li className={uploaded ? 'done' : 'now'}>
        <span className="mark">{uploaded ? <Check size={15} strokeWidth={3} /> : 1}</span>
        <div>
          <b>{uploaded ? `${count(files.length)} uploaded` : `Uploading ${count(files.length)}`}</b>
          <ul className="file-list">{files.map((f, i) => {
            const part = `${Math.floor(sent[i] * 100)}%`;
            return (
              <li key={f.name + f.size}>
                <span className="ext">{ext(f.name)}</span><span className="file-name" dir="auto">{f.name}</span>
                {sent[i] === 'done' ? <small className="uploaded"><Check size={15} strokeWidth={2.5} />Uploaded</small> : <><small>{part}</small><div className="track"><i style={{ width: part }} /></div></>}
              </li>
            );
          })}</ul>
        </div>
      </li>
      <li className={uploaded ? 'now' : ''}>
        <span className="mark">2</span>
        <div>{uploaded
          ? <Working title="Reading files and making the report" hint="Usually 10 to 70 seconds. Keep this page open." />
          : <b className="later">Reading files and making the report</b>}
        </div>
      </li>
    </ol>
  );
}
