'use client';
import { useId, useState } from 'react';
import { detailTables, isOk, named, statusCol, toNum } from './findings';

const int = (v) => v.toLocaleString('en-US');
const amount = (v, whole) => v.toLocaleString('en-US', whole ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const short = (v) => (Math.abs(v) >= 1000 ? v.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 1 }) : v.toLocaleString('en-US', { maximumFractionDigits: 2 }));
const share = (v, total) => `${((v / total) * 100).toFixed(1)}%`;
const add = (rows) => rows.reduce((s, [, v]) => s + v, 0);

const STATUS = /^(Matched|Amount differs|Quantity differs|Only in .+)$/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const TOP = 10;

export default function Charts({ report, sides, onOpen }) {
  const compared = report.controls?.kind === 'compare';
  const charts = report.charts.filter((c) => {
    if (compared && c.title === 'Total by file') return false; // two almost equal bars hide the difference
    if (report.flow && c.type === 'pie' && c.data.length < 2) return false; // one bar of 100% says nothing
    return !(isStatus(c) && c.data.length < 2); // one status only: the result already says so
  });
  if (!charts.length) return null;
  return (
    <div className="charts">{charts.map((c) => (
      <figure key={c.title} className="panel chart"><figcaption><h2>{c.title}</h2></figcaption>
        {!c.data.length ? <p className="muted">Nothing to show.</p>
          : isStatus(c) ? <Strip data={c.data} sides={sides} />
            : c.type === 'pie' ? <Ranked {...ranking(report, c)} onOpen={onOpen} />
              : <Columns title={c.title} data={/^Statement total by week/.test(c.title) ? c.data.map(([k, v]) => [weekDay(k), v]) : c.data} />}
      </figure>
    ))}</div>
  );
}

const isStatus = (chart) => chart.type === 'pie' && chart.data.length > 0 && chart.data.every(([k]) => STATUS.test(k));

// Statement numbers end in the date, so the engine calls these weeks "11-07".
function weekDay(label) {
  const [, m, d] = label.match(/^(\d\d)-(\d\d)$/) ?? [];
  return MONTHS[m - 1] ? `${+d} ${MONTHS[m - 1]}` : label;
}

// The engine keeps five names and adds up the rest. When the same figures are in a table, that gives a longer and more useful list.
function ranking(report, chart) {
  const at = detailTables(report).findIndex((t) => t.title === chart.title && statusCol(t) < 0);
  if (at < 0) return { rows: chart.data, total: add(chart.data) };
  const all = detailTables(report)[at].rows.map((r) => [r[0], toNum(r[1])]);
  const plus = all.filter(([, v]) => v > 0);
  return { rows: plus.slice(0, TOP), total: add(all), of: all.length, minus: all.filter(([, v]) => v < 0).length, table: at };
}

function Ranked({ rows, total, of = 0, minus = 0, table, onOpen }) {
  const shares = total > 0 && !minus; // next to negative amounts the shares would add up to more than 100%
  const most = Math.max(...rows.map(([, v]) => v)), whole = rows.every(([, v]) => Number.isInteger(v));
  const notes = [of > rows.length + minus && `Top ${rows.length} of ${int(of)}${shares ? `, together ${share(add(rows), total)} of the total` : ''}.`, minus > 0 && `${int(minus)} with a negative total ${minus === 1 ? 'is' : 'are'} not drawn.`].filter(Boolean);
  return (
    <>
      <ul className="ranked">{rows.map(([k, v]) => (
        <li key={k} className={k === 'Other' ? 'other-names' : ''}>
          <span dir="auto">{k}</span>
          <div className="bar-track" aria-hidden="true"><div className="bar" style={{ width: `${(v / most) * 100}%` }} /></div>
          <b>{amount(v, whole)}</b>
          <small>{shares && share(v, total)}</small>
        </li>
      ))}</ul>
      {notes.length > 0 && <p className="more">{notes.join(' ')} <button type="button" className="see" onClick={() => onOpen(table, '')}>See all {int(of)}</button></p>}
    </>
  );
}

const tone = (status) => (isOk(status) ? 'matched' : /differs$/.test(status) ? 'differs' : /(first file|books)$/.test(status) ? 'only-first' : 'only-second');

function Strip({ data, sides }) {
  const total = add(data);
  return (
    <>
      <div className="strip" aria-hidden="true">{data.map(([k, v]) => <i key={k} className={tone(k)} style={{ flexGrow: v }} />)}</div>
      <ul className="legend">{data.map(([k, v]) => <li key={k}><i className={tone(k)} aria-hidden="true" /><span dir="auto">{named(k, sides)}</span> <b>{int(v)}</b> <small>{share(v, total)}</small></li>)}</ul>
    </>
  );
}

function scale(values) {
  const top = Math.max(0, ...values), low = Math.min(0, ...values);
  const raw = (top - low || 1) / 4, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((m) => m >= raw);
  const max = Math.ceil(top / step) * step, min = Math.floor(low / step) * step;
  const ticks = [];
  for (let t = min; t <= max + step / 2; t += step) ticks.push(Math.abs(t) < step / 2 ? 0 : t);
  return { ticks, at: (v) => ((v - min) / (max - min || 1)) * 100 };
}

// Each column is a radio button, so arrow keys, touch and screen readers can all read its exact value.
export function Columns({ title, data }) {
  const name = useId();
  const [on, setOn] = useState(null);
  const values = data.map(([, v]) => v), whole = values.every(Number.isInteger);
  const { ticks, at } = scale(values);
  const best = values.indexOf(Math.max(...values)), every = Math.ceil(data.length / 7);
  const [label, value] = data[on ?? best];
  return (
    <>
      <p className="readout" aria-hidden="true">{on === null && 'Highest, '}{label}: <b>{amount(value, whole)}</b></p>
      <div className="plot">
        {ticks.map((t) => <div key={t} className={t === 0 ? 'gridline zero' : 'gridline'} style={{ bottom: `${at(t)}%` }} aria-hidden="true"><span>{short(t)}</span></div>)}
        <div className={on === null ? 'columns' : 'columns picked'} role="radiogroup" aria-label={title} onMouseLeave={() => setOn(null)}>
          {data.map(([k, v], i) => (
            <div key={i} className={on === i ? 'column on' : 'column'} onMouseEnter={() => setOn(i)}>
              <div className={v < 0 ? 'bar loss' : 'bar'} style={{ bottom: `${at(Math.min(v, 0))}%`, height: `${at(Math.abs(v)) - at(0)}%` }} />
              {data.length <= 7 && <b style={{ bottom: `${at(Math.max(v, 0))}%` }} aria-hidden="true">{short(v)}</b>}
              {i % every === 0 && <span aria-hidden="true">{k}</span>}
              <input type="radio" name={name} aria-label={`${k}: ${amount(v, whole)}`} onFocus={() => setOn(i)} onBlur={() => setOn(null)} />
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
