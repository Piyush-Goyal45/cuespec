# Test code: how tests are built, structured and run

> **Binding** for writing, changing, reviewing, running and triaging any test. The other half is `e2e/AGENTS.md` (what is
> correct, who must see what, coverage, process); read that first. Section and rule numbers are shared by both files, so
> "§5" and "Hard rule 14" mean one thing. *Why two files: together they are more than 60 KB, and an agent that only drafts a flow or
> picks up work read all of it every time.*

---

## 4. Setup modes

A test's **subject** (the behaviour under test) and **every assertion** always go through the UI. What can vary is
how a **reacher** builds the starting state in front of it. The project picks one mode at setup
(`setupMode` in `cuespec.config.mjs`); a run can override it with `E2E_SETUP=api|ui`.

| | **API-setup mode** (recommended) | **Full-UI mode** |
| --- | --- | --- |
| How reachers build a starting state | the app's own API: the same endpoints its screens call | the screens, every time |
| Always through the UI | each workflow's own test (its golden), every subject, every assertion | everything |
| Cost | fast; fits a CI pipeline | slow: every downstream test rebuilds its preconditions through the screens |
| Choose it when | the test machine can call the app's API | there is no API access, or a stakeholder wants strict black-box proof |

Both modes need **only a URL**, and both are end-to-end. The mode is a small choice next to everything else in
this file. Run the suite in full-UI mode on a schedule anyway (nightly or before a release): it catches drift
between what the API accepts and what the screens can actually reach.

**API-setup mode rules** (hard):

1. **Only the app's own API.** The endpoints the app's own screens call, signed in as the same kind of user. Never
   the database, never a test-only or internal endpoint the UI doesn't use. *Why: an endpoint that skips the
   business rules is seeding with extra steps.*
2. **Parity.** Every API reacher names the UI test that proves the same state is reachable through the screens
   (the test of the golden it replaces), and that test must exist and pass. No parity test → the reacher runs
   through the UI in both modes until one exists.
3. **Only reachers switch.** Goldens, page objects and specs are identical in both modes. A spec never branches on
   the mode. Stores may be filled through the API too; the same parity rule applies.
4. **API objects, not raw calls.** API calls live in `e2e/api/`, one class per area (`OrdersApi.placeOrder()`),
   each method naming the screen action it replaces ("= checkout → Pay"). Specs never call the API.
5. **A refused setup call throws.** It is a blocked test (setup failure), not a finding. Never retry it, never
   work around it.
6. **Sign in through the API, then open the browser already signed in** (the app's cookie or token, Playwright's
   `storageState`). The login rules still run; only the clicks are skipped. The sign-in screen keeps its own UI
   test.
7. **Know what API setup skips:** logic that lives only in the screens (defaults a form fills in, values the
   client computes, client-side checks). When a downstream test depends on one of those, that precondition is
   built through the UI.
8. **Phones: server state through the API, device state never.** A load assigned to a driver or an order made
   ready can come from the API. Permissions, consent answers, GPS, the offline queue and the keyboard stay with
   the engine and the phone helpers (`MOBILE_SCRIPT_AUTHORING.md`).
9. **Say how it ran.** A reacher-built setup step is labelled with the mode (`SETUP (api) — a placed order`), and
   the run ledger records the mode of every run.

---

## 5. Run model: a portable black-box client

- **The runnable suite needs only URLs.** At run time it has no source access, no database access, no internal
  services. Authoring and tracking tools may read the repo; the run itself must not. *Why: it forces honesty.
  No database means no seeding; only a URL means a true black box.*
- **Build only; never tear down.** Every entity is uniquely named per run, and one workflow's output is the next
  one's input, so leftovers are harmless. Never wipe shared services (the mail catcher, file storage, a shared
  database): other runs and other people use them. Filter by your own unique recipient or name instead.
- **Namespace every test entity** with an identifiable stamp: emails on a test domain, names and references
  prefixed `E2E-<spec>-<run>-…`. It makes scoped assertions possible and lets a deployed environment be purged.
- **Assert only your own entities.** The page renders the same with 1 row or 500. Assert about the specific
  identities under test (our connected restaurant is offered; our unconnected one is not), never about list size
  or "the first row".
- **Vary every value that sits behind a uniqueness rule**, not just the email. *Why: a golden invited a user with
  a hardcoded phone number; phone was unique, so the test could pass exactly once per database and died on every
  later run with a duplicate-key error.*
- **One target per run.** All `E2E_*` URLs point at the same environment: never a local web app with a remote API
  or mail catcher, or the reverse. Two kinds of address in `e2e/.env`? Add a check to `playwright.config.ts` that refuses to start. *Why: a half-switched run used the
  deployed web app with the local mail catcher; the verification email "never arrived" and the report blamed
  the product.*
- **Environment-scope tags.** Each spec declares where it may run: `@env:all` (benign, create-only, namespaced:
  safe even on production) or `@env:dev-only` (mutates global state: terms, settings, impersonation, suspension).
  On a target where only some may run, choose them with plain Playwright (`--grep @env:all`); the parallel runner
  doesn't look at this tag. Write the spec once; the tag says where it may run.
- **Persisted state is a claim about a database you don't control.** Before reusing or resuming from a Store,
  check it is still alive (sign in). "Dead" means **refused** (401), not "any failure": a 500 during a database
  restart must stop the run, not trigger a rebuild of the whole cast. Name persisted files per target
  (`connected-cast.local.json`, `…dev.json`). Keep allocation ledgers (e.g. a pool of real registration numbers)
  **on disk**: Playwright gives each test file a fresh module registry, so an in-memory counter restarts in every
  file. *Why: a stored cast named five accounts that had been deleted on the server; 12 tests failed at the
  sign-in form and read as a product bug.*

### Built to run together

Many tests run at the same time, so every flow and every test is written for that **from the start**. Five
principles, the same in both setup modes:

1. **Every test can stand alone.** It checks only its own records, and it can always make its own starting state, also
   when it normally goes on with another test's result (principle 6). The question to ask: *would it still pass alone,
   last, and next to any other test?* So: no count of "all orders", no "first row",
   no "newest email" (filter by your own recipient). *Why: in the example suite's first real run, a page object read
   every email in the shared inbox, so a test could pick up another test's email.*
2. **The canvas decides the order. Prove the parent once; its children then run together.** A state is proven by its
   **gate**: the test of the step right before the workflow end that `produces` it. The moment a gate passes, every
   test that needs that state may start, without waiting for anything unrelated. If the gate fails, everything below
   it is **BLOCKED**: it doesn't run and isn't counted as a red. This holds in API-setup mode too: a state the
   screens can't reach today isn't worth testing on top of.
   - **Inside a workflow too:** a step waits for the step above it. "Verify the email" doesn't run when "sign up" failed.
   - **A step with a data sheet finishes all its rows first.** Only its **first row**, the normal case, can block what
     is below. A small row that fails stays red and stops nobody: one wrong message shouldn't hide the rest of the app.
3. **Several workers, one test each.** A worker is its own process with its own browser. The people inside one test
   (customer, restaurant, courier) are browser **contexts**, all open at the same time; they are not what makes tests
   run in parallel. The number of workers is **measured per machine**, never guessed (§13).
4. **`@serial` = runs with nothing else running.** For a test that changes or counts what everyone shares: a
   platform-wide setting, "the list is empty", a suspended shared account. First try to give the test its own
   account; `@serial` is the last resort, because the whole run stops for it.
   `test('E2E-…', { tag: '@serial' }, async (…) => { … })`
5. **The runner makes the order, not the file.** `test.describe.serial` is only for a journey whose order *is* the
   subject (post → bid → award); such a file runs as one unit. Never use it, or a
   shared `beforeAll`, just to save setup time: one failure then skips the rest of the file, and the file can't be
   split over workers. In API-setup mode each test builds its own start. In full-UI mode a slow start may be shared
   in `beforeAll` when every test only **reads** it. *Why: about half of the original project's web spec files ran in
   a fixed order, so one red could hide every test after it.*
6. **Go on with the result above, as the line on the canvas says.** On a straight line the next test takes over what the
   test above made: the same account, cart or order. Where the line splits, **one** test (the golden one) takes it over
   and the others make a **fresh** one through their reacher, which by then stands on a proven screen path.
   - `passOn('placed-order', order)` is the **last** line of the giving test, after every assertion.
     `takeOver('placed-order')` gives it to one test, once; `null` means "make your own": `takeOver(…) ?? (await build…())`
     (`e2e/helpers/relay.ts`). So the test still runs alone, in UI mode, or as a retry.
   - Name it after the line: the state between two workflows, or the card above inside one.
   - The first step says where the start came from: `SETUP (goes on) — a placed order, from the test above`, or
     `SETUP (api) — a placed order, a fresh one`.
   - You decide which tests need a fresh one. Ask: *does this test use it up, or change it for its neighbours?* (An order
     that gets rejected, a restaurant that gets a dish.) Then it is fresh.
   - Browser-only state (a cart kept in the tab) travels with it: pass the tab's storage on too.

**What the runner reads, so keep it true:**

- **`specRef`: the gate's id comes first** on the step before a producing end. An outcome with a known bug gets its own
  id **after** it, so a known bug doesn't block everything below.
- **`requires` on the start lists every state the test uses**, including the bystander from a Store ("the other
  restaurant must not see it"). *Why: an example test signed in a saved bystander its flow never declared, so it was
  planned before the saved accounts existed.*
- **A Store `requires` the state whose test saves it** ("saved restaurant" requires `approved-restaurant`): its users wait
  for that test. Is there more than one way to that state, and must only one of them fill the Store? Give the ends
  different state names. If a filler script fills it instead, the filler test's title names the Store's key.
- **No circles.** A workflow can't require the Store that its own result fills. Usually it needs it for a bystander
  only: use another one that doesn't come from this workflow. *Why: in the example, "the admin approves a restaurant"
  needed a saved restaurant just to show that it sees nothing. One that also waits for review does the same job.*
- **Never pick an account by `workerIndex` / `parallelIndex`.** The runner starts several Playwright processes, and
  each one counts from 0. One-time preparation goes in a setup project, not in `globalSetup` (that runs per process).
- **One phone runs one test at a time.** Cross-device tests go through the engine, not this runner.

---

## 6. State supply: goldens, reachers, Stores, fillers

| Role | What it is | Convention |
| --- | --- | --- |
| **Golden** | the only copy of a workflow's happy path; drives the UI and returns what it produced | `<workflow>.golden.ts` |
| **Reacher** | rebuilds a state **fresh, every call**: through the goldens (UI) or the API objects (API-setup mode) | `build*()` in `<workflow>.reach.ts` |
| **API object** | API-setup mode only: one class per area calling the app's own API; each method names the screen action it replaces | `e2e/api/<Area>Api.ts` |
| **Relay** | hands a passed test's result to the one test that goes on with it | `passOn()` / `takeOver()` in `e2e/helpers/relay.ts` |
| **Store** | a durable account, saved by the test that proved it, reused by every test below | `save*()` / `get*()` in `e2e/specs/_store/` |
| **Filler** | only for an account that no test produces: the **one** script that makes it | `e2e/specs/_store/fill-*.ts` |

**Read the verb:** `get*` = Store (persisted, reused). `takeOver` = relay (once). `build*` = reacher (fresh). A file named `*-store` that
exports only `build*` is not a Store; rename it and file it beside the workflow it walks.

1. **The golden is the only copy of a path.** The spec calls it and **asserts**; a downstream reacher calls it as a precondition. Never re-implement a path: two copies drift,
   and the copy nobody asserts on is the one that rots. An API reacher is not a second copy of the UI path: it is
   the API twin of the golden, tied to it by the parity rule (§4).
2. **A Store is filled by the test that proves the account, as its last line.** The customer is saved by the test that
   verified their email, the restaurant by the test in which the admin approved it. So a saved account is always one the
   screens can really make today. If that test is red, nothing is saved and everything below is **blocked by it**, with
   its name on it: the report shows one bug, not a broken setup. `get*` also works without that test (one test alone, a
   cleared database): it checks that the saved login still works, and otherwise makes one with the reacher and saves it.
3. **Only the happy path feeds a Store.** Negative versions end in states nobody inherits.
4. **Durable → Store; consumable → reacher.** Durable: reusing it doesn't change it (a login, an approved
   account, a saved address). Consumable: the workflow destroys it (an order that is placed → accepted →
   delivered). A consumable can **never** be a Store: the first test to consume it ruins it for every sibling.
5. **Dirties it → mint on the spot.** If a workflow changes an identity so a sibling version would start unclean,
   it mints its own through the reacher and never reads the Store. A section whose subject *is* a state change
   (a handshake, a connection) dirties by definition and reads no Store at all.
6. **Many consumers → Store; one consumer → build inline.** A Store exists to amortise an expensive build.
7. **After a Store, inherit goldens, not more Stores.** A Store is the root of a chain, entered once. Add a
   second Store only where the starting state genuinely differs **and** is durable.
8. **A Store declares built-by-us or provided-to-us, and it must be true.** A Store whose data says "provided"
   while its flow says "built" is a lie that survives until someone traces it.
9. **A terminal workflow needs no golden.** If nothing inherits its end (a rejected application, a failed
   sign-in, a blocked gate), writing a golden for it is dead code.
10. **Golden-path preconditions.** Build scenery through the **least-gated, most robust** route (an open posting,
    a plain order); a **variant** route is used only by the spec whose subject it is. *Why: then a bug in a
    variant reds only the specs about that variant, not every spec that happened to use it as setup.*
11. **Reachers follow only the canonical path**, so the chain of preconditions stays acyclic: no loops, no
    endless setup.

**The flow says what the product does; the scripts say who builds it.** If four routes reach "approved account",
all four ends say so in the flow (product truth). Exactly **one** test fills the Store, so that end has its own handle
name (`approved-restaurant` beside `auto-approved-restaurant`); the other routes assert their own end and save nothing. A handle is a stop marker for the walk that
rebuilds preconditions, not a write instruction.

**Setup failure ≠ assertion failure.** When a precondition golden throws, every test behind it is **blocked**, not
failed: report one root ("`placeOrder` broke → 14 tests blocked"), not 14 regressions. The parallel runner does this
for you: it doesn't start what stands on a failed gate (§5). Accept the cost: while a root is red, the tests behind
it are blind. Fix the root first.

---

## 7. Spec structure

- **Twin files per workflow.** `<workflow>.golden.ts` (a plain module, not a test: one async function per
  happy path, importing the upstream golden for its own precondition) beside `NN-<workflow>-v<version>.spec.ts`
  (the tests). *Why the twin: Playwright forbids one test file importing another.* Reachers (`build*`, both
  setup modes behind one name) live in a third file, `<workflow>.reach.ts`.
- **One spec file per flow version**, not per node and not per workflow. Nodes that lead to the same end share
  that version's file. A workflow with N ends is N files.
- **The file name is the flow name**: the workflow title, kebab-cased, plus `-v<version>`, verbatim from the
  canvas. Never an invented shorthand. Adding a version or an edge case means adding the matching file.
- **`NN-` is ordering only.** Playwright discovers files alphabetically, so the prefix makes the suite read in
  flow order. Numbers are contiguous: when a spec is removed or renamed, close the gap. Cross-device trios are
  named after the workflow without `NN-`.
- **Test ids:** `E2E-<NN>-<NNN>`, three digits, from `001`, in top-to-bottom order; files that share the number `NN` (versions of one workflow) go on counting, so an id is never used twice. The rows of a data sheet step over the numbers of the file's other tests: a
  row added at the end gets a free number, and no existing test changes its own. The
  same id goes on the canvas node's `specRef`.
- **Every spec opens with a header comment:** the id and flow name, the canvas path and version, the start's
  `requires` and the end's `produces`, the roles covered, every known bug it holds red (P-/H- id + ticket with
  exact title and state), and anything a reviewer must know (stubs used, manual checks).
- **Titles state the end state**, never the request: `E2E-21-003 · declined card — order not placed, cart kept,
  clean message`.
- **Step grouping:** wrap the precondition chain in `await test.step('SETUP — …')` (`SETUP (api) — …` /
  `SETUP (ui) — …` when a reacher builds it, §4 API rule 9), the behaviour in
  `test.step('SUBJECT — …')`, and each other party's checks in `test.step('AFFECTED — <party>: …')`. In UI mode
  and the trace viewer the setup folds into one line, and a red is immediately attributable to setup, subject
  or a party.
- **Import `test` / `expect` from `e2e/fixtures`**, never from `@playwright/test` directly. Identities and
  shared setup come through fixtures.
- **Page objects** in `e2e/pages/`: one class per screen, queries by role / label / visible text, methods named
  as user actions (`placeOrder`, not `clickButton3`). Helpers in `e2e/helpers/`.
- **Each extra browser context is named for its actor** (`customerCtx`, `restaurantCtx`) with a step saying "new
  context for <role> opened as <identity>".
- **Human-eye checks are declared, never commented.** Where automation stops (a map renders, a layout looks
  right), assert what the data allows, then add `annotation: { type: 'manual', description: '…' }`. A tracker
  can list them; a `//` comment is invisible.
- **Data-driven tests (loopers).**
  - **One CSV sheet per looper**, next to the flow: a **baseline** (one valid value for every field the workflow
    fills) plus a **cases table**: `id · field · value · kind · expected · expectedMessage`.
  - Each case is the baseline with **one** field swapped (the single-fault rule: every bad field is reached,
    attributable, and the whole defect map shows in one run; an all-bad row masks everything after the first
    rejection).
  - `kind` ∈ `positive-baseline` · `complex-but-valid` · `empty-required` · `whitespace-only` · `type-mismatch` ·
    `boundary` · `over-length` · `format-invalid` · `duplicate` · `complex-char-reject`. A complex value the
    field should **accept** (emoji, accents, another script) is a positive case.
  - Awkward inputs come from **one shared registry of hostile strings** in code (emoji, zero-width, right-to-left,
    10 000 characters, control characters, script-like text), referenced from the sheet by name
    (`@evil:zero-width`). Pasting raw hostile bytes into a spreadsheet mangles them.
  - **Read the sheet synchronously at the top of the file**, then `for (const c of cases) test(...)`: Playwright
    registers tests in a discovery pass, and async data arrives after it, registering zero tests.
  - **The loader is the one doorway for untyped data**: parse and validate every row and fail loudly before any
    test runs; typed objects out (no `any`).
  - Assert the app's **real** messages, read from the component or validation code, never the sheet author's
    paraphrase. A fault the UI physically prevents is not a case: exclude it and say why in the flow notes.
  - **Soft-collect** a looper's rows so one known red never hides the rest of the matrix.

---

## 8. Hard rules for test code

### Locating and reaching

5. **Locators come from the component source.** Read the real component: role, accessible name, and its
   position in the tree (parent, child, **sibling**). Prefer `getByRole(name)`, `getByLabel`, visible text over
   structural chains like `.filter({ hasText }).last().getByRole(...)`. Test ids only where one already exists
   and nothing semantic works. *Why: an assumed nesting once produced a false "environment bug" diagnosis.*
6. **Reach like a user: navigation is behaviour under test, not free setup.** Arrive at an entity the way a user
   does: section nav → list → search or filter → **click the row**. The nav link, the list render and the
   row → detail click are wired things that can break.
   - **Never deep-link to the subject** (`page.goto('/orders/<id>')`). Opening the **list page itself**
     (`goto('/orders')`) and then searching and clicking is allowed.
   - **The affordance that starts a behaviour is part of it.** "Create X" starts by clicking the **New X**
     button; `goto('/orders/new')` is forbidden for a create test. Same for Post, Invite, Add.
   - Deep links are allowed only for a **guard canary** (there is no entity to navigate to) and for scenery that
     is not the subject and whose placement the test does not assert.
   - **One navigation canary per section** walks the chrome once (section → list → row → detail, section → New);
     other tests in that section may then start from the list page.
7. **Observe like a user: deep end state, read off the screen.** A toast is a request acknowledgement, not
   persisted state; an API echo is not what the user sees. Assert the entity under the **right tab**, with the
   **right status**, carrying the **right attributes**, in the rendered list **and** detail. Where cheap, prove
   the partition on both sides: present under the new tab **and** gone from the old one.

### Lists

12. **Collection visibility is proven, not assumed.** A list test builds **≥ 2** distinct entities and asserts
    all are present by name. Reach a target by search or filter, never by walking pages.

<!-- the numbers in between are in the other file -->

14. **Absence checks need a load anchor.** `toHaveCount(0)` / `not.toBeVisible()` on an async list passes
    trivially while it is still loading or empty. First wait for something the viewer **must** see (a decoy or
    peer entity they are entitled to), then assert the absence. Prefer a decoy over an empty-state message:
    UI-built rows accumulate, so "empty" is unreliable. Build an `expectAbsentAfterLoad({ anchor, subject })`
    helper that **requires** the anchor, and lint against bare absence checks in specs. *Why: "not shown" passed
    against "Loading…" while the leaked row rendered a second later; the leak was missed.*

### Values and errors

17. **Computed values are asserted exactly, against known inputs.** Totals, counts, minimum / maximum / average,
    ratios, rollups: build known inputs and assert the exact rendered output (`Subtotal $24.00 · Delivery $3.50
    · Total $27.50`), never merely that a number appeared. Presence is not correctness.
18. **Verify where each value is computed before asserting a relationship between two values.** A preview
    computed in the browser and a result computed on the server are different code; asserting that one mirrors
    the other tests an invariant that doesn't exist. Test each at its own place.
19. **No raw error surfaces.** Every error a user can see must be a clean, human message. Every error path
    asserts all three:
    - **Refused:** the bad input or action is not accepted.
    - **In place:** the reason appears on the same screen, inline or as a banner, with the form and the user's
      input **kept**. A failure that wipes the form or replaces the screen is a bug.
    - **Clean and meaningful:** read the component's **own message** (not a loose text search) and assert it
      contains the **real reason** and **no raw markers**: exception class names, stack frames, bare status
      codes, database or validation-library text, developer error ids, or a generic "Something went wrong"
      standing in for a real reason.

    "An error is shown" is never enough: it greenlights a raw leak. A **generic technical message in a clean
    banner** ("Request failed validation") is still a bug: assert the field-specific message and let it red.
    Include rows whose value **reaches the failing layer**: a looper that only trips client-side checks never
    reaches the server, so a server-side leak stays invisible.
20. **Notifications: assert every one the event should send,** to every recipient, on every channel the matrix
    names (in-app, email via the mail catcher's API, push), and that nobody else got it. Count them: a flow that
    sends two emails where one is expected is a finding.

### Reading the code

26. **Verify recipients, exact status labels and gate conditions in code** before asserting them. The intent
    comes from the source of truth; the mechanics you assert against (which party, the exact text, what unlocks
    a gate) are read from the code, never from a plan document or a guess.
27. **Read the code before re-running a stale test.** When product code may have moved: `git log` the screens the
    test touches since it was last green, map every step to the current labels and flow, fix every mismatch in
    one pass, then run once. Read the product at the **target branch** (fetch first), not your working branch.
    *Why: six failed runs each found one renamed button; reading first would have found all six at once.*

### Discipline

28. **No `test.skip` / `test.fixme` for unbuilt or broken behaviour.** Write the step that should work and let
    it go red. Known limits live in P-* and H-* entries, never in skips.
29. **No fixed waits** (`waitForTimeout`). Wait for a visible element, a URL, a response, or a polled condition.
    **And fail fast.** A failing check waits its whole limit (15 s here), and soft checks add up. So the first check on a
    screen waits for either outcome, with the normal limit; the soft checks on that same, settled screen get 2 seconds:
    ```ts
    const settled = expect.configure({ soft: true, timeout: 2_000 });
    await expect(page.refusal.or(header.signedInAs)).toBeVisible(); // the app has answered, right or wrong
    await settled(page.refusal).toHaveText('This link is not valid.');
    await settled(header.signedInAs).toHaveCount(0);
    ```
    Something that arrives later (an email, another person's screen) keeps the normal limit. *Why: a test with five soft
    checks took 78 seconds to go red, and the whole parallel run waited for it.*

<!-- the numbers in between are in the other file -->

32. **No environment-name branches.** Tests exercise the production path; differences come only from injected
    config (`E2E_*` env). Never `if (env === 'dev')` in a test or helper.
33. **Typed code.** No `any`. Types in a sibling `types.ts`. Untyped outside data (sheets, API responses in
    helpers) is parsed at the boundary.
34. **Tests are independent, inside a file and across files** (§5, *Built to run together*). A fixed order inside
    one file is allowed only when the order itself is the subject. A test that goes on with another one's result takes it
    over through the relay, and makes its own when there is none. Run such an ordered file whole, never a single grepped test that silently depends
    on an earlier one.

---

## 13. Running

- **Stack under test:** `<how to start the database, server, web app, mail catcher, stubs; ports>`. Check every
  port is listening before a run.
- **Address and test logins** come from `e2e/.env`; a variable set on the command line wins over it. Never commit, print
  or quote that file.
- **CueSpec's tools** run as `node e2e/cuespec.cjs <tool>`. Never write CueSpec's own folder into a file,
  note or script: it is different on every computer. *Why: in a trial the folder ended up in three project files; on any other
  computer the run history would have stopped.*
- **Web, one file you are working on:** `cd e2e && npx --no-install playwright test <file>`, one test at a time, gates ignored. UI
  mode for watching or debugging: `npx --no-install playwright test --ui`. Run both inside `e2e/`: elsewhere there is no
  local Playwright, and `npx` would run another version that finds no tests. `E2E_SETUP=ui` or `=api` overrides the setup mode for one
  run (§4); schedule a full-UI run nightly or before a release.
- **Web, everything else:** `node e2e/cuespec.cjs run [ids or folders]`, many tests at once. With
  `run.server` set in `cuespec.config.mjs` it also starts the app. It reads the canvas and prints **what runs right away and what each gate unlocks**. Nothing has run at that point.
  **Show that plan to the person.** They already asked for this run? Start it with `--yes`. Otherwise wait for their OK.
  - `✓` passed, `✗` failed, `⊘` blocked by a failed gate.
  - A gate that is red for a **known** bug: `--past <gate id>` runs what is below it. The gate still counts as red.
    Ask before using it, and name the bug.
- **How many at once:** `node e2e/cuespec.cjs size-workers` measures this machine once (time, memory, CPU at
  1, 2 and 4 workers) and saves the answer; `run.workers: 'auto'` uses it. Unmeasured = 1, and the runner offers to measure
  after a whole run: pass that on to the user (a no: `--never`). `E2E_WORKERS=<n>` or
  `--workers <n>` overrides it. Measure again on every new machine, including the pipeline's.
- **"Slower than usual" at the end of a run:** many tests = suspect the computer or the app's server, and run again. A
  few named tests = look at what they touch. Never judge a change by one timing: compare several runs, old and new in turns.
- **Windows laptops:** tests can land on the slow, power-saving cores when the user works in another window (35 s became
  75 s). The parallel runner prevents that where the user said yes to `run.fullSpeed`
  (it uses more battery). Plain `npx playwright test`, UI mode and the
  phone engine don't: there, keep the window the run was started from in front.
- **Cross-device:** `node e2e/cuespec.cjs engine <recipe.orch.mjs>` (phone attached, awake,
  unlocked).
- **Traces:** keep `trace: 'on'` in the config for triage. With plain Playwright a big batch
  can run with `--trace off`; then re-run each red with traces on. The parallel runner doesn't take that option.
- **Long batches:** if a command may only run for so long, split the run: by folder or id with the parallel runner
  (`node e2e/cuespec.cjs run e2e/specs/web/checkout/`), or with `--shard=N/M` or `--grep "E2E-NN-0XX"` in plain Playwright.
  Run long batches in the background, write a summary file, and keep `PROGRESS.md` current.
- **After a database reset** do nothing: saved accounts that no longer sign in are made again. With a filler script, run
  it first.
- **Before trusting a batch, check free disk and memory.** A full disk kills tests late, for unrelated-looking
  reasons, and no log mentions space. *Why: two phone batches scored 8/25 and 3/30; both numbers were void.*
- **Rule out environment false-reds first:** a stub not running, a Store cold or stale, the mail catcher
  unreachable, a trace-file write error. A NEW finding is an unexplained red at a verdict.
- **Run ledger:** `e2e/run-ledger/runs.jsonl` keeps one line per run (verdict, per-case results, why it failed,
  the product commit it tested). `results/` is disposable: run `node e2e/cuespec.cjs backfill`
  before clearing it, and `node e2e/cuespec.cjs status` to see where every flow stands, including flows never run.
- **Triage summary:** every run ends with `N BROKEN · N VERDICT`. Read that.
- **After a product change:** `node e2e/cuespec.cjs pack --from <last verified> --to <new>`, then the
  impact-predictor agent (prediction written down **before** anything runs), then `node e2e/cuespec.cjs related-specs --pack <pack>`, then run
  those specs against the new code. Don't read the whole diff by hand.
- **Quality gate, in order:** format → lint → typecheck → the affected specs.

---

## 14. Forbidden in test code (rejected in review)

**State**
- Seeding any state, calling a test-only endpoint, or writing to the database (in either setup mode).
- An API reacher with no parity test; a spec that branches on the setup mode; an API call in a test's subject
  or assertions; device state (permissions, consent, GPS) set through the API.
- A Store saved before the last assertion, or by a test that doesn't prove the account; a consumable stored; a Store reused where the workflow dirties it; a redundant Store;
  a path re-implemented instead of calling its golden.
- Using a variant route as setup for a spec whose subject is something else.
- A hardcoded value behind a uniqueness rule; a global wipe of a shared service.

**Running together**
- A test that passes only because another one ran first; a check on "all", "first" or "newest" in a shared list.
- `describe.serial` or a shared `beforeAll` used only to save setup time.
- `takeOver` without a fallback; two tests that take over the same result; `passOn` before the last assertion.
- A test that uses up a saved account or a neighbour's result instead of making a fresh one.
- A test that changes or counts shared things without `@serial`; `@serial` where its own account would do.
- A Store account or state used by a test but missing from its workflow's `requires`.
- A known-bug id written before the gate id in `specRef`.
- Running the parallel plan with `--yes`, or past a red gate, before a person has seen it.
- Lowering the worker count to hide a test that fails next to others: find what they share.

**Reaching and asserting**
- An "end-to-end" test that only calls the API.
- Deep-linking to the subject, or to the create route of a create test.
- Asserting only a toast, an API echo, or a single badge when the end state is tab + status + attributes.
- Asserting only the acting side; dropping the counterparty or the losing party; one side of a tab move.
- A scoped surface proven on the positive side only.
- An absence check with no load anchor.
- "A value is shown" for a computed value; a cross-value relationship asserted without checking provenance.
- Tolerating or asserting a raw error; "an error is shown" as an expectation.
- A list test with one entity.
