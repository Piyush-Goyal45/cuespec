import type { Reporter, TestCase, TestResult } from '@playwright/test/reporter';

/**
 * TRIAGE REPORTER — tells apart a red that FOUND something from a red that BROKE.
 *
 * WHY THIS EXISTS. Reds were being sorted by the test's NAME. Many of ours carry "correct-red" in the
 * title, because the title is built from the expected message, and a documented correct-red is
 * *supposed* to fail. So the eye reads the label, files it under "known", and moves on.
 *
 * That is exactly how four broken tests hid for a day. They were not asserting anything — they threw
 * inside a page-object helper on a field name it did not recognise, long before reaching their
 * assertion. In a pass/fail list a test that crashed and a test that correctly caught a missing
 * validator look identical: both are red, both are labelled correct-red.
 *
 * THE RULE. A test that is expected to fail must fail AT ITS OWN FINAL CHECK. Failing anywhere
 * earlier is not an expected failure — it is a broken test wearing the label.
 *
 * HOW IT IS DECIDED — by what killed the test, read off the error it died with:
 *   "Error: expect(locator).toBeVisible() failed"  -> reached its subject, the app disagreed -> VERDICT
 *   "TimeoutError: page.waitForURL: Timeout …"     -> never got there                       -> BROKEN
 *   "Error: unknown profile field: Website"        -> died in a helper                       -> BROKEN
 *   "Test timeout of 150000ms exceeded"            -> never finished judging                 -> BROKEN
 *
 * The marker is the literal `expect(` that Playwright puts at the head of every assertion failure.
 * Note this is deliberately NOT `matcherResult`: that property exists on the in-process error object
 * but is dropped when the error is serialised for a reporter, so testing for it here silently files
 * every assertion failure under BROKEN. Verified against real run output, not assumed.
 *
 * The second kind is ALWAYS worth a human look, whatever the title says. That is the whole point: the
 * classification comes from how the test died, never from what it is called.
 *
 * It only adds a summary — the usual reporters keep working alongside it.
 */

interface Row {
  readonly title: string;
  readonly file: string;
  readonly labelled: boolean;
  readonly why: string;
}

/**
 * Strip the ANSI colour codes Playwright bakes into error messages. Needed BEFORE matching: the raw
 * text is `…[2mexpect([22m…`, so a `\b` word boundary before `expect` never matches (the preceding
 * character is the `m` of the escape), and every assertion quietly files itself under BROKEN.
 */
function clean(s: string): string {
  return s.replace(/[[0-9;]*[A-Za-z]/g, '');
}

/** Did the test die ON an assertion? The FIRST error is the cause of death; later ones are fallout. */
function isAssertionFailure(result: TestResult): boolean {
  const first = clean(result.errors[0]?.message ?? result.error?.message ?? '');
  return /expect\(/.test(first);
}

/** First line of the first error — enough to recognise the failure without printing a stack. */
function firstErrorLine(result: TestResult): string {
  const raw = result.errors[0]?.message ?? result.error?.message ?? '(no message)';
  return clean(raw)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)[0]!
    .slice(0, 120);
}

export default class TriageReporter implements Reporter {
  private readonly verdicts: Row[] = [];
  private readonly broken: Row[] = [];

  onTestEnd(test: TestCase, result: TestResult): void {
    if (result.status === 'passed' || result.status === 'skipped') return;

    const labelled = /correct-red|C-\d+/i.test(test.title);
    const row: Row = {
      title: test.title,
      file: test.location.file.split(/[\\/]/).slice(-2).join('/'),
      labelled,
      why: firstErrorLine(result),
    };
    if (isAssertionFailure(result)) this.verdicts.push(row);
    else this.broken.push(row);
  }

  onEnd(): void {
    if (!this.verdicts.length && !this.broken.length) return;
    const out = process.stdout;
    out.write('\n──────── TRIAGE ────────\n');

    // The headline. A broken test proves nothing about the product either way, so this is the number
    // that decides whether a run's verdict can be believed at all.
    out.write(
      `\n  ${this.broken.length} BROKEN (never reached an assertion) · ` +
        `${this.verdicts.length} VERDICT (asserted, the app disagreed)\n`
    );

    if (this.broken.length) {
      out.write(`\n  BROKEN — these say nothing about the product; fix the test first:\n`);
      for (const r of this.broken) {
        // Flagged loudly: a broken test whose NAME claims it is a known red is the exact case that
        // hid before, because both the label and the red look expected.
        const mislabelled = r.labelled ? '  ⚠ labelled correct-red but never asserted' : '';
        out.write(`    • ${r.file} — ${r.title.slice(0, 90)}\n      ${r.why}${mislabelled}\n`);
      }
    }

    if (this.verdicts.length) {
      out.write(`\n  VERDICT — reached the assertion and the app did not comply:\n`);
      for (const r of this.verdicts) {
        out.write(`    • ${r.labelled ? '[known]' : '[NEW]  '} ${r.file} — ${r.title.slice(0, 80)}\n`);
      }
    }
    out.write('\n');
  }
}
