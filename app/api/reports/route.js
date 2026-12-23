import path from 'node:path';
import { createReport, EXTS, failure, MODES, sameSite, UserError } from '@/lib/store';

export const maxDuration = 300;

// The files are already in Cloudinary (see /api/uploads). This makes the report from them.
export async function POST(req) {
  if (!sameSite(req)) return new Response(null, { status: 403 });
  try {
    const { id, names, mode, tolerance } = await req.json();
    if (!Array.isArray(names) || !names.length || names.length > 20) throw new UserError('Add at least one Excel or CSV file.');
    const wrong = names.find((n) => typeof n !== 'string' || !EXTS.includes(path.extname(n).toLowerCase()));
    if (wrong !== undefined) throw new UserError(`${wrong} is not an Excel or CSV file.`);
    const tol = Number(tolerance);
    if (!(tol >= 0 && tol < 1e9)) throw new UserError('The allowed difference must be a number, 0 or more.');
    return Response.json({ id: await createReport(id, names, MODES.includes(mode) ? mode : 'auto', tol) });
  } catch (e) {
    return failure(e);
  }
}
