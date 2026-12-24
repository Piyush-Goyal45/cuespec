# e2e — end-to-end QA contract (agent instructions)

> **Binding** for every task under `e2e/` and the phone test scripts: running a suite, drafting a flow, writing or
> editing a test, a page object, a golden, a Store, diagnosing a red, filing a bug from a test. Read the routing
> table first, every time. No deviation. If a rule here is wrong, **fix the rule in the same change**; never
> bypass it quietly.
>
> Every rule carries the incident that installed it (*Why:*). Read the reason, not just the rule: a rule without
> its reason gets "optimised" away by the next reader, and then the incident happens again.
>
> Replace every `<…>` with your project's facts, and swap the example actors (customer, restaurant, courier,
> admin) for yours. Delete this quote block when done.

---

## 1. Routing: read before touching anything

**Always (any e2e task):**

| File | Governs |
| --- | --- |
| `e2e/CLAUDE.md` (this file) | the method, run model, state supply, spec structure, hard rules, forbidden patterns |
| `e2e/docs/DECISIONS.md` | what the humans decided, dated. **Beats every document.** |
| `e2e/docs/PRODUCT_CONSTRAINTS.md` | known **product** limits (bugs, unbuilt surfaces), numbered **P-1…** |
| `e2e/docs/HARNESS_CONSTRAINTS.md` | known **harness** limits (what the suite cannot reach yet), numbered **H-1…** |

**Then, by target:**

| Target | Read |
| --- | --- |
| a flow (`e2e/data/**`) | `e2e/docs/FLOW_AUTHORING.md` |
| a web test (`e2e/specs/web/**`) | `FLOW_AUTHORING.md` + `e2e/docs/DEFERRED_COVERAGE.md` |
| a phone or cross-device test | `e2e/docs/MOBILE_SCRIPT_AUTHORING.md` (the Flutter mirror of this file) + the above |
| a stub, fake or bypass | `e2e/docs/TEST_WORKAROUNDS.md` |
| anything about notifications | `<path to the notification matrix>`: **the truth for which event tells whom, on which channel** |
| the business rules of a feature | `<paths to SOW / requirements / user stories / designs>` |
| resuming long work | `e2e/docs/PROGRESS.md` |

The two constraint files number independently (P-* and H-*) precisely so a bare "C-6" can never mean two
things. **Always cite the file and the id.** *Why: in the original project two constraint files used the same
`C-N` scheme, eleven numbers existed in both with different meanings, and citations silently pointed at the
wrong entry.*

---

## 2. The method (in order, no skipping)

1. **Flow first.** Draft or update the flow on the canvas (`e2e/data/`), following `FLOW_AUTHORING.md`. Every new
   or changed node gets `review: "<why>"`.
2. **Human review.** Wait for approval on the canvas. **Never write test code from an unreviewed node.** A node
   with a `review` flag is not approved.
3. **Read the code.** Trace the real path for every step: UI control → UI data module → server handler → guards
   and status rules → what is saved. Read the exact labels and messages from the components. (Hard rule 25.)
4. **Write the test** from the approved flow: golden, spec, page-object additions, reacher (both setup modes, §4),
   Store use (sections 4–7).
   Set the node's `specRef` and `status: coded`.
5. **Independent review.** A fresh agent with no authoring context tries to prove the test wrong against this
   file and the flow, and reports file:line findings. Fix what it finds.
6. **Live run** against the real stack. **Triage every red by how it died** (Hard rule 2).
7. **Docs ship with the change.** Ask *"what did I just make untrue?"* and fix it now (section 10).

**Working style.** Step by step, each step approved. Never edit product code (`<web app folder>`,
`<server folder>`, `<phone app folder>`): QA work stays in `e2e/` and the phone test folder. Blocked, or about to
deviate from what was agreed? Stop and ask (Hard rule 30).

---

## 3. Source of truth: who decides what "correct" means

1. **Human decisions** (`DECISIONS.md`) > **business documents** (SOW, requirements, matrices, designs) >
   **code**.
2. Code tells you **how to drive** the app and reveals **extra cases**. It never tells you **what is correct**.
   Reading the code and asserting what it does is asserting observed behaviour (Hard rule 1).
3. Every intended outcome **cites its source** in the node's notes: a decision (dated) or a document section.
   No source → don't assert it: ask.
4. **Where a business document and the code disagree, the document wins and the test ships correct-red** until a
   human decides otherwise. *Why: in the original project, notification recipients were first asserted from the
   server's `notify()` call. That asserted the bug: the matrix said the reviewer must be told, the code told the
   submitter.*
5. **Assumptions are questions**, never flow steps. Write the question, the options and your recommendation.
6. **A state only seed data can produce is not a case.** Ask: *"could a brand-new real user get into this
   starting state through today's UI?"* If only pre-feature or seeded demo data is in that state, the case is
   unreachable: drop it, and raise it as a note if it matters. Seeded demo users are still fine as ordinary
   actors for states any real user can reach.

### User's eyes × code truth

Frame every test and every analysis as **a real user operating the screens**: reason from what they see and do,
and what they would reasonably expect, never from the API or database shape. Complete QA needs both inputs:
**(1) the intended behaviour and every way a real user could exercise, misuse or defeat it**, imagined from the
UI, and **(2) the code**, read not only to drive the named test but to **surface cases nobody listed**.
*Why: a form pre-filled the user's legal name from a guess based on their email, autosave silently ignored an
emptied field, and the submit check was therefore always satisfied, so a user could finish sign-up without ever
entering their real name. No business list named that case; it showed only when "what does the user see?" was
crossed with a code trace.*

---

## 4. First principle: never seed; set up through the UI or the app's own API

**Never seed.** No writes to the database, no test-only endpoints, no hand-built state. The state above a test is
itself a tested workflow. If you catch yourself about to write to the database or call an endpoint the app's own
screens never call: stop. You want a reacher or a Store.
*Why: seeded rows skip the side effects a real user's path triggers (history rows, notifications, linked
records). Seeded tests passed while real users were blocked, and seeds that wrote one half of a two-sided record
produced states the app itself could never create.*

### Setup modes

A test's **subject** (the behaviour under test) and **every assertion** always go through the UI. What can vary is
how a **reacher** builds the starting state in front of it. The project picks one mode at `/cuespec:start`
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

**The only givens** are identities the environment must provide because no sign-up UI exists for them (the first
platform admin, an operator account). Declare each as a **provided** Store; credentials come from env, never
from files in git.

**Workarounds live at the environment boundary, never inside the app.** When a dependency cannot be driven
(a government registry needing a VPN, a camera on a headless phone, GPS on an emulator, a broken upload widget),
replace **only that external service, sensor or widget at its boundary** and keep the whole user-facing flow and
the real server logic above it. Every workaround is listed in `TEST_WORKAROUNDS.md` with what is faked, what
stays real, and why, for human sign-off. A workaround that replaces a **broken product widget** still drives and
asserts that widget first (correct-red), then bypasses it only for the steps after.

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
- **One target per run.** All `E2E_*` URLs point at the same environment; the config refuses to start when the
  web app is local and the API or mail catcher is remote (or the reverse). *Why: a half-switched run used the
  deployed web app with the local mail catcher; the verification email "never arrived" and the report blamed
  the product.*
- **Environment-scope tags.** Each spec declares where it may run: `@env:all` (benign, create-only, namespaced:
  safe even on production) or `@env:dev-only` (mutates global state: terms, settings, impersonation, suspension).
  The runner greps by its target. Write the spec once; the tag controls where it runs.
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

1. **Every test stands alone.** It builds its own starting state and checks only its own records. The question to
   ask: *would it still pass alone, last, and next to any other test?* So: no count of "all orders", no "first row",
   no "newest email" (filter by your own recipient). *Why: in the example suite's first real run, a page object read
   every email in the shared inbox, so a test could pick up another test's email.*
2. **The canvas decides the order. Prove the parent once; its children then run together.** A state is proven by its
   **gate**: the test of the step right before the workflow end that `produces` it. The moment a gate passes, every
   test that needs that state may start, without waiting for anything unrelated. If the gate fails, everything below
   it is **BLOCKED**: it doesn't run and isn't counted as a red. This holds in API-setup mode too: a state the
   screens can't reach today isn't worth testing on top of.
3. **Several workers, one test each.** A worker is its own process with its own browser. The people inside one test
   (customer, restaurant, courier) are browser **contexts**, all open at the same time; they are not what makes tests
   run in parallel. The number of workers is **measured per machine**, never guessed (§13).
4. **`@serial` = runs with nothing else running.** For a test that changes or counts what everyone shares: a
   platform-wide setting, "the list is empty", a suspended shared account. First try to give the test its own
   account; `@serial` is the last resort, because the whole run stops for it.
   `test('E2E-…', { tag: '@serial' }, async (…) => { … })`
5. **A fixed order inside one workflow (one spec file) only when a test uses the previous test's result.**
   `test.describe.serial` is for a journey whose order *is* the subject (post → bid → award); such a file runs as one unit. Never use it, or a
   shared `beforeAll`, just to save setup time: one failure then skips the rest of the file, and the file can't be
   split over workers. In API-setup mode each test builds its own start. In full-UI mode a slow start may be shared
   in `beforeAll` when every test only **reads** it. *Why: about half of the original project's web spec files ran in
   a fixed order, so one red could hide every test after it.*

**What the runner reads, so keep it true:**

- **`specRef`: the gate's id comes first** on the step before a producing end. An outcome with a known bug gets its own
  id **after** it, so a known bug doesn't block everything below.
- **`requires` on the start lists every state the test uses**, including the bystander from a Store ("the other
  restaurant must not see it"). *Why: an example test signed in a saved bystander its flow never declared, so it was
  planned before the saved accounts existed.*
- **The filler test's title names the Store's key** ("Forkful cast" fills `forkfulCast`).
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
| **Store** | state built **once**, persisted to disk, reused across runs | `get*()` |
| **Filler** | the **one** script that builds a Store's contents | `e2e/specs/_store/fill-*.ts` |

**Read the verb:** `get*` = Store (persisted, reused). `build*` = reacher (fresh). A file named `*-store` that
exports only `build*` is not a Store; rename it and file it beside the workflow it walks.

1. **The golden is the only copy of a path.** The spec calls it and **asserts**; a filler calls it and
   **persists**; a downstream reacher calls it as a precondition. Never re-implement a path: two copies drift,
   and the copy nobody asserts on is the one that rots. An API reacher is not a second copy of the UI path: it is
   the API twin of the golden, tied to it by the parity rule (§4).
2. **A Store is filled by a script, never by a spec.** A spec is allowed to go red; that is its job. If a red
   spec is also the provisioner, every section below it dies and a product bug reads as infrastructure collapse.
   Tests **consume** state; they never **supply** it.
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
all four ends `produce` that handle in the flow (product truth). Exactly one filler fills the Store; the other
routes are testers that assert their own end and supply nothing. A handle is a stop marker for the walk that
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
- **Test ids:** `E2E-<NN>-<NNN>`, three digits, restarting at `001` in each file, in top-to-bottom order. The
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

## 8. Hard rules

### Correctness

1. **Assert the intended behaviour, never the observed one.** A test encodes what the feature *should* do (with
   its cited source), not what the app currently does. If the app is wrong, the test fails: that red is the
   catch (a **correct red**), and it stays red until the product is fixed. Never select the buggy path and
   assert it succeeds (picking a restaurant the customer isn't allowed to order from and asserting the order
   works); assert the rule and let it red. Locators from the real DOM govern **how you drive**; they must never
   leak into **what you assert**.
2. **A correct test, not a green one. Triage every red by how it died, never by its title.**
   - **BROKEN**: it never reached its own final check (a helper threw, a locator was wrong, setup failed). Fix
     the test, **at most 2–3 attempts**, then stop and ask. Never an endless fix loop.
   - **VERDICT, test wrong**: it reached its check, but asserted something the product never promised. Correct
     the test and say so in the report.
   - **VERDICT, product wrong**: a real finding. Capture expected vs actual and evidence, report it, keep it red.

   **An expected failure must fail at its own final check.** A test labelled "correct-red" that dies earlier is
   a broken test wearing the label. Read the triage reporter's `BROKEN · VERDICT` summary, not the red count.
   *Why: test titles contained "correct-red", reds were sorted by label, and four tests that had crashed inside a
   page object were reported as known bugs for a day.*
3. **Classify the gap before writing.** *Unbuilt* (no UI or channel to drive or observe) → a comment on the
   canvas, no green test, no fake. *Built but wrong* (the surface works but breaks the rule) → assert the rule
   and ship red. Never rewrite an assertion to match a defect.
4. **Never loosen to get green.** No widened timeout to hide a hang, no `.first()` to dodge a duplicate that
   shouldn't exist, no fallback to an API call inside a test's subject, no seeding past a failure, no deleting the failing half. Each of
   those hides exactly what end-to-end testing exists to catch.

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

### Who must see what

8. **Every affected party, named explicitly.** A shared state change has more than one observer. Assert the
   actor, **each counterparty**, and any **third party materially affected**, especially the **passive or
   losing party** the actor's view never shows (the restaurants that lost the order, the courier whose offer was
   withdrawn). Required, not "where cheap", whenever propagation is the behaviour.
9. **The whole visible lifecycle, on every side.** As an entity's status changes across the slice a test
   covers, assert its movement through the list tabs on **every** party's screen. A dedicated **partition
   canary** may prove the steady-state tab mapping once.
10. **The outcomes matrix is the contract.** Each node's `expectedByRole` is a matrix: one row per variant, one
    column per party, each cell that party's intended end state. The test asserts every populated cell or marks
    it deferred with a reason. An empty cell is a **visible** gap, not a silent one.
11. **Coverage claims are id-backed.** Every "E2E covers X" (a node, a doc line) cites the `E2E-NN-NNN` id that
    actually asserts it. A claim with no id is an **unmet** claim. *Why: a doc claimed "close → restore is
    covered" for a year; no test existed.*
12. **Collection visibility is proven, not assumed.** A list test builds **≥ 2** distinct entities and asserts
    all are present by name. Reach a target by search or filter, never by walking pages.
13. **Scoped visibility is proven on both sides.** When the behaviour is *who may see X* (a targeted offer, an
    invitation, a role-scoped feed), assert the intended recipient **sees** it **and** a non-recipient does
    **not**. Proving only the positive half leaves the scoping, the actual feature, untested.
14. **Absence checks need a load anchor.** `toHaveCount(0)` / `not.toBeVisible()` on an async list passes
    trivially while it is still loading or empty. First wait for something the viewer **must** see (a decoy or
    peer entity they are entitled to), then assert the absence. Prefer a decoy over an empty-state message:
    UI-built rows accumulate, so "empty" is unreliable. Build an `expectAbsentAfterLoad({ anchor, subject })`
    helper that **requires** the anchor, and lint against bare absence checks in specs. *Why: "not shown" passed
    against "Loading…" while the leaked row rendered a second later; the leak was missed.*
15. **Shared component ≠ shared coverage.** When two features render through the same component (the order bid
    panel and the catering bid panel), proving it under feature A covers only A. Feature B has its own data
    module, reach path, actors, status rules and aftermath, every one of which can break while A stays green.
    The component's pure rendering may be a unit test; each feature's **wired, multi-party journey** is its own
    end-to-end test.
16. **Cross-doc seams have exactly one owner.** When a journey spans two sections (an order is placed in
    *checkout*, accepted in *kitchen*), one section owns the hand-off and asserts it; the other carries an
    explicit pointer to the owner at the seam. Nothing may live in the gap where each assumes the other covers it.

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

### Coverage

21. **Coverage = (what a QA imagines) ∪ (what the code enforces).** Enumerate the two lists **separately**, then
    merge, and diff them both ways:
    - **List 1:** sit as the business and ask what must be true and every way a real user could break it: every
      field, state, sequence, dependency, permission outcome and edge.
    - **List 2:** trace the wired path and read every rule the code enforces: the client validation, the server
      schema, every length / format / date / range check, the status rules, every server guard.

    Every difference is resolved to one of the four homes (section 9). Never nowhere. **A rule the business
    obviously needs is a case even when no validation exists**, and it is the most valuable one, because it is
    unguarded (a pickup date in the past; a quantity of zero). *Why: a looper's sheet listed 10 negatives while
    the schema enforced about 20 rules; half the validated surface looked covered and wasn't.*
22. **Field review checklist (run it on every field, every time):**
    - Trace client validation vs server schema vs database column. Client looser than server = an input passes
      inline but the server refuses it → its **own server-refusal workflow**.
    - "Too long" is a case only if reachable: if `maxLength` caps typing **and** paste, assert the cap holds
      instead; if nothing caps it anywhere, that is an unbounded gap.
    - Whitespace-only is not blank: native `required` accepts spaces, a trimmed submit handler then no-ops
      silently. Its own row.
    - Uniqueness is a business question: if the code allows two businesses with the same name, a real QA still
      flags it (impersonation, confusion) as a correct-red plus a question for the client.
    - Characters the code doesn't restrict (emoji, other scripts) are **accepted**: a positive case, not a
      negative.
    - Read the whole handler: if it checks duplicate email **and** duplicate phone, cover both.
    - "Current published version" claims are pinned to the actual current one, not a regex that matches any.
23. **Negatives everywhere, in two families.**
    - **Family A, validation** (bad input refused): from the looper sheet, by `kind` (above).
    - **Family B, structural** (the wrong thing must not happen or appear): coded in the spec: scoping leak (both
      sides), unauthorised access (**one guard canary per protected surface**, not an exhaustive role matrix),
      illegal transition or stale state, ownership (acting on another account's entity), duplicate action or
      conflict (double submit, already taken, re-accept).

    | If the surface is… | it must include |
    | --- | --- |
    | a form | the applicable Family-A kinds for every field |
    | scoped ("who sees what") | a scoping-leak check, both sides |
    | a protected route | one unauthorised guard canary |
    | an entity with status actions | a representative illegal transition / stale state |
    | a field with a uniqueness rule | a duplicate |
    | an entity owned by an account | an ownership check |

    Each spec marks each required kind **covered** or **N/A with reason**.
24. **Complete end to end.** Every variant, product mode and value class of the **subject** is driven through
    the UI (preconditions follow the setup mode, §4). Nothing is "deferred
    to unit tests": unit tests are kept (fast, per commit), but this suite does not assume or require them.
    Still bounded by Hard rule 3: assert only what is built.

### Reading the code

25. **Code-truth audit before writing anything.** Walk the actual path: UI affordance → UI data module → server
    handler → guards and status rules → what is written. Write only what that path proves. Five checks:
    - **(a) An endpoint existing is not a feature being reachable.** Read the status guards: an action gated on a
      status no real flow ever creates is dead code.
    - **(b) Name vestigial code as such.** Code no real path exercises is labelled "unbuilt in the UI" on the
      canvas and gets no green test.
    - **(c) Provenance before relationships** (Hard rule 18).
    - **(d) Every precondition is invariant-complete.** A state reached through the UI always is. One reached
      through the app's own API is too, except for logic that lives only in the screens (§4, API rule 7). A
      seeded one never is.
    - **(e) When the flow, the spec header and the UI's actual calls disagree on scope, stop and resolve.**
      Disagreement is the signal that the audit was skipped.
26. **Verify recipients, exact status labels and gate conditions in code** before asserting them. The intent
    comes from the source of truth; the mechanics you assert against (which party, the exact text, what unlocks
    a gate) are read from the code, never from a plan document or a guess.
27. **Read the code before re-running a stale test.** When product code may have moved: `git log` the screens the
    test touches since it was last green, map every step to the current labels and flow, fix every mismatch in
    one pass, then run once. Read the product at the **target branch** (fetch first), not your working branch.
    *Why: six failed runs each found one renamed button; reading first would have found all six at once.*

### Discipline

28. **No `test.skip` / `test.fixme` for unbuilt or broken behaviour.** Write the step that should work and let
    it go red. Known limits live in the constraint files, never in skips.
29. **No fixed waits** (`waitForTimeout`). Wait for a visible element, a URL, a response, or a polled condition.
30. **Escalate, don't improvise.** Blocked (missing surface, broken flow, dead button) or about to deviate from
    what was agreed (shrinking a looper, skipping a party, changing a decided approach)? Stop, show the options
    and a recommendation, and ask. A silent workaround or a quiet descope is a hidden defect. *Why: building only
    the golden row of an authored looper and calling the rest "next batch" was a silent descope of exactly the
    rows where bugs live.*
31. **Ticket references are complete or live.** A doc, header or comment citing a ticket either records its
    **exact title, the precise surface it covers, and its current state** (with the date checked), or whoever
    relies on it **fetches it live** first. Never paraphrase a ticket generally. *Why: a closed, form-specific
    bug was cited for months as a general open "raw errors leak" bug, which both mis-scoped it and hid that it
    was already fixed upstream.*
32. **No environment-name branches.** Tests exercise the production path; differences come only from injected
    config (`E2E_*` env). Never `if (env === 'dev')` in a test or helper.
33. **Typed code.** No `any`. Types in a sibling `types.ts`. Untyped outside data (sheets, API responses in
    helpers) is parsed at the boundary.
34. **Tests are independent, inside a file and across files** (§5, *Built to run together*). A fixed order inside
    one workflow is allowed only when a test genuinely uses the previous one's result. A "chain" that rebuilds its
    state per test is not a chain. Run such an ordered file whole, never a single grepped test that silently depends
    on an earlier one.

---

## 9. Where a gap goes: one of four, never nowhere

| Gap | Home |
| --- | --- |
| built but wrong | assert the rule now → **correct red** (+ a P-* entry and a ticket) |
| built, right, but deep / edge | `docs/DEFERRED_COVERAGE.md` |
| nothing to drive or observe (unbuilt) | a `comment` node on the canvas |
| built, but the harness can't reach it | a `HARNESS_CONSTRAINTS.md` entry with a retirement trigger |

A gap that is none of these is invisible, and it reads as covered. **Never valid reasons to defer a reachable,
validated surface:** "it needs new page objects / helpers" (that is the work: do it or escalate), "its message is
the same as a sibling field's" (a twin field or sub-section is its own coverage unit: billing address vs
delivery address), "low value" (a required field is neither deep nor edge).

---

## 10. Keeping the docs true

- **Docs ship with the change, in the same pass.** Before calling anything done, ask *"what did I just make
  untrue?"*: a constraint whose bug is fixed or whose trigger fired (narrow or retire it), a spec header claiming
  a gap you just filled, a path or id you moved or renamed, a doc describing behaviour you changed, a deferral
  you resolved. A doc that outlives the code it describes is worse than no doc: it is trusted and wrong.
- **A decision is a change. Reconcile, never just append.** A call made in conversation lands in `DECISIONS.md`
  that same turn, **and** you correct everything it overturns: the entry's title, body and status markers
  ("pending", "TBD"), and every other file repeating the old stance. *Why: a decision was appended under an
  entry whose title still said the opposite; for nine days both were quotable and an agent quoted the wrong
  half into two other docs.*
- **Re-verify a constraint against the code before citing it.** A constraint is a claim about code, and code
  moves. *Why: an audit found 19 of 34 entries stale, and one stale entry, cited as the cause of seven red tests,
  produced a wrong bug report that had to be retracted.*
- **Record fundamentals as instructions.** When a harness default, a shared helper's behaviour, or a decision
  about how state is built or cleaned changes, write it into the governing file **with the why and the evidence
  (file:line)**. Chat is lost; the next session starts from the files.
- **Mirror rule.** Every shared QA rule and structural convention here (naming, folder depth, Store / golden /
  reacher model) also lives, in Flutter terms, in `MOBILE_SCRIPT_AUTHORING.md`. Change both in the same pass, or
  the phone side silently drifts onto a stale rule.
- **Long work leaves a trail.** Keep `PROGRESS.md` (done · next · waiting on the human · how to restart · what is
  uncommitted) current after every meaningful step.

---

## 11. Reporting findings

- **Report every verified finding**, however small (a double full stop, a duplicate notification). The human
  curates; you don't pre-filter.
- **One bug per real defect**, written for the people who will fix it: steps a user takes, expected vs actual in
  user terms, the screen, the account type, and a screenshot that **visibly shows the cited value** (scroll it
  into frame first; open every screenshot before attaching it).
- **Never reveal the testing method** in a bug, a ticket comment or a client-facing sheet ("found in code",
  "simulated", "tested locally", "time-travelled"). State what is observed. Method caveats stay in your own
  notes.
- **Manual test cases** number steps and expected results one-to-one. An *observe* step's expected result
  describes exactly what is visible; an *action* step's describes the outcome the user notices. No code, URLs
  or status codes in expected results.
- **Payments:** on every payment test compare the amount actually charged with the breakdown the method should
  produce (fees, surcharges), not just the status.
- **Ask before assigning** a ticket to anyone.

---

## 12. Where things live

| Path | Holds |
| --- | --- |
| `e2e/data/` | flows: `manifest.json`, `canvas/<canvas>/sections/<id>/graph.json`, `sheets/*.csv` |
| `e2e/specs/web/<section>/` | `NN-<workflow>-v<version>.spec.ts` + `<workflow>.golden.ts` + `<workflow>.reach.ts` |
| `e2e/specs/<canvas>/<section>/` | cross-device `<workflow>-vN.web.spec.ts` + `<workflow>-vN.orch.mjs` |
| `<phone app>/integration_test/<canvas>/<section>/` | `<workflow>-vN.mobile.dart` |
| `e2e/specs/_store/` | Stores (`get*`) and their fillers |
| `e2e/.store/` | persisted Store data, per target (git-ignored; holds test credentials) |
| `e2e/api/` | API objects for API-setup mode (the app's own API only) |
| `e2e/pages/` · `e2e/helpers/` · `e2e/fixtures/` | page objects · shared helpers (incl. the hostile-strings registry, `expectAbsentAfterLoad`) · the fixture barrel |
| `e2e/run-ledger/runs.jsonl` | the durable record of every run (commit it) |
| `e2e/docs/` | the files in the routing table |
| `e2e/cuespec.cjs` | runs the CueSpec tools: finds CueSpec on this computer (`node e2e/cuespec.cjs --help`) |
| `e2e/.env` | the app's address and test logins on this computer (git-ignored; `.env.example` lists the names) |
| `cuespec.config.mjs` | paths for the CueSpec tools |

---

## 13. Running

- **Stack under test:** `<how to start the database, server, web app, mail catcher, stubs; ports>`. Check every
  port is listening before a run.
- **Address and test logins** come from `e2e/.env`; a variable set on the command line wins over it. Never commit, print
  or quote that file.
- **CueSpec's tools** run as `node e2e/cuespec.cjs <tool>`. Never write the plugin's own folder into a file, note or
  script: it holds a version number, changes with every update and is different on every computer. *Why: in a trial
  the folder ended up in three project files; after an update the run history would have stopped.*
- **Web, one file:** `cd e2e && npx --no-install playwright test <file>`, one test at a time. UI
  mode for watching or debugging: `npx --no-install playwright test --ui`. Run both inside `e2e/`: elsewhere there is no
  local Playwright, and `npx` would run another version that finds no tests. `E2E_SETUP=ui` or `=api` overrides the setup mode for one
  run (§4); schedule a full-UI run nightly or before a release.
- **Web, many tests at once:** `node e2e/cuespec.cjs run [ids or folders]`. With
  `run.server` set in `cuespec.config.mjs` it also starts the app. It reads the canvas and prints **what runs right away and what each gate unlocks**. Nothing has run at that point.
  **Show that plan to the person and wait for their OK; only then add `--yes`.**
  - `✓` passed, `✗` failed, `⊘` blocked by a failed gate.
  - A gate that is red for a **known** bug: `--past <gate id>` runs what is below it. The gate still counts as red.
    Ask before using it, and name the bug.
- **How many at once:** `node e2e/cuespec.cjs size-workers` measures this machine once (time, memory, CPU at
  1, 2 and 4 workers) and saves the answer; `run.workers: 'auto'` uses it. Unmeasured = 1. `E2E_WORKERS=<n>` or
  `--workers <n>` overrides it. Measure again on every new machine, including the pipeline's.
- **"Slower than usual" at the end of a run:** many tests = suspect the computer or the app's server, and run again. A
  few named tests = look at what they touch. Never judge a change by one timing: compare several runs, old and new in turns.
- **Windows laptops:** tests can land on the slow, power-saving cores when the user works in another window (35 s became
  75 s). The parallel runner prevents that (`run.fullSpeed`, on by default). Plain `npx playwright test`, UI mode and the
  phone engine don't: there, keep the window the run was started from in front.
- **Cross-device:** `node e2e/cuespec.cjs engine <recipe.orch.mjs>` (phone attached, awake,
  unlocked).
- **Traces:** keep `trace: 'on'` in the config for triage. For big batches pass `--trace off`, then re-run each
  red with traces on.
- **Long batches:** if your runner caps a command's time, chunk with `--shard=N/M` or `--grep "E2E-NN-0XX"`.
  Run long batches in the background, write a summary file, and keep `PROGRESS.md` current.
- **Warm the Stores first** (run the fillers) after any database reset; delete stale `.store/` files for that
  target.
- **Before trusting a batch, check free disk and memory.** A full disk kills tests late, for unrelated-looking
  reasons, and no log mentions space. *Why: two phone batches scored 8/25 and 3/30; both numbers were void.*
- **Rule out environment false-reds first:** a stub not running, a Store cold or stale, the mail catcher
  unreachable, a trace-file write error. A NEW finding is an unexplained red at a verdict.
- **Run ledger:** `e2e/run-ledger/runs.jsonl` keeps one line per run (verdict, per-case results, why it failed,
  the product commit it tested). `results/` is disposable: run `node e2e/cuespec.cjs backfill`
  before clearing it, and `node e2e/cuespec.cjs status` to see where every flow stands, including flows never run.
- **Triage summary:** every run ends with `N BROKEN · N VERDICT`. Read that.
- **After a product change:** `node e2e/cuespec.cjs pack --from <last verified> --to <new>`, then the
  impact-predictor agent (prediction written down **before** anything runs), then `node e2e/cuespec.cjs related-specs`, then run
  those specs against the new code. Don't read the whole diff by hand.
- **Quality gate, in order:** format → lint → typecheck → the affected specs.

---

## 14. Forbidden (rejected in review)

**State**
- Seeding any state, calling a test-only endpoint, or writing to the database (in either setup mode).
- An API reacher with no parity test; a spec that branches on the setup mode; an API call in a test's subject
  or assertions; device state (permissions, consent, GPS) set through the API.
- A Store filled by a spec; a consumable stored; a Store reused where the workflow dirties it; a redundant Store;
  a path re-implemented instead of calling its golden.
- Using a variant route as setup for a spec whose subject is something else.
- A hardcoded value behind a uniqueness rule; a global wipe of a shared service.

**Running together**
- A test that passes only because another one ran first; a check on "all", "first" or "newest" in a shared list.
- `describe.serial` or a shared `beforeAll` used only to save setup time.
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

**Coverage**
- A coverage matrix built from one list only (business **or** code).
- A coverage claim with no test id.
- Deferring because of a shared component, more work, a duplicate message or "low value".
- Deferring to a unit-test tier.
- Building only the golden row of an authored looper.
- A required Family-A / Family-B negative neither covered nor marked N/A with reason.

**Code and process**
- `skip` / `fixme` for unbuilt behaviour; fixed waits.
- A guessed locator; a structural chain where a semantic query works.
- Loosening an assertion, retrying until green, or working around a real defect.
- A red triaged by its title instead of where it died; more than 3 blind fix attempts.
- Code from an unreviewed flow node.
- A doc or spec written from the endpoint list, type names or a mental model instead of a traced code path.
- `test`/`expect` imported from `@playwright/test` in a spec; `any`; an environment-name branch.
- A human-eye check left as a `//` comment.
- A decision appended instead of reconciled; a constraint cited without re-checking the code; a bare constraint
  number without its file; a ticket paraphrased from memory.
- A shared rule changed here but not in `MOBILE_SCRIPT_AUTHORING.md`, or the reverse.
- A testing-method hint in a bug report.
