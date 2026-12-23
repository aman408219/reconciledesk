// Creates the report for one job folder. Started by Next.js: node worker.mjs <folder>
import fs from 'node:fs/promises';
import path from 'node:path';
import { makeReports } from './make.mjs';
import { writePdf } from './pdf.mjs';
import { UserError } from './util.mjs';
import { writeXlsx } from './xlsx.mjs';

async function run(dir) {
  const { reports, files } = await makeReports(dir);
  await Promise.all([writePdf(reports, path.join(dir, 'report.pdf')), writeXlsx(reports, path.join(dir, 'report.xlsx'))]);
  const tmp = path.join(dir, 'result.tmp');
  await fs.writeFile(tmp, JSON.stringify({ files, reports }));
  await fs.rename(tmp, path.join(dir, 'result.json'));
}

run(process.argv[2]).then(
  () => {
    console.log(JSON.stringify({ ok: true }));
    process.exit(0);
  },
  (e) => {
    console.error(e);
    console.log(JSON.stringify({ error: e instanceof UserError ? e.message : 'The report could not be created. The details are in the terminal where the app is running.' }));
    process.exit(1);
  },
);
