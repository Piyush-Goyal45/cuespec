/**
 * LEDGER REPORTER — web Playwright runs go into the durable run ledger (cuespec.config.mjs -> ledger), one line
 * per spec file, stamped with the app code they ran against (see `productInfo()` in ledger.mjs).
 *
 * Wire it in playwright.config.ts: `reporter: [['list'], ['<path to cuespec>/tools/reporters/ledger.mjs']]`.
 *
 * Without it only cross-device runs (the orchestration engine) are recorded, and a web run's only record is
 * `test-results/`, which gets wiped. The tracking tools pick tests to run after a product change,
 * so "which code did this pass on?" has to be answerable for web runs too.
 *
 * Skipped when BATON_URL is set (that is the web half of a cross-device run — the engine records the whole flow)
 * and when E2E_LEDGER=off. Never fails the run: appendRun() swallows its own errors.
 */
import path from 'node:path';
import { appendRun, wrongAppWarning } from '../run-ledger/ledger.mjs';

export default class LedgerReporter {
  constructor() {
    this.startedAt = new Date().toISOString();
    this.byFile = new Map();
    this.off = Boolean(process.env.BATON_URL) || process.env.E2E_LEDGER === 'off';
  }

  onTestEnd(test, result) {
    if (this.off) return;
    const file = path.relative(process.cwd(), test.location.file).replace(/\\/g, '/');
    if (!this.byFile.has(file)) this.byFile.set(file, []);
    const ok =
      result.status === 'passed' ||
      (result.status === 'skipped' ? null : test.expectedStatus === result.status);
    this.byFile.get(file).push({
      name: test.title,
      side: 'web',
      ok,
      status: result.status,
      durationMs: result.duration,
      ...(result.error?.message ? { error: result.error.message } : {}),
    });
  }

  onEnd() {
    if (this.off) return;
    let warning = null;
    for (const [file, cases] of this.byFile) {
      const ran = cases.filter((c) => c.ok !== null);
      const status = !ran.length ? 'SKIPPED' : ran.every((c) => c.ok) ? 'PASSED' : 'FAILED';
      const line = appendRun(
        {
          startedAt: this.startedAt,
          flow: `web:${file}`,
          status,
          durationMs: cases.reduce((sum, c) => sum + (c.durationMs ?? 0), 0),
          cases: cases.map(({ name, side, ok, error }) => ({
            name,
            side,
            ok: ok === null ? 'skipped' : ok,
            ...(error ? { error } : {}),
          })),
        },
        { baseUrl: process.env.E2E_BASE_URL }
      );
      warning ??= wrongAppWarning(line);
    }
    if (warning) process.stdout.write(`\n${warning}\n`);
  }

  printsToStdio() {
    return false;
  }
}
