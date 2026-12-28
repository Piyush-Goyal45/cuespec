---
name: e2e-setup
description: Set up CueSpec flow-first end-to-end QA in a project — instruction files, constraint and decision docs, the flow data folder and the tool config. Use when a user wants to start E2E testing with the CueSpec method, or asks to "set up cuespec" / "set up e2e like cuespec".
---

# Set up CueSpec in this project

Paths that start with `../` are relative to this file: `../../` is the CueSpec folder.

Work step by step and **show the user each step before doing it**. This sets up files only; it writes no tests.
**Explain a choice, then ask it, one at a time**; leave out what doesn't apply to this project or this computer.

## 1. Learn the product and where its truth lives (ask, don't assume)

Ask the user, in plain words:
- What the product is, who uses it, and which apps exist (web, phone, server).
- Where the **business documents** are: SOW, requirement specs, user stories, design files, any matrix (e.g.
  who gets which notification). Ask them to put text copies in the repo if the agent can't open them.
- Who decides open questions (product owner, client, QA lead).

Then ask **how tests should set up their starting point** (the setup mode, `templates/e2e/docs/TEST_CODE.md` §4), in
plain words, recommending the first:

> "Every test checks its own feature through the screens. To get to its starting point (say, an order waiting in
> the kitchen), it can either **use your app's own API** (recommended: expected to be much faster and cheaper to run, still no
> database tricks), or **click through the screens every time** (slowest, the strictest proof). Which do you
> want? You can switch later, and run the slow way nightly."

API-setup needs the test machine to reach the app's API with ordinary test accounts. If it can't, full-UI is the
answer. Record the choice as `setupMode` in `cuespec.config.mjs` and in `e2e/docs/DECISIONS.md`.

Then read the repo layout (top folders, routers, the web and app entry points) to fill in paths. Read
`../../docs/02-source-of-truth.md` first: the human's decisions beat documents, documents beat
code, and assumptions become questions.

## 2. Copy the templates (adapt every `<…>`)

From `../../templates/`:

| Template | Goes to |
| --- | --- |
| `project-AGENTS.md` | `<repo>/AGENTS.md`. The project already has instructions for agents, under this or another name? Add the missing parts there; never overwrite, and never start a second file with rules |
| `e2e/AGENTS.md` | `<repo>/e2e/AGENTS.md`: the QA contract |
| `e2e/cuespec.cjs` | `<repo>/e2e/cuespec.cjs`, unchanged: finds CueSpec on each computer and runs its tools |
| `e2e/package.json`, `e2e/tsconfig.json` | `<repo>/e2e/`: the test folder's own packages, so the settings load in any project. An existing test folder keeps its own files: add only what's missing |
| `e2e/helpers/relay.ts` | `<repo>/e2e/helpers/relay.ts`, unchanged: how a passed test hands its result to the next one |
| `e2e/.env.example` | `<repo>/e2e/.env.example`: the names of the address and logins the tests need, never the values |
| `e2e/docs/*.md` | `<repo>/e2e/docs/`: flow authoring, phone mirror, project-wide constraints (P-*, H-*) and decisions, deferred coverage, test workarounds, progress |
| `e2e/docs/features/_TEMPLATE.md` | `<repo>/e2e/docs/features/_TEMPLATE.md`, unchanged: the start of each feature's own file. Create no feature files yet |
| `cuespec.config.mjs` | `<repo>/cuespec.config.mjs`: tool paths (screen / server folders, features, router files, phone app id and permissions), `setupMode`, and `run` (parallel runs: how to start the app, workers) |
| `e2e/playwright.config.ts` | `<repo>/e2e/playwright.config.ts`; into an existing one, merge the settings |
| `e2e/.gitignore` | `<repo>/e2e/.gitignore`: keeps logins, results and packages out of Git |
| `e2e/.gitattributes` | `<repo>/e2e/.gitattributes`: same line endings on every computer, so Git on Windows doesn't warn about every file |
| `personal-AGENTS.md` | offer it to the user for their agent's **personal** instructions (the ones that apply to all their projects); it is their own working style, so only with their OK |

**Fast mode: ask, on Windows only.** Say what it is before you ask:

> "Many laptops have fast cores and slow, power-saving ones. If you work in another window while tests run, Windows may move
> the tests to the slow ones; on our laptop 35 seconds became 75. **Fast mode** marks the test programs as important, so
> they stay on the fast cores. It touches only those programs, only while they run, changes no Windows setting, and uses
> more battery. Do you want it?"

Yes: `run.fullSpeed: true` in `cuespec.config.mjs`. No, or no answer: `false`. On macOS and Linux don't ask; it does nothing there.

Fill the routing table in `e2e/AGENTS.md` with the real paths of the business documents.

**Fill in** every `<…>` that stands for a fact about this project: the tables in `e2e/AGENTS.md` §1 and §12, the
folders in its §2, "Stack under test" in `e2e/docs/TEST_CODE.md` §13, and `tracking.background` in `cuespec.config.mjs` (what the product is and who uses which app; the agent that judges a change
reads it first). Names like `<workflow>` inside a rule are part of the rule: leave them. No notification matrix? Delete
that row.

**Will your agent find these files?** `AGENTS.md` is a name many agents read by themselves, in the root and in the folder
they work in. If you (or the agents the team uses) look for another name, put a file with that name next to each `AGENTS.md`,
with one line: `Read and follow @AGENTS.md`. The rules stay in one place. Some agents read only the first 32 KB, so keep
these files short: details belong in `e2e/docs/`.

**Install the test folder's packages** (after the user's OK, inside `e2e/`), or the first run fails with "Cannot find
module '@playwright/test'": `npm install`, then `npx --no-install playwright install chromium`.

**Never write CueSpec's own folder into a project file.** It is different on every computer. Files and notes say
`node e2e/cuespec.cjs <tool>`. Check it now: `node e2e/cuespec.cjs where` must print the CueSpec folder these instructions
are in (`../../` from this file). It finds a `cuespec` folder next to the project or in the home folder by itself. If it
finds nothing or another copy, put `CUESPEC_DIR=<the folder>` in `e2e/.env`, the one file that is private to this computer.

**Address and test logins, typed once.** Offer to create `e2e/.env` from the example. First check that
`git check-ignore e2e/.env` prints the name. Fill in the address yourself; the user can type passwords into the file
instead of into the chat. Never print the file or repeat a password from it.

### A project set up by an older CueSpec

Offer this, never do it unasked. Everything keeps working without it, except the commands that need `e2e/cuespec.cjs`.

0. An older CueSpec named the instruction files `CLAUDE.md`, and could be installed as a plugin. Rename `e2e/CLAUDE.md` (and
   the root one, if CueSpec wrote it) to `AGENTS.md`, change the references to it, and leave a one-line pointer under the old
   name if the user's agent needs it (step 2). Clone CueSpec next to the project; the plugin can be removed.
1. Copy `e2e/cuespec.cjs`, `e2e/.gitattributes`, `e2e/.gitignore` (or add its lines to the one that's there), `e2e/.env.example`,
   `e2e/helpers/relay.ts` and `e2e/docs/TEST_CODE.md`; in `e2e/docs/FLOW_AUTHORING.md` take over "Drawn to run together" and the
   part about Stores; create `e2e/.env` as above.
2. In `e2e/playwright.config.ts` take over from the template: the import from `./cuespec.cjs`, `reporter`, `projects` and
   `setupMode()`. Remove every path to CueSpec's own folder, here and in the notes (`grep -rn "tools/reporters"`).
3. In `e2e/AGENTS.md` take over §1 (which file holds what), §9 and §12, and replace the parts that are now in
   `TEST_CODE.md` by the template's short pointer. Keep what the project added itself.
4. Split the decisions and limits per feature once the files are long (about 200 lines): copy
   `e2e/docs/features/_TEMPLATE.md`; a decision row, a limit or a deferred case about **one** feature moves to
   `features/<section>.md` with a new id (`P-3` becomes `P-checkout-1`), word for word; the old id stays as one line under
   "Resolved": `P-3 · moved to P-checkout-1`. What affects several features stays.
5. Two choices are new; ask them as above: `direction` in `manifest.json` (step 3), and on Windows `run.fullSpeed` (step 2; it
   used to be on without asking, now it is off until the user says yes).
6. `node e2e/cuespec.cjs validate` and `context <section>` show whether it fits together.

## 3. Flow data

Create `e2e/data/manifest.json` with the canvases (e.g. `web`, `mobile`) and an empty `sections` list. Use
`../../examples/food-delivery/data` as the reference format.

**Ask which way the flows should run**, and let the user see both first:

> "Your flows can run **down** (vertical: each step below the last one, each feature below the one before) or **to the
> right** (horizontal: like reading a line). There is a picture of both here:
> https://github.com/Piyush-Goyal45/cuespec/blob/main/docs/canvas.md#all-sections-together. Which one do you want? You can change it later; no flow has to be redrawn."

Write the answer as `"direction": "vertical"` or `"horizontal"` in `manifest.json`, next to `project`. No preference: `vertical`.

## 4. Propose the section list

From the documents and the UI routes, propose the features as sections, in **spine order** (what must exist
first: accounts → shared Store → the features that need it). Show the list to the user for approval. Don't draft
the flows yet; that is the `author-flow` skill.

## 5. Tell the user how to open the canvas

The canvas is part of CueSpec, so no separate download is needed:

```bash
node e2e/cuespec.cjs setup         # once per CueSpec version: installs its packages and builds the canvas
node e2e/cuespec.cjs canvas        # http://localhost:7790
```
