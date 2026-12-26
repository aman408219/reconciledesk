// Makes the PDF: builds an HTML page for each report and prints it with Chrome or Edge, driven by Puppeteer.
import fs from 'node:fs';
import path from 'node:path';
import { UserError, int } from './util.mjs';

export const PDF_ROWS = 300;
const COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const cut = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));
const n2 = (v) => v.toLocaleString('en-US', { maximumFractionDigits: 2 });
const short = (v) => (Math.abs(v) >= 1000 ? v.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 1 }) : n2(v));
const r1 = (v) => Math.round(v * 100) / 100;

// ---------- charts, drawn as SVG at their printed size (252 x 186 pt) ----------
const nothing = '<p class="none">Nothing to show.</p>';

function pie(data) {
  const total = data.reduce((s, [, v]) => s + v, 0);
  if (!data.length || !(total > 0)) return nothing;
  const cx = 126, cy = 64, r = 56;
  const at = (a, k = r) => `${r1(cx + k * Math.cos(a))} ${r1(cy + k * Math.sin(a))}`;
  let a0 = -Math.PI / 2;
  const parts = data.map(([, v], i) => {
    const f = v / total, a1 = a0 + f * 2 * Math.PI, fill = COLORS[i % COLORS.length];
    let s = f > 0.9999
      ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`
      : `<path d="M${cx} ${cy}L${at(a0)}A${r} ${r} 0 ${f > 0.5 ? 1 : 0} 1 ${at(a1)}Z" fill="${fill}" stroke="#fff" stroke-width="1"/>`;
    if (f >= 0.06) s += `<text x="${r1(cx + 0.68 * r * Math.cos((a0 + a1) / 2))}" y="${r1(cy + 0.68 * r * Math.sin((a0 + a1) / 2) + 2.5)}" text-anchor="middle" fill="#fff" font-size="7" font-weight="700">${(f * 100).toFixed(1)}%</text>`;
    a0 = a1;
    return s;
  });
  const legend = data.map(([k, v], i) => {
    const x = 6 + (i % 2) * 124, y = 136 + Math.floor(i / 2) * 12;
    return `<rect x="${x}" y="${y}" width="7" height="7" rx="1" fill="${COLORS[i % COLORS.length]}"/><text x="${x + 11}" y="${y + 6.5}" font-size="7" fill="#191919">${esc(cut(k, 24))}: ${esc(n2(v))}</text>`;
  });
  return `<svg viewBox="0 0 252 186" width="252pt" height="186pt">${parts.join('')}${legend.join('')}</svg>`;
}

function bars(data) {
  if (!data.length) return nothing;
  const W = 252, H = 186, L = 38, R = 6, T = 14;
  const labels = data.map(([k]) => cut(k, 14));
  const w = (W - L - R) / data.length;
  const longest = Math.max(...labels.map((l) => l.length));
  const tilt = longest * 3.7 > w - 3;
  const B = tilt ? 14 + longest * 2.6 : 18;
  const vals = data.map((d) => d[1]);
  const top = Math.max(0, ...vals), low = Math.min(0, ...vals);
  const raw = (top - low || 1) / 4, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((m) => m >= raw);
  const max = Math.ceil(top / step) * step, min = Math.floor(low / step) * step;
  const y = (v) => T + ((max - v) / (max - min || 1)) * (H - T - B);
  const bw = Math.min(30, w * 0.62);
  let s = '';
  for (let t = min; t <= max + step / 2; t += step) {
    const zero = Math.abs(t) < step / 2;
    s += `<line x1="${L}" x2="${W - R}" y1="${r1(y(t))}" y2="${r1(y(t))}" stroke="${zero ? '#c2c2c2' : '#ececec'}" stroke-width="0.6"/><text x="${L - 4}" y="${r1(y(t) + 2.5)}" text-anchor="end" font-size="7" fill="#666">${esc(short(t))}</text>`;
  }
  data.forEach(([, v], i) => {
    const x = L + i * w + (w - bw) / 2, a = y(0), b = y(v), cxm = x + bw / 2;
    s += `<rect x="${r1(x)}" y="${r1(Math.min(a, b))}" width="${r1(bw)}" height="${r1(Math.max(1, Math.abs(a - b)))}" rx="1.5" fill="${COLORS[0]}"/>`;
    if (data.length <= 7) s += `<text x="${r1(cxm)}" y="${r1(v >= 0 ? b - 3 : b + 9)}" text-anchor="middle" font-size="6.5" fill="#191919">${esc(short(v))}</text>`;
    const ly = H - B + 10;
    s += tilt
      ? `<text transform="translate(${r1(cxm + 3)} ${ly - 4}) rotate(-45)" text-anchor="end" font-size="7" fill="#666">${esc(labels[i])}</text>`
      : `<text x="${r1(cxm)}" y="${ly}" text-anchor="middle" font-size="7" fill="#666">${esc(labels[i])}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" width="${W}pt" height="${H}pt">${s}</svg>`;
}

// ---------- tables ----------
function tableHtml(t) {
  let note = t.note;
  if (t.rows.length > PDF_ROWS) note += ` Showing the first ${PDF_ROWS} of ${int(t.rows.length)} rows. The Excel file has all of them.`;
  if (!t.rows.length) note = 'Nothing to show.';
  const total = t.cols.reduce((s, c) => s + c.w, 0);
  const status = t.cols.findIndex((c) => c.kind === 'status');
  const cls = (c, row) => (c.kind === 'num' ? 'r' : '') + (c.kind === 'status' ? (row[status] === 'Matched' ? ' ok' : ' bad') : '');
  let body = '';
  if (t.rows.length) {
    body = `<table><colgroup>${t.cols.map((c) => `<col style="width:${((c.w / total) * 100).toFixed(2)}%">`).join('')}</colgroup>`
      + `<thead><tr>${t.cols.map((c) => `<th class="${c.kind === 'num' ? 'r' : ''}">${esc(cut(c.name, 40))}</th>`).join('')}</tr></thead><tbody>`
      + t.rows.slice(0, PDF_ROWS).map((row) => `<tr>${t.cols.map((c, j) => `<td class="${cls(c, row)}">${esc(row[j])}</td>`).join('')}</tr>`).join('')
      + '</tbody></table>';
  }
  return `<div class="t"><h2>${esc(t.title)}</h2>${note.trim() ? `<p>${esc(note.trim())}</p>` : ''}${body}</div>`;
}

function reportHtml(r) {
  const tables = [...r.tables];
  if (r.notes.length) tables.push({ title: 'Notes', note: '', cols: [{ name: 'Note', kind: 'text', w: 1 }], rows: r.notes.map((n) => [n]) });
  return `<section class="rep">
<div class="banner"><h1>${esc(r.title)}</h1><div class="sub">${esc(r.subtitle)}</div><div class="when">${esc(r.created)}</div></div>
<div class="kpis">${r.kpis.slice(0, 12).map(([k, v]) => `<div class="kpi"><span>${esc(cut(k, 42))}</span><b>${esc(v)}</b></div>`).join('')}</div>
${r.charts.length ? `<div class="charts">${r.charts.map((c) => `<div class="chart"><h3>${esc(c.title)}</h3>${c.type === 'pie' ? pie(c.data) : bars(c.data)}</div>`).join('')}</div>` : ''}
${tables.map(tableHtml).join('\n')}
</section>`;
}

function font() {
  try {
    const f = path.join(process.cwd(), 'node_modules/@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2');
    return `@font-face{font-family:"Instrument Sans";font-weight:400 700;src:url(data:font/woff2;base64,${fs.readFileSync(f).toString('base64')}) format("woff2")}`;
  } catch {
    return '';
  }
}

const CSS = `
*{box-sizing:border-box}
html{font-family:"Instrument Sans","Segoe UI","Noto Sans","Nirmala UI","Noto Sans Devanagari","Helvetica Neue",Arial,sans-serif;font-size:8pt;color:#191919;line-height:1.25}
body{margin:0}
.rep{break-before:page}.rep:first-child{break-before:auto}
.banner{position:relative;height:52pt;background:#0e3d7e;color:#fff;border-radius:4pt}
.banner h1{position:absolute;left:14pt;top:8pt;right:14pt;margin:0;font-size:14pt;line-height:20pt;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.banner .sub{position:absolute;left:14pt;top:30pt;width:380pt;font-size:8pt;color:#cce3fd;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.banner .when{position:absolute;right:14pt;top:30pt;width:126pt;font-size:8pt;color:#cce3fd;text-align:right;white-space:nowrap}
.kpis{display:grid;grid-template-columns:repeat(3,173pt);gap:8pt;margin-top:10pt}
.kpi{height:42pt;padding:5pt 8pt;background:#f1f6fc;border-radius:4pt;overflow:hidden}
.kpi span{display:block;font-size:7pt;color:#666;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kpi b{display:block;margin-top:2pt;font-size:12pt;line-height:19pt;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.charts{display:grid;grid-template-columns:262pt 262pt;gap:10pt 11pt;margin-top:12pt}
.chart{height:212pt;padding:7pt 0 0;border:.6pt solid #e7e7e7;border-radius:4pt;break-inside:avoid;overflow:hidden}
.chart h3{margin:0 9pt;height:14pt;font-size:8pt;line-height:14pt;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.chart svg{display:block;margin:1pt 5pt 0}
.none{margin:60pt 9pt;color:#666;font-size:8pt}
.t{margin-top:12pt}
.t h2{margin:0 0 2pt;font-size:10pt;line-height:15pt;break-after:avoid}
.t p{margin:0 0 5pt;font-size:7pt;color:#666;break-after:avoid}
table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:7pt}
thead{display:table-header-group}
tr{break-inside:avoid}
th{padding:6pt 5pt;background:#0e3d7e;color:#fff;font-weight:700;text-align:left;vertical-align:middle;overflow-wrap:anywhere}
td{padding:3pt 5pt;border-bottom:.4pt solid #e7e7e7;vertical-align:middle;overflow-wrap:anywhere}
.r{text-align:right}
.ok{color:#006c10;font-weight:700}.bad{color:#b02a2b;font-weight:700}
`;

export const pageHtml = (reports) => `<!doctype html><html><head><meta charset="utf-8"><style>${font()}${CSS}</style></head><body>${reports.map(reportHtml).join('\n')}</body></html>`;

// ---------- Chrome or Edge ----------
export function findBrowser() {
  const given = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH;
  if (given) {
    if (fs.existsSync(given)) return given;
    throw new UserError(`CHROME_PATH points to "${given}", but there is no browser there.`);
  }
  const win = process.platform === 'win32', mac = process.platform === 'darwin';
  let list;
  if (win) {
    const roots = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean);
    list = roots.flatMap((p) => [`${p}\\Google\\Chrome\\Application\\chrome.exe`, `${p}\\Microsoft\\Edge\\Application\\msedge.exe`, `${p}\\Chromium\\Application\\chrome.exe`]);
  } else if (mac) {
    list = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Chromium.app/Contents/MacOS/Chromium'];
  } else {
    const dirs = (process.env.PATH || '').split(path.delimiter);
    list = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'microsoft-edge-stable'].flatMap((b) => dirs.map((d) => path.join(d, b)));
  }
  const found = list.find((p) => fs.existsSync(p));
  if (!found) throw new UserError('The PDF needs Google Chrome or Microsoft Edge, and neither was found on this computer. Install one of them, or set the CHROME_PATH environment variable to the browser program, then try again.');
  return found;
}

const FOOTER = '<div style="width:100%;padding-right:30pt;text-align:right;font-size:7pt;color:#666;font-family:Arial,Helvetica,sans-serif">Page <span class="pageNumber"></span></div>';

// On Vercel there is no Chrome, so a small Chromium made for serverless functions is used.
// puppeteer.launch() adds its own default flags to these.
async function launchOptions() {
  const args = ['--no-first-run', '--disable-extensions', '--disable-gpu', '--hide-scrollbars'];
  if (process.env.VERCEL && !process.env.CHROME_PATH) {
    const { default: chromium } = await import('@sparticuz/chromium');
    return { executablePath: await chromium.executablePath(), headless: 'shell', args: [...chromium.args, ...args] };
  }
  if (process.getuid?.() === 0) args.push('--no-sandbox'); // Chrome refuses to start as root otherwise
  return { executablePath: findBrowser(), headless: true, args };
}

export async function writePdf(reports, file) {
  const html = pageHtml(reports);
  const { default: puppeteer } = await import('puppeteer-core');
  const options = await launchOptions();
  let browser;
  try {
    browser = await puppeteer.launch({ ...options, timeout: 60000 });
  } catch (e) {
    console.error(e);
    throw new UserError('The browser that makes the PDF would not start. Close any stuck Chrome or Edge windows and try again, or set CHROME_PATH to another browser.');
  }
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(180000);
    // The page only needs its own text. Nothing from the files may run code or reach the network.
    await page.setJavaScriptEnabled(false);
    await page.setRequestInterception(true);
    page.on('request', (rq) => (rq.url().startsWith('data:') || rq.url() === 'about:blank' ? rq.continue() : rq.abort()));
    await page.setContent(html, { waitUntil: 'load' });
    await page.pdf({
      path: file, format: 'A4', printBackground: true, displayHeaderFooter: true,
      headerTemplate: '<div></div>', footerTemplate: FOOTER,
      margin: { top: `${28 / 72}in`, bottom: `${34 / 72}in`, left: `${30 / 72}in`, right: `${30 / 72}in` },
    });
  } finally {
    await browser.close().catch(() => browser.process()?.kill());
  }
}
