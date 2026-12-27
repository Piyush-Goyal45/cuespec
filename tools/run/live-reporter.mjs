/**
 * Tells the runner about each test THE MOMENT it starts and ends, as one marked line on stdout. Children of a gate start on
 * that line, not when the whole file is done. Loaded by run.mjs; you never wire it yourself.
 */
export const MARK = '@@cuespec ';

/** What one finished attempt means for the run, or null while it may still change (another retry follows). */
export function verdict({ status, expected, retry, retries }) {
  const asExpected = status === expected;
  if (status === 'skipped') return asExpected ? 'skipped' : 'notrun'; // not run because something before it failed
  if (!asExpected && retry < retries) return null;
  if (!asExpected) return 'failed'; // also a `test.fail()` test that passes now: Playwright counts that as red too
  return status === 'passed' ? 'passed' : 'pinned'; // `test.fail()`: a known bug, failing as it should
}

/** Without the root, the project and the file. */
const pathOf = (test) => test.titlePath().slice(3).join(' › ');

export default class LiveReporter {
  /** Tests that didn't run because an earlier one failed. With retries they may still run, so tell only at the end. */
  notRun = new Map();

  onTestBegin(test) {
    process.stdout.write(`\n${MARK}${JSON.stringify({ path: pathOf(test), status: 'begin' })}\n`);
  }

  onTestEnd(test, result) {
    const v = verdict({ status: result.status, expected: test.expectedStatus, retry: result.retry, retries: test.retries });
    if (v === 'notrun') return void this.notRun.set(test.id, [test, result]);
    this.notRun.delete(test.id);
    if (v) this.tell(test, result, v);
  }

  onEnd() {
    for (const [test, result] of this.notRun.values()) this.tell(test, result, 'notrun');
  }

  tell(test, result, v) {
    const unpinned = v === 'failed' && result.status === 'passed';
    process.stdout.write(
      `\n${MARK}${JSON.stringify({
        title: test.title,
        path: pathOf(test),
        // a pinned known bug is not a red, but it proves no state either
        status: v === 'pinned' ? 'failed' : v === 'notrun' ? 'blocked' : v,
        pinned: v === 'pinned',
        ms: result.duration,
        error: unpinned ? 'Marked as a known bug with test.fail(), but it passes now: remove the mark.' : (result.errors[0]?.message ?? null),
      })}\n`,
    );
  }

  onError(error) {
    process.stdout.write(`\n${error.message ?? error.value ?? 'error'}\n${error.stack ?? ''}\n`);
  }

  printsToStdio() {
    return true;
  }
}
