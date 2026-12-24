'use client';
import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Working from './Working';

const pair = (a, b) => (a === b ? <b dir="auto">{a}</b> : <><b dir="auto">{a}</b> with <b dir="auto">{b}</b></>);

function sentence(c) {
  if (!c) return null;
  if (c.kind === 'compare') return <>Matched {c.key_a === c.key_b && 'on '}{pair(c.key_a, c.key_b)}, comparing {pair(c.val_a, c.val_b)}. </>;
  if (!c.group) return c.value && <>Adding up <b dir="auto">{c.value}</b>. </>;
  return <>Grouped by <b dir="auto">{c.group}</b>, {c.value ? <>adding up <b dir="auto">{c.value}</b></> : 'counting records'}. </>;
}

const fieldsOf = (c) => (!c ? [] : c.kind === 'summary'
  ? [['group', 'Group by', c.groups], ['value', 'Add up', c.values]]
  : [['key_a', 'Match, first file', c.cols_a], ['key_b', 'Match, second file', c.cols_b], ['val_a', 'Amount, first file', c.vals_a], ['val_b', 'Amount, second file', c.vals_b]]
).filter(([, , o]) => o.length);

/** How the result was worked out, in one sentence, with a form to change it. */
export default function Settings({ id, report, version, title }) {
  const router = useRouter(), box = useRef(null);
  const [busy, begin] = useTransition();
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done || busy) return;
    box.current.open = false;
    box.current.querySelector('summary').focus();
  }, [done, busy]);
  const c = report.controls, fields = fieldsOf(c);
  const rule = report.notes.map((n) => n.match(/^.*?ifferences up to .*? count as matched/)?.[0]).find(Boolean);
  const text = <>{sentence(c)}{rule && `${rule}.`}</>;
  if (!c && !rule) return null;
  const head = title && <header><h2>{title}</h2></header>;
  if (!fields.some(([, , o]) => o.length > 1)) return <section className="panel">{head}<p className="settings">{text}</p></section>;

  function save(e) {
    e.preventDefault();
    const body = JSON.stringify(Object.fromEntries(new FormData(e.currentTarget)));
    setError(''); setDone(false);
    // The transition stays busy until the refreshed report is on the page, not only until the server answers.
    begin(async () => {
      try {
        const res = await fetch(`/api/reports/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body });
        if (!res.ok) throw new Error((res.status < 500 && (await res.json().catch(() => ({}))).error) || 'The report could not be updated. Please try again.');
        begin(() => { router.refresh(); setDone(true); });
      } catch (err) {
        begin(() => setError(err instanceof TypeError ? 'The app cannot be reached. Check your connection and try again.' : err.message));
      }
    });
  }
  return (
    <section className="panel">
      {head}
      <details className="settings" ref={box}>
        <summary><span>{text}</span> <b>Change</b></summary>
        <form key={version} onSubmit={save}>
          {fields.map(([k, l, o]) => <label key={k}>{l}<select name={k} defaultValue={c[k]} disabled={busy}>{o.map((x) => <option key={x}>{x}</option>)}</select></label>)}
          <button className="btn quiet" disabled={busy}>Update report</button>
        </form>
        {busy && <Working title="Updating the report" hint="Usually 10 to 70 seconds. Keep this page open." />}
        {error && <p className="error" role="alert">{error}</p>}
      </details>
      <p className="sr" role="status">{busy ? 'Updating the report' : done ? 'Report updated' : ''}</p>
    </section>
  );
}
