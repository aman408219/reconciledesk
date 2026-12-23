import path from 'node:path';
import { getFile, getJob } from '@/lib/store';

const TYPES = { 'report.pdf': 'application/pdf', 'report.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };

export async function GET(req, { params }) {
  const { id, file } = await params;
  const job = TYPES[file] && (await getJob(id));
  const data = job && (await getFile(id, file));
  if (!data) return new Response('Not found', { status: 404 });
  const name = `${job.title} ${id.slice(0, 4)}${path.extname(file)}`.replace(/["\\\r\n]/g, '');
  const how = new URL(req.url).searchParams.has('view') ? 'inline' : 'attachment';
  return new Response(data, {
    headers: {
      'Content-Type': TYPES[file],
      'Content-Disposition': `${how}; filename="${name.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      'Cache-Control': 'no-store',
    },
  });
}
