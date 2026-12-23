/**
 * Build `results/index.html` — every run ever, newest first.
 *
 * Runs land in timestamped folders per flow, so finding "the last app-fill" means digging through
 * directories. This is the front door: flow · when · verdict · cases · findings, each linking to its report.
 *
 * Pure function of the report.json files on disk — safe to re-run any time, and the engine calls it after
 * every run so the index is never stale.
 *
 * Usage:  node orchestration/index-runs.mjs
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadConfig } from '../config.mjs';

const CFG = await loadConfig();
const RESULTS = resolve(CFG.root, CFG.resultsDir);

const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function buildIndex() {
  if (!existsSync(RESULTS)) return null;
  const runs = [];
  for (const flow of readdirSync(RESULTS, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    for (const stampDir of readdirSync(resolve(RESULTS, flow.name), { withFileTypes: true }).filter((d) =>
      d.isDirectory()
    )) {
      const dir = resolve(RESULTS, flow.name, stampDir.name);
      const rp = resolve(dir, 'report.json');
      if (!existsSync(rp)) continue;
      try {
        const r = JSON.parse(readFileSync(rp, 'utf8'));
        const cases = r.cases ?? [];
        runs.push({
          flow: r.flow ?? flow.name,
          stamp: stampDir.name,
          status: r.status,
          device: r.device ?? '',
          steps: (r.steps ?? []).length,
          cases: cases.length,
          bad: cases.filter((c) => c.ok === false).length,
          findings: (r.uiFindings ?? []).length,
          durationMs: r.durationMs ?? null,
          href: relative(RESULTS, resolve(dir, 'index.html')).split('\\').join('/'),
        });
      } catch {
        // a half-written report shouldn't take the index down
      }
    }
  }
  runs.sort((a, b) => (a.stamp < b.stamp ? 1 : -1)); // newest first

  const rows = runs
    .map((r) => {
      const when = r.stamp.replace(/^(\d{4})-(\d{2})-(\d{2})T(\d{2})-(\d{2}).*/, '$3/$2 $4:$5');
      const dur = r.durationMs ? `${Math.round(r.durationMs / 1000)}s` : '—';
      return `<tr class="${r.status === 'PASSED' ? 'p' : 'f'}">
        <td><span class="dot"></span></td>
        <td><a href="${esc(r.href)}">${esc(r.flow)}</a></td>
        <td class="m">${esc(when)}</td>
        <td class="m">${esc(r.device)}</td>
        <td class="n">${r.cases || '—'}</td>
        <td class="n ${r.bad ? 'bad' : ''}">${r.bad || '—'}</td>
        <td class="n">${r.steps || '—'}</td>
        <td class="n ${r.findings ? 'warn' : ''}">${r.findings || '—'}</td>
        <td class="m">${dur}</td>
      </tr>`;
    })
    .join('');

  const html = `<!doctype html><meta charset="utf-8"><title>runs</title>
<style>
body{margin:0;font:13.5px/1.5 -apple-system,Segoe UI,system-ui,sans-serif;background:#0d1017;color:#dde3ea}
header{padding:16px 22px;background:linear-gradient(180deg,#161b25,#11151d);border-bottom:1px solid #232a36}
h1{margin:0;font-size:16px}
.sub{color:#8d97a6;font-size:11.5px;margin-top:3px}
table{width:100%;border-collapse:collapse}
th{text-align:left;font-size:10px;letter-spacing:.6px;text-transform:uppercase;color:#7f8a99;
  padding:9px 10px;border-bottom:1px solid #232a36;position:sticky;top:0;background:#0d1017}
td{padding:8px 10px;border-bottom:1px solid #1a202b}
tr:hover td{background:#141922}
a{color:#cfe0ff;text-decoration:none;font-weight:600}
a:hover{text-decoration:underline}
.dot{display:inline-block;width:8px;height:8px;border-radius:50%}
tr.p .dot{background:#4ec97a}
tr.f .dot{background:#e2555f}
.m{color:#8d97a6;font-size:11.5px}
.n{text-align:right;font-variant-numeric:tabular-nums;color:#a9b3c0}
.n.bad{color:#ff8087;font-weight:700}
.n.warn{color:#f0c674}
.empty{padding:40px;text-align:center;color:#5f6a7a}
</style>
<header><h1>Test runs</h1><div class="sub">${runs.length} run(s) · newest first · click a flow to open its report</div></header>
${
  runs.length
    ? `<table><thead><tr><th></th><th>flow</th><th>when</th><th>device</th>
       <th class="n">cases</th><th class="n">failed</th><th class="n">steps</th><th class="n">ui</th><th>took</th>
       </tr></thead><tbody>${rows}</tbody></table>`
    : '<div class="empty">no runs yet</div>'
}`;
  const out = resolve(RESULTS, 'index.html');
  writeFileSync(out, html);
  return { out, count: runs.length };
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const r = buildIndex();
  process.stdout.write(r ? `indexed ${r.count} run(s) → ${r.out}\n` : 'no results/ directory\n');
}
