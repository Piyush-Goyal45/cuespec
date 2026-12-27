---
name: track-changes
description: After product code changes, predict which CueSpec flow nodes and tests are affected — build change cards, run a sealed impact-prediction agent, map the prediction to tests, run them, and score the prediction. Use when the user asks what a code change / new commits / a merge broke in the E2E suite, or to catch the tests up with the latest code.
---

# Track a product change

**No `e2e/cuespec.cjs` in the project?** It was set up by an older CueSpec. Say so and offer the upgrade (`e2e-setup`, "A
project set up by an older CueSpec") before you go on; the commands below need that file.

Background and results: `../../docs/07-change-tracking.md`.

**A question gets an answer first.** "What did this change break?" asks for a report, not for edits. Steps 1 to 6 change no
flow, test, title, label or note (only the pack, the prediction and the run results are written). Steps 7 and 8 start
after the user's yes.

1. **Range.** Ask for (or find in the progress notes) the last verified product commit; the new end is usually
   the main branch after a fetch.
2. **Pack:** `node e2e/cuespec.cjs pack --from <last verified> --to <new>`. Read what it prints: a line that starts with
   CAREFUL, or folders it did not look at that hold app code, means the settings are wrong. Fix them and pack again.
3. **Predict, sealed.** Give a **fresh** agent (a sub-agent, or a new conversation the user opens) the text of
   `node e2e/cuespec.cjs skill impact-predictor` and ONLY the path of the pack folder. It writes
   `prediction.json` before anything runs. **Before you start it, tell the user in one line which model it will use.** Use the
   model this conversation runs on. A stronger one may find more but costs more: use it only after the user says yes.
4. **Tests to run:** `node e2e/cuespec.cjs related-specs --pack <pack> --min low`
   (whole files; cross-device recipes; nodes with no test listed for a human look). Add a small random sample of
   tests from areas the prediction did NOT flag.
5. **Run against the new code, with the runner:** `node e2e/cuespec.cjs run <files>`. The question already asks for this run, so show the
   plan in a line or two and start it with `--yes`. Make sure the stack really runs the new commit (`E2E_PRODUCT_DIR`, the
   ledger's `mismatch`: true = the wrong copy ran, null = it can't be told, so check it yourself). Triage with the `triage-red` skill.
6. **Answer, then stop.** Per commit: what broke, what now works, what no test covers. Sort every new failure into one of three:
   *breaks a rule you decided* (name the rule), *looks intended* (the flow is out of date), or *I can't tell*. Then ask
   the user about each, with your recommendation, and list what you would update. **Until they answer, a new failure stays new:** don't add
   "correct-red" to its title and don't write it down as a known limit.
7. **Update, after their yes.** A bug: write the limit in the feature's file and label the test (`triage-red`, step 3). Intended:
   change the flow (author-flow skill: flagged for review), then its tests once the card is approved. Offer flows for
   the `uncovered` behaviour.
8. **Score** the prediction: caught / missed / false alarms, per model. Write it into the progress notes. The new
   commit becomes the next "last verified" once the user approves the flow updates.
