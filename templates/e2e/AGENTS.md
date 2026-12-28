# e2e — end-to-end QA contract (agent instructions)

> **Binding** for every task under `e2e/` and the phone test scripts: running a suite, drafting a flow, writing or
> editing a test, a page object, a golden, a Store, diagnosing a red, filing a bug from a test. Read the routing
> table first, every time. No deviation. If a rule here is wrong, **fix the rule in the same change**; never
> bypass it quietly.
>
> Every rule carries the incident that installed it (*Why:*). Read the reason, not just the rule: a rule without
> its reason gets "optimised" away by the next reader, and then the incident happens again.
>
> Fill in the `<…>` in §1 and §12 (names like `<workflow>` inside a rule stay as they are), and swap the example actors (customer, restaurant, courier,
> admin) for yours. Delete this quote block when done.

---

## 1. Routing: read before touching anything

**What the person says → the instructions to follow.** `node e2e/cuespec.cjs skill <name>` prints them.

| They say something like | `<name>` |
| --- | --- |
| "next section", "draft the checkout flow", "change this flow" | `author-flow` |
| "approved", "write the tests" | `write-test` |
| "this test fails", or a run came back red | `triage-red` |
| "what did this change break?" | `track-changes` |
| "continue", "where were we?", "I'm stopping for today" | `resume-work` |
| "update CueSpec's files in this project" | `e2e-setup` |

**Always (any e2e task):**

| File | Governs |
| --- | --- |
| `e2e/AGENTS.md` (this file) | the method, who decides what's correct, coverage, hard rules, forbidden patterns |
| `e2e/docs/DECISIONS.md` | what the humans decided about the whole project, dated. **Beats every document.** |
| `e2e/docs/PRODUCT_CONSTRAINTS.md` | **product** limits that affect several features (bugs, unbuilt surfaces), **P-1…** |
| `e2e/docs/HARNESS_CONSTRAINTS.md` | **harness** limits that affect several features (what the suite can't reach yet), **H-1…** |
| `e2e/docs/features/<section>.md` | the same three for **one feature**, plus its cases left for later. Read the file of the feature you work on **and of the features it builds on** |

**`node e2e/cuespec.cjs context <section>` prints exactly which files that is**, from the canvas. Don't read the other
features' files: that is what the split is for.

**Then, by target:**

| Target | Read |
| --- | --- |
| a flow (`e2e/data/**`) | `e2e/docs/FLOW_AUTHORING.md` |
| **any test code**: writing, changing, reviewing, running, triaging | `e2e/docs/TEST_CODE.md`: setup modes, state supply, spec structure, locators, checks, running |
| a web test (`e2e/specs/web/**`) | the above + `FLOW_AUTHORING.md` §3 and §6 |
| the last pass (depth and edge cases) | `e2e/docs/DEFERRED_COVERAGE.md` |
| a phone or cross-device test | `e2e/docs/MOBILE_SCRIPT_AUTHORING.md` (the Flutter mirror of this file) + the above |
| a stub, fake or bypass | `e2e/docs/TEST_WORKAROUNDS.md` |
| anything about notifications | `<path to the notification matrix>`: **the truth for which event tells whom, on which channel** |
| the business rules of a feature | `<paths to SOW / requirements / user stories / designs>` |
| resuming long work | `e2e/docs/PROGRESS.md` |

**An id says which file it is in:** `P-3` is project-wide, `P-checkout-3` is in `features/checkout.md`; P = product,
H = harness. **One fact, one home:** never write the same entry in a feature's file and a project-wide one. When a
second feature turns out to be affected, move the entry to the project-wide file and leave its old id as one line under
"Resolved" that names the new one. *Why: in the original project two constraint files used the same `C-N` scheme, eleven
numbers existed in both with different meanings, and citations silently pointed at the wrong entry.*

---

## 2. The method (in order, no skipping)

1. **Flow first.** Draft or update the flow on the canvas (`e2e/data/`), following `FLOW_AUTHORING.md`. Every new
   or changed node gets `review: "<why>"`.
2. **Human review.** Wait for approval on the canvas. **Never write test code from an unreviewed node.** A node
   with a `review` flag is not approved.
3. **Read the code.** Trace the real path for every step: UI control → UI data module → server handler → guards
   and status rules → what is saved. Read the exact labels and messages from the components. (Hard rule 25.)
4. **Write the test** from the approved flow: golden, spec, page-object additions, reacher (both setup modes),
   Store use (`docs/TEST_CODE.md`).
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

1. **Human decisions** (`DECISIONS.md` and the feature's file) > **business documents** (SOW, requirements, matrices, designs) >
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

**Two setup modes** (`setupMode` in `cuespec.config.mjs`): the starting state is built through the app's own API
(recommended) or through the screens every time. The behaviour under test and every check always go through the screens.
The rules are in `docs/TEST_CODE.md` §4.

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

## 5–7 and 13. Test code: `docs/TEST_CODE.md`

How a test is built, supplied with state, structured and run. **Read it before you write, change, review, run or triage a
test**; drafting a flow or picking up work doesn't need it. Three things hold for every task:

- **CueSpec's tools** run as `node e2e/cuespec.cjs <tool>` (`--help` lists them). Never write CueSpec's own folder into a
  file: it differs per computer and version.
- **Address and test logins** live in `e2e/.env`. Never commit, print or quote that file.
- **Tests run with `node e2e/cuespec.cjs run`**; plain Playwright only for one file you are working on. Show the person the plan. They
  already asked for this run? Then start it with `--yes`. Otherwise wait for their OK.
- **A question gets an answer first.** "What did this break?" or "why is this red?" asks for a report: change no flow, test or
  note until the person says yes. **A new failure stays new** (no "correct-red" label, no known limit) until they confirm the bug.

---

## 8. Hard rules

The numbers never change, because tests and notes cite them. **Rules 5–7, 12, 14, 17–20, 26–29 and 32–34 are about test
code and live in `docs/TEST_CODE.md`.**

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
   - **VERDICT, product wrong**: a real finding. Capture expected vs actual and evidence, report it, keep it red. It is
     labelled "correct-red" only once a person confirms the bug.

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

<!-- the numbers in between are in the other file -->

13. **Scoped visibility is proven on both sides.** When the behaviour is *who may see X* (a targeted offer, an
    invitation, a role-scoped feed), assert the intended recipient **sees** it **and** a non-recipient does
    **not**. Proving only the positive half leaves the scoping, the actual feature, untested.

<!-- the numbers in between are in the other file -->

15. **Shared component ≠ shared coverage.** When two features render through the same component (the order bid
    panel and the catering bid panel), proving it under feature A covers only A. Feature B has its own data
    module, reach path, actors, status rules and aftermath, every one of which can break while A stays green.
    The component's pure rendering may be a unit test; each feature's **wired, multi-party journey** is its own
    end-to-end test.
16. **Cross-doc seams have exactly one owner.** When a journey spans two sections (an order is placed in
    *checkout*, accepted in *kitchen*), one section owns the hand-off and asserts it; the other carries an
    explicit pointer to the owner at the seam. Nothing may live in the gap where each assumes the other covers it.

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
      through the app's own API is too, except for logic that lives only in the screens (`docs/TEST_CODE.md` §4, API rule 7). A
      seeded one never is.
    - **(e) When the flow, the spec header and the UI's actual calls disagree on scope, stop and resolve.**
      Disagreement is the signal that the audit was skipped.
### Discipline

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
---

## 9. Where a gap goes: one of four, never nowhere

| Gap | Home |
| --- | --- |
| built but wrong | assert the rule now → **correct red** (+ a P-* entry and a ticket) |
| built, right, but deep / edge | the feature's file, "Left for the last pass" (rules: `DEFERRED_COVERAGE.md`) |
| nothing to drive or observe (unbuilt) | a `comment` node on the canvas |
| built, but the harness can't reach it | an H-* entry with a retirement trigger |

P-* and H-* entries go into the feature's file, `docs/features/<section>.md`; into the project-wide file only when they
affect several features.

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
- **A decision is a change. Reconcile, never just append.** A call made in conversation lands in the feature's file
  (`DECISIONS.md` when it affects several) that same turn, **and** you correct everything it overturns: the entry's title, body and status markers
  ("pending", "TBD"), and every other file repeating the old stance. *Why: a decision was appended under an
  entry whose title still said the opposite; for nine days both were quotable and an agent quoted the wrong
  half into two other docs.*
- **Re-verify a constraint against the code before citing it.** A constraint is a claim about code, and code
  moves. *Why: an audit found 19 of 34 entries stale, and one stale entry, cited as the cause of seven red tests,
  produced a wrong bug report that had to be retracted.*
- **Record fundamentals as instructions.** When a harness default, a shared helper's behaviour, or a decision
  about how state is built or cleaned changes, write it into the governing file **with the why and the evidence
  (file:line)**. Chat is lost; the next session starts from the files.
- **Mirror rule.** Every shared QA rule and structural convention here and in `docs/TEST_CODE.md` (naming, folder depth, Store / golden /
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
| `e2e/specs/_store/` | saved accounts (Stores): `save*` by the test that proves them, `get*` by the tests that use them |
| `e2e/.store/` | persisted Store data, per target (git-ignored; holds test credentials) |
| `e2e/api/` | API objects for API-setup mode (the app's own API only) |
| `e2e/pages/` · `e2e/helpers/` · `e2e/fixtures/` | page objects · shared helpers (incl. `relay.ts` for passing a result on, the hostile-strings registry, `expectAbsentAfterLoad`) · the fixture barrel |
| `e2e/run-ledger/runs.jsonl` | the durable record of every run (commit it) |
| `e2e/docs/` | the files in the routing table |
| `e2e/docs/features/<section>.md` | what was decided and what is known about one feature (start from `_TEMPLATE.md`) |
| `e2e/cuespec.cjs` | runs the CueSpec tools: finds CueSpec on this computer (`node e2e/cuespec.cjs --help`) |
| `e2e/.env` | the app's address and test logins on this computer (git-ignored; `.env.example` lists the names) |
| `cuespec.config.mjs` | paths for the CueSpec tools |

---

## 14. Forbidden (rejected in review)

More of these, about test code, are in `docs/TEST_CODE.md` §14.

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
