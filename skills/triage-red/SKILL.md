---
name: triage-red
description: Triage failing end-to-end tests the CueSpec way — sort reds by how they died (broken vs verdict), separate test mistakes from real product bugs, and prepare bug reports with evidence. Use when E2E tests fail, a run comes back red, or the user asks why a test failed.
---

# Triage a red

**No `e2e/cuespec.cjs` in the project?** It was set up by an older CueSpec. Say so and offer the upgrade (`e2e-setup`, "A
project set up by an older CueSpec") before you go on; the commands below need that file.

Read `e2e/docs/TEST_CODE.md` first (how tests are built and run).

0. **Blocked is not red.** In a parallel run, `⊘` (blocked, or not run) means a gate above the test, or an earlier step of its
   own file, failed, so it never ran. Triage **that** one; say nothing about the tests below it except how many are waiting. If the gate is red for a known,
   filed bug, offer to run the rest with `--past <gate id>`.
1. **How did it die?** Read the first error.
   - `expect(…)` assertion failure → **VERDICT**: it reached its check and the app disagreed.
   - Anything else (timeout waiting for a locator or URL, a helper throwing, the test timeout) → **BROKEN**: it
     says nothing about the product. A test labelled "known red" that died BROKEN is a broken test wearing the
     label.
2. **BROKEN → fix the test.** Read the component source for the element it couldn't find. If the product's UI
   changed, list every label the test drives against the current screens and fix all mismatches in one pass.
   At most 2–3 attempts, then ask the user.
3. **VERDICT → whose fault?** Re-read the flow node and its **source of truth** (decision or document).
   - The test asserted something never promised → correct the test and tell the user.
   - The product breaks the intended rule → a **finding**. Keep the test red. Trace the cause in code (file
     and line). Capture expected vs actual in user terms and a screenshot that visibly shows the cited value.
   - **New stays new until a person says so.** Only after the user confirms it is a bug (or it has a ticket) does the test's
     title get "(correct-red: P-<section>-<n>)" and the feature's file its entry. Label it earlier and the next run lists it as
     `[known]`, so nobody looks at it again. If the product may have changed on purpose, ask that first.
   - **Passes alone, fails in a parallel run?** Two tests share something: an account, a setting, a list read as a
     whole. Give the test its own data, or tag it `@serial` if it really changes something global. If many unrelated
     tests time out together, the machine or the server is overloaded: read the runner's "Slower than usual" lines, run once
     more, and if it stays, measure again with `node e2e/cuespec.cjs size-workers`.
4. **Check the environment before blaming the product:** free disk space; whether the servers run the code the
   run claims (the ledger's `product.app.mismatch`); for phones, permission dialogs, the keyboard, in-app
   consent or terms gates, and a fake installed too early.
5. **Constraints:** known limits are in the files `node e2e/cuespec.cjs context <section>` prints. Before citing an entry as
   the cause, re-verify it against the code. A new one goes into the feature's file.
6. **Report** to the user: BROKEN count and fixes; VERDICTs as new findings vs known reds. Draft bug reports
   with no testing-method details (just observed behaviour and evidence). Never file or assign a ticket without
   the user's go-ahead.
