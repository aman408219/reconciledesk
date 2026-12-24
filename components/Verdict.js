import { ArrowRight, Check, Info, TriangleAlert } from 'lucide-react';
import See from './See';
import { detailTables, problemCount, toNum } from './findings';

const int = (n) => n.toLocaleString('en-US');
const some = (n, word) => `${int(n)} ${word}${n === 1 ? '' : 's'}`;

function headline(v, compared) {
  if (v.state === 'clean') return 'Everything agrees';
  if (v.state === 'partial') return 'No differences found, but not everything was checked';
  if (v.state === 'rows') return <>The totals agree, but <em>{int(v.rows)}</em>{compared && ` of ${int(v.total)}`} {v.rows === 1 && !compared ? 'row does' : compared ? `records ${v.rows === 1 ? 'does' : 'do'}` : 'rows do'} not</>;
  if (compared) return v.rows ? <><em>{int(v.rows)}</em> of {int(v.total)} records {v.rows === 1 ? 'needs' : 'need'} attention</> : 'The totals do not agree';
  return v.checks === 1 ? 'The two sides do not agree' : <><em>{v.failed}</em> of {v.checks} checks {v.failed === 1 ? 'does' : 'do'} not agree</>;
}

function compareContext(report, v, sides) {
  const total = report.checks[0], gap = toNum(total.diff);
  if (v.state === 'partial') return `The ${some(v.total, 'record')} that could be compared match. See below for what was left out.`;
  if (v.state === 'clean') return total.a === total.b ? `All ${some(v.total, 'record')} match, and both totals are ${total.a}.` : `All ${some(v.total, 'record')} match. The totals are ${total.diff.replace('-', '')} apart, which is within the limit you set.`;
  if (v.state === 'rows') return 'The differences cancel each other out, so the totals alone look right.';
  if (total.ok) return 'The totals agree, but the two files do not hold the same records.';
  const blanks = report.notes.some((n) => /could not be matched/.test(n));
  return <><bdi>{sides?.[0] ?? 'The first file'}</bdi> adds up to <b>{total.diff.replace('-', '')} {gap > 0 ? 'more' : 'less'}</b> than <bdi>{sides?.[1] ?? 'the second file'}</bdi>.{!v.rows && ` Every record matched, so this comes from ${blanks ? 'rows with no reference and small differences' : 'small differences added together'}.`}</>;
}

function otherContext(report, v) {
  if (v.state === 'partial') return `${v.checks === 1 ? 'The check that could be made agrees' : `The ${v.checks} checks that could be made agree`}. See below for what was left out.`;
  if (v.state === 'clean') return v.checks > 1 ? `All ${v.checks} checks agree, and every row matches.` : 'Both sides show the same totals, and every row matches.';
  if (v.state === 'rows') return 'Pluses and minuses can cancel out in a total, so the rows need a look too.';
  const tables = detailTables(report).filter((t) => problemCount(t) > 0).length;
  return tables ? `${some(v.rows, 'row')} in ${some(tables, 'table')} ${v.rows === 1 ? 'needs' : 'need'} attention.` : 'No single rows explain the difference, so check that both files cover the same period.';
}

export default function Verdict({ report, v, sides, onOpen }) {
  const compared = report.controls?.kind === 'compare', clean = v.state === 'clean', fine = clean || v.state === 'partial';
  const tables = detailTables(report), matched = tables.findIndex((t) => t.title === 'Matched records'), wrong = tables.findIndex((t) => problemCount(t) > 0);
  return (
    <section className={`panel verdict ${v.state}`} aria-label="Result">
      <span className="tile" aria-hidden="true">{clean ? <Check size={22} strokeWidth={2.75} /> : fine ? <Info size={21} /> : <TriangleAlert size={21} />}</span>
      <div><h2>{headline(v, compared)}</h2><p>{compared ? compareContext(report, v, sides) : otherContext(report, v)}</p></div>
      {/* Other reports have several tables, and there each check leads to its own. */}
      {compared && !fine && wrong >= 0 && <button type="button" className="btn quiet" onClick={() => onOpen(wrong, 'attention')}>Review {v.rows === 1 ? 'the record' : `the ${int(v.rows)} records`}<ArrowRight size={16} /></button>}
      {fine && matched >= 0 && <See count={v.total} what="matched record" about="Matched records" onClick={() => onOpen(matched, '')} />}
    </section>
  );
}
