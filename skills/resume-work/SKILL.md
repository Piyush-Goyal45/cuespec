---
name: resume-work
description: Save or resume a long E2E task across shutdowns and conversation resets using a PROGRESS.md handoff note. Use when the user is about to stop ("I'm shutting down", "remember where we are") or comes back ("continue", "where were we").
---

# Save / resume long work

## Saving (the user is stopping)

Update the task's `PROGRESS.md` (default `e2e/docs/PROGRESS.md`; template:
`../../templates/e2e/docs/PROGRESS.md`):
- **Done:** what ran, the result, and where the evidence is (log paths, ledger lines).
- **Next, in order:** what is still to run or write.
- **Waiting on the human:** open decisions, with options and a recommendation.
- **Restart the environment:** exact commands for services, servers, phone checks. For CueSpec's own tools write
  `node e2e/cuespec.cjs <tool>`, never CueSpec's own folder (it differs per computer), and never a password. The tests: `node e2e/cuespec.cjs run`.
- **Uncommitted work:** what is on disk but not committed, and whether the user wants it committed first.

If you have a memory of your own, add a one-line pointer to the progress file. Tell the user what will stop when the
machine shuts down (background runs) and that it is recorded.

## Resuming

1. Read `PROGRESS.md`, then `e2e/AGENTS.md`, then the files `node e2e/cuespec.cjs context <section>` prints for
   the feature in progress.
2. Check the environment: branch and working tree, servers up and running the expected commit, services,
   phone attached (`adb devices`), free disk.
   No `e2e/cuespec.cjs` in the project? It was set up by an older CueSpec: read the project-wide files instead, and offer
   the upgrade (`e2e-setup`, "A project set up by an older CueSpec").
3. Tell the user in two or three lines where things stand, what is waiting on them, and **the one step you suggest
   next**. Then **stop and wait for their OK.** "Continue" means "pick up where we were", not "start something new":
   drafting another flow, writing tests and running a suite are new steps that cost time and usage. The one exception
   is a step they had already approved and that was cut off: say that you are finishing it, and finish only that.
