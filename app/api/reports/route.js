import path from 'node:path';
import { readBody } from '@/lib/body';
import { aiReady, createReport, EXTS, failure, MODES, sameSite, UserError } from '@/lib/store';

export const maxDuration = 300;

// The files are already in Cloudinary (see /api/uploads). This makes the report from them.
export async function POST(req) {
  if (!sameSite(req)) return new Response(null, { status: 403 });
  try {
    const { id, names, mode, tolerance, ai } = await readBody(req);
    if (!Array.isArray(names) || !names.length || names.length > 20) throw new UserError('Add at least one Excel, CSV or PDF file.');
    const wrong = names.find((n) => typeof n !== 'string' || !EXTS.includes(path.extname(n).toLowerCase()));
    if (wrong !== undefined) throw new UserError(`${wrong} is not an Excel, CSV or PDF file.`);
    const hasPdf = names.some((n) => path.extname(n).toLowerCase() === '.pdf');
    const hasData = names.some((n) => path.extname(n).toLowerCase() !== '.pdf');
    if (hasPdf && !(ai === true && aiReady())) throw new UserError('PDF reference files need AI review to be turned on.');
    if (!hasData) throw new UserError('Add at least one Excel or CSV file with the PDF reference.');
    const tol = /\d/.test(String(tolerance ?? '')) ? Number(tolerance) : NaN; // an empty field would count as 0
    if (!(tol >= 0 && tol < 1e9)) throw new UserError('The allowed difference must be a number, 0 or more.');
    return Response.json({ id: await createReport(id, names, MODES.includes(mode) ? mode : 'auto', tol, ai === true && aiReady()) });
  } catch (e) {
    return failure(e);
  }
}
