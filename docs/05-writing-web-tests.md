# 5. Writing web tests (Playwright)

The rules an agent follows when it turns an **approved** flow into Playwright code. The copy for your repo is
[`templates/e2e/docs/TEST_CODE.md`](../templates/e2e/docs/TEST_CODE.md); what counts as correct, and who must see what, is in
[`templates/e2e/AGENTS.md`](../templates/e2e/AGENTS.md). Sample code is in
[`examples/food-delivery/e2e`](../examples/food-delivery/e2e).

## First principle: never seed

Nothing is written into the database to skip ahead, and no test-only endpoint is called. The state above a test is
itself a tested workflow.

Why it matters: a seeded row skips the wiring a real user goes through (the side effects, the reverse links, the
notifications, the validation). A test standing on a seeded state can pass while no real user could ever get
there. Under this rule the suite found real defects that the earlier seed-based suite had missed for months.

## Two setup modes

Every test checks **its own subject through the real UI**, and every assertion reads the screen. What you choose
is how a test gets to its **starting point** (an order waiting in the kitchen):

| | **API-setup mode** (recommended) | **Full-UI mode** |
| --- | --- | --- |
| Starting state built by | the app's own API: the same endpoints its screens call | the screens, every time |
| Speed and CI cost | fast | slow: every downstream test re-walks its preconditions |
| Choose it when | the test machine can reach the app's API | no API access, or the strictest black-box proof is wanted |

Both need **only a URL**. The original project ran full-UI; it was thorough and slow (see
[09](09-ci-cd-and-resources.md)). Most teams should start with API-setup and run full-UI nightly or before a
release. This choice is small next to the rest of the method: flows first, intent from people, every party
checked, exact values, clean errors, load-anchored absence checks.

How API-setup mode stays honest:

- **Only the app's own API**: the endpoints its screens call. Never the database, never a test-only endpoint.
- **Parity:** every API shortcut names the UI test proving the same state can be reached through the screens.
- **Only reachers switch.** Goldens, page objects and specs are the same in both modes, and specs never branch on
  the mode.
- **API objects** in `e2e/api/` (one class per area, each method naming the screen action it replaces) next to the
  page objects.
- **Sign in through the API, open the browser already signed in.** The sign-in screen keeps its own UI test.
- **Phones:** server state may come from the API; device state (permissions, consent answers, GPS) never does.
- The setup step says how it ran (`SETUP (api) — …`), and the run ledger records the mode.

The full rules: [`templates/e2e/docs/TEST_CODE.md`](../templates/e2e/docs/TEST_CODE.md) §4. A working example:
[`checkout.reach.ts`](../examples/food-delivery/e2e/specs/web/checkout/checkout.reach.ts).

If building a durable state (an approved account) is slow in either mode, the answer is a **Store**, never a
seed.

## State supply: goldens, reachers, Stores, fillers

| Role | What it is | Convention |
| --- | --- | --- |
| **Golden** | The one copy of a workflow's happy path, as a function that drives the UI and returns what it produced | `<workflow>.golden.ts` |
| **Reacher** | Rebuilds a state **fresh, every call**: through the goldens, or the API objects in API-setup mode | `build*()` in `<workflow>.reach.ts` |
| **API object** | API-setup mode: calls the app's own API, one class per area | `e2e/api/<Area>Api.ts` |
| **Relay** | Hands a passed test's result to the one test that goes on with it | `passOn()` / `takeOver()` in `helpers/relay.ts` |
| **Store** | A durable account, saved by the test that proved it, reused below and in later runs | `save*()` / `get*()` in `_store/` |
| **Filler** | Only for an account no test produces: the **one** script that makes it | `_store/fill-*.ts` |

Rules:

1. **The golden is the only copy of a path.** The spec calls it and asserts. A
   downstream reacher calls it as a precondition. Never re-implement a path: two copies drift, and the copy nobody
   asserts on is the one that rots.
2. **A Store is filled by the test that proves the account, as its last line.** The restaurant is saved by the test in
   which the admin approved it. If that test is red, nothing is saved, and everything below is blocked *by that test*: one
   bug, with its name on it. A test that runs alone and finds no saved account makes one.
3. **Only the happy path feeds a Store.** Negative versions end in states nobody inherits.
4. **Durable → Store, consumable → reacher.** A thing the test destroys can never be stored.
5. **Dirties it → mint on the spot.**
6. **Many consumers → Store; one consumer → build inline.**
7. **After a Store, inherit goldens, not more Stores.**
8. **A terminal workflow needs no golden.** If nothing inherits its end state, a golden would be dead code.
9. **Read the verb.** `get*` = Store (saved, reused); `takeOver` = relay (once); `build*` = reacher (fresh). A `*-store` file that exports
   only `build*` is misnamed.

Golden and spec must be separate files: Playwright forbids one test file importing another.

## Running tests in parallel

The idea in one line: **the run follows the lines on the canvas.** Prove the parent once, then run all its children at
the same time.

Say "place an order" is flow A, and ten flows start from a placed order: accept it, reject it, cancel it, and so on.
Those ten don't need each other. They only need A to work. So:

- A's test runs first. The moment it passes, all ten may start together. **One** of them, the golden one, goes on with
  A's order. The others make **their own**, through the app's API: accepting an order uses it up.
- If A fails, none of the ten run. They are reported as **blocked by A**, not as ten failures.
- Flows that have nothing to do with A don't wait for it.
- **Inside a flow it is the same:** each step waits for the step above it. "Pay" goes on with the cart that "enter the
  address" left, and doesn't run when that failed.
- **A step with a data sheet finishes all its rows first.** Only the first row, the normal case, can block what is below.
  A red small row ("phone number too short") stays red and stops nobody.

This is the same in both setup modes. In API-setup mode the ten could still get their order through the API while the
order *screen* is broken, but a state no user can reach isn't worth testing on top of.

### Six principles

Flows and tests are written this way **from the start**; it isn't something to add later.

1. **Every test can stand alone**: it checks only its own records, and makes its own start when nothing was passed on.
2. **The canvas decides the order**: the step above, and what the workflow `requires`, must be proven first. The plan is
   shown to a person before anything runs.
3. **Several workers, one test each.**
4. **`@serial` for a test that changes or counts what everyone shares**: it runs with nothing else running.
5. **The runner makes the order, not the file.** No `describe.serial` or `beforeAll` just to save setup time.
6. **Go on with the result above** on a straight line; make a fresh one where the line splits.

The full wording: [`templates/e2e/docs/TEST_CODE.md`](../templates/e2e/docs/TEST_CODE.md) §5, *Built to run together*.

### Workers, browsers and contexts

| Thing | What it is | Think of |
| --- | --- | --- |
| **Worker** | a separate process that runs one test after another | a desk |
| **Browser** | started once per worker | the computer on the desk |
| **Context** | a private window with its own sign-in | one window per person in the test |

Contexts let **one test** have several people in it. Workers let **several tests** run at the same time.

### The runner

```bash
# the app's address and test logins come from e2e/.env (copy e2e/.env.example once)
node e2e/cuespec.cjs run                           # shows the plan, asks, then runs
node e2e/cuespec.cjs run e2e/specs/web/checkout/   # one folder (or test ids), plus the gates above it
node e2e/cuespec.cjs size-workers                  # how many tests at once can this machine take?
```

A computer that was never measured runs **one test at a time**. After a whole run the runner says so and offers to measure:
in a terminal it asks, and an AI agent passes the question on to you. `size-workers --never` keeps it at one and ends the
offer. The answer counts for this computer only.

`e2e/cuespec.cjs` is a small file that setup puts in your project ([template](../templates/e2e/cuespec.cjs)). It finds
the CueSpec folder on whatever computer it runs on (next to your project, in your home folder, or where `CUESPEC_DIR` says),
so no project file holds its place.

With `run.server` set in the config, the runner starts the app itself and you don't need the address. The Forkful
example does that: `npm run parallel` in `examples/food-delivery/e2e` (install its tests first, see
[the tutorial](tutorial.md)).

On a Windows laptop it can also keep the tests off the slow, power-saving cores while you work in another window. That uses more
battery, so setup asks you first ([11 — Slow runs](11-slow-runs.md)).

It reads the order from the canvas, so nobody writes it down twice:

- A **gate** is the test of the step right before the workflow end that `produces` a state: the **first** id in that
  step's `specRef`. Ids after it (other outcomes, known bugs) don't hold anything up.
- A test starts when the step above it has passed **and** a gate has passed for **every** state its workflow `requires`.
  So a start with four arrows into it waits for four things. If two arrows bring the same state, one of them is enough;
  an arrow that comes back from later in the story (a rejected application that is sent in again) isn't waited for.
- A saved account (a Store) is filled by the test that proves the state it `requires`, so its users wait for that test. If
  a filler script's title names the Store's key, they wait for the filler instead.
- A data sheet's other rows must be done too, but only the first one decides.
- A parent flow with no test yet can't gate anything; the plan says so and looks one level further up. A web + phone
  test can't gate here either, because the engine runs it, not this runner.
- A variant that fails (a declined card) blocks nobody.
- **An ordered file is one unit** (`describe.serial`, `beforeAll`): it runs whole, one test after another, and starts
  when everything **any** of its tests needs is proven. If a step fails, the later steps never run, and neither does
  what depends on them. The same goes for a file with tests that have no id. One more reason to keep tests independent.
- A test that isn't on the canvas waits only for your Playwright setup and filler projects. A test that **is** on the
  canvas waits for a Store only if its workflow `requires` it.
- **A gate is red for a bug you already know?** `--past E2E-21-006` runs what is below it. The gate still counts as red.

**What is missing says itself.** After a full run the runner lists the flows that have no test yet, and the lines on which no
test passes its result on. `node e2e/cuespec.cjs validate` says the same after a change to the flows. And while the tests run, an
open canvas shows it: [Watching tests run](canvas.md#watching-tests-run).

Playwright still runs every test; the runner only decides **when** each one starts. The result is one normal HTML
report, plus one ledger line per spec file, with `BLOCKED` where nothing ran ([08](08-run-ledger-and-triage.md)). When
the run was slower than usual, the runner says whether to suspect the machine or a few tests
([09](09-ci-cd-and-resources.md#one-timing-proves-little)).

**Why not Playwright's own project dependencies?** They work in stages: a whole stage must end before the next one
starts, and one failed test anywhere in a parent project skips every project that depends on it. That is right for
"fill the accounts first" and too blunt for hundreds of flows. A plain `npx playwright test` stays at one worker for
the same reason: on its own it can't know what must be proven first.

**What it costs.** Each group of tests is its own Playwright process, which takes 2–3 seconds to start. With very
short tests on a warm site, plain Playwright with several workers can be faster; what you get for the seconds is the
order, and no pile of false reds under a broken parent.

**Two things to know if your suite already uses them.** In every one of those processes, Playwright's `workerIndex` and
`parallelIndex` start at 0, so don't use them to pick an account: let each test build its own data. And `globalSetup`
runs once **per process**, so put one-time work in a setup project instead; the runner runs that once, first. A
`teardown` project isn't run (the plan says so).

How many workers fit: [09](09-ci-cd-and-resources.md#how-many-tests-at-once).

## Files and names

- **One spec file per flow version**: `NN-<workflow-title>-v<version>.spec.ts`. The title is the workflow's,
  kebab-cased; the `NN-` prefix only orders the run.
- **Test ids** are `E2E-<NN>-<001…>`, in title order. Files of one workflow that share the number `NN` go on
  counting, so an id is never used twice. The ids go into the node's `specRef`.
- **Every spec opens with a header**: objective, the flow and version it implements, roles covered.
- **Step grouping**: wrap the precondition chain in `test.step('SETUP — …')` (`SETUP (api) — …` or `SETUP (ui) — …`
  when a reacher builds it, so the mode shows) and the behaviour in
  `test.step('SUBJECT — …')`, so a red is immediately attributable to setup or subject.

## Hard rules

1. **Assert the intended behaviour, never the observed one.** The flow says what should happen. The DOM tells you
   *how to drive*, never *what to assert*. If the app is wrong, the test is red, and that red is the catch. Never
   pick the buggy path and assert it succeeds.
2. **A correct test, not a green one. Triage every red.**
   - If the test is wrong (a bad locator or assumption, confirmed against the source), fix it, in at most 2–3
     attempts, then ask.
   - If the product is wrong, stop, capture evidence (expected vs actual, trace, screenshot) and report it.
   - Never loosen, skip or work around a real defect.
3. **Locators are read from the component source, never guessed.** Prefer role, label and visible text. Confirm
   the element's position (parent, child, sibling) in the real tree. Assuming the nesting once produced a false
   "environment bug" diagnosis.
4. **Reach and observe like a user.**
   - **Reach:** arrive at the subject through navigation → list → search → row click. Never deep-link to the
     subject's URL: the nav, the list render and the row click are wired things that can break.
   - **The trigger is part of the behaviour.** "Create X" starts by clicking the "New X" button, not by visiting
     `/x/new`.
   - **Observe the persisted, rendered end state:** the right tab, the right status badge, the right attributes.
     A toast is an acknowledgement, not a result. Where cheap, prove the item is under the new tab **and** gone
     from the old one.
   - One **navigation canary** per section proves the chrome once; other tests may start at the list page.
5. **Every affected party, and the whole visible lifecycle.** Assert the actor, each counterparty, and the
   passive or losing party, by name. Assert the tab moves on every side.
6. **An absence check needs a load anchor.** `expect(x).toHaveCount(0)` on a list that is still loading passes
   trivially. First wait for something the viewer **must** see (a decoy they are entitled to), then assert the
   absence. This exact gap once let a leaked row pass while the screen still said "Loading…".
7. **Computed values are asserted exactly, against known inputs.** Use known prices and check the exact total
   (`$31.00`), never just that a total is shown.
8. **No raw error surfaces.** Every error path checks three things: refused, in place with input kept, and a clean
   message that contains the real reason. Read the component's own message property.
9. **Shared component ≠ shared coverage.** Two features rendering the same component have different wiring.
   Each feature owns its own journey test.
10. **No `test.skip` / `test.fixme` for unbuilt behaviour.** Write the step that should work and let it fail.
11. **No fixed waits** (`waitForTimeout`). Wait for a visible element, a URL, or network idle.
12. **Human-eye checks are declared, not commented**:
    `annotation: [{ type: 'manual', description: 'the map renders the courier pin' }]`.
13. **Unique data per run** (random suffixes), so no cleanup is needed and runs never collide. Never wipe shared
    services (e.g. a mail catcher) between tests.
14. **Escalate, don't improvise.** If something can't be driven faithfully (a dead button, a missing path), stop
    and ask. A silent fallback (an API call in the subject or an assertion, or a workaround for a refused setup
    call) is a hidden defect in the test. API calls belong only in a reacher, in API-setup mode.
15. **Ticket references are precise or checked live** (see [03](03-context-for-agents.md)).

## Gates before "done"

1. **Read the code first.** For a re-run or a stale test, list every label and step the test drives and check
   each against the current screens. Fix every mismatch in one pass, then run once. Finding drift one failed run
   at a time once cost six runs.
2. **Independent review.** A fresh agent (no authoring context) tries to refute the test against these rules and
   the flow: locators, intended vs observed, reach and observe, all parties.
3. **Live run** against the real stack, then triage.
4. **Link:** the node gets `status: coded` and its `specRef`.

## Forbidden patterns

- Seeding any state (in either setup mode).
- An "E2E" test that only calls the API, or uses it in its subject or assertions (API calls belong only in
  reachers, in API-setup mode).
- Deep-linking to the subject.
- Asserting only a toast.
- Asserting only the actor's side.
- An absence check with no load anchor.
- "A number is shown" for a computed value.
- An error check that tolerates a raw error.
- `waitForTimeout`.
- `skip` / `fixme` for unbuilt behaviour.
- A guessed locator.
- A test that passes only because another ran first, or that checks "all", "first" or "newest" in a shared list.
- `describe.serial` or a shared `beforeAll` just to save setup time.
- Deferring a journey because "it reuses a component already tested elsewhere".
- Loosening an assertion to get green.
