---
name: e2e-setup
description: Set up CueSpec flow-first end-to-end QA in a project — instruction files, constraint and decision docs, the flow data folder and the tool config. Use when a user wants to start E2E testing with the CueSpec method, or asks to "set up cuespec" / "set up e2e like cuespec".
---

# Set up CueSpec in this project

Work step by step and **show the user each step before doing it**. This sets up files only; it writes no tests.

## 1. Learn the product and where its truth lives (ask, don't assume)

Ask the user, in plain words:
- What the product is, who uses it, and which apps exist (web, phone, server).
- Where the **business documents** are: SOW, requirement specs, user stories, design files, any matrix (e.g.
  who gets which notification). Ask them to put text copies in the repo if the agent can't open them.
- Who decides open questions (product owner, client, QA lead).

Then ask **how tests should set up their starting point** (the setup mode, `templates/e2e/CLAUDE.md` §4), in
plain words, recommending the first:

> "Every test checks its own feature through the screens. To get to its starting point (say, an order waiting in
> the kitchen), it can either **use your app's own API** (recommended: expected to be much faster and cheaper to run, still no
> database tricks), or **click through the screens every time** (slowest, the strictest proof). Which do you
> want? You can switch later, and run the slow way nightly."

API-setup needs the test machine to reach the app's API with ordinary test accounts. If it can't, full-UI is the
answer. Record the choice as `setupMode` in `cuespec.config.mjs` and in `e2e/docs/DECISIONS.md`.

Then read the repo layout (top folders, routers, the web and app entry points) to fill in paths. Read
`${CLAUDE_PLUGIN_ROOT}/docs/02-source-of-truth.md` first: the human's decisions beat documents, documents beat
code, and assumptions become questions.

## 2. Copy the templates (adapt every `<…>`)

From `${CLAUDE_PLUGIN_ROOT}/templates/`:

| Template | Goes to |
| --- | --- |
| `project-CLAUDE.md` | `<repo>/CLAUDE.md` (merge with an existing one; never overwrite blindly) |
| `e2e/CLAUDE.md` | `<repo>/e2e/CLAUDE.md`: the QA contract |
| `e2e/cuespec.cjs` | `<repo>/e2e/cuespec.cjs`, unchanged: finds CueSpec on each computer and runs its tools |
| `e2e/package.json`, `e2e/tsconfig.json` | `<repo>/e2e/`: the test folder's own packages, so the settings load in any project. An existing test folder keeps its own files: add only what's missing |
| `e2e/.env.example` | `<repo>/e2e/.env.example`: the names of the address and logins the tests need, never the values |
| `e2e/docs/*.md` | `<repo>/e2e/docs/`: flow authoring, phone mirror, constraints (P-*, H-*), deferred coverage, test workarounds, decisions, progress |
| `cuespec.config.mjs` | `<repo>/cuespec.config.mjs`: tool paths (screen / server folders, features, router files, phone app id and permissions), `setupMode`, and `run` (parallel runs: how to start the app, workers) |
| `playwright.config.ts` | merge the settings into `<repo>/e2e/playwright.config.ts` |
| `global-CLAUDE.md` | offer it to the user for `~/.claude/CLAUDE.md`; it is their personal working style, so only with their OK |

Fill the routing table in `e2e/CLAUDE.md` with the real paths of the business documents.

Add these to `.gitignore`: `.cuespec-cache/` (this machine's worker count), `e2e/results/`, `e2e/.store/` (test
logins), `e2e/.env` (address and logins), `e2e/node_modules/`, `e2e/test-results/`, `e2e/playwright-report/`.

**Never write the plugin's own folder into a project file.** It holds the plugin's version, so it changes with every
update and is different on a teammate's computer. Files and notes say `node e2e/cuespec.cjs <tool>`. Check it now:
`node e2e/cuespec.cjs where` prints the CueSpec it found. An installed plugin (a folder under `plugins/cache/`) is found
by itself, whatever its version: never pin that folder anywhere. Only when CueSpec runs from somewhere else (a clone, or
`--plugin-dir`) and isn't found, put `CUESPEC_DIR=${CLAUDE_PLUGIN_ROOT}` in `e2e/.env`, the one file that is private to
this computer.

**Address and test logins, typed once.** Offer to create `e2e/.env` from the example. First check that
`git check-ignore e2e/.env` prints the name. Fill in the address yourself; the user can type passwords into the file
instead of into the chat. Never print the file or repeat a password from it.

## 3. Flow data

Create `e2e/data/manifest.json` with the canvases (e.g. `web`, `mobile`) and an empty `sections` list. Use
`${CLAUDE_PLUGIN_ROOT}/examples/food-delivery/data` as the reference format.

## 4. Propose the section map

From the documents and the UI routes, propose the features as sections, in **spine order** (what must exist
first: accounts → shared Store → the features that need it). Show the list to the user for approval. Don't draft
the flows yet; that is the `author-flow` skill.

## 5. Tell the user how to open the canvas

The canvas ships inside the plugin, so no separate download is needed:

```bash
node e2e/cuespec.cjs setup         # once per CueSpec version: installs its packages and builds the canvas
node e2e/cuespec.cjs canvas        # http://localhost:7790
```

(Without the plugin: `git clone <cuespec repo>` and set `CUESPEC_DIR` to the clone in `e2e/.env`.)
