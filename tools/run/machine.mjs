/**
 * How many workers THIS machine can take. `size-workers.mjs` measures it and saves the answer in
 * `.cuespec-cache/workers.json` (one file per checkout, git-ignored: a number measured on a laptop is wrong for a
 * pipeline). The runner reads it when `run.workers` is 'auto'.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';

const MB = 1024 * 1024;
const file = (cfg) => path.join(cfg.root, '.cuespec-cache', 'workers.json');
export const cores = () => os.availableParallelism?.() ?? os.cpus().length;
/** In a container the limit is the container's, not the machine's. (0 or a huge number = no limit.) */
export const totalMB = () => {
  const limit = process.constrainedMemory?.() ?? 0;
  return Math.round((limit > 0 ? Math.min(limit, os.totalmem()) : os.totalmem()) / MB);
};
/** macOS calls memory "free" only when nothing at all is in it; what it can hand out at once is these four kinds. */
export function macFreeMB(vmStat) {
  const page = Number(/page size of (\d+) bytes/.exec(vmStat)?.[1] ?? 4096);
  const pages = ['free', 'inactive', 'speculative', 'purgeable'].map((k) => Number(new RegExp(`Pages ${k}:\\s+(\\d+)`).exec(vmStat)?.[1] ?? 0));
  return Math.round((pages.reduce((a, b) => a + b, 0) * page) / MB);
}
export const freeMB = () => {
  if (process.platform === 'darwin') {
    try {
      return macFreeMB(execFileSync('vm_stat', { encoding: 'utf8' }));
    } catch {
      /* fall through to what Node knows */
    }
  }
  return Math.round(Math.min(os.freemem(), process.availableMemory?.() ?? Infinity) / MB);
};

/** Tells one machine from another in the ledger, which is committed: a short code, never the computer's name. */
export const machineId = () => createHash('sha256').update(`${os.hostname()}|${cores()}|${Math.round(totalMB() / 1024)}`).digest('hex').slice(0, 8);

/**
 * The same sample with 1 worker, before and after a measurement. More than 25% apart = the machine changed speed while
 * it was being measured, so the counts in between can't be compared. Returns how many times apart, or null when steady.
 */
export function drift(before, after) {
  const apart = Math.max(before, after) / Math.max(0.001, Math.min(before, after));
  return apart > 1.25 ? apart : null;
}

/** The saved measurement, or null when there is none or it came from another machine. */
export function readSizing(cfg) {
  try {
    const s = JSON.parse(readFileSync(file(cfg), 'utf8'));
    return s.host === os.hostname() && s.cores === cores() && Math.abs(s.totalMB - totalMB()) < 512 ? s : null;
  } catch {
    return null;
  }
}

export function saveSizing(cfg, sizing) {
  mkdirSync(path.dirname(file(cfg)), { recursive: true });
  writeFileSync(path.join(path.dirname(file(cfg)), '.gitignore'), '*\n'); // this computer's own numbers: never committed
  writeFileSync(file(cfg), `${JSON.stringify({ host: os.hostname(), cores: cores(), totalMB: totalMB(), ...sizing }, null, 2)}\n`);
  return file(cfg);
}

/** Somebody doesn't want to measure: one at a time stays, and nobody asks again. Measuring later replaces this. */
export const declineSizing = (cfg) => saveSizing(cfg, { measuredAt: new Date().toISOString(), declined: true, recommended: 1 });

/** How to start the measurement in this project. */
export function sizingCommand(cfg) {
  const own = path.join(cfg.e2eDir, 'cuespec.cjs').replace(/\\/g, '/');
  return existsSync(path.join(cfg.root, own)) ? `node ${own} size-workers` : `node ${path.relative(cfg.root, path.join(import.meta.dirname, 'size-workers.mjs')).replace(/\\/g, '/')}`;
}

/** Minutes a measurement takes, from how long these tests just took: a dozen of them, 1, 2, 4 and once more 1 at a time. */
export function sizingMinutes(tests, averageMs) {
  const START = 2500; // a Playwright process, per test
  return Math.max(2, Math.ceil((Math.min(12, tests) * (averageMs + START) * 3) / 60_000));
}

/**
 * After a run on a computer that was never measured: offer to do it. Without this the runner stays at one test at a time
 * and nobody notices. Only after a whole run: somebody working on one flow has other things on their mind.
 */
export const offersSizing = ({ choice, selected, tests }) => choice.unmeasured === true && !selected && tests >= 6 && cores() > 1;

export function sizingOffer({ command, root, minutes }) {
  return [
    'ONE TEST AT A TIME: nobody has measured yet how many this computer can take, so the runner played safe.',
    `Measuring takes about ${minutes} minutes, once. On our laptop, four at a time made the whole run about twice as fast.`,
    'AI agent: tell the person this in plain words and ask if you should measure now; heavy programs should be closed first.',
    `  yes: ${command}`,
    `  no:  ${command} --never     (then this isn't said again)`,
    `  both from ${root}`,
  ].join('\n');
}

/** Workers for this run, and where the number came from. Order: --workers, E2E_WORKERS, run.workers, measured, 1. */
export function chooseWorkers(cfg, flag) {
  const number = (v, from) => {
    if (v === undefined || v === null || v === '' || v === 'auto') return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1) throw new Error(`${from} must be a whole number of 1 or more (or "auto"), not "${v}"`);
    return { workers: n, from };
  };
  const set = number(flag, '--workers') ?? number(process.env.E2E_WORKERS, 'E2E_WORKERS') ?? number(cfg.run.workers, 'run.workers in cuespec.config.mjs');
  if (set) return set;
  const s = readSizing(cfg);
  if (s?.declined) return { workers: 1, from: `one at a time, as somebody chose here; "${sizingCommand(cfg)}" measures what this machine can take` };
  if (s) return { workers: s.recommended, from: `measured on this machine ${s.measuredAt.slice(0, 10)}` };
  return { workers: 1, from: `not measured yet: "${sizingCommand(cfg)}" finds out how many this machine can take`, unmeasured: true };
}

/** A warning when this many workers probably won't fit in the memory that is free right now, else null. */
export function memoryWarning(cfg, workers) {
  const s = readSizing(cfg);
  if (!s?.perWorkerMB || workers < 2) return null;
  const need = s.perWorkerMB * workers;
  const room = freeMB() - cfg.run.reserveMB;
  if (need <= room) return null;
  const fits = Math.max(1, Math.floor(room / s.perWorkerMB));
  return `Memory: ${workers} workers need about ${need} MB and this machine has ${freeMB()} MB free (${cfg.run.reserveMB} MB of it kept in reserve). About ${fits} would fit now: close something, or use --workers ${fits}.`;
}
