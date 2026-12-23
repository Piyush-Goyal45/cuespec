/**
 * Re-render a past run's `index.html` from the data it already saved — no re-run needed.
 *
 * Every run persists `report.json` (flow, status, rootCause, steps, uiFindings), so the gallery is a pure
 * function of that file. When the gallery's LAYOUT improves, old runs shouldn't have to be re-executed
 * (an app-fill run costs ~13 minutes and 6 fresh test users) just to be readable.
 *
 * Note this restyles only — it cannot fix DATA that was recorded wrong (e.g. a ui-finding whose step
 * attribution predates the fix). For that, re-run the flow.
 *
 * Usage:
 *   node orchestration/regen-gallery.mjs <run-dir>     # a results/<flow>/<stamp> directory
 *   node orchestration/regen-gallery.mjs --latest <flow>
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderGallery } from './engine.mjs';

import { loadConfig } from '../config.mjs';

const CFG = await loadConfig();
const RESULTS = resolve(CFG.root, CFG.resultsDir);

function latestRunOf(flow) {
  const dir = resolve(RESULTS, flow);
  const runs = readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  if (!runs.length) throw new Error(`no runs under ${dir}`);
  return resolve(dir, runs[runs.length - 1]);
}

const args = process.argv.slice(2);
const runDir = args[0] === '--latest' ? latestRunOf(args[1]) : resolve(process.cwd(), args[0] ?? '');
const reportPath = resolve(runDir, 'report.json');
if (!existsSync(reportPath)) throw new Error(`no report.json in ${runDir}`);

const report = JSON.parse(readFileSync(reportPath, 'utf8'));
const html = renderGallery({
  recipe: { flow: report.flow },
  report,
  steps: report.steps ?? [],
  device: report.device ?? process.env.E2E_DEVICE ?? 'device',
  rootCause: report.rootCause,
  uiFindings: report.uiFindings ?? [],
  cases: report.cases ?? [],
});
writeFileSync(resolve(runDir, 'index.html'), html);
process.stdout.write(
  `regenerated ${resolve(runDir, 'index.html')}\n  ${(report.steps ?? []).length} steps · ` +
    `${(report.uiFindings ?? []).length} ui findings · ${report.status}\n`
);
