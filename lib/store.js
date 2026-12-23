import 'server-only';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const DATA = path.join(ROOT, 'data');
export const EXTS = ['.xlsx', '.xlsm', '.xls', '.csv', '.tsv', '.txt'];
export const MODES = ['auto', 'summary', 'compare', 'noon'];

export class UserError extends Error {}

const read = async (p) => JSON.parse(await fs.readFile(p, 'utf8'));
const write = (p, v) => fs.writeFile(p, JSON.stringify(v));

export function dir(id) {
  return /^[0-9a-f]{12}$/.test(id) ? path.join(DATA, id) : null;
}

export async function getReport(id) {
  const d = dir(id);
  if (!d) return null;
  try {
    const [job, result] = await Promise.all([read(path.join(d, 'job.json')), read(path.join(d, 'result.json'))]);
    return { id, job, ...result };
  } catch {
    return null;
  }
}

export async function listReports() {
  const ids = await fs.readdir(DATA).catch(() => []);
  const all = await Promise.all(ids.map(async (id) => {
    const d = dir(id);
    if (!d || !existsSync(path.join(d, 'result.json'))) return null;
    const job = await read(path.join(d, 'job.json')).catch(() => null);
    return job && { id, title: job.title, files: job.files.map((f) => f.name), created: job.createdLabel, time: job.created };
  }));
  return all.filter(Boolean).sort((a, b) => b.time - a.time);
}

// Stops the worker and the browser it started.
function stop(p) {
  if (process.platform === 'win32') spawn('taskkill', ['/pid', String(p.pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore' });
  else try { process.kill(-p.pid, 'SIGKILL'); } catch { p.kill('SIGKILL'); }
}

// The reports are made in a separate Node process, so a big file cannot freeze the app.
function work(d) {
  const worker = path.join(ROOT, 'engine', 'worker.mjs');
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['--max-old-space-size=4096', worker, d], { windowsHide: true, detached: process.platform !== 'win32' });
    let out = '', log = '';
    const timer = setTimeout(() => stop(p), 5 * 60 * 1000);
    p.stdout.on('data', (b) => { out += b; });
    p.stderr.on('data', (b) => { log += b; });
    p.on('error', reject);
    p.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) return resolve();
      console.error(log);
      let msg = 'The report took too long or stopped early. Try again with fewer or smaller files.';
      try { msg = JSON.parse(out.trim().split('\n').pop()).error || msg; } catch {}
      reject(new UserError(msg));
    });
  });
}

async function finish(d, job) {
  await write(path.join(d, 'job.json'), job);
  await work(d);
  const { reports } = await read(path.join(d, 'result.json'));
  await write(path.join(d, 'job.json'), { ...job, title: reports[0].title });
}

export async function createReport(files, mode, tolerance) {
  const id = crypto.randomUUID().replaceAll('-', '').slice(0, 12);
  const d = dir(id);
  await fs.mkdir(path.join(d, 'in'), { recursive: true });
  try {
    const saved = [];
    for (const [i, f] of files.entries()) {
      const stored = i + path.extname(f.name).toLowerCase();
      await fs.writeFile(path.join(d, 'in', stored), Buffer.from(await f.arrayBuffer()));
      saved.push({ stored, name: f.name.split(/[\\/]/).pop() });
    }
    const now = new Date();
    const createdLabel = now.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    await finish(d, { files: saved, mode, tolerance, options: {}, created: now.getTime(), createdLabel });
    return id;
  } catch (e) {
    await fs.rm(d, { recursive: true, force: true });
    throw e;
  }
}

export async function changeReport(id, options) {
  const d = dir(id);
  const old = await read(path.join(d, 'job.json'));
  try {
    await finish(d, { ...old, options });
  } catch (e) {
    await write(path.join(d, 'job.json'), old);
    throw e;
  }
}

export async function deleteReport(id) {
  await fs.rm(dir(id), { recursive: true, force: true });
}

// Only this app's own pages may change data.
export function sameSite(req) {
  const o = req.headers.get('origin');
  return !o || new URL(o).host === req.headers.get('host');
}

export function failure(e) {
  if (e instanceof UserError) return Response.json({ error: e.message }, { status: 400 });
  console.error(e);
  return Response.json({ error: 'Something went wrong. The details are in the terminal where the app is running.' }, { status: 500 });
}
