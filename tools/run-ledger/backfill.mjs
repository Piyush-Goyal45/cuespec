/**
 * One-time (and re-runnable) import of runs that happened BEFORE the ledger existed, or on a machine
 * where it was not yet wired in. Reads every `results/<flow>/<stamp>/report.json` still on disk and
 * appends any the ledger has not already recorded.
 *
 * Idempotent: a run is identified by flow + startedAt, so running this twice does not duplicate lines.
 * Safe to run before clearing `results/` - that is exactly the moment it is worth running.
 *
 * Usage:  node run-ledger/backfill.mjs
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { appendRun, readLedger } from './ledger.mjs';

import { loadConfig } from '../config.mjs';

const CFG = await loadConfig();
const RESULTS = resolve(CFG.root, CFG.resultsDir);

export function backfill() {
  if (!existsSync(RESULTS)) return { added: 0, seen: 0, skipped: 0 };
  const known = new Set(readLedger().map((r) => `${r.flow}::${r.at}`));
  let added = 0;
  let seen = 0;
  let skipped = 0;

  for (const flow of readdirSync(RESULTS, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    for (const stamp of readdirSync(resolve(RESULTS, flow.name), { withFileTypes: true }).filter((d) =>
      d.isDirectory()
    )) {
      const rp = resolve(RESULTS, flow.name, stamp.name, 'report.json');
      if (!existsSync(rp)) continue;
      seen += 1;
      let report;
      try {
        report = JSON.parse(readFileSync(rp, 'utf8'));
      } catch {
        skipped += 1; // unreadable report - note it rather than guess at a verdict
        continue;
      }
      const key = `${report.flow ?? flow.name}::${report.startedAt ?? ''}`;
      if (known.has(key)) continue;
      // The original run's target is not in report.json; mark it so nobody reads it as a claim.
      appendRun(report, { baseUrl: null, note: 'backfilled from results/ - target not recorded at run time' });
      known.add(key);
      added += 1;
    }
  }
  return { added, seen, skipped };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = backfill();
  console.log(`backfill: ${r.added} added, ${r.seen} reports seen, ${r.skipped} unreadable`);
}
