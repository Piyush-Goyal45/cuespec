<img src="assets/icon.png" alt="" width="96">

# CueSpec

**Show your AI what your app must do. See it when that changes.**

**See it first, no account:** [the canvas with an example](https://cuespec.vercel.app) (press **Watch tests running**) ·
[the example app, Forkful](https://cuespec-forkful.vercel.app)

![Tests running on the canvas: the view glides from flow to flow, every card gets its colours back when its test runs, and in the end everything is in colour](docs/images/film-follow.webp)

<sub>The flows of an example app while its 51 web tests run. A real run, played faster.</sub>

CueSpec is an **AI-native canvas for designing your app's user flows and proving that they work**. Your agent drafts them, you
decide, and both of you build from the same picture. It has no diamonds, no parallelograms and no architecture boxes: every step is the same kind of
card, in plain English, and says **what each person should see**.

It is **made for large products and teams**, and its method is **battle-tested**: six months on a real marketplace with 33
features and more than 300 end-to-end tests across web and mobile ([the numbers](#where-it-comes-from)).

**Best for**

- **Vibe coders** who want their app to keep doing what they meant
- **Test engineers** who want to review behaviour in plain English, not code
- **Test automation engineers** who let AI agents write Playwright and Flutter tests, and want to stay in control
- **Anyone** who wants end-to-end testing with as little overhead as possible

It has two parts, and you can use the first without the second:

| | What it does | Start with it |
| --- | --- | --- |
| **CueSpec Canvas** | the design: see, change and compare what your app must do | any time, even before there is code |
| **CueSpec QA** | the proof: AI agents turn the same flows into real tests for web and phone | when you want to be sure |

![What every party should see when the customer pays, on CueSpec Canvas](docs/images/canvas-inspector.png)

<sub>One step on the canvas. On the right: what each person should see after it.</sub>

### CueSpec Canvas: the design

- **Start at any moment.** Before the first line of code, to agree with your AI on what you are building. Halfway, to see what
  is really there. Or on a running app, to keep it from drifting.
- **The AI draws, you decide.** Every new card is yellow until you have checked it, and it tells you where the AI had to guess.
  What you answer is the truth that every later conversation starts from.
- **Arrange it your way.** Your flows can run down or to the right, and you can move every card and section. The example is only one
  way to do it.
- **Everyone is on the card,** also those who must see nothing. "The customer pays" is not finished until the restaurant has the
  order and the restaurant next door has not.
- **Compare two versions on the canvas.** New is green, changed is blue, gone is red, the rest is grey. In your project it compares
  branches and commits, using the Git you already have.
- **Review as a team.** Fetch a colleague's branch and compare it with `origin/main`: the product owner sees whether it is what
  was agreed, the developer which features have different flows, and QA which steps are new or different. Your own branch stays as it is.
  [How it works](https://cuespec.vercel.app/docs/compare.html#use-compare-in-a-team)
- **No account and no GitHub connection.** The flows are plain files next to your code. Alone or in a team, you share them the
  way you share code.

### CueSpec QA: the proof

When you want more than a design, an agent turns the approved flows into end-to-end tests for web and phone: Playwright and
Flutter. You watch the web tests run on the same canvas, as in the film above. [What it shows when something fails](docs/canvas.md#something-failed).

- **Every test checks its feature through the real UI, and nothing is ever seeded.** Rows written straight into a database skip
  what a real user triggers, so such tests pass where no user could ever get. A test here reaches its starting point through
  the app's own API (**API-setup mode**, recommended, fast enough for CI) or through the screens every time (**full-UI mode**,
  slow, the strictest proof).
- **The tests need only a URL.** No database access, no server credentials. Point them at a local copy or any deployed
  environment.
- **Web and phone, alone and together.** A journey that crosses devices runs as one test: the web half and the phone half take
  turns, so the hand-off between them is tested too.
- **What did this change break?** An agent predicts it from the flows before anything runs, and the tests show whether it was
  right.

### Where it comes from

I was the only QA on a marketplace with a web app, a server and a phone app. I just wanted to *see* the user flows, all of them,
in simple words. I found no tool that worked like that, so I built one, and then let AI agents test from the same flows. In six
months, one person working with AI agents got to:

- **300+ end-to-end tests** across **33 features**
- **630 test-case steps** on the canvas
- **280 recorded runs**
- a change-impact agent that found **all 27** truly affected steps in 10 real product changes. It also named 11 that were not
  affected, so its answer is a list to check, not a verdict. [How that was measured](docs/07-change-tracking.md)

That project's own tests are private and not part of this repo.

## What's inside

| Part | What it is |
| --- | --- |
| **CueSpec Canvas** ([`packages/`](packages)) | A web app that shows your flows on a canvas: sections, workflows, versions, hand-offs between features, what each party should see, review flags. Edit it by hand with undo, compare two branches, and watch your tests run on it. In your project the flows are plain JSON in your repo. [Features](docs/canvas.md) |
| **CueSpec QA:** the method ([`docs/`](docs)) | How to do flow-first, never-seed, assert-what-should-happen E2E with agents, and the reasons behind every rule. |
| **CueSpec QA:** the instructions ([`templates/`](templates)) | Ready-to-adapt `AGENTS.md` files and QA contracts that give every agent conversation the full context, plus constraint, decision and progress templates. |
| **CueSpec QA:** the tools ([`tools/`](tools), [`harness/`](harness)) | Web + phone **co-run engine** (one test, two devices), **change tracking** (change cards → sealed prediction → related tests → score), a **parallel runner** that proves a parent flow once and then runs everything below it together, a durable **run ledger**, a **triage** reporter, a **flow checker** that also names the flows without a test. |
| **Both:** the skills ([`skills/`](skills), [`agents/`](agents)) | Instructions any AI coding agent can follow: start, set up, draft a flow, write tests, triage, track a change, resume. Two more are for a second agent with a fresh view: the test reviewer and the impact predictor. |
| **Both:** the example ([`examples/food-delivery`](examples/food-delivery)) | *Forkful*, a made-up food-delivery app: 124 cards on a web canvas and a courier-app canvas. Every web flow has its tests: 51, ready to run. |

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

Setup asks how tests should reach their starting point, and recommends **API-setup**:

| | API-setup mode (recommended) | Full-UI mode |
| --- | --- | --- |
| Starting state built by | the app's own API (the endpoints its screens call) | the screens, every time |
| The feature under test and every check | the real UI | the real UI |
| Cost | fast; fits CI | slow; best nightly or before a release |

Neither ever seeds the database, and both need only a URL. The choice touches one kind of helper (the
*reachers*); flows, specs, rules and tools are the same in both. Everything else in this repo matters more.
Details: [05 — Writing web tests](docs/05-writing-web-tests.md#two-setup-modes).

## Quick start

**Just looking?** The [website](https://cuespec.vercel.app) shows the canvas with the Forkful example: a short tutorial, a full
one, and the [docs](https://cuespec.vercel.app/docs.html). You can click and change anything there; it stays in your browser. The
[Forkful app](https://cuespec-forkful.vercel.app) is live too: use **Act as** to play the customer, the restaurant, the admin
and the courier. Real work happens on your own computer, where your AI agent can read your project:

**Use it in your project, with any AI coding agent.** Open your project in your agent and paste this:

```
Set up CueSpec in this project. Clone https://github.com/Piyush-Goyal45/cuespec next to it
(as ../cuespec), then read ../cuespec/skills/start/SKILL.md and follow it.
```

That's all you need to know. The agent needs to be able to read files and run commands on your computer. It shows you the
whole plan in plain words, then each step before it takes it, and waits for your OK (say "approve all" to stop the per-step
questions):

1. checks the tools on your machine (Node, Playwright; Flutter and `adb` only if you have a phone app);
2. asks what your product is and where your requirement documents are;
3. writes the instruction files that tell any AI agent how testing works in your repo;
4. opens the canvas on your project;
5. proposes your feature list for you to approve;
6. drafts the first flow for you to review on the canvas;
7. writes the first tests from the approved flow, has an independent reviewer check them, and runs them.

It never commits, pushes or overwrites your files. Afterwards just say *"next section"*, *"what did this change
break?"* after the product changes, or *"continue"* in a new conversation. Setup writes these into your project's
`AGENTS.md`, a file name many agents read by themselves. If yours looks for another name, setup adds a one-line file that
points to it.

**Look at the example on your own computer:**

```bash
git clone https://github.com/Piyush-Goyal45/cuespec
cd cuespec
npm install
npm run dev            # the Forkful example → http://localhost:5290
npm run validate -- --data examples/food-delivery/data
```

**Updating:** `git pull` in the `cuespec` folder, then `node e2e/cuespec.cjs setup` in your project. Your flows, rules and
tests are never touched. After a bigger update, tell your agent "update CueSpec's files in this project".

**Running CueSpec's tools:** setup puts one small file in your project,
[`e2e/cuespec.cjs`](templates/e2e/cuespec.cjs). It finds CueSpec on whatever computer it runs on, so teammates and
updates need no changes:

```bash
node e2e/cuespec.cjs run             # many tests at once: shows the plan first
node e2e/cuespec.cjs canvas          # your flows → http://localhost:7790
node e2e/cuespec.cjs context menu    # what was decided and is known about one feature: which files to read
node e2e/cuespec.cjs skill           # the instructions your agent follows: draft a flow, write a test, triage, …
node e2e/cuespec.cjs --help          # everything else
```

Your app's address and test logins go into `e2e/.env` once; that file is never committed.

It looks for a `cuespec` folder next to your project, then in your home folder. Is yours somewhere else? Set `CUESPEC_DIR` in
`e2e/.env`. The tools need only Node 20.19+ or 22.12+; the co-run engine also needs Playwright, Flutter and `adb`.

**Without an agent:** copy the templates as [this short table](templates/README.md) says.

**Web only?** Everything except [06](docs/06-mobile-and-cross-device.md) and the engine works without a phone,
Flutter or `adb`.

**Open your own flows on the canvas:** `node e2e/cuespec.cjs setup` once, then `node e2e/cuespec.cjs canvas`. From a
clone of this repo you can also point at any folder:

```bash
npm run build
npm run serve -- --data /path/to/your/repo/e2e/data     # http://localhost:7790
```

**Host the website yourself** (the canvas with an example; what visitors change stays in their own browsers):

```bash
npm run build:demo                          # Forkful → packages/web/dist-demo
npm run build:demo -- --data path/to/data   # or your own flows
```

`packages/web/dist-demo` is a plain static site: deploy it to any static host. On Vercel, import the repo and the
included [`vercel.json`](vercel.json) does the rest. Only publish flows you are allowed to share.

## Example requests

After setup, say:

1. *"Next section."*
2. *"Draft the checkout flow so I can review it on the canvas."*
3. *"What did my last commit break?"*

## What CueSpec runs, downloads and stores

CueSpec has no hooks, no background service and no tracking. Everything below happens on your computer, when you or
your agent start it.

**It runs:**

- **The canvas**, a small server that only your computer can reach (`127.0.0.1:7790`). It reads and writes the flow
  files in the folder you give it.
- **Your tests**, with your project's own Playwright and Flutter, against the address you give it. If you set
  `run.server`, it also starts your app with the command you wrote there. Tests create real
  records there, so point them at a test environment.
- **Phone tests** through `adb`: it installs your app on the connected phone, grants it the permissions listed in
  `cuespec.config.mjs`, forwards ports, takes screenshots, unlocks the screen and keeps it on while it's plugged in (that phone
  setting stays on afterwards). It also deletes all but the newest three build folders in your Flutter app's `.dart_tool`.
- **Git**, only to read history: Compare and change tracking look at branches and commits, and the run log notes the current
  one.
- **The list of running programs**, read by the run log to note which copy of your app was tested. It saves only the
  folders of the app servers it finds.
- **On Windows, a small PowerShell helper** during parallel runs, only if you said yes to it (`run.fullSpeed: true`).
  It asks Windows to keep the test programs at full speed, needs no administrator rights and ends with the run. The Forkful
  example has it on ([why it exists](docs/11-slow-runs.md)).

**It downloads** its own packages from the public npm registry and, at setup, Playwright's Chromium browser. The
canvas page loads the Inter font from Google Fonts.

**It sends** nothing to the author or to any analytics service. What your AI agent reads goes to the company
behind that agent, as in everything else you do with it.

**It stores** plain files in your project, kept until you delete them:

| Where | What |
| --- | --- |
| `e2e/data/`, `e2e/docs/`, `AGENTS.md` files | your flows, rules and decisions |
| `e2e/run-ledger/` | one line per test run |
| `e2e/results/` | reports, screenshots and recordings of the last runs |
| `e2e/tracking-out/` | change-tracking summaries of your code changes, and the predictions |
| `e2e/.store/` | logins of the test accounts. Use made-up accounts only; `e2e/.gitignore` keeps this folder out of Git |
| `e2e/.env` | your app's address and test logins, if you choose to save them. `e2e/.gitignore` keeps it out of Git |
| `.cuespec-cache/` | how many tests this computer can run at once |
| your system's temporary folder | one small file per project for the live view of the last run: test ids, results and error messages |

To remove CueSpec: delete the `cuespec` folder. Your flows and tests stay, and the tests still run.

## Help

- **The canvas doesn't open:** port 7790 may be taken; `node e2e/cuespec.cjs canvas --port <number>`.
- **"CueSpec was not found on this computer":** clone this repo next to your project, or set
  `CUESPEC_DIR` in `e2e/.env` to where it is. Your tests run without it; only the run history and the tools need it.
- **"Playwright isn't installed":** run `npm install` in your test folder.
- **Runs are suddenly slow:** see [Slow runs](docs/11-slow-runs.md).
- **Anything else:** [open an issue](https://github.com/Piyush-Goyal45/cuespec/issues).

## Repository structure

| Folder | What is in it |
| --- | --- |
| [`skills/`](skills) | What the agent can do, one folder per job: start, set up, draft a flow, write a test, triage, track a change, resume |
| [`agents/`](agents) | Instructions for a second agent with a fresh view: the test reviewer and the impact predictor |
| [`templates/`](templates) | What setup puts into your project: rules, notes, settings ([where each file goes](templates/README.md)) |
| [`docs/`](docs) | The method, the canvas guide, the tutorial, lessons and screenshots |
| [`examples/`](examples) | Forkful, the made-up food-delivery app: its website (`app/`), its flows (`data/`) and its tests (`e2e/`) |
| [`packages/`](packages) | The canvas: `schema` (what a flow file may hold), `server` (reads and writes the files), `web` (the page) |
| [`tools/`](tools) | The commands behind `node e2e/cuespec.cjs`: parallel runner, web + phone engine, change tracking, run history, flow checker |
| [`assets/`](assets) | the icon |
| [`harness/`](harness) | Small helpers that tests import, so the web half and the phone half can take turns |

| File | What it is for |
| --- | --- |
| `AGENTS.md` | where an AI agent starts when it is given this repo |
| `package.json`, `package-lock.json` | the packages CueSpec uses and its own commands |
| `vercel.json` | only for the website: tells Vercel what to build and which folder to publish |
| `tsconfig.base.json`, `.gitignore`, `.gitattributes`, `.npmrc` | small settings for TypeScript, Git and npm |

After `npm install` you also have `node_modules/`: downloaded packages, never committed.

## Requirements

- Node 20.19+ or 22.12+ (canvas and tools).
- Playwright for web tests.
- Flutter + Android `adb` + an emulator or a USB phone for cross-device tests.
- The change-card detectors understand React/TypeScript, a Node server and Flutter out of the box; folder names
  are configurable in [`cuespec.config.mjs`](templates/cuespec.config.mjs), and other stacks need the detectors
  adapted ([07](docs/07-change-tracking.md#adapting-it-to-your-stack)).

## Status

Used for local testing on a real project; shared here as a method plus working tools, not a polished product.

- The canvas shows tests while they run on your computer; web + phone tests aren't shown yet
  ([Watching tests run](docs/canvas.md#watching-tests-run)).
- Cross-section lines on the canvas can clip a card ([why](docs/EDGE_ROUTING.md)).
- The canvas runs on `localhost` only by default.

## Documentation

New here? Read [the docs](https://cuespec.vercel.app/docs.html): short pages with pictures, for the canvas and for the tests. [The guide](docs/guide.md)
tells the whole story in one piece.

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

## Fun fact

This is how the canvas looked in my head before any of it existed. I drew it by hand in three to four hours, turned the drawing into
text an AI could read, and built the tool from that.

![The first hand-drawn sketch of the canvas: boxes for features, small cards inside them, and arrows from one card to the next](docs/images/first-drawing.png)

<sub>The words are scrambled on purpose: the flows belong to a private project.</sub>

## License

[MIT](LICENSE). Built by Piyush Goyal.
