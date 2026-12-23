'use client';
import { useState } from 'react';

const n = (v) => v.toLocaleString('en-US', { maximumFractionDigits: 2 });
const short = (v) => (Math.abs(v) >= 1000 ? v.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 1 }) : n(v));

export default function Chart({ chart }) {
  return (
    <figure className="chart"><figcaption>{chart.title}</figcaption>
      {!chart.data.length ? <p className="muted">Nothing to show.</p> : chart.type === 'pie' ? <Pie data={chart.data} /> : <Bars data={chart.data} title={chart.title} />}
    </figure>
  );
}

function Pie({ data }) {
  const [on, setOn] = useState(null);
  const total = data.reduce((s, [, v]) => s + v, 0) || 1;
  const pct = (v) => `${((v / total) * 100).toFixed(1)}%`;
  const starts = data.map((_, i) => data.slice(0, i).reduce((s, [, v]) => s + v, 0) / total * 100);
  return (
    <div className="pie" onMouseLeave={() => setOn(null)}>
      <div className="ring">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          {data.map(([k, v], i) => {
            const p = v / total * 100, gap = data.length > 1 ? Math.min(0.6, p / 3) : 0;
            return <circle key={k} cx="60" cy="60" r="46" pathLength="100" fill="none" stroke={`var(--s${i + 1})`} strokeWidth={on === i ? 23 : 19}
              strokeDasharray={`${p - gap} ${100 - p + gap}`} strokeDashoffset={-starts[i]} transform="rotate(-90 60 60)" opacity={on === null || on === i ? 1 : 0.35} onMouseEnter={() => setOn(i)} />;
          })}
        </svg>
        <div><b>{on === null ? short(total) : pct(data[on][1])}</b><span>{on === null ? 'Total' : data[on][0]}</span></div>
      </div>
      <ul>{data.map(([k, v], i) => (
        <li key={k} className={on === i ? 'on' : ''} onMouseEnter={() => setOn(i)}><i style={{ background: `var(--s${i + 1})` }} /><span title={k}>{k}</span><b>{n(v)}</b><small>{pct(v)}</small></li>
      ))}</ul>
    </div>
  );
}

function Bars({ data, title }) {
  const [on, setOn] = useState(null);
  const W = 480, H = 220, L = 46, B = 24, T = 20;
  const top = Math.max(0, ...data.map((d) => d[1])), low = Math.min(0, ...data.map((d) => d[1]));
  const raw = (top - low || 1) / 4, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((m) => m >= raw);
  const max = Math.ceil(top / step) * step, min = Math.floor(low / step) * step;
  const y = (v) => T + ((max - v) / (max - min || 1)) * (H - T - B);
  const w = (W - L) / data.length, bw = Math.min(46, w * 0.62), every = Math.ceil(data.length / 8);
  const ticks = []; for (let t = min; t <= max + step / 2; t += step) ticks.push(t);
  return (
    <svg className="bars" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}. ${data.map(([k, v]) => `${k}: ${n(v)}`).join('; ')}`} onMouseLeave={() => setOn(null)}>
      {ticks.map((t) => <g key={t}><line x1={L} x2={W} y1={y(t)} y2={y(t)} className={Math.abs(t) < step / 2 ? 'axis' : 'grid'} /><text x={L - 8} y={y(t) + 4} textAnchor="end">{short(t)}</text></g>)}
      {data.map(([k, v], i) => {
        const x = L + i * w + (w - bw) / 2, h = Math.max(1, Math.abs(y(v) - y(0))), r = Math.min(4, h), up = v >= 0, a = y(0), b = up ? a - h : a + h, s = up ? 1 : -1;
        return (
          <g key={i} onMouseEnter={() => setOn(i)}>
            <rect x={L + i * w} y={T} width={w} height={H - T - B} fill="transparent" />
            <path d={`M${x} ${a}V${b + s * r}Q${x} ${b} ${x + r} ${b}H${x + bw - r}Q${x + bw} ${b} ${x + bw} ${b + s * r}V${a}Z`} fill="var(--s1)" opacity={on === null || on === i ? 1 : 0.4} />
            {i % every === 0 && <text x={x + bw / 2} y={H - 6} textAnchor="middle">{k}</text>}
            {(on === i || (on === null && data.length <= 7)) && <text className="val" x={x + bw / 2} y={(up ? b : a) - 6} textAnchor="middle">{on === i ? n(v) : short(v)}</text>}
          </g>
        );
      })}
    </svg>
  );
}
