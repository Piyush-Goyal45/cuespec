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
 * It also tells an open canvas what is running right now (tools/run/live-file.mjs), so the map lights up during a plain run
 * and in Playwright's own window (--ui) too.
 *
 * Skipped when BATON_URL is set (that is the web half of a cross-device run — the engine records the whole flow)
 * and when E2E_LEDGER=off. Never fails the run: appendRun() swallows its own errors.
 */
import path from 'node:path';
import { abs, loadConfig } from '../config.mjs';
import { tellLive } from '../run/live-file.mjs';
import { verdict } from '../run/live-reporter.mjs';
import { appendRun, wrongAppWarning } from '../run-ledger/ledger.mjs';

const cfg = await loadConfig();
const idRe = new RegExp(cfg.tests.webId.replace(/^\^|\$$/g, ''));
const idOf = (test) => idRe.exec(test.title)?.[0] ?? test.title;

export default class LedgerReporter {
  constructor() {
    this.startedAt = new Date().toISOString();
    this.byFile = new Map();
    this.phone = Boolean(process.env.BATON_URL);
    this.off = this.phone || process.env.E2E_LEDGER === 'off';
  }

  onBegin(_config, suite) {
    if (!this.phone) this.live = tellLive(abs(cfg, cfg.flowData), { by: 'playwright', tests: suite.allTests().map(idOf) });
  }

  onTestBegin(test) {
    this.live?.start(idOf(test));
  }

  onTestEnd(test, result) {
    const v = verdict({ status: result.status, expected: test.expectedStatus, retry: result.retry, retries: test.retries });
    if (v === 'notrun') this.live?.blocked(idOf(test), null);
    else if (v) this.live?.end(idOf(test), { status: v === 'pinned' ? 'failed' : v, known: v === 'pinned', ms: result.duration, error: result.errors?.[0]?.message ?? null });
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
    this.live?.done();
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
