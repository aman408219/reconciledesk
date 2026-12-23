import fs from 'node:fs/promises';
import path from 'node:path';
import { dir, getReport } from '@/lib/store';

const TYPES = { 'report.pdf': 'application/pdf', 'report.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };

export async function GET(req, { params }) {
  const { id, file } = await params;
  const r = TYPES[file] && (await getReport(id));
  if (!r) return new Response('Not found', { status: 404 });
  const name = `${r.reports[0].title} ${id.slice(0, 4)}${path.extname(file)}`;
  const how = new URL(req.url).searchParams.has('view') ? 'inline' : 'attachment';
  return new Response(await fs.readFile(path.join(dir(id), file)), {
    headers: { 'Content-Type': TYPES[file], 'Content-Disposition': `${how}; filename="${name}"`, 'Cache-Control': 'no-store' },
  });
}
