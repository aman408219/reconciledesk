'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Boxes, Check, Landmark, ReceiptText, Tag, TriangleAlert, Truck } from 'lucide-react';
import MiniTable from './MiniTable';
import { int, some } from './cells';
import { detailTables, isOk, problemCount, statusCol } from './findings';
import { stops } from './steps';

const ICON = { sales: ReceiptText, paid: Landmark, cost: Tag, stock: Boxes, units: Truck };
const ROWS = 5;
const say = (s) => (s.state === 'look' ? `${int(s.open.length)} to check` : s.state === 'ok' ? 'Agrees' : 'Not checked');

/** Where the reader starts: the first thing to check, or the first step when nothing is wrong. */
export const firstStop = (list) => Math.max(0, stops(list).findIndex((x) => x.kind === 'look'));

/** The things to check on the left, and the chosen one with its figures, what to do and its rows on the right. On small screens one at a time. */
export default function Inbox({ report, list, at, onAt, onOpen, onAsk, onRow, chosen }) {
  const all = stops(list), now = all[at] ?? all[firstStop(list)], queue = all.filter((x) => x.kind === 'look'), place = queue.indexOf(now);
  const box = useRef(null), side = useRef(null), title = useRef(null), move = useRef(false);
  const [reading, setReading] = useState(false); // small screens only: the chosen one is open in place of the list
  const fine = list.filter((s) => s.state === 'ok').length, look = list.filter((s) => s.state === 'look').length;
  // From a thing that is not in the queue, "next" is the first one after it.
  const next = place >= 0 ? queue[place + 1] : queue.find((x) => all.indexOf(x) > all.indexOf(now)), before = place >= 0 ? queue[place - 1] : queue.findLast((x) => all.indexOf(x) < all.indexOf(now));

  const go = (x, far) => { move.current = far; onAt(all.indexOf(x)); setReading(true); };
  const back = () => { setReading(false); move.current = 'list'; };
  useEffect(() => {
    const wanted = move.current, alone = getComputedStyle(side.current).display === 'none';
    move.current = false;
    if (wanted === 'list') side.current.querySelector('[aria-current]')?.focus({ preventScroll: true });
    else if (wanted || (reading && alone)) title.current?.focus({ preventScroll: true });
    if (alone || wanted === 'list') box.current.scrollIntoView({ block: 'start' });
    else if (wanted) title.current?.scrollIntoView({ block: 'nearest' });
  }, [at, reading]);
  const arrows = (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key], buttons = [...side.current.querySelectorAll('button')], to = buttons.indexOf(document.activeElement) + step;
    if (!step || !buttons[to]) return;
    e.preventDefault(); buttons[to].focus();
  };

  return (
    <section className={reading ? 'panel inbox reading' : 'panel inbox'} aria-labelledby="inbox-title" ref={box}>
      <header>
        <div><h2 id="inbox-title">{queue.length ? 'Things to check' : 'Checks'}</h2>
          <p>{queue.length ? `${some(queue.length, 'thing')} in ${look} of ${list.length} steps. Go through them one by one.` : fine === list.length ? 'All steps agree.' : `${some(list.length - fine, 'step')} could not be checked with these files.`}</p></div>
        <div className="progress"><p>{fine} of {list.length} steps agree</p><div aria-hidden="true">{list.map((s) => <i key={s.key} className={s.state} />)}</div></div>
      </header>
      <div className="inbox-body">
        <nav className="queue" aria-label="Steps" ref={side} onKeyDown={arrows}>
          {list.map((s, i) => (
            <div key={s.key} className={s.state}>
              <h3><span className="mark" aria-hidden="true">{s.state === 'ok' ? <Check size={13} strokeWidth={3} /> : i + 1}</span>{s.name}<small>{say(s)}</small></h3>
              <ul>{all.filter((x) => x.step === s).map((x) => (
                <li key={x.title}><button type="button" aria-current={x === now ? 'true' : undefined} className={x.kind} onClick={() => go(x, false)}><span>{x.title}</span>{x.x?.amount && <b>{x.x.amount}</b>}</button></li>
              ))}</ul>
            </div>
          ))}
        </nav>
        <article className="case" aria-labelledby="case-title">
          <button type="button" className="see case-back" onClick={back}><ArrowLeft size={16} />All checks</button>
          <Where stop={now} of={list.length} />
          {now.kind === 'look' ? <Problem key={now.title} x={now.x} report={report} title={title} onOpen={onOpen} onAsk={onAsk} onRow={onRow} chosen={chosen} /> : <Fine stop={now} report={report} title={title} onOpen={onOpen} />}
          {(next || before) && <footer>
            {before ? <button type="button" className="btn quiet" onClick={() => go(before, true)}><ArrowLeft size={16} />Previous</button> : <span />}
            {place >= 0 && queue.length > 1 && <p className="muted">{place + 1} of {queue.length}</p>}
            {next ? <button type="button" className="btn" onClick={() => go(next, true)}>{place >= 0 ? 'Next' : 'Next to check'}<ArrowRight size={16} /></button> : <span />}
          </footer>}
        </article>
      </div>
    </section>
  );
}

function Where({ stop, of }) {
  const Icon = ICON[stop.step.key];
  return <p className="case-where"><Icon size={16} aria-hidden="true" /><span><b>Step {stop.no} of {of}: {stop.step.name}</b> <span>{stop.step.ask}</span></span></p>;
}

function Problem({ x, report, title, onOpen, onAsk, onRow, chosen }) {
  const tables = detailTables(report), at = x.table >= 0 ? x.table : x.also[0]?.table ?? -1, table = tables[at], s = table ? statusCol(table) : -1;
  const rows = !table || x.choice ? [] : s < 0 ? table.rows : table.rows.filter((r) => !isOk(r[s])), few = rows.slice(0, rows.length === ROWS + 1 ? ROWS + 1 : ROWS), also = x.also.filter((a) => a.table !== at);
  return (
    <>
      <h3 id="case-title" className="case-title" ref={title} tabIndex={-1}>{x.title}</h3>
      {x.detail && <p className="muted">{x.detail}</p>}
      {x.sides && <Sides c={x.sides} unit={x.unit} currency={report.flow.currency} />}
      {x.facts && <dl className="facts">{x.facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
      {x.choice && <dl className="facts choice">{x.choice.map(([k, v, used]) => <div key={k} className={used ? 'used' : undefined}><dt>{k}{used && <span className="tag">Used now</span>}</dt><dd>{v}</dd></div>)}</dl>}
      <div className="advice"><div><h4>What to do</h4><p>{x.todo}</p></div>{x.act && <button type="button" className="btn quiet" onClick={() => onAsk(x.act.field)}>{x.act.label}</button>}</div>
      {few.length > 0 && <div className="proof">
        <header><h4>{table.title}</h4><button type="button" className="see" onClick={() => onOpen(at, s < 0 ? '' : 'attention')}>{rows.length > few.length ? `See all ${int(rows.length)}` : 'Open the table'}<ArrowRight size={15} aria-hidden="true" /></button></header>
        <MiniTable table={table} rows={few} chosen={chosen} onRow={(r) => onRow({ table: at, row: r, rows: few })} />
      </div>}
      {also.length > 0 && <p className="also">See also {also.map((a) => <button type="button" key={a.title} className="see" onClick={() => onOpen(a.table, a.count ? 'attention' : '')}>{a.title}{a.count > 0 && ` (${int(a.count)})`}</button>)}</p>}
    </>
  );
}

/** Side A less side B is the difference. */
function Sides({ c, unit, currency }) {
  const what = unit ? unit + (/^-?1$/.test(c.diff) ? '' : 's') : currency;
  return (
    <dl className="sides">
      <div><dt>{c.la}</dt><dd>{c.a}</dd></div><i aria-hidden="true">−</i>
      <div><dt>{c.lb}</dt><dd>{c.b}</dd></div><i aria-hidden="true">=</i>
      <div className="gap"><dt>Difference</dt><dd>{c.diff}<small> {what}</small></dd></div>
    </dl>
  );
}

function Fine({ stop, report, title, onOpen }) {
  const { step, kind } = stop, tables = detailTables(report), own = tables.map((t, i) => ({ t, i })).filter(({ t }) => step.tables.includes(t.title));
  if (kind === 'none') return (
    <>
      <h3 id="case-title" className="case-title" ref={title} tabIndex={-1}>This step was not checked</h3>
      <p className="muted">{step.need} Then make the report again with all the files.</p>
      <p><Link className="btn quiet" href="/">New report</Link></p>
    </>
  );
  return (
    <>
      <h3 id="case-title" className="case-title" ref={title} tabIndex={-1}>{step.open.length ? 'What agrees in this step' : step.good.replace(/\.$/, '')}</h3>
      {step.agreed.length > 0 && <ul className="agreed">{step.agreed.map((c) => (
        <li key={c.name}><Check size={16} strokeWidth={3} aria-hidden="true" /><span>{c.name}</span><dl><div><dt>{c.la}</dt><dd>{c.a}</dd></div><div><dt>{c.lb}</dt><dd>{c.b}</dd></div></dl></li>
      ))}</ul>}
      {own.length > 0 && <div className="proof"><header><h4>Tables of this step</h4></header><ul className="table-links">{own.map(({ t, i }) => <li key={t.title}><button type="button" onClick={() => onOpen(i, problemCount(t) ? 'attention' : '')}><span>{t.title}</span><small>{problemCount(t) ? <><TriangleAlert size={13} aria-hidden="true" />{int(problemCount(t))} to check</> : some(t.rows.length, 'row')}</small><ArrowRight size={15} aria-hidden="true" /></button></li>)}</ul></div>}
    </>
  );
}
