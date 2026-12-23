---
name: track-changes
description: After product code changes, predict which CueSpec flow nodes and tests are affected — build change cards, run a sealed impact-prediction agent, map the prediction to tests, run them, and score the prediction. Use when the user asks what a code change / new commits / a merge broke in the E2E suite, or to catch the tests up with the latest code.
---

# Track a product change

Background and results: `${CLAUDE_PLUGIN_ROOT}/docs/07-change-tracking.md`.

1. **Range.** Ask for (or find in the progress notes) the last verified product commit; the new end is usually
   the main branch after a fetch.
2. **Pack** (run from the user's repo, which holds `cuespec.config.mjs`):
   `node ${CLAUDE_PLUGIN_ROOT}/tools/tracking/pack.mjs --from <last verified> --to <new>`
3. **Predict, sealed.** Spawn the `impact-predictor` agent with ONLY the pack folder path. It writes
   `prediction.json` before anything runs. Tell the user the model first.
4. **Tests to run:** `node ${CLAUDE_PLUGIN_ROOT}/tools/tracking/related-specs.mjs --pack <pack> --min low`
   (whole files; cross-device recipes; nodes with no test listed for a human look). Add a small random sample of
   tests from areas the prediction did NOT flag.
5. **Run against the new code.** Make sure the stack really runs the new commit (`E2E_PRODUCT_DIR`, the
   ledger's mismatch flag). Triage with the `triage-red` skill.
6. **Update flows** for real impacts (author-flow skill: flagged for review). Draft new flows for the
   `uncovered` behaviour the agent listed, flagged too.
7. **Score** the prediction: caught / missed / false alarms, per model. Write it into the progress notes. The new
   commit becomes the next "last verified" once the user approves the flow updates.
