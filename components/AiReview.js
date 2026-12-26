'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Sparkles } from 'lucide-react';
import See from './See';
import { Text } from './Skeleton';
import Working from './Working';
import { detailTables, problemCount } from './findings';

const LEVEL = { high: 'High', medium: 'Medium', low: 'Low' };

/** What Claude says about the finished report. The app worked out every number; findings with other numbers never get here. */
export default function AiReview({ id, ai, ready, report, onOpen }) {
  const router = useRouter();
  const [busy, begin] = useTransition();
  const [error, setError] = useState('');
  if (!report.checks.length || (!ai && !ready)) return null;
  const tables = detailTables(report), said = ai && !ai.error;

  const run = () => begin(async () => {
    setError('');
    try {
      const res = await fetch(`/api/reports/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{"ai":true}' });
      if (!res.ok) throw new Error((res.status < 500 && (await res.json().catch(() => ({}))).error) || 'The review could not be made. Please try again.');
      begin(() => router.refresh());
    } catch (err) {
      begin(() => setError(err instanceof TypeError ? 'The app cannot be reached. Check your connection and try again.' : err.message));
    }
  });

  return (
    <section className={ai || busy ? 'panel ai' : 'panel ai unasked'} aria-labelledby="ai-title">
      <header><h2 id="ai-title"><Sparkles size={16} aria-hidden="true" />AI review</h2>{said && <p>Written by Claude. The app worked out the numbers.</p>}</header>
      <div className="ai-body">
        {ai?.matched.length > 0 && <div className="ai-block">
          <h3>Please confirm these columns</h3>
          <ul className="ai-columns">{ai.matched.map((m) => <li key={m.name}><b dir="auto">{m.name}</b> was read as {m.kind}: {m.columns.map(([f, c], i) => <span key={f}>{i > 0 && ', '}{f} from <bdi>“{c}”</bdi></span>)}.</li>)}</ul>
        </div>}
        {ai?.unread && <p className="muted">Unknown files were not read by the AI. {ai.unread}</p>}
        {said && ai.summary && <p>{ai.summary}</p>}
        {said && ai.findings.length > 0 && <ol className="ai-findings">{ai.findings.map((f, i) => {
          const at = tables.findIndex((t) => t.title === f.table), bad = at < 0 ? 0 : problemCount(tables[at]);
          return (
            <li key={i}>
              <h3><span className={`level ${f.priority}`}>{LEVEL[f.priority]}</span>{f.title}</h3>
              <p>{f.detail}</p>
              <p><b>Next step:</b> {f.action}</p>
              {at >= 0 && <See count={bad || tables[at].rows.length} about={f.table} onClick={() => onOpen(at, bad ? 'attention' : '')} />}
            </li>
          );
        })}</ol>}
        {said && ai.questions.length > 0 && <div className="ai-block"><h3>To confirm by a person</h3><ul className="ai-questions">{ai.questions.map((q) => <li key={q}>{q}</li>)}</ul></div>}
        {said && ai.dropped > 0 && <p className="muted">{ai.dropped === 1 ? '1 remark was' : `${ai.dropped} remarks were`} left out, because {ai.dropped === 1 ? 'it' : 'they'} had numbers that are not in this report.</p>}
        {ai?.error && <p className="muted">There is no review for this report. {ai.error} The figures are not affected.</p>}
        {!ai && <p className="muted">Claude can read this report, explain the likely causes and suggest what to do first. The results are sent to Anthropic.</p>}
        {!said && ready && !busy && <button type="button" className="btn quiet" onClick={run}>{ai ? 'Try again' : 'Review with AI'}</button>}
        {busy && <Working title="Reviewing the report" hint="Usually under 2 minutes. Keep this page open." />}
        {busy && <Text />}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </section>
  );
}
