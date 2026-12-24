/**
 * Render STATUS.md from the ledger - "where does every flow stand right now".
 *
 * The ledger is history (every run ever). This is the answer to the question actually asked after a
 * break: what passes, what fails, what have we never run at all. That last column matters most - a flow
 * with NO ledger line is not passing and not failing, it is UNKNOWN, and the old results-derived index
 * could not tell you that because a flow it had never seen simply was not there.
 *
 * Usage:  node tools/run-ledger/status.mjs    (writes STATUS.md next to the ledger and prints a summary)
 */
import { writeFileSync, readFileSync, readdirSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readLedger, latestByFlow, LEDGER_PATH } from './ledger.mjs';
import { loadConfig } from '../config.mjs';

const CFG = await loadConfig();
/** Cross-device recipes live under the spec dirs; the first folder below a spec dir is read as the platform. */
const SPECS = resolve(CFG.root, CFG.specDirs[0]);

/** Every flow that EXISTS, from the specs on disk - the denominator the ledger is measured against. */
function knownFlows() {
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
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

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
  const rows = flows.map((f) => ({ ...f, run: byId.get(f.id) ?? null }));

  const counts = { PASSED: 0, FAILED: 0, NEVER_RUN: 0 };
  for (const r of rows) {
    if (!r.run) counts.NEVER_RUN += 1;
    else if (r.run.status === 'PASSED') counts.PASSED += 1;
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
  lines.push(`**${counts.PASSED} passing · ${counts.FAILED} failing · ${counts.NEVER_RUN} never run** (of ${flows.length} flows with a runner)`);
  lines.push('');

  let section = null;
  for (const r of rows) {
    if (r.section !== section) {
      section = r.section;
      lines.push('');
      lines.push(`## ${r.platform} / ${section}`);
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
    const verdict = r.run.status === 'PASSED' ? 'pass' : `**${String(r.run.status).toLowerCase()}**`;
    const why = [since, r.run.rootCause ? `${r.run.rootCause.side}: ${r.run.rootCause.error}`.slice(0, 160) : ''].filter(Boolean).join('; ');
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
