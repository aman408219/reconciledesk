import { UserError } from '@/engine/util.mjs';

/** The JSON object sent with a request. Anything else is the sender's mistake, not a fault of the app. */
export async function readBody(req) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new UserError('The request could not be read. Reload the page and try again.');
  return body;
}
