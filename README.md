# CueSpec

**Draw the flow. Approve it. Prove it.**

**Try it live:** [CueSpec Canvas](https://cuespec.vercel.app) · [Forkful demo website](https://cuespec-forkful.vercel.app)

CueSpec is a method and a toolkit for **complete end-to-end QA with AI coding agents**, for web and phone apps.

**Every test checks its feature through the real UI, and nothing is ever seeded.** Many end-to-end suites write
rows straight into the database to set up a test. Those rows skip the side effects a real user triggers, so tests
pass where no user could ever get. CueSpec never touches the database. A test reaches its starting point (say,
an order waiting in the kitchen) in one of two ways, your choice:

- **API-setup mode** (recommended): through the app's own API, the same endpoints its screens call. Fast enough
  for CI.
- **Full-UI mode**: through the real screens, every time. The test signs a restaurant up, adds its menu, and has
  a customer order and pay before the kitchen ever presses Accept. Slow, and the strictest proof.

Either way, the thing under test and every check go through the screens a real person uses.

**The tests need only a URL.** No database access, no server credentials, no access to the app's code at run time.
Point them at a local copy, a staging site or any deployed environment, and they run.

**Web and phone, alone and together.** Web flows run in Playwright and phone flows in Flutter, each on its own. A
journey that crosses devices runs as **one test**: the web half and the phone half take turns, so the hand-off
between them is tested too.

The agent maps every product flow onto a visual canvas, a human approves the flows there, and only then does the
agent write the tests. When the product changes, an agent predicts which flows broke before anything runs, and the
tests prove whether it was right.

![What every party should see when the customer pays, on CueSpec Canvas](docs/images/canvas-inspector.png)

It came out of six months of QA on a real multi-party marketplace (web app, server, Flutter phone app). On that
project (its private suite is not part of this repo) it covered:

- **300+ end-to-end tests** across **33 features**
- **630 test-case steps** on the canvas
- **280 recorded runs**
- a change-impact agent that found **all 27** truly affected flows across 10 real product changes in two proof
  rounds; the second was fully blind (answer key sealed before the agent ran) and it found 16 of 16 there

## What's inside

| Part | What it is |
| --- | --- |
| **CueSpec Canvas** ([`packages/`](packages)) | A local web app that renders your flows as a map: sections, workflows, versions, hand-offs between features, what each party should see, review flags. Flows are plain JSON in your repo. [Features](docs/canvas.md) |
| **The method** ([`docs/`](docs)) | How to do flow-first, never-seed, assert-what-should-happen E2E with agents, and the reasons behind every rule. |
| **The instructions** ([`templates/`](templates)) | Ready-to-adapt `CLAUDE.md` files and QA contracts that give every agent conversation the full context, plus constraint, decision and progress templates. |
| **The tools** ([`tools/`](tools), [`harness/`](harness)) | Web + phone **co-run engine** (one test, two devices), **change tracking** (change cards → sealed prediction → related tests → score), a **parallel runner** that proves a parent flow once and then runs everything below it together, a durable **run ledger**, a **triage** reporter, a **flow checker**. |
| **The plugin** ([`skills/`](skills), [`agents/`](agents)) | Claude Code skills (one-command start, set up, author flows, write tests, triage, track changes, resume) and agents (independent test reviewer, impact predictor). |
| **The example** ([`examples/food-delivery`](examples/food-delivery)) | *Forkful*, a made-up food-delivery app: 123 flow steps on a web canvas and a courier-app canvas, plus worked test samples. |

## Why

End-to-end suites written with AI agents fail in predictable ways:

- **Tests copy the bugs.** An agent that reads the code to decide what's correct writes today's behaviour,
  bugs included, into the tests. → *Intent comes from people and business documents; code only says how to
  drive the app.*
- **Tests stand on shortcuts.** State seeded into the database skips the wiring real users go through, so tests
  pass where no user could. → *Nothing is seeded: every state is reached through the screens or the app's own
  API; expensive state is built once and reused.*
- **Nobody can review it.** A thousand lines of test code can't be checked for intent. → *The flow is the
  review: plain sentences on a canvas, approved before any code exists.*
- **Context evaporates.** Every new conversation repeats old mistakes. → *Layered instruction files where every
  rule carries the incident that created it, plus progress notes that survive shutdowns.*
- **One broken step turns forty tests red.** → *The canvas knows what depends on what: a parent flow is proven
  first, its children run at the same time, and if the parent fails they are reported as blocked, not red.*
- **"What did that commit break?"** → *Change cards + a sealed prediction agent, scored against real runs.*
- **Web and phone are tested apart**, so the hand-off is never tested. → *One test, two devices, one baton.*

## How it works

```
 context (truth first) → draft flows → human review on the canvas → write tests from approved flows
        ↑                                                                        ↓
 product changes ← record every run (ledger) ← triage every red ← independent review + live run
```

### One small choice: the setup mode

`/cuespec:start` asks how tests should reach their starting point, and recommends **API-setup**:

| | API-setup mode (recommended) | Full-UI mode |
| --- | --- | --- |
| Starting state built by | the app's own API (the endpoints its screens call) | the screens, every time |
| The feature under test and every check | the real UI | the real UI |
| Cost | fast; fits CI | slow; best nightly or before a release |

Neither ever seeds the database, and both need only a URL. The choice touches one kind of helper (the
*reachers*); flows, specs, rules and tools are the same in both. Everything else in this repo matters more.
Details: [05 — Writing web tests](docs/05-writing-web-tests.md#two-setup-modes).

New here? Read [the guide](docs/guide.md): the whole system in plain words, start to finish.

Read [01 — The method](docs/01-method.md), then the topic you need:

| # | Doc | |
| --- | --- | --- |
| 01 | [The method](docs/01-method.md) | the loop, who does what |
| 02 | [Source of truth](docs/02-source-of-truth.md) | human decisions > business documents > code; assumptions become questions |
| 03 | [Context for agents](docs/03-context-for-agents.md) | instruction layers, constraint files, "docs ship with the change", handoff notes |
| 04 | [Flow authoring](docs/04-flow-authoring.md) | node types, versions, state handles, Stores, coverage = business ∪ code |
| 05 | [Writing web tests](docs/05-writing-web-tests.md) | never seed, the two setup modes, goldens/reachers/Stores, running in parallel, the hard rules |
| 06 | [Mobile and cross-device](docs/06-mobile-and-cross-device.md) | the baton, the engine, phone traps that cost real hours |
| 07 | [Change tracking](docs/07-change-tracking.md) | why fingerprints failed, the sealed agent, honest results |
| 08 | [Run ledger and triage](docs/08-run-ledger-and-triage.md) | facts that survive; sort reds by how they died |
| 09 | [CI/CD and resources](docs/09-ci-cd-and-resources.md) | measured times and disk, how many tests at once, and a pipeline plan that fits |
| 10 | [Lessons](docs/10-lessons.md) | every problem we hit and the rule that fixed it |
| 11 | [Slow runs](docs/11-slow-runs.md) | why the same tests took 35 s and 75 s on Windows, measured, and the fix |
| — | [The canvas](docs/canvas.md) | every canvas feature, with screenshots |
| — | [Playwright tutorial](docs/tutorial.md) | 15 minutes, hands-on, reading the Forkful tests line by line |

## Quick start

**Try it in your browser:** the [CueSpec Canvas playground](https://cuespec.vercel.app) opens the Forkful example.
Drag, edit, add and save steps freely: your changes live only in your browser tab, nobody else sees them, and a
reload starts fresh. The [Forkful website](https://cuespec-forkful.vercel.app) those flows describe is live too:
use **Act as** to play the customer, the restaurant, the admin and the courier.

**Run it locally:**

```bash
git clone https://github.com/Piyush-Goyal45/cuespec && cd cuespec
npm install
npm run dev            # the Forkful example → http://localhost:5290
npm run validate -- --data examples/food-delivery/data
```

**Use it in your project with Claude Code:**

```
/plugin marketplace add Piyush-Goyal45/cuespec
/plugin install cuespec@cuespec
```

Then type:

```
/cuespec:start
```

That's all you need to know. Claude shows you the whole plan in plain words, then each step before it takes it,
and waits for your OK (say "approve all" to stop the per-step questions):

1. checks the tools on your machine (Node, Playwright; Flutter and `adb` only if you have a phone app);
2. asks what your product is and where your requirement documents are;
3. writes the instruction files that tell any AI agent how testing works in your repo;
4. opens the canvas on your project;
5. proposes your feature list for you to approve;
6. drafts the first flow for you to review on the canvas;
7. writes the first tests from the approved flow, has an independent reviewer check them, and runs them.

It never commits, pushes or overwrites your files. Afterwards just say *"next section"*, *"what did this change
break?"* after the product changes, or *"continue"* in a new conversation. The individual skills (`e2e-setup`,
`author-flow`, `write-test`, `triage-red`, `track-changes`, `resume-work`) are still there if you want one step on
its own.

**How the install works:** `/plugin marketplace add Piyush-Goyal45/cuespec` tells Claude Code to fetch this GitHub
repo and read its catalogue file ([`.claude-plugin/marketplace.json`](.claude-plugin/marketplace.json));
`/plugin install` then copies the plugin onto your machine. Claude Code does not search for it: you give it the
address. A full git URL or a local folder works too (`/plugin marketplace add ./cuespec`), which is handy for
trying it before you publish a fork.

**Running CueSpec's tools:** setup puts one small file in your project,
[`e2e/cuespec.cjs`](templates/e2e/cuespec.cjs). It finds CueSpec on whatever computer it runs on, so teammates and
updates need no changes:

```bash
node e2e/cuespec.cjs run             # many tests at once: shows the plan first
node e2e/cuespec.cjs canvas          # your flows → http://localhost:7790
node e2e/cuespec.cjs --help          # everything else
```

Your app's address and test logins go into `e2e/.env` once; that file is never committed.

**Without Claude Code:** clone this repo, copy [`templates/`](templates) into yours, set `CUESPEC_DIR` to the clone in
`e2e/.env`, and give the docs to your agent of choice. The tools need only Node 20.19+ or 22.12+; the co-run engine also
needs Playwright, Flutter and `adb`.

**Web only?** Everything except [06](docs/06-mobile-and-cross-device.md) and the engine works without a phone,
Flutter or `adb`.

**Open your own flows on the canvas:** `node e2e/cuespec.cjs setup` once, then `node e2e/cuespec.cjs canvas`. From a
clone of this repo you can also point at any folder:

```bash
npm run build && npm run serve -- --data /path/to/your/repo/e2e/data     # http://localhost:7790
```

**Host your own playground** (read-and-play copy, nothing saved):

```bash
npm run build:demo                          # Forkful → packages/web/dist
npm run build:demo -- --data path/to/data   # or your own flows
```

`packages/web/dist` is a plain static site: deploy it to any static host. On Vercel, import the repo and the
included [`vercel.json`](vercel.json) does the rest. Only publish flows you are allowed to share.

## Example requests

After installing the plugin, type or say:

1. `/cuespec:start`: set up testing for my project.
2. *"Draft the checkout flow so I can review it on the canvas."*
3. *"What did my last commit break?"*

## What CueSpec runs, downloads and stores

CueSpec has no hooks, no background service and no tracking. Everything below happens on your computer, when you or
Claude start it.

**It runs:**

- **The canvas**, a small server that only your computer can reach (`127.0.0.1:7790`). It reads and writes the flow
  files in the folder you give it.
- **Your tests**, with your project's own Playwright and Flutter, against the address you give it. Tests create real
  records there, so point them at a test environment.
- **Phone tests** through `adb`: it installs your app on the connected phone, grants it the permissions listed in
  `cuespec.config.mjs`, forwards ports, takes screenshots and keeps the screen on while it's plugged in (that phone
  setting stays on afterwards).
- **Git**, only to read history: change tracking compares commits and the run log notes the current one.
- **The list of running programs**, read by the run log to note which copy of your app was tested. It saves only the
  folders of the app servers it finds.
- **On Windows, a small PowerShell helper** during parallel runs. It asks Windows to keep the test programs at full
  speed, needs no administrator rights and ends with the run. `run.fullSpeed: false` turns it off
  ([why it exists](docs/11-slow-runs.md)).

**It downloads** its own packages from the public npm registry, and the canvas page loads the Inter font from Google
Fonts.

**It sends** nothing to the author or to any analytics service. As in every Claude Code session, Claude processes
what the agents read.

**It stores** plain files in your project, kept until you delete them:

| Where | What |
| --- | --- |
| `e2e/data/`, `e2e/docs/`, `CLAUDE.md` files | your flows, rules and decisions |
| `e2e/run-ledger/` | one line per test run |
| `e2e/results/` | reports, screenshots and recordings of the last runs |
| `e2e/tracking-out/` | change-tracking summaries of your code changes, and the predictions |
| `e2e/.store/` | logins of the test accounts. Use made-up accounts only; setup adds this folder to `.gitignore` |
| `e2e/.env` | your app's address and test logins, if you choose to save them. Setup adds it to `.gitignore` |
| `.cuespec-cache/` | how many tests this computer can run at once |

To remove the plugin: `/plugin uninstall cuespec@cuespec`.

## Help

- **The canvas doesn't open:** port 7790 may be taken; `node e2e/cuespec.cjs canvas --port <number>`.
- **"CueSpec was not found on this computer":** install the plugin, or clone this repo and set `CUESPEC_DIR` in
  `e2e/.env`. Your tests run without it; only the run history and the tools need it.
- **"Playwright isn't installed":** run `npm install` in your test folder.
- **Runs are suddenly slow:** see [Slow runs](docs/11-slow-runs.md).
- **Anything else:** [open an issue](https://github.com/Piyush-Goyal45/cuespec/issues).

## Repository map

```
packages/   the canvas: schema (Zod), server (Fastify), web (React + React Flow + ELK)
docs/       the method, the canvas guide, screenshots
templates/  CLAUDE.md layers, the e2e contracts, constraint / decision / progress files, configs
tools/      orchestration (web + phone engine, baton), run (parallel runner), tracking, run-ledger, reporters,
            canvas checker
harness/    baton clients for Playwright and Flutter, UI-findings lane, clean-error check
skills/     Claude Code skills          agents/   Claude Code agents
examples/   food-delivery (Forkful): flows + worked test samples
```

## Requirements

- Node 20.19+ or 22.12+ (canvas and tools).
- Playwright for web tests.
- Flutter + Android `adb` + an emulator or a USB phone for cross-device tests.
- The change-card detectors understand React/TypeScript, a Node server and Flutter out of the box; folder names
  are configurable in [`cuespec.config.mjs`](templates/cuespec.config.mjs), and other stacks need the detectors
  adapted ([07](docs/07-change-tracking.md#adapting-it-to-your-stack)).

## Status

Used for local testing on a real project; shared here as a method plus working tools, not a polished product.

- The canvas does not yet colour nodes green/red from test results (the data for it, `specRef` + the ledger,
  is in place).
- Cross-section lines on the canvas can clip a card ([why](docs/EDGE_ROUTING.md)).
- The canvas runs on `localhost` only by default.

## License

[MIT](LICENSE). Built by Piyush Goyal.
