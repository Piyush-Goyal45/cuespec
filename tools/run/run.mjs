/**
 * RUN THE WEB TESTS IN PARALLEL, in the order the canvas allows.
 *
 *   node tools/run/run.mjs                       show the plan (nothing runs), then ask
 *   node tools/run/run.mjs --yes                 run it (agents: when a person asked for this run or approved the plan)
 *   node tools/run/run.mjs E2E-30-001 checkout/  only these tests, plus the gates above them
 *
 *   --workers N        how many tests at the same time (default: run.workers in cuespec.config.mjs)
 *   --past E2E-21-006  this gate is red for a known bug: run what is below it anyway. It still counts as red.
 *   --full             name every test, even in a long plan (from 60 tests on, only the gates are named)
 *   --no-gate          ignore the canvas and start everything at once, on the saved accounts as they are
 *
 * A test starts the moment the gates it depends on pass. If a gate fails, everything below it is BLOCKED: it doesn't
 * run and isn't counted as red. Every test runs in Playwright exactly as it would by hand; this only decides when.
 * Rules and reasons: docs/05-writing-web-tests.md, "Running tests in parallel".
 */
import { spawn, spawnSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { abs, loadConfig } from '../config.mjs';
import { chooseDevice, devices } from '../orchestration/device.mjs';
import { keepFullSpeed, wantsFullSpeed } from './full-speed.mjs';
import { tellLive } from './live-file.mjs';
import { MARK } from './live-reporter.mjs';
import { chooseWorkers, declineSizing, machineId, memoryWarning, offersSizing, sizingCommand, sizingMinutes, sizingOffer } from './machine.mjs';
import { judgePace, renderPace, usualTimes } from './pace.mjs';
import { buildPlan, renderGaps, renderPlan } from './plan.mjs';
import { schedule } from './schedule.mjs';
import { listTests, playwrightCli, readCanvas } from './suite.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const say = (s = '') => process.stdout.write(`${s}\n`);
const stop = (message, code = 2) => {
  say(message);
  process.exit(code);
};

// ---- options ----
const opt = { yes: false, gate: true, full: undefined, workers: undefined, past: [], select: [] };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 1) {
  const a = argv[i];
  const next = () => argv[(i += 1)] ?? stop(`${a} needs a value`);
  if (a === '--yes') opt.yes = true;
  else if (a === '--no-gate') opt.gate = false;
  else if (a === '--full') opt.full = true;
  else if (a === '--workers') opt.workers = next();
  else if (a === '--past') opt.past.push(...next().split(','));
  else if (a === '--help' || a === '-h') stop(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0].replace(/^\/\*\*\n?|^ \* ?/gm, ''), 0);
  else if (a.startsWith('-')) stop(`Unknown option ${a} (see --help)`);
  else opt.select.push(a);
}

const cfg = await loadConfig();
if (!cfg.configFile) stop('No cuespec.config.mjs here. Run this from your repo root, or set CUESPEC_CONFIG.');
process.env.CUESPEC_CONFIG = cfg.configFile;
process.env.E2E_SETUP ??= cfg.setupMode;
const server = cfg.run.server;
if (server?.url) process.env.E2E_BASE_URL ??= server.url;
const cwd = abs(cfg, cfg.e2eDir);

// ---- the plan, shown before anything runs ----
let plan;
let choice;
let cli;
try {
  choice = chooseWorkers(cfg, opt.workers);
  cli = playwrightCli(cwd);
  const { tests, sources, phoneHalves, phoneIds, deps, teardowns } = await listTests(cfg, process.env);
  // paths work from the repo root and from the test folder: e2e/specs/web/checkout/ = specs/web/checkout/
  const prefix = `${path.posix.normalize(cfg.e2eDir.replace(/\\/g, '/')).replace(/\/$/, '')}/`;
  const inTests = (s) => {
    const p = s.replace(/\\/g, '/').replace(/^\.\//, '');
    return p.startsWith(prefix) ? p.slice(prefix.length) : p;
  };
  plan = buildPlan({ graphs: readCanvas(cfg), tests, sources, select: opt.select.map(inTests), gate: opt.gate, ignoreGates: opt.past, deps, phoneIds });
  if (teardowns.length) plan.notes.push({ title: `Not run here: the teardown project${teardowns.length > 1 ? 's' : ''} ${teardowns.join(', ')}. Run it yourself afterwards if you need it`, lines: [] });
  if (phoneHalves.length && !opt.select.length) {
    const phone = chooseDevice(devices(), process.env.E2E_DEVICE);
    plan.notes.push({
      title: `${phoneHalves.length} web + phone test${phoneHalves.length > 1 ? 's' : ''} not in this run: ${'problem' in phone ? `skipped, no phone. ${phone.problem}` : `phone tests run one at a time. Your phone is ready (${phone.id}), so start each with: node e2e/cuespec.cjs engine <recipe>`}`,
      lines: phoneHalves.map((f) => f.replace(/\.web\.spec\.\w+$/, '.orch.mjs')),
    });
  }
} catch (e) {
  const hint = process.env.E2E_BASE_URL ? '' : '\n\nE2E_BASE_URL is not set. Give the address of the running app (E2E_BASE_URL=http://localhost:3000), or set run.server in cuespec.config.mjs so the runner can start it.';
  stop(e.message + hint);
}
if (plan.unknownSelectors.length) stop(`Nothing matches: ${plan.unknownSelectors.join(', ')} (give test ids, file path parts such as checkout/, or a Playwright project)`);
if (!plan.tasks.length) stop('No tests to run.');
const strangers = opt.past.filter((id) => !plan.isGate.has(id));
if (strangers.length) stop(`--past ${strangers.join(', ')}: not a gate in this run, so there is nothing to run past`);

say(renderPlan(plan, { workers: choice.workers, setup: process.env.E2E_SETUP, full: opt.full }));
say(`\nWorkers: ${choice.workers} (${choice.from})`);
const warning = memoryWarning(cfg, choice.workers);
if (warning) say(warning);

if (!opt.yes) {
  if (!process.stdin.isTTY) stop('\nNothing has run. Show this plan to the person. If they already asked for this run, or once they approve it, run the same command with --yes.', 0);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await new Promise((r) => rl.question('\nRun it? (y/N) ', r));
  rl.close();
  if (!/^y(es)?$/i.test(answer.trim())) stop('Nothing has run.', 0);
}

// ---- processes we start, and always stop ----
const children = new Set();
const kill = (child) => {
  if (child.exitCode !== null || !child.pid) return;
  // Windows has no process groups to signal: end the tree of the process WE started, by its id.
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      child.kill();
    }
  }
};
const killAll = () => [...children].forEach(kill);
process.on('exit', killAll);
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => process.exit(130));
const launch = (cmd, args, options) => {
  const child = spawn(cmd, args, { detached: process.platform !== 'win32', windowsHide: true, ...options });
  children.add(child);
  child.once('close', () => children.delete(child));
  return child;
};

// before the app and the browsers start, so they are marked as soon as they appear
const speed = wantsFullSpeed({ setting: cfg.run.fullSpeed }) ? keepFullSpeed(launch) : null;

const answers = (url) => fetch(url, { signal: AbortSignal.timeout(3000) }).then(() => true, () => false);
const base = process.env.E2E_BASE_URL;
if (base && !(await answers(base))) {
  if (!server?.command || base !== server.url) stop(`Nothing answers at ${base}. Start the app first (or set run.server in cuespec.config.mjs).`);
  say(`\nStarting the app: ${server.command}`);
  // One app for the whole run. Left to Playwright, every process would try to start its own.
  const app = launch(server.command, [], { cwd: abs(cfg, server.cwd ?? '.'), shell: true, stdio: 'ignore' });
  const until = Date.now() + 90_000;
  while (!(await answers(base))) {
    if (app.exitCode !== null) stop(`"${server.command}" stopped before ${base} answered.`);
    if (Date.now() > until) stop(`${base} did not answer within 90 seconds.`);
    await new Promise((r) => setTimeout(r, 300));
  }
}

// ---- run ----
const startedAt = new Date();
const runDir = path.join(abs(cfg, cfg.resultsDir), `run-${startedAt.toISOString().slice(0, 19).replace(/[:T]/g, '-')}-${process.pid}`);
const blobs = path.join(runDir, 'blobs');
mkdirSync(blobs, { recursive: true });
const results = new Map(); // test (from the plan) -> { status, ms, error, pinned }
const broken = []; // logs of processes that ended with an error no test shows
const why = new Map(); // key -> what blocked it: a gate, or an earlier step of its own file
const root = (key, seen = new Set()) => (why.has(key) && !seen.has(key) ? root(why.get(key), seen.add(key)) : key);
const clock = () => {
  const s = Math.round((Date.now() - startedAt) / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const nameOf = (t) => t.id ?? t.path;
const live = tellLive(abs(cfg, cfg.flowData), { by: 'runner', tests: plan.tests.map((t) => t.key) }); // the canvas shows it
process.on('exit', () => live.done());

function runTask(task, slots, onResult) {
  const args = [cli, 'test', `${escapeRe(task.file)}$`, `--project=${task.project}`, '--no-deps', `--workers=${slots}`];
  if (slots > 1) args.push('--fully-parallel');
  // `(?!\d)`: E2E-21-1 must not also pick E2E-21-10
  if (!task.whole) args.push('--grep', task.tests.map((t) => (t.id ? `${escapeRe(t.id)}(?!\\d)` : escapeRe(t.title))).join('|'));
  args.push(`--reporter=${path.join(HERE, 'live-reporter.mjs')},blob`, `--output=${path.join(runDir, 'artifacts', String(task.n))}`);
  const log = path.join(runDir, `${String(task.n).padStart(3, '0')}-${path.basename(task.file).replace(/\.\w+$/, '')}.log`);
  const file = createWriteStream(log);
  const child = launch(process.execPath, args, {
    cwd,
    // CUESPEC_RUN_DIR: where a test that passed leaves its result for the next card (templates/e2e/helpers/relay.ts).
    // This runner writes one ledger line per spec file itself: several processes may share a file.
    env: { ...process.env, CUESPEC_RUN_DIR: runDir, E2E_LEDGER: 'off', FORCE_COLOR: '0', PLAYWRIGHT_BLOB_OUTPUT_FILE: path.join(blobs, `${task.n}.zip`) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stderr.pipe(file, { end: false });
  const lines = createInterface({ input: child.stdout });
  lines.on('line', (line) => {
    if (!line.startsWith(MARK)) return void file.write(`${line}\n`);
    const r = JSON.parse(line.slice(MARK.length));
    const same = task.tests.filter((x) => x.path === r.path);
    const t = same.find((x) => !results.has(x)) ?? same[0];
    if (!t) return;
    if (r.status === 'begin') return void (results.has(t) || live.start(t.key));
    if (results.has(t)) {
      // a retry of an ordered file runs its earlier steps again: the worst result of a test is its result
      if (r.status !== 'failed' || r.pinned) return;
    } else if (r.status === 'blocked') {
      const cause = task.tests.find((x) => results.get(x)?.status === 'failed' && x.key !== t.key);
      if (cause) why.set(t.key, cause.key);
      results.set(t, r);
      live.blocked(t.key, cause?.key ?? null);
      file.write(`NOT RUN ${r.title}\n`);
      say(`${clock()}  ⊘ ${nameOf(t)}  not run: ${cause ? `${nameOf(cause)} failed` : 'its setup failed'}`);
      return onResult(t.key, 'blocked');
    }
    results.set(t, r);
    live.end(t.key, { status: r.status, ms: r.ms, error: r.error, known: r.pinned });
    file.write(`${r.status.toUpperCase()} ${r.title}\n${r.error ?? ''}\n`);
    const mark = r.status === 'passed' ? '✓' : r.status === 'skipped' ? '-' : r.pinned ? '≈' : '✗';
    say(`${clock()}  ${mark} ${(t.id ? r.title : t.path).slice(0, 100)}  (${(r.ms / 1000).toFixed(1)}s)${r.pinned ? '  known bug, still failing as expected' : ''}`);
    onResult(t.key, r.status);
  });
  return new Promise((resolve) => {
    child.once('error', (e) => file.write(`could not start Playwright: ${e.message}\n`));
    child.once('close', (code) => {
      file.end();
      // e.g. a worker that couldn't shut down, or an error outside every test: Playwright calls the run failed, so do we
      if (code !== 0 && task.tests.every((t) => ['passed', 'skipped'].includes(results.get(t)?.status) || results.get(t)?.pinned)) {
        broken.push(log);
        say(`${clock()}  ✗ ${task.file}  Playwright reported an error outside the tests: ${log}`);
      }
      for (const t of task.tests) {
        if (results.has(t)) continue;
        results.set(t, { status: 'failed', ms: 0, error: `Playwright ended without running this test. See ${log}` });
        live.end(t.key, { status: 'failed', error: results.get(t).error });
        say(`${clock()}  ✗ ${nameOf(t)}  Playwright ended without running it: ${log}`);
      }
      resolve();
    });
  });
}

say(`\nRunning. Logs: ${path.relative(process.cwd(), runDir) || runDir}\n`);
await schedule({
  plan,
  workers: choice.workers,
  start: runTask,
  on: {
    blocked: (task, by) => {
      for (const t of task.tests) {
        why.set(t.key, by);
        results.set(t, { status: 'blocked', ms: 0, error: null });
        live.blocked(t.key, root(by));
      }
      say(`${clock()}  ⊘ ${task.tests.map(nameOf).join(', ')}  blocked: ${root(by)} failed`);
    },
    circular: (task) => say(`${clock()}  Nothing else can start, so this runs without its gates: ${task.keys.join(', ')}`),
  },
});
const wall = Date.now() - startedAt;
live.done();
rmSync(path.join(runDir, 'relay'), { recursive: true, force: true }); // it holds logins of test accounts, and is of no use now

if (speed && !speed.on) say('\nWindows full speed could not be switched on (PowerShell may be blocked here), so keep the window you started this from in front.');

// ---- the record: one ledger line per spec file ----
const all = plan.tests.map((t) => ({ t, r: results.get(t) }));
let pace = null;
let wrongApp = null;
if (process.env.E2E_LEDGER !== 'off') {
  const { appendRun, readLedger, target, wrongAppWarning } = await import('../run-ledger/ledger.mjs');
  // compared before this run is added, so it is never its own "usual"
  const usual = usualTimes(readLedger(), { machine: machineId(), workers: choice.workers, setup: process.env.E2E_SETUP ?? null, target: target(base) });
  pace = renderPace(
    judgePace(all.filter(({ r }) => r.status === 'passed').map(({ t, r }) => ({ flow: `web:${t.file}`, name: t.title, label: nameOf(t), ms: r.ms })), usual),
    { windows: process.platform === 'win32', fullSpeed: Boolean(speed?.on) },
  );
  const files = new Map();
  for (const x of all) files.set(x.t.file, [...(files.get(x.t.file) ?? []), x]);
  for (const [file, xs] of files) {
    const has = (s) => xs.some((x) => x.r.status === s && !x.r.pinned);
    const line = appendRun(
      {
        startedAt: startedAt.toISOString(),
        flow: `web:${file}`,
        status: has('failed') ? 'FAILED' : has('blocked') ? 'BLOCKED' : xs.every((x) => x.r.status === 'skipped') ? 'SKIPPED' : 'PASSED',
        durationMs: xs.reduce((sum, x) => sum + x.r.ms, 0),
        workers: choice.workers,
        machine: machineId(),
        cases: xs.map(({ t, r }) => ({
          name: t.title,
          side: 'web',
          ok: r.status === 'passed' || r.pinned ? true : r.status === 'failed' ? false : r.status,
          ...(r.status === 'passed' ? { ms: r.ms } : {}), // a failed test's time is mostly waiting
          ...(r.status === 'blocked' ? { error: why.has(t.key) ? `blocked by ${root(t.key)}` : 'not run: the setup of its file failed' } : r.error ? { error: r.error } : {}),
        })),
      },
      { baseUrl: base, note: `parallel run, ${choice.workers} workers${opt.gate ? '' : ', no gates'}` },
    );
    wrongApp ??= wrongAppWarning(line);
  }
}

// ---- one report for the whole run (all processes together) ----
const report = path.join(runDir, 'report');
if (readdirSync(blobs).length) {
  const merged = spawnSync(process.execPath, [cli, 'merge-reports', `--reporter=html,${path.join(HERE, '../reporters/triage.ts')}`, blobs], {
    cwd,
    env: { ...process.env, PLAYWRIGHT_HTML_OUTPUT_DIR: report, PLAYWRIGHT_HTML_OPEN: 'never' },
    encoding: 'utf8',
  });
  const triage = /─+ TRIAGE ─+[\s\S]*/.exec(merged.stdout ?? '')?.[0].split(/\n\s*To open last HTML report/)[0];
  if (triage) say(`\n${triage.trimEnd()}`);
  if (merged.status === 0 && existsSync(report)) {
    // the merged report holds every trace and screenshot: the per-process copies are only double disk space
    rmSync(blobs, { recursive: true, force: true });
    rmSync(path.join(runDir, 'artifacts'), { recursive: true, force: true });
  } else say(`\nThe merged report could not be made (${(merged.stderr || merged.stdout || '').trim().slice(0, 300)}). Traces: ${path.join(runDir, 'artifacts')}`);
}

// ---- the answer ----
const count = (f) => all.filter(f).length;
const failed = count(({ r }) => r.status === 'failed' && !r.pinned);
const pinned = count(({ r }) => r.pinned);
const blocked = all.filter(({ r }) => r.status === 'blocked');
const oneByOne = all.reduce((sum, { r }) => sum + r.ms, 0);
say(
  `\n${count(({ r }) => r.status === 'passed')} passed · ${failed} failed · ${blocked.length} blocked (not run)` +
    `${pinned ? ` · ${pinned} known bug${pinned > 1 ? 's' : ''}` : ''}${count(({ r }) => r.status === 'skipped') ? ` · ${count(({ r }) => r.status === 'skipped')} skipped` : ''}` +
    `   in ${(wall / 1000).toFixed(0)}s (the tests alone add up to ${(oneByOne / 1000).toFixed(0)}s)`,
);
const roots = new Map();
for (const { t } of blocked.filter((x) => why.has(x.t.key))) roots.set(root(t.key), [...(roots.get(root(t.key)) ?? []), nameOf(t)]);
for (const [gate, ids] of roots) say(`  ${gate} failed, so ${ids.length} below it didn't run: ${[...new Set(ids)].join(', ')}`);
if (wrongApp) say(`\n${wrongApp}`);
const gaps = renderGaps(plan.gaps);
if (gaps) say(`\n${gaps}`);
if (pace) say(`\n${pace}`);
if (existsSync(report)) say(`Report: npx --no-install playwright show-report "${report}"`);
if (broken.length) say(`Playwright reported errors outside the tests. Read: ${broken.join(', ')}`);
const code = failed || blocked.length || broken.length ? 1 : 0;

// ---- a computer nobody has measured: offer it, or it stays slow without anybody noticing ----
const ran = all.filter(({ r }) => r.ms > 0);
if (offersSizing({ choice, selected: opt.select.length > 0, tests: ran.length })) {
  const minutes = sizingMinutes(ran.length, oneByOne / ran.length);
  if (!process.stdin.isTTY || !process.stdout.isTTY) say(`\n${sizingOffer({ command: sizingCommand(cfg), root: cfg.root, minutes })}`);
  else {
    say('\nThat was one test at a time: nobody has measured yet how many this computer can take at once.');
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await new Promise((r) => {
      rl.question(`Measure it now? About ${minutes} minutes, once. Close heavy programs first. (y = yes, n = never, Enter = later) `, r);
      rl.once('close', () => r(''));
    });
    rl.close();
    if (/^n(o|ever)?$/i.test(answer.trim())) {
      declineSizing(cfg);
      say(`Fine. "${sizingCommand(cfg)}" does it if you change your mind.`);
    } else if (/^y(es)?$/i.test(answer.trim())) {
      killAll(); // our own app too: the measurement starts what it needs
      await new Promise((r) => launch(process.execPath, [path.join(HERE, 'size-workers.mjs')], { cwd: cfg.root, stdio: 'inherit' }).once('close', r));
    }
  }
}
process.exit(code);
