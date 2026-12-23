import path from 'node:path';
import { createReport, EXTS, failure, MODES, sameSite, UserError } from '@/lib/store';

const LIMIT = 50 * 1024 * 1024;

export async function POST(req) {
  if (!sameSite(req)) return new Response(null, { status: 403 });
  try {
    if (Number(req.headers.get('content-length')) > LIMIT + 1e6) throw new UserError('The files are too large. The limit is 50 MB in total.');
    const form = await req.formData();
    const files = form.getAll('files').filter((f) => typeof f !== 'string' && f.name);
    if (!files.length) throw new UserError('Add at least one Excel or CSV file.');
    const wrong = files.find((f) => !EXTS.includes(path.extname(f.name).toLowerCase()));
    if (wrong) throw new UserError(`${wrong.name} is not an Excel or CSV file.`);
    const mode = String(form.get('mode'));
    const tolerance = Number(form.get('tolerance'));
    if (!(tolerance >= 0 && tolerance < 1e9)) throw new UserError('The allowed difference must be a number, 0 or more.');
    return Response.json({ id: await createReport(files, MODES.includes(mode) ? mode : 'auto', tolerance) });
  } catch (e) {
    return failure(e);
  }
}
