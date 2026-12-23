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
| `e2e/docs/*.md` | `<repo>/e2e/docs/`: flow authoring, phone mirror, constraints (P-*, H-*), deferred coverage, test workarounds, decisions, progress |
| `cuespec.config.mjs` | `<repo>/cuespec.config.mjs`: tool paths (screen / server folders, features, router files, phone app id and permissions), `setupMode`, and `run` (parallel runs: how to start the app, workers) |
| `playwright.config.ts` | merge the settings into `<repo>/e2e/playwright.config.ts` |
| `global-CLAUDE.md` | offer it to the user for `~/.claude/CLAUDE.md`; it is their personal working style, so only with their OK |

Fill the routing table in `e2e/CLAUDE.md` with the real paths of the business documents.

Add these to `.gitignore`: `.cuespec-cache/` (this machine's worker count), `e2e/results/`, `e2e/.store/` (test
logins).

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
cd "${CLAUDE_PLUGIN_ROOT}" && npm install && npm run build
npm run serve -- --data <repo>/e2e/data                       # http://localhost:7790
```

(Without the plugin: `git clone <cuespec repo>`, then the same commands in the clone.)
