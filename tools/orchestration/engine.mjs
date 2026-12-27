/**
 * The CO-RUN ENGINE — runs a cross-device flow's two halves as one flow.
 *
 * Given a `.orch.mjs` recipe ({ web, mobile, initialTurn, handoff }) it:
 *   1. starts the BATON (in-process, on a free port),
 *   2. launches the WEB half   (`playwright test <spec> --headed`) — web hits the baton on 127.0.0.1,
 *   3. launches the MOBILE half (`flutter test <dart> -d <device>`) — mobile hits it on 10.0.2.2,
 *   4. lets the baton interleave them, watching for the FIRST failure (a red on either side stops both),
 *   5. writes a merged, side-attributed report + streams both logs live (so a headed run is debuggable).
 *
 * A web-only recipe (no `mobile`) launches no emulator — it degrades to a plain Playwright run. A recipe
 * whose chain has a web ancestor but an empty mobile leaf still launches web to rebuild that ancestor.
 *
 * Usage:  node orchestration/engine.mjs <path-to.orch.mjs>
 * Env:    E2E_BASE_URL (web + injected to mobile as a --dart-define), E2E_DEVICE (default: the only device that is
 *         connected and ready; with none the test is NOT RUN),
 *         E2E_MOBILE_BASE_URL (the app's backend as seen from the device; default derived from the host),
 *         E2E_MOBILE_HOST (override the host the phone dials: 10.0.2.2 for an emulator, localhost for a
 *         real device via adb reverse — auto-picked from E2E_DEVICE; set a LAN ip to skip the tunnel,
 *         which then needs the backend bound to 0.0.0.0),
 *         any E2E_* var is forwarded to the mobile run as a --dart-define. HEADLESS=1 drops --headed.
 *         E2E_KEEP_APP=0 disables re-installing the app after the run (it is kept by default).
 *
 * REAL DEVICE:  E2E_DEVICE=<adb-serial> — the engine auto-detects a non-emulator id, dials `localhost`,
 *               and opens `adb reverse` tunnels for the baton + backend ports. USB debugging required.
 *               `flutter test` uninstalls the app on exit, so the engine re-installs the built APK
 *               afterwards (E2E_KEEP_APP=0 to opt out) — the app stays on the device to open/inspect.
 */
import { spawn, execFile, execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, createWriteStream, existsSync, readdirSync, statSync, rmSync } from 'node:fs';
import { dirname, resolve, basename } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';


import { UserError, loadConfig } from '../config.mjs';
import { chooseDevice, devices } from './device.mjs';

const CFG = await loadConfig();
// Both halves of a cross-device run use the same setup mode: the project's `setupMode`, unless E2E_SETUP is set.
// It reaches the web half through the environment and the phone half as --dart-define=E2E_SETUP (below).
process.env.E2E_SETUP ??= CFG.setupMode;

/**
 * The app's runtime permissions (cuespec.config.mjs -> mobile.permissions) — granted so Android's own dialog
 * never covers the app. Add every permission your app asks for. If a feature needs "Allow all the time"
 * (ACCESS_BACKGROUND_LOCATION), list it, or the app's own follow-up dialog appears mid-test. An IN-APP consent
 * dialog is NOT an Android permission: the engine cannot grant it — the test answers it through the UI.
 */
const RUNTIME_PERMISSIONS = CFG.mobile.permissions;

let grantWarned = false;

/** One clear warning when a device refuses `pm grant` — silence here wastes a whole run. */
function warnGrantBlocked() {
  if (grantWarned) return;
  grantWarned = true;
  const msg = [
    "",
    "[engine] !! THIS DEVICE BLOCKS `adb pm grant` (SecurityException: GRANT_RUNTIME_PERMISSIONS).",
    "[engine]    Android will ask for location ON THE HANDSET mid-run, and that dialog covers the app:",
    "[engine]    taps land on the dialog and the test then fails somewhere unrelated.",
    "[engine]    Fix once: Developer options -> enable \"USB debugging (Security settings)\" (Xiaomi) or",
    "[engine]    \"Disable permission monitoring\" (OnePlus / Oppo / Realme, under the Apps section).",
    "[engine]    Until then, tap \"While using the app\" when it appears.",
    "",
  ].join(String.fromCharCode(10));
  process.stdout.write(msg + String.fromCharCode(10));
}

function grantRuntimePermissions(device) {
  for (const perm of RUNTIME_PERMISSIONS) {
    try {
      const out = execFileSync(
        'adb',
        ['-s', device, 'shell', 'pm', 'grant', APP_ID, `android.permission.${perm}`],
        { stdio: 'pipe' }
      ).toString();
      // `adb shell` exits 0 even when the command inside failed, so the TEXT is the only signal.
      if (/SecurityException|GRANT_RUNTIME_PERMISSIONS/.test(out)) warnGrantBlocked();
    } catch (e) {
      const msg = String(e.stdout ?? '') + String(e.stderr ?? '') + e.message;
      if (/SecurityException|GRANT_RUNTIME_PERMISSIONS/.test(msg)) warnGrantBlocked();
      // Otherwise: not defined at this API level, or mid-install — the watcher retries.
    }
  }
}

/**
 * Every mobile entrypoint gets its own `.dart_tool/flutter_build/<hash>/` directory, ~112 MB each, and
 * NOTHING ever removes them. After a few dozen runs that is tens of gigabytes: a 296-entry / 31 GB cache
 * filled the disk here and silently voided two whole batches — tests fail late, for unrelated-looking
 * reasons, and the run log says nothing about space. Keeping the newest few preserves the warm-rebuild
 * speed (a cache hit only needs the entry for THIS entrypoint) while bounding the directory.
 */
function pruneFlutterBuildCache(keep = CFG.mobile.keepBuildCaches) {
  const dir = resolve(MOBILE_DIR, '.dart_tool', 'flutter_build');
  try {
    const entries = readdirSync(dir)
      .map((name) => ({ name, path: resolve(dir, name) }))
      .filter((e) => statSync(e.path).isDirectory())
      .sort((a, b) => statSync(b.path).mtimeMs - statSync(a.path).mtimeMs);
    let freed = 0;
    for (const stale of entries.slice(keep)) {
      rmSync(stale.path, { recursive: true, force: true });
      freed += 1;
    }
    if (freed) console.log(`[engine] pruned ${freed} stale flutter build cache dirs (kept ${keep})`);
  } catch {
    // no cache yet, or a dir in use — never block a run on housekeeping
  }
}

/**
 * Keep granting while the run starts up. `flutter test` installs the app itself, and a fresh install
 * wipes runtime grants — so a single grant before the run is undone moments later and the user is
 * asked for permission on the handset, mid-test. Retrying for the first minute lands the grant as soon
 * as the new install is in place, before the test reaches any screen that needs it.
 */
function keepGranting(device, ms = 60_000) {
  const timer = setInterval(() => grantRuntimePermissions(device), 2_000);
  timer.unref?.(); // never hold the process open on this alone
  // A finite window is still honoured, but callers that pass a huge `ms` mean "until I stop you" —
  // setTimeout would overflow and fire immediately, so only arm it for sane values.
  if (Number.isFinite(ms) && ms <= 2_147_483_647) setTimeout(() => clearInterval(timer), ms);
  return () => clearInterval(timer);
}

/** The app's Android applicationId (cuespec.config.mjs -> mobile.appId; see android/app/build.gradle). */
const APP_ID = CFG.mobile.appId;
import { createBaton } from './baton.mjs';
import { buildIndex } from './index-runs.mjs';
import { appendRun } from '../run-ledger/ledger.mjs';
import { playwrightCli } from '../run/suite.mjs';

const execFileAsync = promisify(execFile);

const HERE = dirname(fileURLToPath(import.meta.url));
// The Playwright suite (web half runs here) and the Flutter project (mobile half builds here). E2E_MOBILE_DIR
// builds the app from another checkout instead (e.g. a worktree on your main branch).
const TOOL_DIR = resolve(CFG.root, CFG.e2eDir);
const MOBILE_DIR = process.env.E2E_MOBILE_DIR ? resolve(process.env.E2E_MOBILE_DIR) : resolve(CFG.root, CFG.mobile.dir);
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');

async function loadRecipe(orchPath) {
  const abs = resolve(process.cwd(), orchPath);
  if (!existsSync(abs)) throw new UserError(`There is no recipe ${orchPath}`);
  const mod = await import(pathToFileURL(abs).href);
  const r = mod.default ?? mod.recipe ?? mod;
  if (!r.web && !r.mobile) throw new Error(`recipe ${orchPath} names neither a web nor a mobile phase`);
  return { flow: r.flow ?? basename(orchPath).replace(/\.orch\.mjs$/, ''), initialTurn: 'web', handoff: [], ...r };
}

/** Spawn a child, tee its output to console (prefixed) + a log file, resolve with its exit code. */
function run(label, cmd, args, opts, logPath) {
  const logStream = createWriteStream(logPath);
  const child = spawn(cmd, args, { shell: true, ...opts });
  const tee = (chunk) => {
    process.stdout.write(`[${label}] ${chunk}`);
    logStream.write(chunk);
  };
  child.stdout.on('data', tee);
  child.stderr.on('data', tee);
  const done = new Promise((res) => {
    child.on('close', (code) => {
      logStream.end();
      res(code ?? 1);
    });
  });
  return { child, done };
}
const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * The run viewer — left tree (script → case → step), right pane (one screenshot).
 *
 * Why a tree and not a grid: a flat step list cannot answer "WHICH test failed, and at which step" — the
 * question you actually have when a run goes red. Steps carry their `case`, cases carry a verdict, so the
 * tree can pin a failure to the exact step and its screenshot.
 *
 * It also loads far less: the old grid pulled every screenshot (~400 MB for 150 steps); this renders the
 * sidebar as text and fetches ONE image at a time.
 *
 * Self-contained: no server, no build. Open index.html over file:// and it works.
 */
export function renderGallery({ recipe, report, steps, device, rootCause, uiFindings = [], cases = [] }) {
  const ok = report.status === 'PASSED';
  const stepsOf = (c) => steps.filter((s) => s.case === c.name && s.side === c.side);
  const orphans = steps.filter((s) => !s.case);

  // Group into scripts (one per side that produced anything), then cases, then steps.
  const scripts = [];
  for (const side of ['web', 'mobile']) {
    const file = report.phases?.find((p) => p.side === side)?.file;
    const cs = cases.filter((c) => c.side === side);
    const loose = orphans.filter((s) => s.side === side);
    if (!cs.length && !loose.length && !file) continue;
    scripts.push({ side, file: file ?? side, cases: cs, loose });
  }

  const findingAt = new Map();
  for (const f of uiFindings) {
    if (!findingAt.has(f.step)) findingAt.set(f.step, []);
    findingAt.get(f.step).push(f);
  }

  // A cross-device flow is ONE story told by two actors — e.g. a restaurant (web) then a courier (phone), back and
  // forth. So cases are a FLAT list and the client renders steps in global order (interleaved), not two
  // separate side-blocks: the step numbers already carry the true chronology of the hand-offs.
  const files = {};
  for (const sc of scripts) files[sc.side] = basename(sc.file);
  const flatCases = [];
  for (const sc of scripts) {
    for (const c of sc.cases) {
      flatCases.push({ side: sc.side, name: c.name, ok: c.ok, error: c.error, steps: stepsOf(c).map((s) => s.n) });
    }
    if (sc.loose.length) {
      flatCases.push({ side: sc.side, name: '(ungrouped)', ok: null, error: null, steps: sc.loose.map((s) => s.n) });
    }
  }
  const model = {
    flow: recipe.flow,
    status: report.status,
    device,
    durationMs: report.durationMs ?? null,
    rootCause: rootCause ?? null,
    files, // { web: 'accept-v1.web.spec.ts', mobile: 'accept-v1.mobile.dart' } — basenames only
    // Who acts on each side, for the badges (recipe `roles: { web: 'restaurant', mobile: 'courier' }`).
    roles: { web: recipe.roles?.web ?? 'web', mobile: recipe.roles?.mobile ?? 'phone' },
    cases: flatCases,
    steps: steps.map((s) => ({
      n: s.n,
      name: s.name,
      side: s.side,
      at: s.at,
      shot: s.shot,
      shotError: s.shotError ?? null,
      case: s.case,
      findings: (findingAt.get(s.n) ?? []).map((f) => f.message),
    })),
    uiFindings,
  };

  return `<!doctype html><meta charset="utf-8"><title>${esc(recipe.flow)} · run</title>
<style>
*{box-sizing:border-box}
html,body{height:100%}
body{margin:0;font:13.5px/1.5 -apple-system,Segoe UI,system-ui,sans-serif;background:#0d1017;color:#dde3ea;
  display:flex;flex-direction:column;overflow:hidden}
a{color:#7fb0ff}
header{padding:10px 16px;background:linear-gradient(180deg,#161b25,#11151d);border-bottom:1px solid #232a36;
  display:flex;align-items:center;gap:14px;flex-wrap:wrap;flex:none}
h1{margin:0;font-size:15px;letter-spacing:.2px}
.badge{padding:3px 10px;font-weight:700;font-size:10.5px;letter-spacing:.6px;border-radius:2px;
  background:${ok ? '#123023' : '#341519'};color:${ok ? '#5fe08b' : '#ff7b84'};border:1px solid ${ok ? '#2a6b45' : '#7a2f36'}}
.hmeta{color:#8d97a6;font-size:11.5px}
.hspacer{flex:1}
.toggle{display:flex;align-items:center;gap:6px;font-size:11.5px;color:#a9b3c0;cursor:pointer;user-select:none}
main{flex:1;display:flex;min-height:0}
/* ---------- sidebar: ONE merged, interleaved timeline ---------- */
#side{width:360px;flex:none;border-right:1px solid #232a36;overflow:auto;background:#0f131b}
.files{padding:8px 12px;background:#161b25;border-bottom:1px solid #232a36;position:sticky;top:0;z-index:2}
.frow{display:flex;align-items:center;gap:8px;font-size:11.5px;color:#c7d0da;padding:2px 0}
.sbadge{font-size:9px;font-weight:800;letter-spacing:.5px;text-transform:uppercase;padding:1px 6px;flex:none}
.sbadge.web{background:#0f2f45;color:#79c4ff;border:1px solid #235579}      /* web side */
.sbadge.mobile{background:#122c14;color:#87d787;border:1px solid #2d5a2d}   /* phone side */
.grp{display:flex;align-items:center;gap:8px;padding:8px 12px 5px;margin-top:2px;border-top:1px solid #232a36;background:#12161f}
.gnm{font-size:11.5px;font-weight:700;color:#cbd5e1;flex:1;word-break:break-word}
.dot{width:7px;height:7px;border-radius:50%;flex:none}
.dot.pass{background:#4ec97a}.dot.fail{background:#e2555f}.dot.none{background:#5b6675}
.step{padding:3px 10px 3px 12px;cursor:pointer;color:#9aa4b2;font-size:11.5px;display:flex;gap:7px;align-items:baseline}
.step.web{box-shadow:inset 3px 0 0 #235579}
.step.mobile{box-shadow:inset 3px 0 0 #2d5a2d}
.step:hover{background:#161d28;color:#dde3ea}
.step.sel{background:#1d2a3f;color:#fff;box-shadow:inset 3px 0 0 #4d8dfb}
.step .sn{color:#5f6a7a;font-variant-numeric:tabular-nums;font-size:10px;flex:none}
.step.bad .sn{color:#e2555f}
.step .warn{color:#f0c674;flex:none;margin-left:auto}
/* ---------- main pane ---------- */
#pane{flex:1;display:flex;min-width:0}
#shot{flex:1;display:flex;align-items:center;justify-content:center;background:#07090d;padding:14px;min-width:0}
#shot img{max-width:100%;max-height:100%;object-fit:contain;border:1px solid #232a36}
#meta{width:320px;flex:none;border-left:1px solid #232a36;padding:14px;overflow:auto;background:#0f131b}
#meta h3{margin:0 0 3px;font-size:14px;word-break:break-word}
#meta .m{color:#7f8a99;font-size:11px;font-variant-numeric:tabular-nums}
.chip{display:inline-block;margin-top:9px;padding:3px 9px;border-radius:99px;font-size:10px;font-weight:700;letter-spacing:.4px}
.chip.pass{background:#123023;color:#5fe08b;border:1px solid #2a6b45}
.chip.fail{background:#341519;color:#ff7b84;border:1px solid #7a2f36}
.err{margin-top:11px;padding:9px;background:#1c1316;border:1px solid #3a2126;border-left:3px solid #b3454d;
  color:#ffc4c8;font:11px/1.5 ui-monospace,Consolas,monospace;white-space:pre-wrap;word-break:break-word}
.find{margin-top:11px;padding:9px;background:#1b170d;border:1px solid #3f3620;border-left:3px solid #c8a13a;
  color:#ffe3a3;font-size:11px}
.empty{color:#5f6a7a;font-size:12px;text-align:center;padding:40px 10px}
kbd{background:#1b2230;border:1px solid #2f3746;border-bottom-width:2px;border-radius:3px;padding:0 4px;font-size:10px;color:#a9b3c0}
</style>
<header>
  <h1>${esc(recipe.flow)}</h1><span class="badge">${ok ? 'PASSED' : 'FAILED'}</span>
  <span class="hmeta" id="hstats"></span>
  <span class="hspacer"></span>
  <label class="toggle"><input type="checkbox" id="onlyfail"> only failures</label>
  <span class="hmeta"><kbd>↑</kbd><kbd>↓</kbd> steps · <kbd>J</kbd><kbd>K</kbd> cases</span>
</header>
<main>
  <div id="side"></div>
  <div id="pane">
    <div id="shot"><div class="empty">select a step</div></div>
    <div id="meta"></div>
  </div>
</main>
<script>
const M = ${JSON.stringify(model)};
const byN = new Map(M.steps.map(s => [s.n, s]));
const caseOfN = n => M.cases.find(c => c.steps.includes(n));
const roleOf = side => M.roles[side] ?? side;
let sel = null, onlyFail = false;

function render() {
  const bad = M.cases.filter(c => c.ok === false).length;
  document.getElementById('hstats').textContent =
    M.device + ' · ' + M.steps.length + ' steps · ' + M.cases.length + ' cases' + (bad ? ' · ' + bad + ' failed' : '') +
    (M.durationMs ? ' · ' + Math.round(M.durationMs/1000) + 's' : '');

  const side = document.getElementById('side');
  side.innerHTML = '';

  // Files header — filename only, both actors.
  const fh = document.createElement('div');
  fh.className = 'files';
  fh.innerHTML = Object.entries(M.files).map(([sd, f]) =>
    '<div class="frow"><span class="sbadge ' + sd + '">' + roleOf(sd) + '</span>' + esc(f) + '</div>').join('');
  side.appendChild(fh);

  // ONE interleaved timeline in global step order — a divider marks every hand-off (side/case change).
  const steps = M.steps.slice().sort((a, b) => a.n - b.n)
    .filter(s => !onlyFail || (caseOfN(s.n)?.ok === false));
  let prevKey = null;
  for (const s of steps) {
    const c = caseOfN(s.n);
    const key = s.side + '|' + s.case;
    if (key !== prevKey) {
      const g = document.createElement('div');
      g.className = 'grp';
      const dot = c ? (c.ok === true ? 'pass' : c.ok === false ? 'fail' : 'none') : 'none';
      g.innerHTML = '<span class="sbadge ' + s.side + '">' + roleOf(s.side) + '</span>' +
        '<span class="gnm">' + esc(s.case || '(ungrouped)') + '</span><span class="dot ' + dot + '"></span>';
      side.appendChild(g);
      prevKey = key;
    }
    const isLast = c && c.ok === false && s.n === c.steps[c.steps.length - 1];
    const d = document.createElement('div');
    d.className = 'step ' + s.side + (isLast ? ' bad' : '');
    d.dataset.n = s.n;
    d.innerHTML = '<span class="sn">' + String(s.n).padStart(3, '0') + '</span><span>' + esc(s.name) + '</span>' +
      (s.findings.length ? '<span class="warn" title="UI finding">▲</span>' : '');
    d.onclick = () => select(s.n);
    side.appendChild(d);
  }
  if (!steps.length) side.appendChild(Object.assign(document.createElement('div'), { className: 'empty', textContent: 'nothing to show' }));
}

function select(n) {
  sel = n;
  const s = byN.get(n); if (!s) return;
  document.querySelectorAll('.step').forEach(e => e.classList.toggle('sel', +e.dataset.n === n));
  const shot = document.getElementById('shot');
  shot.innerHTML = s.shot
    ? '<img src="' + s.shot + '" alt="step ' + n + '">'
    : '<div class="empty">' + esc(s.shotError || 'no screenshot') + '</div>';
  const owner = caseOfN(n);
  const m = document.getElementById('meta');
  m.innerHTML =
    '<h3>' + esc(s.name) + '</h3>' +
    '<div class="m">#' + String(n).padStart(3, '0') + ' · <span class="sbadge ' + s.side + '">' + roleOf(s.side) + '</span> · ' + (s.at||'').slice(11,19) + '</div>' +
    (owner ? '<div class="m" style="margin-top:8px">case: <b>' + esc(owner.name) + '</b></div>' : '') +
    (owner && owner.ok === true ? '<span class="chip pass">PASSED</span>' : '') +
    (owner && owner.ok === false ? '<span class="chip fail">FAILED</span>' : '') +
    (owner && owner.error ? '<div class="err">' + esc(owner.error) + '</div>' : '') +
    (s.findings.length ? '<div class="find"><b>UI finding</b><br>' + s.findings.map(esc).join('<br>') + '</div>' : '');
  const el = document.querySelector('.step.sel');
  if (el) el.scrollIntoView({ block: 'nearest' });
  history.replaceState(null, '', '#step=' + n);
}

function esc(t){ return String(t==null?'':t).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }

function shownSteps(){ return [...document.querySelectorAll('.step')].map(e => +e.dataset.n); }
function move(d){ const l = shownSteps(); if(!l.length) return; const i = l.indexOf(sel); select(l[Math.max(0, Math.min(l.length-1, (i<0?0:i)+d))]); }
function moveCase(d){
  const cs = M.cases.filter(c => c.steps.length);
  const cur = cs.findIndex(c => c.steps.includes(sel));
  const nx = cs[Math.max(0, Math.min(cs.length-1, (cur<0?0:cur)+d))];
  if (nx) select(nx.steps[0]);
}
document.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
  if (e.key === 'ArrowUp')   { e.preventDefault(); move(-1); }
  if (e.key.toLowerCase() === 'j') moveCase(1);
  if (e.key.toLowerCase() === 'k') moveCase(-1);
});
document.getElementById('onlyfail').onchange = e => { onlyFail = e.target.checked; render(); landing(); };

// Land on the problem, not on step 1 — the first failing case if there is one.
function landing() {
  const hash = +(location.hash.match(/step=(\\d+)/)?.[1] || 0);
  if (hash && byN.has(hash)) return select(hash);
  const bad = M.cases.find(c => c.ok === false && c.steps.length);
  if (bad) return select(bad.steps[bad.steps.length-1]);
  const first = shownSteps()[0];
  if (first) select(first);
}
render(); landing();
</script>`;
}
async function main() {
  const orchPath = process.argv[2];
  if (!orchPath) throw new UserError('Which test? Give its recipe: node e2e/cuespec.cjs engine <path to .orch.mjs>');
  const recipe = await loadRecipe(orchPath);
  // The project's own Playwright, found before anything starts. Not `npx`: without a local install it downloads
  // another version, or runs one left from an earlier download, and that finds no tests.
  const webCli = recipe.web ? playwrightCli(TOOL_DIR) : null;
  // Same for the phone: without one, the web half would sit waiting for a partner that never comes.
  const phone = recipe.mobile ? chooseDevice(devices(), process.env.E2E_DEVICE) : null;
  if (phone && 'problem' in phone) throw new UserError(`NOT RUN: ${phone.problem}. This test needs a web browser and a phone, so nothing was started.`);
  // A recipe may pin E2E_* settings for ITS run (`env: { E2E_LC_CASE: 'agree' }`) — one script pair run as
  // several flow versions, each version its own .orch.mjs. They reach the web half (process env) and the
  // mobile half (--dart-define) exactly like an E2E_* var set on the command line; the recipe wins.
  for (const [k, v] of Object.entries(recipe.env ?? {})) {
    if (!k.startsWith('E2E_')) throw new Error(`recipe env "${k}": only E2E_* settings can be pinned by a recipe`);
    process.env[k] = String(v);
  }

  const startedAt = new Date();
  const outDir = resolve(CFG.root, CFG.resultsDir, recipe.flow, stamp());
  mkdirSync(resolve(outDir, 'web'), { recursive: true });
  mkdirSync(resolve(outDir, 'mobile'), { recursive: true });

  const device = phone?.id ?? process.env.E2E_DEVICE ?? 'emulator-5554';
  // An EMULATOR reaches this machine at 10.0.2.2 (its host-loopback alias). A REAL DEVICE cannot — so we
  // reverse-tunnel over adb and let the phone use its own `localhost`. Auto-detected from the device id;
  // override the host with E2E_MOBILE_HOST if you'd rather use a LAN ip (backend must bind 0.0.0.0 then).
  const isEmulator = device.startsWith('emulator-');
  const mobileHost = process.env.E2E_MOBILE_HOST ?? (isEmulator ? '10.0.2.2' : 'localhost');

  // 1) BATON — in-process so the engine reads state directly; children reach it over HTTP. Its /step hook
  //    grabs the device screen host-side (adb exec-out screencap) — one PNG per action, pass or fail.
  mkdirSync(resolve(outDir, 'mobile', 'steps'), { recursive: true });
  mkdirSync(resolve(outDir, 'web', 'steps'), { recursive: true });
  // MUST stay async: the baton runs in THIS process, so a sync adb call would freeze the event loop for
  // ~1-2s per shot — the phone's polls go unanswered and the child pipes stall, which killed the flutter
  // run outright ("did not complete", exit 79). Awaited (not fire-and-forget) so the PNG is still the
  // screen as the caller left it.
  const captureStep = async (entry, pngBase64) => {
    const slug =
      entry.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60) || 'step';
    const file = `${String(entry.n).padStart(3, '0')}-${slug}.png`;
    if (entry.side === 'web') {
      // Only Playwright can see the browser, so the web half ships its own shot.
      if (!pngBase64) return null;
      writeFileSync(resolve(outDir, 'web', 'steps', file), Buffer.from(pngBase64, 'base64'));
      return `web/steps/${file}`;
    }
    // `exec-out` is binary-safe (plain `shell screencap` corrupts the PNG via CRLF translation).
    const { stdout } = await execFileAsync('adb', ['-s', device, 'exec-out', 'screencap', '-p'], {
      maxBuffer: 64 * 1024 * 1024,
      encoding: 'buffer',
    });
    writeFileSync(resolve(outDir, 'mobile', 'steps', file), stdout);
    return `mobile/steps/${file}`;
  };

  const baton = createBaton({
    turn: recipe.initialTurn,
    onStep: process.env.E2E_TRACE !== '0' ? captureStep : null,
  });
  const port = await baton.listen(0);
  const webBatonUrl = `http://127.0.0.1:${port}`;
  const mobileBatonUrl = `http://${mobileHost}:${port}`;
  process.stdout.write(`\nFLOW ${recipe.flow}  ·  baton :${port}  ·  results ${outDir}\n\n`);
  const headed = process.env.HEADLESS === '1' ? [] : ['--headed'];
  // The deadline is the backstop for a HARD CRASH (partner never passes), not a slow build — the first
  // Flutter build can take minutes while the web side waits, so default generous; override for CI.
  //
  // Raised 8m → 30m after real runs: a LOOPER slice (a phone form fill) of six rows, each a COMPLETE
  // application fill on a real handset: measured at 13m15s–13m19s for slice 1, with every row passing.
  // At 8m the web half gave up mid-slice and the phone then "passed" to a partner that had already
  // quit — reported as "partner never passed — hard crash?", which reads as a crash rather than a
  // stopwatch. Raising it costs nothing: `waitForTurn` throws the MOMENT either side marks FAILED, so a
  // genuine red still stops both halves immediately.
  const deadlineMs = process.env.BATON_DEADLINE_MS ?? '1800000';

  const runners = [];

  // 2) WEB half (Playwright) — inherits env + BATON_URL; results/trace under the Playwright output dir.
  if (recipe.web) {
    // Isolate Playwright's artifact/trace dir per-run. The default `test-results/.playwright-artifacts-0`
    // is shared by workerIndex 0 across every Playwright process; a concurrent web suite (run directly via
    // `npx playwright`, not this engine) reuses that same dir and deletes our trace zip mid-write → a
    // spurious `ENOENT ...\.playwright-artifacts-0\*.zip` that fails the web half though its assertions passed.
    const args = [webCli, 'test', recipe.web, ...headed, '--reporter=list',
      '--output', resolve(outDir, 'pw-artifacts')];
    runners.push({
      side: 'web',
      file: recipe.web,
      ...run('web', process.execPath, args, {
        shell: false, // a real program path, which may hold spaces
        cwd: TOOL_DIR,
        env: { ...process.env, BATON_URL: webBatonUrl, BATON_DEADLINE_MS: deadlineMs, PW_TEST_HTML_REPORT_OPEN: 'never' },
      }, resolve(outDir, 'web', 'run.log')),
    });
  }

  // 3) MOBILE half (Flutter) — forward every E2E_* var + the baton url as --dart-define.
  if (recipe.mobile) {
    const mobileBase = process.env.E2E_MOBILE_BASE_URL ?? CFG.mobile.backendUrl.replace('{host}', mobileHost);
    // Real device over USB: reverse-tunnel the baton + backend ports so the phone's own `localhost`
    // resolves to this machine (the emulator gets that for free via 10.0.2.2).
    // Grant the runtime permissions the app asks for.
    //
    // Android shows a system permission dialog on first use — "Allow <app> to access this
    // device's location?" — and it renders ON TOP of the app, so a tap aimed at the form lands on the
    // dialog instead. The photo never attaches, submit stays blocked, and it reads as a broken capture
    // button. Same "fake it at the environment boundary" move as the image-picker and geolocator fakes:
    // the OS dialog is not the product under test.
    //
    // Granting ONCE here is not enough: `flutter test` INSTALLS the app as part of the run, and a fresh
    // install resets runtime grants. So this also runs on a short loop after the run starts (below),
    // which lands the grant as soon as the new install appears.
    grantRuntimePermissions(device);

    if (!isEmulator && mobileHost === 'localhost') {
      const apiPort = Number(new URL(mobileBase).port || '80');
      for (const p of [port, apiPort]) {
        try {
          execFileSync('adb', ['-s', device, 'reverse', `tcp:${p}`, `tcp:${p}`], { stdio: 'pipe' });
          process.stdout.write(`[engine] adb reverse tcp:${p} → host tcp:${p}\n`);
        } catch (e) {
          process.stdout.write(`[engine] adb reverse tcp:${p} FAILED — ${e.message}\n`);
        }
      }
    }
    // The TEST runs fine on a locked phone (it pumps the widget tree, it doesn't touch the screen) — but
    // `screencap` grabs the PHYSICAL display, so a locked device yields a trace full of lock-screen photos.
    // Wake + dismiss so the shots are the app. A secure lock can't be dismissed from adb: we warn instead.
    if (!isEmulator) {
      try {
        execFileSync('adb', ['-s', device, 'shell', 'input', 'keyevent', 'KEYCODE_WAKEUP'], { stdio: 'pipe' });
        execFileSync('adb', ['-s', device, 'shell', 'wm', 'dismiss-keyguard'], { stdio: 'pipe' });
        execFileSync('adb', ['-s', device, 'shell', 'svc', 'power', 'stayon', 'true'], { stdio: 'pipe' });
        const win = execFileSync('adb', ['-s', device, 'shell', 'dumpsys', 'window'], {
          stdio: 'pipe',
          maxBuffer: 16 * 1024 * 1024,
        }).toString();
        if (/isKeyguardShowing=true/.test(win)) {
          process.stdout.write(`[engine] WARNING: ${device} is still LOCKED — screenshots will show the lock screen, not the app.\n`);
        } else {
          process.stdout.write(`[engine] ${device} awake + unlocked (screen kept on)\n`);
        }
      } catch {
        // best-effort — never block a run on device housekeeping
      }
    }
    const defines = [
      `--dart-define=BATON_URL=${mobileBatonUrl}`,
      `--dart-define=BATON_DEADLINE_MS=${deadlineMs}`,
      `--dart-define=E2E_BASE_URL=${mobileBase}`,
      ...Object.entries(process.env)
        .filter(([k]) => k.startsWith('E2E_') && k !== 'E2E_BASE_URL')
        .map(([k, v]) => `--dart-define=${k}=${v}`),
    ];
    const args = ['test', recipe.mobile, '-d', device, ...defines];
    // `flutter test` installs the app as part of this run, and a fresh install wipes runtime grants —
    // so keep re-granting until the run ENDS, which lands them as soon as the new install appears.
    // Without this the user is asked for location permission ON THE HANDSET mid-test, and the dialog
    // covers the form.
    //
    // This deliberately runs for the WHOLE run, not a fixed opening window. `flutter test` builds and
    // installs before the app ever starts, and a cold build takes longer than a minute — so a 60s
    // window can expire before the install exists, the grants never land, and the app fails much later
    // with something that reads nothing like a permissions problem (a "turn on location services"
    // message from the app, three steps later). That made failures depend on whether the build happened to be warm.
    pruneFlutterBuildCache();
    const stopGranting = keepGranting(device, Number.MAX_SAFE_INTEGER);
    const mobileRunner = run('mobile', 'flutter', args, { cwd: MOBILE_DIR, env: process.env }, resolve(outDir, 'mobile', 'run.log'));
    mobileRunner.done.finally(() => stopGranting());
    runners.push({
      side: 'mobile',
      file: recipe.mobile,
      ...mobileRunner,
    });
  }

  // 4) Watch: when a child exits non-zero, mark the baton FAILED (frees a waiting partner) and give the
  //    other a short grace to abort itself; if it hangs, kill it.
  const exits = {};
  let firstExitAt = 0;
  runners.forEach((r) => {
    r.done.then((code) => {
      exits[r.side] = code;
      if (code !== 0 && baton.getState().status === 'running') {
        // A crash that never POSTed /fail — attribute to the exiting side.
        baton.getState().status = 'failed';
        baton.getState().failure = { side: r.side, file: r.file, step: 'process exit', error: `exit code ${code}` };
      }
      if (!firstExitAt) {
        firstExitAt = Date.now();
        // Only reap the partner when this side ended BADLY. A clean exit means the flow is still
        // legitimately in flight on the other side — mobile routinely hands the baton back and quits while
        // web finishes its asserts — and killing then FAILS a run that actually passed (the web half of
        // a real flow printed "1 passed" while the engine was reaping it). A hung partner is still bounded by
        // its own Playwright/flutter timeout + the baton deadline.
        const endedBadly = code !== 0 || baton.getState().status === 'failed';
        const other = endedBadly ? runners.find((x) => x !== r && exits[x.side] === undefined) : null;
        if (other) {
          setTimeout(() => {
            if (exits[other.side] === undefined) {
              process.stdout.write(`\n[engine] ${other.side} did not abort in time — killing.\n`);
              other.child.kill();
            }
          }, 20_000);
        }
      }
    });
  });

  await Promise.all(runners.map((r) => r.done));

  // 4b) `flutter test` UNINSTALLS the app when it finishes, so the device is left bare. Re-install the
  //     APK it just built so the app stays on the device to open/inspect after a run. Off via E2E_KEEP_APP=0.
  //
  //     THEN RE-GRANT — and read this before ever concluding that granting is broken. This is a CLEAN
  //     install (the app was uninstalled a moment ago), so it starts with NO runtime grants. That is why
  //     `adb shell dumpsys package … | grep granted` run AFTER a finished run always reports
  //     `granted=false`. That reading says nothing about the run: it measures this keep-alive install,
  //     not what the test saw. Believing it cost an afternoon hunting a "the grants never land" fault in
  //     `keepGranting` that does not exist. Measured by polling dumpsys every 5s THROUGH a
  //     run: `granted=false` before the engine starts, `granted=true` with app-op `foreground` four
  //     seconds in, true for the whole run, then the app vanishes at teardown. Re-granting here makes the
  //     device's resting state match the run's, so the post-run check stops lying — and a human opening
  //     the kept app is not asked for permissions either.
  if (recipe.mobile && process.env.E2E_KEEP_APP !== '0') {
    const apk = resolve(MOBILE_DIR, 'build/app/outputs/flutter-apk/app-debug.apk');
    if (existsSync(apk)) {
      try {
        execFileSync('adb', ['-s', device, 'install', '-r', apk], { stdio: 'pipe' });
        grantRuntimePermissions(device);
        process.stdout.write(`[engine] kept app installed + permissions granted on ${device} (${basename(apk)})\n`);
      } catch (e) {
        process.stdout.write(`[engine] could not keep app installed — ${e.message.split('\n')[0]}\n`);
      }
    }
  }

  // 5) Merge + attribute.
  const state = baton.getState();
  const failed = state.status === 'failed' || runners.some((r) => exits[r.side] !== 0);
  const rootCause = state.failure ?? (failed ? { side: runners.find((r) => exits[r.side] !== 0)?.side, step: 'process exit' } : null);

  // A case whose result never arrived did NOT pass — the process died mid-case (a phone drop, a crash) or
  // its partner aborted it. Leaving ok=null renders as neither pass nor fail = invisible. Close it as
  // failed so an incomplete case is never mistaken for a clean one.
  for (const c of baton.getCases()) {
    if (c.ok === null) {
      c.ok = false;
      c.error = c.error ?? 'incomplete — the run ended before this case reported a result';
    }
  }

  const report = {
    flow: recipe.flow,
    status: failed ? 'FAILED' : 'PASSED',
    rootCause,
    phases: runners.map((r) => ({
      side: r.side,
      file: r.file,
      exitCode: exits[r.side],
      status:
        exits[r.side] === 0 ? 'pass' : rootCause?.side === r.side ? 'FAIL' : 'aborted (partner failed)',
      log: resolve(outDir, r.side, 'run.log'),
    })),
    baton: baton.getLog(),
    handoff: state.handoff,
    steps: baton.getSteps(),
    cases: baton.getCases(),
    uiFindings: baton.getUiFindings(),
    device,
    startedAt: startedAt.toISOString(),
    durationMs: Date.now() - startedAt.getTime(),
    resultsDir: outDir,
  };

  // 5b) Human-readable trace: one PNG per action + a self-contained gallery. Open index.html and read the
  //     run as a story instead of spelunking the log. UI findings ride along, reported but NOT part of the
  //     verdict — same walkthrough, second clipboard.
  const steps = baton.getSteps();
  const uiFindings = baton.getUiFindings();
  if (uiFindings.length) {
    writeFileSync(resolve(outDir, 'ui-findings.json'), JSON.stringify(uiFindings, null, 2));
    process.stdout.write(`[engine] UI findings (not part of the verdict): ${uiFindings.length}\n`);
    for (const f of uiFindings) process.stdout.write(`         · ${f.message}  @ step #${f.step} "${f.stepName}"\n`);
  }
  if (steps.length) {
    writeFileSync(resolve(outDir, 'mobile', 'steps.json'), JSON.stringify(steps, null, 2));
    writeFileSync(
      resolve(outDir, 'index.html'),
      renderGallery({ recipe, report, steps, device, rootCause, uiFindings, cases: baton.getCases() })
    );
    process.stdout.write(`[engine] trace: ${steps.length} step shots → ${resolve(outDir, 'index.html')}\n`);
  }
  writeFileSync(resolve(outDir, 'report.json'), JSON.stringify(report, null, 2));

  // Record the run in the DURABLE ledger before anything else. `results/` is disposable - it gets
  // cleared for space, for a clean slate, or because it is a junction onto another drive - and when it
  // goes, the results-derived index goes with it. The ledger is the one copy that survives that, so it
  // is written here rather than derived later. Best-effort by design: it must never fail a run.
  appendRun(report, { baseUrl: process.env.E2E_BASE_URL });

  // Refresh the front door so this run shows up without anyone digging through timestamped folders.
  try {
    const idx = buildIndex();
    if (idx) process.stdout.write(`[engine] index: ${idx.count} run(s) → ${idx.out}\n`);
  } catch (e) {
    process.stdout.write(`[engine] could not rebuild the run index — ${e.message}\n`);
  }

  process.stdout.write(`\n\nFLOW ${recipe.flow}   ${failed ? '✗ FAILED' : '✓ PASSED'}${rootCause ? `   (${rootCause.side} side)` : ''}\n\n`);
  report.phases.forEach((p, i) => {
    const mark = p.status === 'pass' ? '✓ pass' : p.status.startsWith('FAIL') ? '✗ FAIL' : '⊘ aborted';
    process.stdout.write(`  ${i + 1}. ${p.side.padEnd(6)} ${basename(p.file).padEnd(40)} ${mark}\n`);
  });
  if (rootCause) process.stdout.write(`\n  first failure:  ${String(rootCause.side).toUpperCase()}  →  ${rootCause.file ?? ''} @ "${rootCause.step}"\n`);
  process.stdout.write(`\n  report: ${resolve(outDir, 'report.json')}\n\n`);

  await baton.close();
  process.exit(failed ? 1 : 0);
}

// Only run when invoked directly. `renderGallery` is imported by regen-gallery.mjs, and without this guard
// that import would kick off a whole co-run (it tried to load "--latest" as a recipe).
if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    process.stderr.write(`\n[engine] ${e instanceof UserError ? e.message : (e.stack ?? e)}\n`);
    process.exit(e instanceof UserError ? 2 : 1);
  });
}
