---
name: start
description: One-command start for CueSpec. Sets up flow-first, never-seed end-to-end QA (every test checked through the real UI) in the current project from nothing, showing every step and waiting for the user's OK; the user never has to know which skill or agent does what. Use when the user says "start cuespec", "set up cuespec", "get started with cuespec", "set up e2e like cuespec".
---

# Start CueSpec in this project

**Where things are.** You work in the user's project. Paths that start with `../` are relative to this file: `../../` is the
CueSpec folder. From stage 3 on, `node e2e/cuespec.cjs skill <name>` prints the same instructions from inside the project.

The user typed one thing and expects you to do the rest. They should not need to know the other skills or agents
exist: **you** pick them. What they see is a plan in plain words, each step before you take it, and a question
when only they can answer.

## How to work (applies to every stage)

- **Plan first.** Before stage 1, show the whole plan below in plain words (one line per stage) and ask one
  question: "Shall I start?" Then, before each stage that writes files, installs something or starts a program,
  show exactly what it will do (files and commands) and wait for OK. If the user says "approve all" / "go ahead
  with everything", stop asking per stage, but still stop on anything unexpected.
- **Explain, then ask, one at a time.** A choice the user may not know (how tests get to their starting point, which way
  the map runs, fast mode) gets a message of its own: what it is, what each answer means for them, your suggestion, and
  the question. Wait for the answer before the next one. Plain facts that need no explaining (the product's name, where the
  documents are, who decides) may come together, at most three per message. Skip every question that doesn't apply here or
  that the project already answers. The rest can wait, or go on the canvas as notes.
- **Plain words.** Say "the instruction file for tests", not "e2e/AGENTS.md contract", unless they ask.
- **Never** commit, push, delete or overwrite. Merge into existing files and show the merge. Install nothing
  system-wide (Node, Flutter, Android tools): if one is missing, say what and how, and wait.
- **Stop and ask** on any surprise: an error, a file that already exists, a choice between two approaches.
- **Leave a trail.** After each stage, update `e2e/docs/PROGRESS.md` (done / next / waiting on the user), so a
  new conversation can pick up with "continue" (the `resume-work` skill).

## The plan (show this to the user)

1. **Check the tools** this needs on this machine.
2. **Learn the product**: what it is, who uses it, where the requirement documents are, who decides questions,
   and **how tests should reach their starting point** (through your app's API, recommended, or the screens).
3. **Write the instruction files** that tell any AI agent how testing works here.
4. **Open the canvas**, the visual map where flows are drawn and reviewed.
5. **Agree the feature list**, in the order things depend on each other.
6. **Draft the first flow** for you to review on the canvas.
7. **Write and check the first tests** from the flow you approved, then run them.

## Stage 1: check the tools

Run read-only checks and report in one short table: `node --version` (needs 20.19+ or 22.12+), `git --version`,
`npm ls @playwright/test` in the project's test folder if one exists (not `npx playwright`, which can download or
reuse a different version). If the product has a phone app:
`flutter --version` and `adb devices`. Also look for an existing E2E setup (`playwright.config.*`, an `e2e/`
folder, `integration_test/`) and say what you found; existing tests are kept, never replaced.

Missing pieces: say what is missing and the official install page. Phone tools are optional ("web only works
without them").

## Stage 2: learn the product

Follow step 1 of `../e2e-setup/SKILL.md`: ask in plain words what the product is, who
uses it, which apps exist, **where the business documents are** (SOW, requirements, user stories, designs) and
who decides open questions, and the **setup-mode question** (API-setup recommended; full-UI when the test machine
can't reach the app's API or the team wants the strictest proof). Read
`../../docs/02-source-of-truth.md` before you start: the human's
decisions come first, then the documents, then the code; an assumption becomes a question, never a rule.

## Stage 3: write the instruction files

Follow steps 2 and 3 of `../e2e-setup/SKILL.md` (templates, routing table, flow data
folder). Two of its choices come here, each explained and asked on its own: **which way the map runs** (step 3), and on
Windows **fast mode** (step 2). Show the list of files first. The personal `personal-AGENTS.md` is only offered, never installed without
an explicit yes.

## Stage 4: open the canvas

The canvas is part of CueSpec. Show, then run:

```bash
node e2e/cuespec.cjs setup         # once: installs the canvas's packages in the CueSpec folder and builds it
node e2e/cuespec.cjs canvas        # in the background → http://localhost:7790
```

Tell the user the address and what they will see (an empty map until stage 6). If port 7790 is busy, ask before
picking another (`--port`).

## Stage 5: agree the feature list

Step 4 of `../e2e-setup/SKILL.md`: propose the features as sections in dependency order
(accounts first, then what needs them). Wait for the user's approval of the list; they may rename, merge or drop.

## Stage 6: draft the first flow

Ask which section to start with (suggest the first in the list). Then follow
`../author-flow/SKILL.md` for that one section only. Tell the user to open the canvas,
read the steps and say "approved" or what to change. **No test code before the flow is approved.**

## Stage 7: first tests

After approval, follow `../write-test/SKILL.md`. When the tests are written, have them
reviewed by a fresh agent with `../../agents/test-reviewer.md` (say: "an independent reviewer is checking the tests") and fix what it finds. Run them with `node e2e/cuespec.cjs run`, not with plain Playwright. Ask
before running, unless the user already told you to run them; it needs the app up: confirm the app's address and test accounts with the user, and offer to
save them in `e2e/.env` (git-ignored, see `e2e-setup` step 2) so nobody types them again. If a
test goes red, follow `../triage-red/SKILL.md` and explain in plain words whether the
test or the product is wrong.

After this first run, **green or red** (real bugs keep some tests red), offer to find out how many tests this machine can run
at the same time. The runner says at the end how long it takes here; tell the user, and that heavy programs should be closed.
On a yes, from the project root: `node e2e/cuespec.cjs size-workers`. Report the answer in one line (workers, how much faster,
memory used). On a no: the same with `--never`, and the runner stops offering it. Both count for this machine only.

## Finish

Tell the user, in three short lines:
- what now exists (files, canvas address, first tests and their result), and how to run the tests themselves:
  `node e2e/cuespec.cjs run`;
- the loop from here: "say *next section* and I'll draft its flow; after you approve it, I write the tests";
- two things they can say any time: "**what did this change break?**" after the product changes (the
  `track-changes` skill) and "**continue**" in a new conversation (the `resume-work` skill).
