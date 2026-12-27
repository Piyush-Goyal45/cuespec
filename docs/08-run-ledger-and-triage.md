# 8. Run ledger and triage

## The ledger: facts that survive

`results/` (screenshots, video, traces, logs) is disposable. It gets cleared for disk space or a clean slate.
If the record of *what ran and how it went* lives only there, it disappears with it. In the original project a
whole section's passes survived only in a chat transcript, and once that was summarised the only honest answer
to "what did we run?" was "run it again".

[`tools/run-ledger/ledger.mjs`](../tools/run-ledger/ledger.mjs) appends **one small JSON line per run** to
`runs.jsonl`:

| Kept | Not kept |
| --- | --- |
| verdict, per-case results, why it failed, steps reached, when, the e2e commit (which tests ran), **the app commit it ran against** (`product`), target (local / deployed) | screenshots, video, traces, full logs |

Kilobytes per run. Commit it. JSONL means a half-written line can't corrupt earlier ones, and it merges cleanly.

- Cross-device runs: the engine appends automatically.
- Web runs: [`tools/reporters/ledger.mjs`](../tools/reporters/ledger.mjs) adds one line per spec file. The
  [Playwright settings template](../templates/e2e/playwright.config.ts) switches it on. `E2E_LEDGER=off` skips a run.
- Parallel runs ([05](05-writing-web-tests.md#running-tests-in-parallel)): the runner writes the lines itself. A spec
  file that never ran because a gate above it failed is recorded as **BLOCKED**, with the gate's id. Blocked is not
  red: it says nothing about that feature, only that it wasn't tested, so it never replaces the last real verdict in
  `STATUS.md`.
  They also keep how long each passed test took, the number of workers, and a short code for the machine (not its
  name). That is how the runner can say "slower than usual" ([09](09-ci-cd-and-resources.md#one-timing-proves-little)).
- `node e2e/cuespec.cjs status` writes `STATUS.md`: where every flow stands, **including the ones never
  run**. A flow with no record is unknown, which is not the same as passing. A flow here is one web spec file or one
  web + phone recipe. A web file counts as passing only when the last known result of every test in it is a pass, so
  running one green test again doesn't hide a red one.
- `node e2e/cuespec.cjs backfill` imports runs still in `results/`. Run it before clearing them.

### Which app did it pass on?

A pass means something only next to the code it passed on. Every line records `product.app` (commit, branch,
whether app files had uncommitted edits) and, for phone runs, `product.mobile`.

| Setting | Meaning |
| --- | --- |
| `E2E_PRODUCT_DIR` | the checkout the running backend + web app were started from (default: this repo) |
| `E2E_MOBILE_DIR` | the checkout the phone app is built from |
| `E2E_PRODUCT_SHA` | the build commit of a deployed target; otherwise a deployed run records "unknown" instead of guessing |

`E2E_PRODUCT_DIR` is only a claim, so the ledger also reads which checkouts the running dev servers were
**actually** launched from and sets `mismatch: true` when they differ. A stale server holding the ports is
otherwise invisible.

## Triage: sort reds by how they died

Sorting reds by their **names** fails. Many tests that are expected to fail (documented correct reds) carry that
in their titles, so the eye files every red with that label under "known" and moves on. That is exactly how four
**broken** tests hid for a day: they crashed inside a helper before ever reaching an assertion, and looked just
like the expected reds.

[`tools/reporters/triage.ts`](../tools/reporters/triage.ts) classifies each failure by its error:

| Died with | Class | Meaning |
| --- | --- | --- |
| `expect(...)` assertion failure | **VERDICT** | It reached its check and the app disagreed: a real signal about the product |
| timeout, helper error, test timeout | **BROKEN** | It never reached its check: it says nothing about the product; fix the test first |

A test labelled "correct-red" that died BROKEN is flagged loudly.

**Passes alone, fails in a parallel run?** Two tests share something: an account, a setting, a list read as a whole.
Give the test its own data, or tag it `@serial`. Running with fewer workers only hides it.

**Rule:** a test that is expected to fail must fail **at its own final check**. Failing anywhere earlier is not
an expected failure; it is a broken test wearing the label.

## Filing what the suite finds

- One bug per real defect, with **expected vs actual** in user terms and a screenshot that visibly shows the cited
  value (scroll to it first).
- The test that catches it stays red, and its title or annotation carries the ticket id with the ticket's exact
  title and state.
- When the bug is fixed, the test goes green on the next run. Update the constraint and the label **in the same
  pass**.
