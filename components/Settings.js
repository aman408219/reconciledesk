'use client';
import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, LoaderCircle, SlidersHorizontal, X } from 'lucide-react';
import Working from './Working';

const day = (d, year) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(year && { year: 'numeric' }), timeZone: 'UTC' });
/** "31 Aug to 30 Sep 2026", with the first year only when it is another one. */
export const period = (from, to) => (from === to ? day(from, true) : `${day(from, from.slice(0, 4) !== to.slice(0, 4))} to ${day(to, true)}`);

// What the choices mean, in one sentence each.
const SAYS = {
  'Average purchase price': 'The average of what you paid in the purchase report.',
  'Latest purchase price': 'What you paid the last time you bought the product.',
  'Average with opening stock': 'The average of your opening stock and your purchases together.',
  'As in the files': 'The amounts are used as they are.',
  'Take out 5% VAT': 'Sales and charges are divided by 1.05. The product cost stays as it is.',
  'Take out 15% VAT': 'Sales and charges are divided by 1.15. The product cost stays as it is.',
};

const fieldsOf = (c) => (!c ? [] : c.kind === 'noon' ? [['cost', 'Product cost', c.costs], ['vat', 'VAT in the profit', c.vats]] : c.kind === 'summary'
  ? [['group', 'Group by', c.groups], ['value', 'Add up', c.values]]
  : [['key_a', 'Match, first file', c.cols_a], ['key_b', 'Match, second file', c.cols_b], ['val_a', 'Amount, first file', c.vals_a], ['val_b', 'Amount, second file', c.vals_b]]
).filter(([, , o]) => o.length);

/** [label, value, the field it opens] for each choice behind the report. */
function choices(c, limit) {
  const both = (a, b) => (a === b ? a : `${a} with ${b}`), out = [];
  if (c?.kind === 'noon') {
    out.push(['Period', c.from || c.to ? period(c.from || c.min, c.to || c.max) : 'All dates', 'from']);
    if (c.costs.length) out.push(['Cost', c.cost, 'cost']);
    if (c.vat) out.push(['VAT', c.vat, 'vat']);
    if (c.account?.length) out.push(['Noon balances', c.account.some(([, , v]) => v) ? 'Typed in' : 'Not typed in', 'soa_open']);
  } else if (c?.kind === 'compare') out.push(['Matched on', both(c.key_a, c.key_b), 'key_a'], ['Comparing', both(c.val_a, c.val_b), 'val_a']);
  else if (c) out.push(...(c.group ? [['Grouped by', c.group, 'group'], ['Adding up', c.value || 'Number of records', c.value ? 'value' : 'group']] : c.value ? [['Adding up', c.value, 'value']] : []));
  if (limit) out.push(['Allowed difference', limit, '']);
  return out;
}

/** The choices behind the report in one row, and a panel to change them. ask: the field to open the panel at, or null while it is closed. */
export default function Settings({ id, report, version, ask, onAsk }) {
  const router = useRouter(), box = useRef(null);
  const [busy, begin] = useTransition();
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const c = report.controls, fields = fieldsOf(c), change = c?.kind === 'noon' || fields.some(([, , o]) => o.length > 1);
  const limit = report.notes.map((n) => n.match(/ifferences up to (.*?) count as matched/)?.[1]).find(Boolean), list = choices(c, limit);

  useEffect(() => {
    if (ask === null || !box.current || box.current.open) return;
    box.current.showModal();
    const field = box.current.querySelector(`[name="${ask}"]:checked, input[name="${ask}"]:not([type=radio]), select[name="${ask}"]`);
    field?.focus(); field?.scrollIntoView({ block: 'center' });
  }, [ask]);
  // The new report is on the page, so the panel has done its work.
  useEffect(() => {
    if (!done || busy) return;
    box.current.close();
    const t = setTimeout(() => setDone(false), 5000);
    return () => clearTimeout(t);
  }, [done, busy]);
  if (!list.length) return null;

  function save(e) {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.currentTarget));
    // The first and last day of the files mean the whole report, not a chosen period.
    if (c.kind === 'noon' && form.from === c.min && form.to === c.max) form.from = form.to = '';
    const body = JSON.stringify(form);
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
    <section className="settings" aria-label="How this report was worked out" data-busy={busy || undefined}>
      <ul>{list.map(([k, v, field]) => {
        const body = <><span>{k}</span><b dir="auto">{v}</b></>;
        return <li key={k}>{change && field ? <button type="button" onClick={() => onAsk(field)}>{body}</button> : <p>{body}</p>}</li>;
      })}</ul>
      {change && <button type="button" className="btn quiet small" onClick={() => onAsk('')}>{busy ? <LoaderCircle size={15} className="spin" /> : <SlidersHorizontal size={15} />}{busy ? 'Updating' : 'Change'}</button>}
      {change && <dialog ref={box} className="drawer" aria-labelledby="settings-title" onClose={() => onAsk(null)} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
        <form key={version} onSubmit={save} aria-busy={busy}>
          <header><h2 id="settings-title">Change how the report is made</h2><button type="button" className="icon" aria-label="Close" onClick={() => box.current.close()}><X size={18} /></button></header>
          <div className="drawer-body">
            {c.kind === 'noon' && <fieldset disabled={busy}>
              <legend>Period</legend>
              <div className="twin">{[['from', 'From'], ['to', 'To']].map(([k, l]) => <label key={k}>{l}<input type="date" name={k} defaultValue={c[k] || (k === 'from' ? c.min : c.max)} min={c.min} max={c.max} /></label>)}</div>
              <p>Your files cover {period(c.min, c.max)}.</p>
            </fieldset>}
            {fields.map(([k, l, o]) => (c.kind === 'noon' ? <fieldset key={k} disabled={busy}>
              <legend>{l}</legend>
              {o.map((x) => <label key={x} className="option"><input type="radio" name={k} value={x} defaultChecked={x === c[k]} /><span><b>{x}</b>{SAYS[x]}</span></label>)}
            </fieldset> : <label key={k}>{l}<select name={k} defaultValue={c[k]} disabled={busy}>{o.map((x) => <option key={x}>{x}</option>)}</select></label>))}
            {c.account?.length > 0 && <fieldset disabled={busy}>
              <legend>Balances from Noon’s Statement of Account</legend>
              <p>Copy them from the SOA PDF for the same period. They show what each payout pays and check the closing balance. Leave them empty if you do not have them.</p>
              <div className="twin">{c.account.map(([k, l, v]) => <label key={k}>{l}<input type="number" step="0.01" name={k} defaultValue={v} placeholder="0.00" /></label>)}</div>
            </fieldset>}
          </div>
          <footer>
            {error && <p className="error" role="alert">{error}</p>}
            {busy ? <Working title="Updating the report" hint="Usually 10 to 70 seconds. Keep this page open." /> : <><button type="button" className="btn quiet" onClick={() => box.current.close()}>Cancel</button><button className="btn">Update report</button></>}
          </footer>
        </form>
      </dialog>}
      <p className={done && !busy ? 'toast' : 'sr'} role="status">{busy ? 'Updating the report' : done && <><Check size={16} strokeWidth={3} aria-hidden="true" />Report updated</>}</p>
    </section>
  );
}
