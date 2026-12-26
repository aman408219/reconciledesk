// Creates the report for one job folder: reads in/ and job.json, writes report.pdf, report.xlsx and result.json.
import fs from 'node:fs/promises';
import path from 'node:path';
import { review } from './ai.mjs';
import { makeReports } from './make.mjs';
import { writePdf } from './pdf.mjs';
import { writeXlsx } from './xlsx.mjs';

export async function run(dir) {
  const { reports, files, learned, matched, documents } = await makeReports(dir);
  const { ai } = JSON.parse(await fs.readFile(path.join(dir, 'job.json'), 'utf8'));
  // The review runs while the PDF is printed. A report without one is still complete.
  const [said] = await Promise.all([ai && reports[0].checks.length ? review(reports[0], documents) : null, writePdf(reports, path.join(dir, 'report.pdf')), writeXlsx(reports, path.join(dir, 'report.xlsx'))]);
  const result = { files, reports, learned, ai: ai ? { ...said, matched, unread: learned?.error ?? null } : null };
  await fs.writeFile(path.join(dir, 'result.json'), JSON.stringify(result));
  return result;
}
