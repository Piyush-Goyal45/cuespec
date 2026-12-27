/**
 * The durable memory of what we ran and what happened - one line per run, append-only.
 *
 * WHY THIS EXISTS
 * `results/` holds the truth today (report.json, logs, screenshots, video), and `index-runs.mjs` builds
 * its front page. But that index is a pure function of what is on disk, so the day the results are
 * cleared - for space, for a clean slate, or because the folder is a junction onto another drive - every
 * record of what was run and how it went disappears with them. That has already happened here: a whole
 * section's passes survived only in a chat transcript, and once that was compacted the only honest answer
 * to "what did we run?" was "re-run it and find out".
 *
 * So this file keeps the FACTS and deliberately not the ARTIFACTS: verdict, cases, why it failed, when,
 * against what. Kilobytes per run, not megabytes. Deleting `results/` costs you screenshots and video; it
 * no longer costs you the record. The line keeps `resultsDir` so artifacts can still be found while they
 * exist, and stays meaningful once they do not.
 *
 * Append-only on purpose: a run is a historical event, so lines are never rewritten or removed. JSONL so a
 * half-written line can never corrupt the ones before it, and so it merges sanely under git.
 */
import { appendFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { loadConfig } from '../config.mjs';
import { inside, servedFrom } from './served-from.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const CFG = await loadConfig();
/** Where the ledger lives in YOUR repo (cuespec.config.mjs -> ledger). Commit it: it is the record. */
export const LEDGER_PATH = resolve(CFG.root, CFG.ledger);
const PRODUCT_DIRS = [...CFG.product.screenDirs, ...CFG.product.serverDirs];
const isAppFile = (f) =>
  PRODUCT_DIRS.some((d) => f.startsWith(`${d.replace(/\/$/, '')}/`)) && !CFG.re.notProduct.some((re) => re.test(f));
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Terminal colour codes make stored errors unreadable and unsearchable. */
const stripAnsi = (s) => String(s ?? '').replace(/\u001b\[[0-9;]*m/g, '');

/** Errors can be pages long; the first part is what identifies the failure. */
const trim = (s, max = 600) => {
  const clean = stripAnsi(s).replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max)}\u2026` : clean;
};

function git(args, fallback = null) {
  try {
    return execFileSync('git', args, { cwd: CFG.root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return fallback; // not a checkout, or git missing - the run still deserves its line
  }
}

/**
 * Which environment this ran against. Knowing a pass was local tells you nothing about deployed, and
 * conflating the two is how a suite gets believed to be greener than it is.
 */
export function target(baseUrl) {
  if (!baseUrl) return 'unknown';
  return /localhost|127\.0\.0\.1/.test(baseUrl) ? 'local' : 'deployed';
}

/**
 * Which PRODUCT code a run tested — the app, not the e2e branch. A pass means something only next to the code it
 * passed on: the e2e commit above says which tests ran, this says which app they ran against.
 *
 * `E2E_PRODUCT_DIR` = the checkout the running backend + web app were started from (default: this repo — set it
 * when the stack runs from another worktree, e.g. one on your main branch). `E2E_MOBILE_DIR` = the checkout the
 * phone app was built from (the engine's own setting). A deployed target cannot be read from git: set
 * `E2E_PRODUCT_SHA` to the build's commit when it is known; otherwise the deployed run is recorded as unknown
 * rather than guessed from a local checkout.
 */
export function productInfo({ baseUrl = process.env.E2E_BASE_URL, withMobile = false } = {}) {
  const at = (dir) => {
    const sha = gitAt(dir, ['rev-parse', 'HEAD']);
    if (!sha) return null;
    return {
      dir,
      sha,
      branch: gitAt(dir, ['rev-parse', '--abbrev-ref', 'HEAD']),
      // only app code counts: edited tests do not change what the app does (cuespec.config.mjs -> product).
      // Porcelain paths are relative to the repo root wherever `dir` sits inside it.
      dirty: (gitAt(dir, ['status', '--porcelain']) ?? '')
        .split('\n')
        .map((l) => l.slice(3).replace(/^"|"$/g, ''))
        .some(isAppFile),
    };
  };
  const out = {};
  if (process.env.E2E_PRODUCT_SHA) out.app = { sha: process.env.E2E_PRODUCT_SHA, source: 'E2E_PRODUCT_SHA' };
  else if (target(baseUrl) === 'deployed') out.app = { sha: null, source: 'deployed build — commit not known' };
  else {
    const dir = resolve(process.env.E2E_PRODUCT_DIR ?? CFG.root);
    out.app = at(dir);
    // E2E_PRODUCT_DIR is only a claim. Check it against the checkouts the running dev servers were actually
    // started from — once, a stale backend + web app from another checkout kept the ports, and seven runs were
    // recorded against the new code while they tested the old branch.
    // Two looks: who answers at the address of the app, and (with separate web and server folders) which checkouts
    // the dev servers belong to. `mismatch: null` = it can't be told, which is not the same as "fine".
    const answering = servedFrom(baseUrl, dir);
    const from = [...new Set([...(answering ? [answering] : []), ...(servedFromCheckouts() ?? [])])];
    if (out.app) {
      out.app.servedFrom = from;
      out.app.mismatch = from.length ? !from.every((d) => inside(d, dir)) : null;
    }
  }
  if (withMobile) out.mobile = at(resolve(process.env.E2E_MOBILE_DIR ?? resolve(CFG.root, CFG.mobile.dir)));
  return out;
}

let servedCache;
/**
 * Checkout roots of the running dev servers (`<root>/<product dir>` launched through its node_modules/.bin — e.g.
 * `<root>/backend`, `<root>/frontend`), read from the OS process list. Works for Node dev servers; other stacks
 * get null and simply lose this cross-check. Null when it cannot be read; [] when no dev server is found.
 */
function servedFromCheckouts() {
  if (servedCache !== undefined) return servedCache;
  try {
    const lines =
      process.platform === 'win32'
        ? execFileSync(
            'powershell',
            [
              '-NoProfile',
              '-Command',
              "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | ForEach-Object { $_.CommandLine }",
            ],
            { stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000 }
          ).toString()
        : execFileSync('ps', ['-eo', 'args'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString();
    const roots = new Set();
    const dirs = PRODUCT_DIRS.map(escapeRe).join('|');
    const re = new RegExp(`([A-Za-z]:[\\\\/][^"\\n]*?|\\/[^"\\n ]*?)[\\\\/](?:${dirs})[\\\\/]node_modules[\\\\/]\\.bin[\\\\/]`, 'g');
    for (const m of lines.matchAll(re))
      roots.add(resolve(m[1]));
    servedCache = [...roots];
  } catch {
    servedCache = null;
  }
  return servedCache;
}

function gitAt(dir, args) {
  try {
    return execFileSync('git', ['-C', dir, ...args], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return null;
  }
}

/**
 * Append one run. `report` is the engine's report.json object (or anything with the same shape).
 * Never throws: failing to record a run must not fail the run.
 */
export function appendRun(report, { baseUrl = process.env.E2E_BASE_URL, note = null } = {}) {
  try {
    const line = {
      at: report.startedAt ?? new Date().toISOString(),
      flow: report.flow ?? 'unknown',
      status: report.status ?? 'UNKNOWN',
      durationMs: report.durationMs ?? null,
      target: target(baseUrl),
      baseUrl: baseUrl ?? null,
      device: report.device ?? null,
      // how reachers built the starting state: 'api' or 'ui' (null when the suite has no setup modes)
      setup: report.setup ?? process.env.E2E_SETUP ?? CFG.setupMode ?? null,
      // parallel runs only: a time means something only next to the machine and the worker count it was measured with
      ...(report.workers ? { workers: report.workers, machine: report.machine } : {}),
      branch: git(['rev-parse', '--abbrev-ref', 'HEAD']),
      commit: git(['rev-parse', '--short', 'HEAD']),
      dirty: git(['status', '--porcelain']) ? true : false,
      // the app code under test — see productInfo()
      product: productInfo({ baseUrl, withMobile: Boolean(report.device) }),

      // The verdict per case is the part people actually ask for later.
      cases: (report.cases ?? []).map((c) => ({
        name: c.name,
        side: c.side,
        ok: c.ok,
        ...(c.ms > 0 ? { ms: Math.round(c.ms) } : {}),
        ...(c.error ? { error: trim(c.error, 300) } : {}),
      })),

      // Enough to recognise the failure without opening anything.
      ...(report.rootCause
        ? {
            rootCause: {
              side: report.rootCause.side,
              file: report.rootCause.file,
              step: trim(report.rootCause.step, 200),
              error: trim(report.rootCause.error),
            },
          }
        : {}),

      // Step NAMES are a readable trace of how far it got; the screenshots they point at are not kept.
      steps: (report.steps ?? []).map((s) => s.name),
      findings: (report.uiFindings ?? []).length,

      // Useful while the artifacts still exist; harmless once they do not.
      resultsDir: report.resultsDir ?? null,
      ...(note ? { note } : {}),
    };
    mkdirSync(dirname(LEDGER_PATH), { recursive: true });
    // a line that was cut off (power loss, full disk) must not swallow this one
    const cut = existsSync(LEDGER_PATH) && !/(^|\n)$/.test(readFileSync(LEDGER_PATH, 'utf8'));
    appendFileSync(LEDGER_PATH, `${cut ? '\n' : ''}${JSON.stringify(line)}\n`, 'utf8');
    return line;
  } catch {
    return null; // recording is best-effort by design
  }
}

/** Every run ever recorded, oldest first. Tolerates a truncated final line. */
export function readLedger() {
  if (!existsSync(LEDGER_PATH)) return [];
  return readFileSync(LEDGER_PATH, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    })
    .filter((run) => run && typeof run.flow === 'string');
}

/** One sentence when a run tested another copy of the app, or null. */
export function wrongAppWarning(line) {
  const app = line?.product?.app;
  return app?.mismatch ? `WRONG APP? These tests ran against ${app.servedFrom.join(' and ')}, not ${app.dir}. Stop the old copy, start yours and run again: this result says nothing about your code.` : null;
}

/** The LATEST run per flow per target - "where do we stand", as opposed to "what have we ever run". */
export function latestByFlow(runs = readLedger()) {
  const latest = new Map();
  for (const r of runs) {
    const key = `${r.flow}::${r.target}`;
    const prev = latest.get(key);
    if (!prev || String(r.at) > String(prev.at)) latest.set(key, r);
  }
  return [...latest.values()].sort((a, b) => a.flow.localeCompare(b.flow));
}
