/**
 * HOW MANY WORKERS CAN THIS MACHINE TAKE? Runs a small sample of your tests with 1, 2 and 4 workers, watches time,
 * memory and CPU, and saves the best count for this machine (`run.workers: 'auto'` then uses it).
 *
 *   node tools/run/size-workers.mjs                     about three minutes for short tests
 *   node tools/run/size-workers.mjs --counts 1,2,4,6,8  try more (a bigger machine, a pipeline runner)
 *   node tools/run/size-workers.mjs --sample 24         more tests: slower, steadier numbers
 *   node tools/run/size-workers.mjs checkout/ E2E-10-001    choose the sample yourself
 *   node tools/run/size-workers.mjs --never             don't measure: one at a time, and the runner stops offering it
 *
 * It measures the WHOLE machine, so close what you don't need, and keep the app running where it really runs: if the
 * server is on this machine too, its share is part of the answer. It stops adding workers when one of these happens:
 * a test fails that passed with fewer workers, memory runs into the reserve, or the run gets less than 15% faster.
 * Tests that already fail with one worker (known bugs) are left out of the sample.
 * The first measurement is repeated at the end. If the two are more than 25% apart, the machine changed speed in
 * between (another program, power saving, heat), so nothing is saved.
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../config.mjs';
import { cores, declineSizing, drift, freeMB, saveSizing, totalMB } from './machine.mjs';
import { isOrdered } from './plan.mjs';
import { listTests } from './suite.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORTH_IT = 1.15; // the next count must be at least this much faster
const stop = (m) => {
  console.log(m);
  process.exit(2);
};

let counts = [1, 2, 4];
let size = 12;
let never = false;
const chosen = [];
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 1) {
  if (argv[i] === '--counts') counts = argv[(i += 1)]?.split(',').map(Number) ?? [];
  else if (argv[i] === '--sample') size = Number(argv[(i += 1)]);
  else if (argv[i] === '--never') never = true;
  else if (argv[i] === '--help' || argv[i] === '-h') {
    console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0].replace(/^\/\*\*\n?|^ \* ?/gm, ''));
    process.exit(0);
  } else if (argv[i].startsWith('-')) stop(`Unknown option ${argv[i]} (--counts, --sample, --never)`);
  else chosen.push(argv[i]);
}
if (!counts.length || counts.some((n) => !Number.isInteger(n) || n < 1)) stop('--counts needs whole numbers, e.g. --counts 1,2,4');
if (!Number.isInteger(size) || size < 2) stop('--sample needs a whole number of 2 or more');
counts = [...new Set([1, ...counts])].sort((a, b) => a - b);

const cfg = await loadConfig();
if (!cfg.configFile) stop('No cuespec.config.mjs here. Run this from your repo root, or set CUESPEC_CONFIG.');
process.env.CUESPEC_CONFIG = cfg.configFile;
if (never) {
  declineSizing(cfg);
  console.log('Not measured. The runner stays at one test at a time on this computer and won\'t offer it again. Run this without --never to measure after all.');
  process.exit(0);
}
if (cfg.run.server?.url) process.env.E2E_BASE_URL ??= cfg.run.server.url;
process.env.E2E_SETUP ??= cfg.setupMode;

// ---- the sample: independent tests, spread over as many files as possible ----
const { tests, sources } = await listTests(cfg, process.env).catch((e) => stop(`${e.message}${process.env.E2E_BASE_URL ? '' : '\n\nE2E_BASE_URL is not set: give the address of the running app, or set run.server in cuespec.config.mjs.'}`));
let sample = [...chosen];
let spare = []; // replacements for sample tests that are red anyway
if (!sample.length) {
  const files = new Map();
  for (const t of tests) {
    if (t.fill || !t.id || t.tags.includes('serial') || isOrdered(sources.get(t.file) ?? '')) continue;
    files.set(t.file, [...new Set([...(files.get(t.file) ?? []), t.id])]);
  }
  const lanes = [...files.values()];
  for (let i = 0; lanes.some((l) => l[i]); i += 1) sample.push(...lanes.map((l) => l[i]).filter(Boolean));
  sample = [...new Set(sample)];
  spare = sample.splice(size);
  if (sample.length < 2) stop('Fewer than 2 independent tests found (files with a shared setup or a fixed order don\'t count), so there is nothing to run side by side.');
}

// ---- measuring ----
const cpu = () => os.cpus().reduce((a, c) => ({ idle: a.idle + c.times.idle, all: a.all + Object.values(c.times).reduce((x, y) => x + y, 0) }), { idle: 0, all: 0 });
/** One run through the real runner, so its own cost is counted too. Samples the machine twice a second. */
function measure(args) {
  return new Promise((resolve) => {
    let low = freeMB();
    const from = cpu();
    const at = Date.now();
    const timer = setInterval(() => (low = Math.min(low, freeMB())), 500);
    const child = spawn(process.execPath, [path.join(HERE, 'run.mjs'), '--yes', ...args], {
      env: { ...process.env, E2E_LEDGER: 'off' }, // a measurement is not a test run on the record
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.once('close', (code) => {
      clearInterval(timer);
      const to = cpu();
      resolve({
        ok: code === 0,
        seconds: (Date.now() - at) / 1000,
        lowMB: low,
        busy: Math.round((1 - (to.idle - from.idle) / Math.max(1, to.all - from.all)) * cores() * 10) / 10,
        out,
      });
    });
  });
}

console.log(`This machine: ${cores()} CPU threads, ${(totalMB() / 1024).toFixed(1)} GB memory, ${(freeMB() / 1024).toFixed(1)} GB free now.`);
console.log(`Sample: ${sample.length} ${chosen.length ? 'selections' : 'tests'} · counts: ${counts.join(', ')}\n`);

// Fill the saved accounts first (it also warms Playwright up), so the first measurement doesn't pay for it.
if (tests.some((t) => t.fill)) {
  const warm = await measure([cfg.run.fillProject, '--no-gate', '--workers', '1']);
  if (!warm.ok) stop(`The saved accounts could not be prepared, so nothing was measured:\n${warm.out.split('\nRunning')[1] ?? warm.out}`);
}

const rows = [];
const before = freeMB();
for (const n of counts) {
  if (n > cores()) {
    console.log(`${n} workers: skipped, this machine has ${cores()} CPU threads.`);
    continue;
  }
  let r = await measure([...sample, '--no-gate', '--workers', String(n)]);
  for (let tries = 0; n === 1 && !r.ok && !chosen.length && tries < 3; tries += 1) {
    // a suite that keeps known bugs red on purpose must still be measurable: swap the red ones for others
    const red = sample.filter((id) => r.out.split('\n').some((l) => /[✗⊘]/.test(l) && new RegExp(`${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\d)`).test(l)));
    if (!red.length || sample.length - red.length + spare.length < 2) break;
    console.log(`Left out, red with 1 worker already: ${red.join(', ')}`);
    sample = [...sample.filter((id) => !red.includes(id)), ...spare.splice(0, red.length)];
    r = await measure([...sample, '--no-gate', '--workers', '1']);
  }
  if (n === 1 && !r.ok) stop(`The sample fails with 1 worker, so more workers can't be judged. Fix it or choose another sample:\n${r.out.split('\nRunning')[1] ?? r.out}`);
  const row = { workers: n, seconds: Math.round(r.seconds), usedMB: Math.max(0, before - r.lowMB), freeMB: r.lowMB, busyCores: r.busy, ok: r.ok };
  rows.push(row);
  console.log(`${String(n).padStart(2)} worker${n > 1 ? 's' : ' '}  ${String(row.seconds).padStart(4)}s   memory used ${String(row.usedMB).padStart(5)} MB (lowest free ${row.freeMB} MB)   CPU ${row.busyCores} of ${cores()} threads   ${row.ok ? 'all passed' : 'TESTS FAILED'}`);
  if (!row.ok || row.freeMB < cfg.run.reserveMB) break; // more workers can only be worse
}

// ---- was the machine steady? ----
if (rows.length > 1) {
  const again = await measure([...sample, '--no-gate', '--workers', '1']);
  const apart = drift(rows[0].seconds, again.seconds);
  console.log(` 1 worker   ${String(Math.round(again.seconds)).padStart(4)}s   again, to check that the machine was steady`);
  if (!again.ok) stop('\nThe sample passed with 1 worker at the start and fails now, so nothing was saved. Read the red first: the tests may leave something behind that breaks the next run.');
  if (apart)
    stop(
      `\nNot saved: the same tests with 1 worker took ${rows[0].seconds}s at the start and ${Math.round(again.seconds)}s at the end (${apart.toFixed(1)}x apart). ` +
        'This machine changed speed while it was being measured, so these numbers can\'t be compared. Plug it in, close what you don\'t need, and measure again.',
    );
}

// ---- the answer ----
let best = rows[0];
let why = '';
for (const r of rows.slice(1)) {
  if (!r.ok) why = `with ${r.workers}, tests failed that pass one at a time: they affect each other, or the app can't keep up. Read those reds before trying more`;
  else if (r.freeMB < cfg.run.reserveMB) why = `with ${r.workers}, free memory fell to ${r.freeMB} MB (the reserve is ${cfg.run.reserveMB} MB)`;
  else if (best.seconds / r.seconds < WORTH_IT) why = `${r.workers} was less than 15% faster than ${best.workers}`;
  if (why) break;
  best = r;
}
const top = rows.filter((r) => r.ok).at(-1);
// memory one more worker costs: the slope between 1 worker and the most we ran (one run is noisy, so "about")
const perWorkerMB = top.workers > 1 ? Math.max(50, Math.round((top.usedMB - rows[0].usedMB) / (top.workers - 1))) : null;
const baseMB = Math.max(0, rows[0].usedMB - (perWorkerMB ?? 0));
const saved = saveSizing(cfg, { measuredAt: new Date().toISOString(), target: process.env.E2E_BASE_URL ?? null, setup: process.env.E2E_SETUP, sample, rows, perWorkerMB, baseMB, recommended: best.workers });

console.log(`\nUse ${best.workers} worker${best.workers > 1 ? 's' : ''} on this machine${why ? `: ${why}.` : best.workers === counts.at(-1) ? `. It was still getting faster: try --counts ${best.workers},${best.workers * 2} too.` : '.'}`);
if (best.workers > 1) console.log(`That is ${(rows[0].seconds / best.seconds).toFixed(1)}x as fast as one at a time.`);
if (perWorkerMB) {
  const cpuPer = Math.max(0.2, (top.busyCores - rows[0].busyCores) / (top.workers - 1));
  console.log(`\nFor a pipeline machine (an estimate from this one: measure again there):`);
  for (const n of [2, 4, 8]) console.log(`  ${n} workers: about ${((baseMB + perWorkerMB * n + 2048) / 1024).toFixed(1)} GB memory (2 GB of it for the system) and ${Math.ceil(rows[0].busyCores + cpuPer * (n - 1))} CPU threads`);
  console.log('  If the app (server, database, ...) runs on that machine too, add what it needs.');
}
console.log(`\nSaved in ${path.relative(process.cwd(), saved)}. With run.workers 'auto' the runner uses it; E2E_WORKERS=N overrides it.`);
