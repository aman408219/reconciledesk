import 'server-only';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { v2 as cloud } from 'cloudinary';
import { aiReady } from '@/engine/ai.mjs';
import { UserError } from '@/engine/util.mjs';
import { run } from '@/engine/worker.mjs';
import { brief } from '@/components/brief';

export { aiReady, UserError };
export const EXTS = ['.xlsx', '.xlsm', '.xls', '.csv', '.tsv', '.txt', '.pdf'];
export const MODES = ['auto', 'summary', 'compare', 'noon'];
export const LIMIT = 50 * 1024 * 1024;

// Every report is a folder in Cloudinary: reconcile-desk/<id>/ holding in/0.xlsx ..., job.json, result.json,
// report.pdf and report.xlsx. All are private raw files. job.json is written last, so a report is complete when it exists.
// The server works on a copy in the temporary folder, the only place a Vercel function may write.
const FOLDER = 'reconcile-desk';
const TAG = 'reconcile-report';
const RAW = { resource_type: 'raw', type: 'private' };
const WORK = path.join(os.tmpdir(), 'reconcile-desk');

function cfg() {
  if (!process.env.CLOUDINARY_URL) throw new Error('CLOUDINARY_URL is not set. Add it to .env.local, or to the Vercel project settings.');
  return cloud.config({ secure: true });
}

const valid = (id) => typeof id === 'string' && /^[0-9a-f]{12}$/.test(id);
const key = (id, name) => `${FOLDER}/${id}/${name}`;
const local = (id) => path.join(WORK, id);

async function download(id, name) {
  cfg();
  const url = cloud.utils.private_download_url(key(id, name), '', { ...RAW, expires_at: Math.round(Date.now() / 1000) + 600 });
  const res = await fetch(url, { cache: 'no-store' });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Cloudinary download of ${key(id, name)} failed: ${res.status} ${await res.text()}`);
  return Buffer.from(await res.arrayBuffer());
}

async function readJson(id, name) {
  const b = await download(id, name);
  return b && JSON.parse(b.toString('utf8'));
}

function upload(id, name, data, extra = {}) {
  cfg();
  return new Promise((resolve, reject) => {
    cloud.uploader
      .upload_stream({ ...RAW, public_id: key(id, name), overwrite: true, invalidate: true, ...extra }, (e, r) => (e ? reject(e) : resolve(r)))
      .end(data);
  });
}

// ---------- reading ----------
export async function getJob(id) {
  return valid(id) ? readJson(id, 'job.json') : null;
}

export async function getReport(id) {
  if (!valid(id)) return null;
  const [job, result] = await Promise.all([readJson(id, 'job.json'), readJson(id, 'result.json')]);
  return job && result && { id, job, ...result };
}

export async function getFile(id, name) {
  return valid(id) ? download(id, name) : null;
}

// The list is read on every page, and Cloudinary allows 500 listing calls an hour, so it is kept for a short while.
let listed = null;
export async function listReports() {
  if (listed && listed.until > Date.now()) return listed.items;
  cfg();
  const items = [];
  let next_cursor;
  do {
    const r = await cloud.api.resources_by_tag(TAG, { resource_type: 'raw', context: true, max_results: 500, next_cursor });
    for (const x of r.resources) {
      try {
        const s = JSON.parse(x.context.custom.summary);
        items.push({ id: x.public_id.split('/')[1], ...s });
      } catch {}
    }
    next_cursor = r.next_cursor;
  } while (next_cursor);
  items.sort((a, b) => b.time - a.time);
  listed = { items, until: Date.now() + 30000 };
  return items;
}

// ---------- making ----------
// The browser sends the files straight to Cloudinary, so they never pass through Vercel's 4.5 MB request limit.
// This signs one upload per file, each for its own fixed name, so the signatures cannot be used for anything else.
export function signUploads(names) {
  const { api_key, api_secret, cloud_name } = cfg();
  const id = crypto.randomUUID().replaceAll('-', '').slice(0, 12);
  const timestamp = Math.round(Date.now() / 1000);
  const uploads = names.map((n, i) => {
    const params = { public_id: key(id, `in/${i}${path.extname(n).toLowerCase()}`), timestamp, type: 'private' };
    return { ...params, signature: cloud.utils.api_sign_request(params, api_secret) };
  });
  return { id, url: `https://api.cloudinary.com/v1_1/${cloud_name}/raw/upload`, api_key, uploads };
}

const stored = (names) => names.map((n, i) => ({ stored: i + path.extname(n).toLowerCase(), name: n.split(/[\\/]/).pop() }));

// Copies the uploaded files into the temporary folder, unless this server already has them.
async function fetchInputs(id, files) {
  const d = local(id);
  await fs.mkdir(path.join(d, 'in'), { recursive: true });
  let total = 0;
  for (const f of files) {
    const p = path.join(d, 'in', f.stored);
    const have = await fs.stat(p).catch(() => null);
    if (have) { total += have.size; continue; }
    const b = await download(id, `in/${f.stored}`);
    if (!b) throw new UserError(`${f.name} did not finish uploading. Try again.`);
    total += b.length;
    await fs.writeFile(p, b);
  }
  if (total > LIMIT) throw new UserError('The files are too large. The limit is 50 MB in total.');
  return d;
}

async function finish(id, job) {
  const d = local(id);
  await fs.writeFile(path.join(d, 'job.json'), JSON.stringify(job));
  const { reports, files, learned } = await run(d);
  const done = { ...job, title: reports[0].title, learned };
  await Promise.all(['result.json', 'report.pdf', 'report.xlsx'].map(async (n) => upload(id, n, await fs.readFile(path.join(d, n)))));
  const summary = { title: String(done.title).slice(0, 200), files: done.files.map((f) => f.name.slice(0, 80)).slice(0, 8), created: done.createdLabel, time: done.created };
  // Cloudinary keeps up to 1024 characters here. The list can do without the result, but not without the rest.
  const full = { ...summary, brief: brief(reports, files) }, context = JSON.stringify(full).length < 1000 ? full : summary;
  await upload(id, 'job.json', Buffer.from(JSON.stringify(done)), { tags: [TAG], context: { summary: JSON.stringify(context) } });
  listed = null;
}

export async function createReport(id, names, mode, tolerance, ai) {
  if (!valid(id)) throw new UserError('This upload is not valid. Try again.');
  if (await getJob(id)) throw new UserError('This report already exists.');
  const files = stored(names);
  try {
    await fetchInputs(id, files);
    const now = new Date();
    const createdLabel = now.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    await finish(id, { files, mode, tolerance, ai, options: {}, created: now.getTime(), createdLabel });
    return id;
  } catch (e) {
    await deleteReport(id).catch(() => {});
    throw e;
  }
}

/** ai: true or false, or undefined to keep what the report had. */
export async function changeReport(id, options, ai) {
  const old = await getJob(id);
  if (!old) throw new UserError('This report no longer exists.');
  await fetchInputs(id, old.files);
  await finish(id, { ...old, options: options ?? old.options, ai: ai ?? old.ai ?? false });
}

export async function deleteReport(id) {
  if (!valid(id)) return;
  cfg();
  await Promise.all([
    cloud.api.delete_resources_by_prefix(`${FOLDER}/${id}/`, RAW),
    fs.rm(local(id), { recursive: true, force: true }),
  ]);
  listed = null;
}

// Only this app's own pages may change data.
export function sameSite(req) {
  const o = req.headers.get('origin');
  return !o || new URL(o).host === req.headers.get('host');
}

export function failure(e) {
  if (e instanceof UserError) return Response.json({ error: e.message }, { status: 400 });
  console.error(e);
  return Response.json({ error: 'Something went wrong. The details are in the server logs.' }, { status: 500 });
}
