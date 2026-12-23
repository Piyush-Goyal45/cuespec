---
name: resume-work
description: Save or resume a long E2E task across shutdowns and conversation resets using a PROGRESS.md handoff note. Use when the user is about to stop ("I'm shutting down", "remember where we are") or comes back ("continue", "where were we").
---

# Save / resume long work

## Saving (the user is stopping)

Update the task's `PROGRESS.md` (default `e2e/docs/PROGRESS.md`; template:
`${CLAUDE_PLUGIN_ROOT}/templates/e2e/docs/PROGRESS.md`):
- **Done:** what ran, the result, and where the evidence is (log paths, ledger lines).
- **Next, in order:** what is still to run or write.
- **Waiting on the human:** open decisions, with options and a recommendation.
- **Restart the environment:** exact commands for services, servers, phone checks.
- **Uncommitted work:** what is on disk but not committed, and whether the user wants it committed first.

If the agent has memory, add a one-line pointer to the progress file. Tell the user what will stop when the
machine shuts down (background runs) and that it is recorded.

## Resuming

1. Read `PROGRESS.md`, then the governing docs (`e2e/CLAUDE.md` + the routing table), then recent `DECISIONS.md`.
2. Check the environment: branch and working tree, servers up and running the expected commit, services,
   phone attached (`adb devices`), free disk.
3. Tell the user in two or three lines where things stand and what you will do next. Wait for the go-ahead if
   their instructions require it.
