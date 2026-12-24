/**
 * Render STATUS.md from the ledger - "where does every flow stand right now".
 *
 * The ledger is history (every run ever). This is the answer to the question actually asked after a
 * break: what passes, what fails, what have we never run at all. That last column matters most - a flow
 * with NO ledger line is not passing and not failing, it is UNKNOWN, and the old results-derived index
 * could not tell you that because a flow it had never seen simply was not there.
 *
 * A flow is one web spec file (`tests.webSpecDir`) or one web + phone recipe (`*.orch.mjs`).
 *
 * Usage:  node tools/run-ledger/status.mjs    (writes STATUS.md next to the ledger and prints a summary)
 */
import { writeFileSync, readFileSync, readdirSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { basename, dirname, resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readLedger, latestByFlow, LEDGER_PATH } from './ledger.mjs';
import { loadConfig } from '../config.mjs';

const CFG = await loadConfig();
/** Cross-device recipes live under the spec dirs; the first folder below a spec dir is read as the platform. */
const SPECS = resolve(CFG.root, CFG.specDirs[0]);

/** Every web spec file on disk, under the id the ledger gives it. Web halves of web + phone tests belong to their recipe. */
function webFlows() {
  const base = resolve(CFG.root, CFG.tests.webSpecDir);
  if (!existsSync(base)) return [];
  return readdirSync(base, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /\.(spec|test)\.[cm]?[jt]sx?$/.test(e.name))
    .map((e) => resolve(e.parentPath ?? e.path, e.name))
    .filter((p) => !(/\.web\.spec\.\w+$/.test(p) && existsSync(p.replace(/\.web\.spec\.\w+$/, '.orch.mjs'))))
    .map((p) => {
      const folders = relative(base, p).split(sep);
      return {
        platform: 'web',
        section: folders.length > 1 ? folders[0] : 'web',
        flow: basename(p).replace(/\.(spec|test)\.\w+$/, ''),
        id: `web:${relative(resolve(CFG.root, CFG.e2eDir), p).split(sep).join('/')}`,
      };
    });
}

/**
 * Where a web spec file stands: the last known result of EVERY test in it, not just of its last run. Running one test
 * of a red file must not turn the file green. `runs` = the file's runs, oldest first.
 */
export function webVerdict(runs) {
  let known = new Map();
  let run = null;
  let older = false;
  for (const r of runs) {
    const cases = r.cases ?? [];
    const now = new Map(cases.filter((c) => typeof c.ok === 'boolean').map((c) => [c.name, c.ok]));
    if (!now.size) continue; // blocked or skipped: nothing was tested
    run = r;
    // A run with at least as many tests as we know of is the whole file: tests it no longer has are gone or renamed.
    const whole = cases.length >= known.size;
    const names = new Set(cases.map((c) => c.name));
    const kept = [...known].filter(([name]) => !now.has(name) && (!whole || names.has(name)));
    older = kept.length > 0;
    known = new Map([...kept, ...now]);
  }
  if (!run) return null;
  const failing = [...known].filter(([, ok]) => !ok).map(([name]) => name);
  return { run, total: known.size, failing, older, status: failing.length ? 'FAILED' : 'PASSED' };
}

/** Every web + phone flow that EXISTS, from the recipes on disk. */
function phoneFlows() {
  const out = [];
  const walk = (dir) => {
    if (!existsSync(dir)) return;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = resolve(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.orch.mjs')) {
        const rel = relative(SPECS, p).split(sep);
        const flow = e.name.replace('.orch.mjs', '');
        // canvas/<platform>/<section>/.../<flow>.orch.mjs - but a few sit directly under a folder with
        // no section beneath it, so fall back to the platform rather than labelling a section with a
        // filename.
        const platform = rel[0];
        const section = rel.length > 2 ? rel[1] : platform;
        // The ledger keys runs by the engine's flow id: the recipe's own `flow:` field when it declares one
        // (engine.mjs loadRecipe), else the file name. Read the recipe's field first - deriving the id from
        // the file name alone once listed a flow as "never run" while the ledger held its runs under the
        // recipe's own id.
        const declared = /^\s*flow:\s*['"]([^'"]+)['"]/m.exec(readFileSync(p, 'utf8'))?.[1];
        out.push({ platform, section, flow, id: declared ?? `${section}.${flow}` });
      }
    }
  };
  walk(SPECS);
  return out;
}

/** Every flow that EXISTS, from the tests on disk - the denominator the ledger is measured against. */
const knownFlows = () =>
  [...webFlows(), ...phoneFlows()].sort((a, b) => `${a.platform}/${a.section}/${a.id}`.localeCompare(`${b.platform}/${b.section}/${b.id}`));

const ago = (iso) => {
  if (!iso) return '';
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days}d ago`;
};

export function buildStatus() {
  const runs = readLedger();
  // Blocked and skipped runs tested nothing, so they never replace a flow's last real verdict.
  const tested = (r) => r.status !== 'BLOCKED' && r.status !== 'SKIPPED';
  const latest = latestByFlow(runs.filter(tested));
  const untested = new Map();
  for (const r of latestByFlow(runs.filter((x) => !tested(x)))) if (String(r.at) > String(untested.get(r.flow)?.at ?? '')) untested.set(r.flow, r);
  const byId = new Map();
  for (const r of latest) {
    // Prefer the most recent regardless of target, but remember which target it was.
    const prev = byId.get(r.flow);
    if (!prev || String(r.at) > String(prev.at)) byId.set(r.flow, r);
  }

  const flows = knownFlows();
  const byAge = [...runs].sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const rows = flows.map((f) => {
    const run = byId.get(f.id) ?? null;
    const web = run && f.id.startsWith('web:') ? webVerdict(byAge.filter((r) => r.flow === f.id && tested(r))) : null;
    return { ...f, run: web?.run ?? run, web, status: web?.status ?? run?.status };
  });

  const counts = { PASSED: 0, FAILED: 0, NEVER_RUN: 0 };
  for (const r of rows) {
    if (!r.run) counts.NEVER_RUN += 1;
    else if (r.status === 'PASSED') counts.PASSED += 1;
    else counts.FAILED += 1;
  }

  const lines = [];
  lines.push('# Flow status');
  lines.push('');
  lines.push(`_Generated ${new Date().toISOString()} from \`run-ledger/runs.jsonl\` (${runs.length} recorded runs)._`);
  lines.push('');
  lines.push('This is built from the LEDGER, not from `results/`, so clearing results does not erase it.');
  lines.push('A flow with no recorded run is **never run** - which is different from failing, and is the');
  lines.push('thing that used to go missing silently.');
  lines.push('');
  lines.push(`**${counts.PASSED} passing · ${counts.FAILED} failing · ${counts.NEVER_RUN} never run** (of ${flows.length} flows: web spec files and web + phone recipes)`);
  lines.push('');

  let section = null;
  for (const r of rows) {
    if (`${r.platform}/${r.section}` !== section) {
      section = `${r.platform}/${r.section}`;
      lines.push('');
      lines.push(`## ${r.platform} / ${r.section}`);
      lines.push('');
      lines.push('| flow | verdict | when | where | why |');
      lines.push('| --- | --- | --- | --- | --- |');
    }
    const later = untested.get(r.id);
    const since = later && String(later.at) > String(r.run?.at ?? '') ? `${String(later.status).toLowerCase()} ${ago(later.at)}, so not tested then` : '';
    if (!r.run) {
      lines.push(`| ${r.flow} | **never run** | | | ${since} |`);
      continue;
    }
    const tests = r.web ? ` (${r.web.total - r.web.failing.length} of ${r.web.total} tests pass)` : '';
    const verdict = (r.status === 'PASSED' ? 'pass' : `**${String(r.status).toLowerCase()}**`) + tests;
    const red = (r.web?.failing ?? []).map((name) => name.split(' · ')[0].slice(0, 80));
    const reds = red.length ? `red: ${red.slice(0, 5).join(', ')}${red.length > 5 ? ` and ${red.length - 5} more` : ''}` : '';
    const mixed = r.web?.older ? 'last run covered only part of it; the rest is from earlier runs' : '';
    const why = [since, reds, mixed, r.run.rootCause ? `${r.run.rootCause.side}: ${r.run.rootCause.error}`.slice(0, 160) : ''].filter(Boolean).join('; ');
    lines.push(`| ${r.flow} | ${verdict} | ${ago(r.run.at)} | ${r.run.target} | ${why.replace(/\|/g, '/')} |`);
  }
  lines.push('');

  const md = lines.join('\n');
  mkdirSync(dirname(LEDGER_PATH), { recursive: true }); // before the first recorded run the folder doesn't exist
  writeFileSync(resolve(dirname(LEDGER_PATH), 'STATUS.md'), md, 'utf8');
  return { counts, total: flows.length, runs: runs.length };
}

import { pathToFileURL } from 'node:url';
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const s = buildStatus();
  console.log(
    `STATUS.md written - ${s.counts.PASSED} passing, ${s.counts.FAILED} failing, ` +
      `${s.counts.NEVER_RUN} never run (of ${s.total}); ${s.runs} runs on record`
  );
}
