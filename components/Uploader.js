'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, ChartNoAxesColumn, Check, GitCompareArrows, LoaderCircle, Store, Upload, WandSparkles, X } from 'lucide-react';
import { ReportBody } from './Skeleton';
import Stepper from './Stepper';
import Working from './Working';

const OK = /\.(xlsx|xlsm|xls|csv|tsv|txt|pdf)$/i;
const MAX_FILES = 20, MAX_BYTES = 50 * 1024 * 1024;
const MODES = [
  ['auto', WandSparkles, 'Automatic', 'Not sure? Choose this. The app looks at your files and picks the right report.'],
  ['noon', Store, 'Noon and books', 'Shows your profit, and checks payouts, costs, stock and returns.'],
  ['compare', GitCompareArrows, 'Compare two files', 'Shows which orders or invoices are missing or have another amount.'],
  ['summary', ChartNoAxesColumn, 'Summary', 'Shows the totals and the top records of each file.'],
];
const STEPS = ['Add files', 'Choose report', 'Get result'];
// What a person can learn from a Noon month, and the files that answer it.
const GUIDE = [
  ['Sales and fees', 'Noon transaction report and weekly statements'],
  ['Profit', 'Your purchase report, or your stock list with its value'],
  ['Stock', 'Noon inventory for the first and the last day, and stock movements'],
  ['Deliveries', 'Noon received stock and your purchase report'],
  ['What Noon owes you', 'The Noon account from your books'],
];
const NOON = ['Noon transactions', 'Noon weekly statement', 'Noon inventory', 'Noon stock movements', 'Noon received stock', 'Purchase report', 'Noon account in the books'].map((n) => `${n}.xlsx`);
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

export default function Uploader({ ai }) {
  const [files, setFiles] = useState([]);
  const [mode, setMode] = useState('auto');
  const [tol, setTol] = useState('1');
  const [check, setCheck] = useState(ai);
  const [over, setOver] = useState(false);
  const [page, setPage] = useState(0); // of the form: 0 the files, 1 the report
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
      say(wrong, 'Only Excel, CSV and PDF files can be read.'), say(twice, 'Already in the list.'),
      say(many, `The limit is ${MAX_FILES} files.`), say(large, 'The limit is 50 MB in total.'),
    ].filter(Boolean).join(' ');
    setFiles(next);
    setError(text ? { at: 'files', text } : {});
  }

  function remove(f) {
    setFiles(files.filter((x) => x !== f)); setError({});
    addButton.current.focus();
  }

  async function samples(folder, names) {
    try {
      add(await Promise.all(names.map(async (n) => {
        const res = await fetch(`/samples/${folder}${encodeURIComponent(n)}`);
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
      drop: (e) => { setOver(false); if (holdsFiles(e)) { setPage(0); add(e.dataTransfer.files); } },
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
  function go(to) {
    setPage(to); setError({}); window.scrollTo(0, 0);
    title.current.focus({ preventScroll: true });
  }
  useEffect(() => {
    if (!waiting) return;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [waiting]);
  useEffect(() => () => work.current?.abort(), []);

  const pdf = files.some((f) => /\.pdf$/i.test(f.name));
  function fileProblem() {
    if (!files.length) return { at: 'files', text: 'Add at least one Excel or CSV file first.' };
    if (files.every((f) => /\.pdf$/i.test(f.name))) return { at: 'files', text: 'Add at least one Excel or CSV file with the PDF reference.' };
    if (pdf && !ai) return { at: 'files', text: 'PDF files need AI review, and it is not set up in this app. Remove the PDF files to continue.' };
  }
  function problem() {
    if (mode === 'compare' && files.length !== 2) {
      return { at: 'type', text: `Compare two files needs exactly two files, and there ${files.length === 1 ? 'is 1. Go back and add one more' : `are ${files.length}. Go back and remove ${files.length - 2}`}, or choose another report.` };
    }
    if (mode !== 'summary' && !tolOk) return { at: 'tol', text: 'Enter a number, 0 or more, such as 1 or 0.50.' };
    if (pdf && (!check || mode === 'summary')) return { at: 'type', text: mode === 'summary' ? 'A summary cannot use PDF files. Choose another report, or go back and remove the PDF files.' : 'PDF files need AI review. Turn it on, or go back and remove the PDF files.' };
  }

  async function create(e) {
    e.preventDefault();
    const p = fileProblem() ?? (page > 0 ? problem() : undefined);
    if (p) return setError({ ...p, focus: true });
    if (!page) return go(1);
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
      const data = await post('/api/reports', { id: sign.id, names: files.map((f) => f.name), mode, tolerance: mode === 'summary' ? '1' : tol.trim(), ai: check && mode !== 'summary' }, 'The report could not be made. Your files are still here, so you can try again.');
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
  const time = check && mode !== 'summary' ? '1 to 3 minutes' : '10 to 70 seconds';
  const status = [files.length && !error.at ? `${count(files.length)} added` : '', `Uploading ${count(files.length)}`, 'Files uploaded. Making the report. This usually takes ' + time + '.'][step];
  const lead = waiting ? 'It opens here as soon as it is ready.' : page ? 'If you are not sure, keep Automatic.' : 'Add the files you want to check. The app reads them for you.';
  const [, , chosen] = MODES.find(([v]) => v === mode);
  return (
    <>
      <header className="top wizard-top">
        <div><h1 ref={title} tabIndex={-1}>{waiting ? 'Creating your report' : page ? 'Choose your report' : 'New report'}</h1><p className="lead">{lead}</p></div>
        <Stepper steps={STEPS} at={waiting ? 2 : page} onGo={waiting ? undefined : go} />
      </header>
      <div className="page">
        <p className="sr" role="status">{status}</p>
        {waiting ? <Wait files={files} sent={sent} step={step} time={time} /> : (
          <form onSubmit={create} noValidate>
            {!page ? <div className="create">
              <section className="panel" aria-labelledby="files-title">
                <header><h2 id="files-title">{files.length ? `${count(files.length)} added` : 'Your files'}</h2><p>{files.length ? `${size(total(files))} of 50 MB` : `Up to ${MAX_FILES} files, 50 MB in total`}</p></header>
                {files.length > 0 && (
                  <ol className="file-list">{files.map((f) => (
                    <li key={f.name + f.size}><span className="ext">{ext(f.name)}</span><span className="file-name" dir="auto">{f.name}</span><small>{size(f.size)}</small>
                      <button type="button" className="icon" aria-label={`Remove ${f.name}`} onClick={() => remove(f)}><X size={16} /></button></li>
                  ))}</ol>
                )}
                <div className={`drop${files.length ? '' : ' no-files'}${over ? ' over' : ''}`}>
                  <input ref={input} type="file" multiple hidden accept=".xlsx,.xlsm,.xls,.csv,.tsv,.txt,.pdf" onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
                  <div className="invite">
                    {!files.length && <><span className="tile"><Upload size={20} /></span><h3><span className="mouse">Drag and drop your files here</span><span className="touch">Add your files</span></h3><p>Excel or CSV{ai && ', and PDF as a reference'}</p></>}
                    <div className="pick"><button ref={addButton} type="button" className={files.length ? 'btn quiet small' : 'btn'} onClick={() => input.current.click()}>{files.length ? 'Add more files' : 'Choose files'}</button></div>
                    {files.length > 0 && <span className="mouse">or drop them here</span>}
                  </div>
                </div>
                {note('files')}
                {!files.length && <p className="samples">No files at hand? Try <button type="button" className="link" onClick={() => samples('noon/', NOON)}>a sample month of Noon files</button> or <button type="button" className="link" onClick={() => samples('', ['Sample sales.xlsx', 'Sample bank receipts.csv'])}>two sample files to compare</button></p>}
                {files.length > 0 && <div className="onward"><button className="btn main">Continue<ArrowRight size={16} /></button></div>}
              </section>
              <aside className="panel guide" aria-labelledby="guide-title">
                <header><h2 id="guide-title">Which files do I need?</h2></header>
                <p>For Noon, add what you have. Each file lets the app check one thing more.</p>
                <dl>{GUIDE.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
                <p>To compare two lists, such as sales and bank receipts, add just those two files.</p>
              </aside>
            </div> : <div className="create">
              <section className="panel" aria-labelledby="type-title">
                <header><h2 id="type-title">What do you want to know?</h2></header>
                <fieldset className="modes" aria-labelledby="type-title">{MODES.map(([v, Icon, t, d]) => (
                  <label key={v}><span className="tile"><Icon size={18} /></span><b>{t}</b><span className="about-mode">{d}</span><input type="radio" name="mode" value={v} checked={mode === v} onChange={() => { setMode(v); setError({}); }} /></label>
                ))}</fieldset>
                {note('type')}
              </section>
              <aside className="panel review" aria-labelledby="yours-title">
                <header><h2 id="yours-title">Your report</h2></header>
                <dl>
                  <div><dt>Files</dt><dd>{count(files.length)}, {size(total(files))}</dd></div>
                  <div><dt>Report</dt><dd>{chosen}</dd></div>
                </dl>
                {mode !== 'summary' && (
                  <div className="field">
                    <label htmlFor="tol">Ignore small differences up to</label>
                    <input id="tol" type="text" inputMode="decimal" autoComplete="off" value={tol} aria-invalid={error.at === 'tol'} aria-describedby={error.at === 'tol' ? 'error-tol tol-help' : 'tol-help'} onChange={(e) => { setTol(e.target.value); setError({}); }} />
                    {note('tol')}
                    <p className="muted" id="tol-help">With 1, amounts of 100.00 and 100.80 count as matched. Use 0 for an exact match.</p>
                  </div>
                )}
                {ai && mode !== 'summary' && (
                  <label className="field ai-pick"><input type="checkbox" checked={check} onChange={(e) => { setCheck(e.target.checked); setError({}); }} /><span><b>AI review</b><span className="muted">Claude explains the differences. Column names, some rows, PDF files and the results are sent to Anthropic.</span></span></label>
                )}
                <div className="send">
                  {note('go')}
                  <button className="btn main">Create report</button>
                  <button type="button" className="btn quiet" onClick={() => go(0)}><ArrowLeft size={16} />Back to files</button>
                  <p className="muted">Usually ready in {time}</p>
                </div>
              </aside>
            </div>}
          </form>
        )}
      </div>
    </>
  );
}

function Wait({ files, sent, step, time }) {
  const uploaded = step === 2;
  return (<>
    <ol className="panel steps">
      <li className={uploaded ? 'done' : 'now'}>
        <span className="mark">{uploaded ? <Check size={15} strokeWidth={3} /> : <LoaderCircle size={16} className="spin" />}</span>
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
        <span className="mark">{uploaded && <LoaderCircle size={16} className="spin" />}</span>
        <div>{uploaded
          ? <Working title="Reading files and making the report" hint={`Usually ${time}. Keep this page open.`} />
          : <b className="later">Reading files and making the report</b>}
        </div>
      </li>
    </ol>
    <div className="coming"><ReportBody /></div>
  </>);
}
