// Creates the report for one job folder: reads in/ and job.json, writes report.pdf, report.xlsx and result.json.
import fs from 'node:fs/promises';
import path from 'node:path';
import { makeReports } from './make.mjs';
import { writePdf } from './pdf.mjs';
import { writeXlsx } from './xlsx.mjs';

export async function run(dir) {
  const { reports, files } = await makeReports(dir);
  await Promise.all([writePdf(reports, path.join(dir, 'report.pdf')), writeXlsx(reports, path.join(dir, 'report.xlsx'))]);
  const result = { files, reports };
  await fs.writeFile(path.join(dir, 'result.json'), JSON.stringify(result));
  return result;
}
