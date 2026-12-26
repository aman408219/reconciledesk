// The result of a report in a few words, for the list of reports.
import { cautions, verdict } from './findings';
import { issues } from './issues';

const int = (n) => n.toLocaleString('en-US');

/** { text, open }: text says the result, open is the number of things to check, or null when nothing was compared. */
export function brief(reports, files) {
  const r = reports[0], v = verdict(r, cautions(reports, r, files));
  if (r.flow) {
    const f = r.flow, value = f.profit ?? f.net;
    const text = f.noProfit ? 'Gross profit not available' : `${f.profit === undefined ? 'Net from Noon' : 'Gross profit'} ${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${f.currency ? ` ${f.currency}` : ''}`;
    return { text, open: r.checks.length || v.others.length ? issues(r, v).open.length : null };
  }
  if (v.state === 'none') return { text: !r.kpis[0] ? '' : r.kpis[0][0] === 'Records' ? `${r.kpis[0][1]} records` : `${r.kpis[0][0]} ${r.kpis[0][1]}`, open: null };
  if (v.total) return { text: v.rows ? `${int(v.rows)} of ${int(v.total)} records differ` : v.failed ? 'The totals differ' : `All ${int(v.total)} records match`, open: v.rows || v.failed };
  return { text: v.failed ? `${v.failed} of ${v.checks} checks differ` : 'The totals agree', open: v.rows || v.failed };
}
