import { readBody } from '@/lib/body';
import { SOA } from '@/engine/soa.mjs';
import { toNumber } from '@/engine/util.mjs';
import { aiReady, changeReport, deleteReport, failure, getJob, sameSite, UserError } from '@/lib/store';

export const maxDuration = 300;

const KEYS = ['group', 'value', 'key_a', 'key_b', 'val_a', 'val_b', 'from', 'to', 'cost', 'vat', ...SOA.map(([k]) => k)];
// 31 February has the right form, but it is not a day.
const isDay = (d) => /^\d{4}-\d\d-\d\d$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d);

export async function PATCH(req, { params }) {
  const { id } = await params;
  if (!sameSite(req)) return new Response(null, { status: 403 });
  if (!(await getJob(id))) return Response.json({ error: 'This report no longer exists.' }, { status: 404 });
  try {
    const body = await readBody(req);
    if (body.ai === true) {
      if (!aiReady()) throw new UserError('The AI review is not set up. Add ANTHROPIC_API_KEY to the app settings.');
      await changeReport(id, undefined, true);
      return Response.json({ id });
    }
    const options = Object.fromEntries(KEYS.filter((k) => typeof body[k] === 'string' && body[k] !== '').map((k) => [k, body[k]]));
    if ([options.from, options.to].some((d) => d && !isDay(d))) throw new UserError('Enter the period as two dates.');
    if (options.from && options.to && options.from > options.to) throw new UserError('The period ends before it starts. Change one of the dates.');
    const wrong = SOA.find(([k]) => options[k] && toNumber(options[k]) === null);
    if (wrong) throw new UserError(`${wrong[1]} must be a number.`);
    await changeReport(id, options);
    return Response.json({ id });
  } catch (e) {
    return failure(e);
  }
}

export async function DELETE(req, { params }) {
  const { id } = await params;
  if (!sameSite(req)) return new Response(null, { status: 403 });
  if (await getJob(id)) await deleteReport(id);
  return new Response(null, { status: 204 });
}
