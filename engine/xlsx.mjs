// Writes the Excel export: a Summary sheet, then one sheet per table with every row.
import ExcelJS from 'exceljs';
import { toNumber } from './util.mjs';

const NUM = '#,##0.00;-#,##0.00;0';
const BAD_NAME = new Set([...'[]:*?/\\\'']);

export async function writeXlsx(reports, file) {
  const wb = new ExcelJS.Workbook();
  const used = new Set();
  const sheet = (name) => {
    const base = [...name].map((c) => (BAD_NAME.has(c) ? ' ' : c)).join('').slice(0, 28).trim() || 'Sheet';
    let n = base, i = 2;
    while (used.has(n.toLowerCase())) n = `${base.slice(0, 26)} ${i++}`;
    used.add(n.toLowerCase());
    return wb.addWorksheet(n);
  };
  const head = { font: { bold: true, color: { argb: 'FFFFFFFF' } }, fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0E3D7E' } },
    alignment: { wrapText: true, vertical: 'top' }, border: { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } } };

  for (const r of reports) {
    const s = sheet('Summary');
    s.getColumn(1).width = 44;
    s.getColumn(2).width = 24;
    s.getCell('A1').value = r.title;
    s.getCell('A1').font = { bold: true, size: 14 };
    s.getCell('A2').value = r.subtitle;
    r.kpis.forEach(([k, v], i) => {
      s.getCell(4 + i, 1).value = String(k);
      const n = toNumber(v), cell = s.getCell(4 + i, 2);
      cell.value = n !== null ? n : String(v);
      if (n !== null) cell.numFmt = NUM;
    });
    r.notes.forEach((text, i) => {
      const cell = s.getCell(6 + r.kpis.length + i, 1);
      cell.value = text;
      cell.alignment = { wrapText: true, vertical: 'top' };
    });

    for (const t of r.tables) {
      const ws = sheet(t.title);
      t.cols.forEach((c, j) => { ws.getColumn(j + 1).width = 14 + 12 * Math.max(0, c.w - 1); });
      const h = ws.addRow(t.cols.map((c) => c.name));
      h.eachCell((cell) => Object.assign(cell, head));
      const numeric = t.cols.map((c) => c.kind === 'num');
      for (const row of t.rows) {
        const vals = row.map((v, j) => {
          const n = numeric[j] && !String(v).includes('%') ? toNumber(v) : null;
          return n !== null ? n : String(v) === '' ? null : String(v);
        });
        const added = ws.addRow(vals);
        vals.forEach((v, j) => { if (typeof v === 'number') added.getCell(j + 1).numFmt = NUM; });
      }
      ws.views = [{ state: 'frozen', ySplit: 1 }];
      if (t.rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: t.rows.length + 1, column: t.cols.length } };
    }
  }
  await wb.xlsx.writeFile(file);
}
