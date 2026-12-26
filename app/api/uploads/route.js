import path from 'node:path';
import { readBody } from '@/lib/body';
import { EXTS, failure, LIMIT, sameSite, signUploads, UserError } from '@/lib/store';

// Gives the browser what it needs to send the chosen files straight to Cloudinary.
export async function POST(req) {
  if (!sameSite(req)) return new Response(null, { status: 403 });
  try {
    const { files } = await readBody(req);
    if (!Array.isArray(files) || !files.length) throw new UserError('Add at least one Excel, CSV or PDF file.');
    if (files.length > 20) throw new UserError('Add at most 20 files.');
    const wrong = files.find((f) => typeof f?.name !== 'string' || !EXTS.includes(path.extname(f.name).toLowerCase()));
    if (wrong) throw new UserError(`${wrong?.name} is not an Excel, CSV or PDF file.`);
    if (files.reduce((s, f) => s + (Number(f.size) || 0), 0) > LIMIT) throw new UserError('The files are too large. The limit is 50 MB in total.');
    return Response.json(signUploads(files.map((f) => f.name)));
  } catch (e) {
    return failure(e);
  }
}
