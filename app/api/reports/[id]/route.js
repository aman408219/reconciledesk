import { changeReport, deleteReport, failure, getJob, sameSite } from '@/lib/store';

export const maxDuration = 300;

const KEYS = ['group', 'value', 'key_a', 'key_b', 'val_a', 'val_b'];

export async function PATCH(req, { params }) {
  const { id } = await params;
  if (!sameSite(req)) return new Response(null, { status: 403 });
  if (!(await getJob(id))) return Response.json({ error: 'This report no longer exists.' }, { status: 404 });
  try {
    const body = await req.json();
    await changeReport(id, Object.fromEntries(KEYS.filter((k) => typeof body[k] === 'string').map((k) => [k, body[k]])));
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
