# e2e — Flow authoring contract (agent instructions)

> **Binding** for drafting or editing any flow under `e2e/data/`. Read before every flow edit. No deviation.
>
> **Two contracts, kept distinct.** `e2e/AGENTS.md` governs the **test code** (Playwright, Flutter, page
> objects, goldens, Stores). *This* file governs the **flow**: the *intent* layer a test is written from. Where
> they overlap (assert intended, both sides, code-truth), the `AGENTS.md` rule still holds; this file says how
> that intent is expressed **as a flow**.
>
> **A flow says what the product should do.** It never overrides what the app does, and the app never
> overrides it: a flow that disagrees with the app is a **bug caught** (a correct red), not a flow to rewrite.
>
> Adapt the actor names and examples (customer, restaurant, courier, admin) to your product. Delete this block.

A **flow** is the reviewable statement of what the product should do, drawn as nodes and edges on the canvas.
Tests are written *from* approved flows, never the other way round.

---

## 1. Vocabulary

| Term | Meaning |
| --- | --- |
| **Canvas** | A surface for one app, e.g. *Web App* and *Courier App*. Every rule here is identical on every canvas. |
| **Section** | One feature = one `graph.json` (e.g. *Cart & Checkout*). You say "feature"; the manifest says "section". |
| **Feature box** | The `feature` tag groups a section's workflows into boxes (e.g. *cart*, *payment*). |
| **Workflow** | One coloured start → … → end journey (e.g. `CHECKOUT v1`). A section holds many. |
| **Version** | `1`, `1.1`, `2`: which start and which end a journey uses (rule 7). |
| **State handle** | A named state a workflow leaves behind (`produces`) or needs (`requires`), e.g. `placed-order`. |
| **Store** | State built once and reused, e.g. a cast of approved accounts. |
| **Spine** | The order of sections in `manifest.json`: what must exist first. |

Data layout (the canvas server reads and writes these files; agents edit them directly, then validate):

```
e2e/data/
  manifest.json                                   canvases + sections, in spine order
  canvas/<canvas>/sections/<section>/graph.json   one section
  canvas/<canvas>/sections/<section>/sheets/*.csv looper data sheets
```

**Coming from feature documents?** A feature doc maps onto a flow like this: the doc → a section; a numbered
step → an `action`; an "outcomes per actor" table → each node's `expectedByRole`; a coverage claim → the node's
`specRef` + `status`; a cross-doc pointer → a `comment` carrying the owning section's name; a hand-off between
docs → a state handle; a data-driven case → a `looper`. Use old docs for **where feature boundaries fall** and
for **product intent**, never for their scope decisions ("unit tests own this"): a flow cuts by **user
journey** and may merge or re-slice several docs. Prose about how the server works has no home in a flow.

---

## 2. Node types

| Type in the file (*name on the canvas*) | Use | Key fields |
| --- | --- | --- |
| `workflow-start` / `workflow-end` (*Flow start / Flow end*) | Entry and exit of one journey | `workflowTitle`, `version`, `requires` (start), `produces` (end) |
| `action` (*Step*) | One step: what the actor does + what each party should see | `action`, `expectedByRole`, `kind`, `variantOf`, `negative`, `status`, `specRef`, `notes` |
| `looper` (*Step with data sheet*) | A step run once per row of a CSV sheet: the golden row + every single-fault negative | the above + `sheetRef` |
| `credential` (*Saved account*) | A **Store**: identities or state the run reuses instead of rebuilding; the walk stops here | `key`, `produces`, `requires`, `describes` |
| `precondition` (*Starting state*) | Describes the input state a workflow inherits (information only, never a seeder) | `describes` |
| `comment` (*Note*) | A note: `global` (`!!`, applies everywhere), `feature` (`!`, this feature), or `personal` | `text`, `flavor` |
| `reference` (*Link*) | A rare pure pointer to a node in another section (**never** a forward hand-off: use handles) | `target`, `label` |

Any node may also carry:

- **`review`**: a one-line reason a human must look at it (`"NEW step: …"`, `"CHANGED: what the restaurant
  should see; status coded → draft"`). The canvas shows a yellow REVIEW badge and "N to review" per section. A
  flagged node is **not approved**: do not script it until the human clicks *Mark reviewed* and saves.
- **Cards in no section** (`sections/loose-cards/`) and lines in `links.json` are a person's sketches. Leave them alone, never
  write a test from them, and never put a flow there. Asked to turn one into a flow? Move it into its section and draft it
  properly.
- **`hidden`**: shown only under *Show detail*. **Only when the user asks** to hide something (a crowded canvas), and then
  exactly what they named. Never on your own initiative, and never as a suggestion: by default every card is shown.

Edges: `flow` (a real step), `reference` (attaches a precondition to a start, off the spine), `comment`
(attaches a note).

---

## 3. How a node maps to tests

| Node | Tests |
| --- | --- |
| `action` with `kind: golden` or `variant` | 1 |
| `looper` | one per sheet row (the golden row + every single-fault negative) |
| reach / navigation step (notes start with "Reach") | 0: driven as setup inside other tests |
| start, end, comment, credential, precondition, reference | 0 |

The test layer is **one file per flow version** (see `e2e/docs/TEST_CODE.md` §7).

**One node may own more than one test.** When one outcome in a node's `expectedByRole` is broken by a known,
filed bug, that outcome becomes **its own correct-red test**, so one known bug cannot hide the node's other,
working checks. (A payment step owns `E2E-21-004`, green: order placed, cart cleared, kitchen sees it; and
`E2E-21-005`, correct red: the confirmation email.) This is real coverage, not a carve-out: the red still fails.

`specRef` holds **all** of a node's test ids, comma-separated (`"E2E-21-004,E2E-21-005"`). A node's colour is
derived from all of them: any red → the node is not green. Split on `,` to read it. **Order matters on the step
before a producing end: the first id is the gate** (rule 29); known-bug outcomes come after it.

`status`: `draft` (agent wrote it) → `refined` (human accepted changes) → `coded` (tests exist, `specRef` set).
A changed outcome on a coded node sends it back to `draft` with a `review` flag.

---

## 4. Segmenting: feature = section, a nestable tree

- A **section** holds either **workflows** (the leaf level) or, for a big area, is split into several sections.
  Depth is a judgement call: big flow vs small flows.
- Inside one section, give workflows distinct `feature` tags to get **feature boxes**; the merged
  (all-sections) view keeps those boxes nested inside the section box. A section whose nodes all share one
  `feature` is one flat box in both views, by design (that is why a Store shows as a lone box).
- **Feature ≠ workflow.** *Checkout* holds pay-by-card, pay-on-delivery, declined card, promo code, address
  change: each its own workflow.
- Once an area is really its own feature, give it its own section and connect it with a state handle.

---

## 5. Hard rules

### Writing a node

1. **Business language only, written as a QA and a product manager.** A node says what a user does and what
   each party should see, in product terms. **Forbidden inside a node:** URLs, endpoints, permission codes,
   status codes, internal rule numbers (`P-3`, `Hard rule 9`), test jargon (`seed`, `deep-link`, `fixture`).
   ✔ *"The customer pays with a valid test card."* ✔ *"Order status changes to PREPARING on both sides."*
   ✘ *"POST /orders returns 201."*
2. **One action = one step. Outcomes live in `expectedByRole`, never as their own nodes.** Don't split a step
   into UI mechanics ("open dialog" → "pick mode" → "confirm"): the mode *is* the action, and its result is its
   expected outcome. Over-decomposition makes a flow unreviewable.
3. **`expectedByRole` is the outcomes matrix: every affected party.** The actor, every counterparty, and the
   **passive or losing party** the actor's view never shows (the other restaurants when one wins, the courier
   whose offer was withdrawn). Include each party's **tab move** (from "New" to "Preparing"). For anything
   scoped (who may see X), assert both halves: the intended recipient **sees** it, and someone who should not,
   **does not**.
4. **Stable actor names across the whole canvas** (`customer`, `customer-other`, `restaurant`,
   `restaurant-other`, `courier`, `courier-other`, `admin`), so one actor's experience can be traced from node
   to node (`restaurant-other` does not see a targeted offer, but does once invited). Never rename an actor per
   node.
5. **Segment by feature.** Never one section per workflow; never unrelated features in one section.
6. **Sections connect through state handles, never a raw edge.** The producer's end `produces` a handle, the
   consumer's start `requires` it, and the canvas draws the hand-off and threads producer → consumer. Never run
   a flow edge across a section boundary, never wire one section's start into another section's node, never add
   a `reference` node for a forward hand-off. *Why: a raw edge means nothing to the tooling. It can't tell what
   state the consumer needs or how to rebuild it, so the two sections fuse into one chain that can no longer be
   built or tested on its own, and the layout tangles.*
7. **Versioning.**
   - **Same start, different ends** → one workflow, **sub-versions**: start `1`; ends `1.1`, `1.2`, …
   - **Different start and different end** → **distinct versions** (`1`, `2`) of the same-titled workflow.
   - **Different starts → same end is forbidden.** Force one of the two shapes above.
   - Same `workflowTitle` = same colour on the canvas; the version shows as a tag. Every start and end carries a
     version; no duplicate version within a title.
8. **Every case step has a `kind`.** `golden` = the happy path; `variant` = one deviation from it, with
   `variantOf` naming the golden. A variant may diverge into its own end and follow-on workflow. A bare step
   with no alternatives is still `golden`. Exempt: reach / navigation steps and loopers (the sheet carries the
   golden + negatives).

### What a node asserts

9. **Assert the intended behaviour. A correct red beats a comment.** A node states the product rule, never the
   app's current bug. When the app diverges, the node still asserts the rule and its test ships **red**; that red
   is the catch. Classify first:
   - **Built but wrong:** a surface exists to drive and observe, but it breaks the rule (a wrong value, a wrong
     recipient, a missing notification on a channel that exists). → **Assert the rule; ship correct-red.**
     Record the divergence in `notes` and a P-* entry (the feature's file, `features/<section>.md`).
   - **Truly unbuilt:** there is no UI or observable channel at all. → a `comment`, deferred. This is the **only**
     case that stays a comment.

   Never water an observable assertion down to a comment because the app doesn't do it yet.
10. **Intent has a named source. Cite it in `notes`; never infer it.** A recorded decision (with date) or a
    business document section. For notifications, the notification matrix is the truth for which event tells
    which recipients on which channel; where it and the code disagree, the matrix wins and the test ships
    correct-red. An assertion with no cited source is current behaviour wearing an intent costume.
11. **Verify the mechanics in code.** The intent comes from the source of truth; the exact recipients, status
    labels and gate conditions you assert against are **read from the code** (trace UI → server first). *Why: a
    submit notification was first authored "to the admin" from a plan document; the code sent it to the
    submitter. The intent was right, the mechanics were invented.*
12. **Preconditions describe; they never build.** A `precondition` node states the inherited input. It drives no
    setup.
13. **Business negatives, not test machinery.** A negative is a rule a user can hit ("can't order below the
    restaurant's minimum"), authored as an `action` with `negative: true`. Permission canaries and seeding seams
    belong in the test code, not the flow.

### Coverage

14. **Coverage is a union of two lists, built separately, then merged.**
    - **List 1, what a QA imagines:** sit as the business and ask *"what must be true for this to make sense,
      and every way a real user could break it?"*: every field, state, sequence, dependency, permission outcome
      and edge.
    - **List 2, what the code enforces:** trace the wired path and read every rule: the client validation, the
      server schema, every length / format / date / range check, the status rules, every server guard. **Each
      enforced rule is a case, even if List 1 forgot it.**

    Before a looper is "done", **diff the sheet against the code's rule set both ways** and resolve every
    difference. *Why: a sheet carried a plausible list of 10 negatives while the schema enforced about 20; a
    field had a two-character length rule and no row.*
15. **The business decides what a case is, not the code's current validation.** A rule the business obviously
    needs is a case **even when no validation exists**, and it is the most valuable case, because it is
    unguarded. Never conclude "there's no validation here, so nothing to test". *Why: nothing stopped a delivery
    being scheduled in the past; there was no message to copy and no validator to mirror, so the gap went
    unnoticed for months, but a courier cannot collect an order yesterday.*
16. **A failing outside service is a business negative** ("the address lookup is down", "the payment provider
    times out"): the user really meets it. Every external seam owes a failure path: refused, in place, clean
    message, nothing lost.
17. **Where an enumerated case goes: one of four, never nowhere.** Built and wrong → correct red now. Built,
    right, but deep or edge → the feature's file, "Left for the last pass". Truly unbuilt → a `comment`. Built but the harness can't
    reach it → an H-* entry with a retirement trigger.
18. **Never valid reasons to defer a reachable, validated surface:**
    - "It needs new page objects / helpers": that is the work. Do it or escalate.
    - "Its message is the same as a sibling field's": a distinct field, and especially a distinct **sub-section**,
      is its own coverage unit. Shared message ≠ shared coverage.
    - "Low value": a required field is neither deep nor edge.

    *Why: a profile form had two required address blocks. The looper covered one and silently dropped the
    other; when an audit caught it, it was nearly deferred again on "needs page-object work" and "same messages".
    It took a few lines once "more work" stopped counting.* **Twin sub-sections (billing vs delivery address,
    pickup vs drop-off) are separate units.**
19. **Complete end to end.** Never mark anything "deferred to unit tests". The **single-fault matrix runs
    entirely end to end**: a looper carries the golden row **and every single-fault negative**, one test per
    row. Still bounded by rule 9: only what is built.

### Loopers

20. **Every validated input is a looper**, even a one-box form (a name, an email). Golden row + one single-fault
    row per rule, using the app's **real** messages. Exclude only faults the UI physically prevents (a native
    `required` with no custom message, a clamped number, a disabled control) and **name each exclusion in
    `notes`**. Never fake one.
21. **Same form ⇒ same looper.** An edit that reopens the create form, or a bulk editor that reuses the row form,
    is a looper over the same single-fault matrix, not a golden-only step that silently drops the negatives.
22. **The sheet format.** One CSV per looper, in the section's `sheets/`: a **baseline** (one valid value for
    every field the workflow fills, across every step) and a **cases table**:
    `id · field · value · kind · expected · expectedMessage`. Each case = the baseline with one field swapped.
    `kind` ∈ `positive-baseline` · `complex-but-valid` · `empty-required` · `whitespace-only` · `type-mismatch` ·
    `boundary` · `over-length` · `format-invalid` · `duplicate` · `complex-char-reject`. Hostile strings are
    referenced by name (`@evil:zero-width`). `expected` is `accepted` or `refused`; a refused row carries the
    exact message. *Why single-fault: an all-bad row stops at the first rejection and hides every field after it; one
    field per row reaches every field and shows the whole defect map in one run.*
23. **An inline field error and a server refusal after submit are different surfaces.** A looper row is an
    error shown under the input on the client. A rejection that only comes back **from the server after
    submit** (a top-of-form banner, a toast) is a distinct assertion; when its mechanics differ (a round trip, a
    different surface, needing an existing record: "this email is already registered"), it is **its own
    workflow**, not a looper row. Two-actor or existing-record preconditions (duplicate name, duplicate phone)
    are always their own workflows.

### State and lifecycle

24. **A workflow that acts on existing state starts from its producer.** The state it needs is rebuilt by
    re-running the workflow that produces it, never seeded:
    - `produces` on the **end** (the state the workflow leaves), `requires` on the **start**, from a controlled
      vocabulary of real handle names (`filled-cart`, `placed-order`, `accepted-order`, `returned-to-cart`).
    - **Split by source state: one version per source.** Cancel-from-placed, cancel-from-preparing and
      cancel-from-ready are `CANCEL ORDER v1 / v2 / v3`, each with its own start (requiring that one state), its
      own end and its own aftermath (a ready order also releases the courier). Never one "cancel" with a mixed
      "live order" branch.
    - **Never start from an invented "open from the list" node** with no producer (a dangling start).
    - **Two state tiers.** Bootstrap identities (approved accounts, a connected cast) resolve to a Store; the walk
      stops there. Producible states are chained producer → consumer.
    - **Only build cases whose source is UI-producible today.** A source with no producer yet (a state only a
      timer creates) stays an **unresolved** `requires` until its producer exists. This holds in **both setup
      modes**: an API shortcut is only allowed for a state the screens can really produce (the parity rule).
    - **The flow doesn't change with the setup mode.** Whether the test layer re-runs a producer through the
      screens or through the app's own API (`e2e/docs/TEST_CODE.md` §4) is a script decision. The flow records what the
      product does; a node never says "via API".
25. **When an outside check splits the path (auto-approve vs manual review), build both branches.** A comment
    that merely mentions the other branch is a to-do, not coverage.
26. **Scope a gate to exactly the states that trigger it.** "Locked pending review" applies to submitted /
    under-review / returned states and never to an account that was auto-approved. Say which actors and states
    it covers in `expectedByRole` and `notes`.
27. **A second pass is a different state.** Resubmit, retry, second attempt: its own workflow, producing its own
    handle (`resubmitted-application`), asserting what differs the second time (history now visible, a
    different notice, a changed badge). Never a copy of the first pass.
28. **No raw error surfaces.** Every error path in `expectedByRole` names all three: **refused** (not accepted),
    **in place** (on the same screen, form and input kept), **clean** (a human message containing the real
    reason, no exception names, stack traces, status codes, validation-library text or a generic "something
    went wrong"). "An error is shown" is never enough: it greenlights a raw leak. A row that reds on this is a
    correct red; note the bug id so the red reads as a catch.

### Drawn to run together

The tests run many at a time, and **the canvas is the run plan**: `requires` and `produces` decide what may start
when (`e2e/docs/TEST_CODE.md` §5). So these are decided while drawing, not later.

29. **A state is proven once, then its children run together.** The step right before a producing end is that
    state's **gate**. When its test passes, every workflow that `requires` the state may start; when it fails, none
    of them run. So:
    - **One clear step before each producing end**, the one whose result *is* the state ("the order is placed"), not
      a side check after it.
    - **Require everything the workflow uses**, also from a Store and also for a bystander ("the other restaurant
      sees nothing" → require the Store the other restaurant comes from). A missing `requires` lets it start too
      early.
    - **Inside a workflow the lines say the same:** a step waits for the step above it, and goes on with what that step made.
      Where a line splits, one branch goes on with it and the others get a fresh one. A step with a data sheet finishes
      all its rows first; only its first row can block what is below.
    - **No circles.** A workflow can't require a Store that its own result fills. For a bystander, use one that doesn't
      come from this workflow (another restaurant that also waits for review).
    - **Require nothing it doesn't use.** Cancelling a placed order needs `placed-order`, not `accepted-order`. An
      extra requirement makes it wait, and blocks it for someone else's bug.
30. **Prefer branches over a long chain.** If B, C and D each start from what A leaves, draw three workflows that
    `require` A's state, not A → B → C → D. Three branches run at the same time and fail separately. Draw a chain
    only when each step truly needs the one before.
31. **Mark a workflow that touches what everyone shares** (a platform-wide setting, "the list is empty", suspending a
    shared account): say so in `notes` in plain words ("changes the platform fee for everyone"). Its tests run alone
    (`@serial`). First ask whether the workflow could use its own account instead.

---

## 6. Stores, handles and the spine

### Stores: one node per saved account

- **Onboarding builds it; the Store is where its output lives.** The Store `requires` the handle onboarding
  produces (`built-restaurant`) and `produces` the reusable handle sections consume (`approved-restaurant`).
  The walk stops at the Store; onboarding is not re-run.
- **One Store node per account that a test proves** (saved customer, saved restaurant), described in plain text. It
  `requires` the state that test leaves, and is ready the moment it passes. *Why: with everything in one Store, a flow that
  only needs a customer also waits for the restaurant's approval.*
- **A Store can carry state forward.** After a state-changing section, a **new** Store snapshots the world for
  everything below it (after *Connections*: 1 connected restaurant, 1 unconnected, 1 customer). Add one only
  where the starting state genuinely differs, not one per section.
- **A Store must have a consumer.** Name the section that `requires` it before adding it; a Store nothing
  requires decays into decoration that contradicts the code.
- **Two Stores never produce the same handle** unless the states genuinely differ and each has its own
  consumers. Different states get different names (`built-restaurant` ≠ `approved-restaurant` ≠
  `connected-restaurant`). *Why: with one handle from two Stores, the walk picks by coin flip, and a section
  needing a fresh, unconnected cast silently gets a connected one.*

### The flow says what the product does; the scripts say who builds it

- **The flow** declares **every** end that genuinely produces a handle. If four routes reach "approved account"
  (auto-approve, review-approve, approve after revision, re-review), all four `produce` an approved account.
  Hiding three to tidy the graph is a lie.
- **Exactly one of them fills the Store**: the end whose test saves the account. Give that end the handle the Store
  `requires` (`approved-restaurant`) and the others their own (`auto-approved-restaurant`). A handle is a stop marker
  ("you may start here; don't rebuild above"), not a write instruction.

### Durable vs consumable

- **Durable**: reusing it doesn't change it (a login, an approved account, a saved address) → may be a Store.
- **Consumable**: the workflow destroys it (an order that is placed → accepted → delivered) → **never** a Store;
  minted fresh per test by a reacher (through the screens or the app's own API, per the setup mode).
  Identities are durable; the things they act on usually are not.

### Reuse vs fresh-mint

- A Store identity is a **fresh-mint recipe**, not a shared login. Where a workflow **dirties** an identity so a
  sibling version would start unclean (a connection handshake), mint a fresh one per consumer. Where it doesn't
  (a customer places many orders), reuse the same login.
- Need one extra fresh account lower down? Call onboarding's create on the spot, not a new Store.

### `produces` means the state left behind

- `produces` is the state a workflow **leaves** the entity in, never "creates a new one". A declined payment
  leaves the cart `returned-to-cart`, not `filled-cart`.
- **Give a returned / bounced-back state its own handle name**, distinct from the fresh state, so the fresh
  producer isn't overloaded.

### The spine: declare dependencies; the canvas draws n → n+1 only

- Author job: correct `requires` / `produces`, and sections in **spine order** in `manifest.json`. The canvas
  builds the dependency graph and draws **only direct** dependencies; one an intervening section already carries
  down is inherited and hidden.
- **Never hand-draw a cross-section line for inheritance**, and never wire a section to a farther ancestor when
  an intervening section already carries the state (*kitchen* draws from *checkout*, not back to the Store for
  the customer).

| Line | Meaning | Style |
| --- | --- | --- |
| in-workflow | a step inside one workflow | grey solid |
| between workflows, same section | one workflow's end feeds the next start | indigo solid |
| between sections | a hand-off between sections, including feeding a Store | red dotted |
| inherited | a skip-level dependency already carried down | faint dashed (on select) |

---

## 7. The review loop

1. **Agent drafts.** Every new node is `status: draft` with a `review` reason. No `specRef`.
2. **Agent validates:** `node e2e/cuespec.cjs validate` (errors block; warnings are read and answered).
3. **Human reviews on the canvas.** The section list shows "N to review". Reading the flow is the review.
4. **Refine:** by hand, or by asking the agent; accepted nodes → `refined`.
5. **Human approves** with *Mark reviewed*, then saves.
6. **Agent codes the approved nodes**, sets `status: coded` and `specRef`.

**Code is written only after approval.** Nothing is generated from an unreviewed draft.

---

## 8. Forbidden patterns (rejected in review)

- A matrix or looper built from one list only (business **or** code); a sheet never diffed against the code.
- An error expectation that says only "an error is shown"; a raw error accepted; a failed save that wipes the
  form accepted as fine.
- Backend detail inside a node (URLs, endpoints, codes, rule numbers, test jargon).
- Over-decomposed UI mechanics as separate steps; an assertion as its own node.
- An outcomes map that skips the counterparty or the losing party, or scoping proven on one side only.
- Renaming the same actor per node.
- One section per workflow; unrelated features in one section.
- A raw edge across sections; a reference node used for a forward hand-off.
- Different starts → same end; a start or end with no version; a duplicate version within a title.
- A case step with no `kind`.
- An observable intended assertion watered down to a comment.
- An assertion with no cited intent source; recipients, labels or gate conditions taken from a plan doc or a
  guess instead of traced in code.
- A precondition used as a seeder; another section's steps copied in instead of requiring its handle.
- A permission canary or seeding seam authored as a product step.
- Deferring to a unit-test tier; thinning a looper; a golden-only step for a validated input or a reused form.
- Deferring for "more work", "same message" or "low value"; covering one twin sub-section and not the other.
- A server refusal folded into an inline looper row.
- A dangling start with no producer; different source states lumped into one branch.
- Only the manual branch of an outside check built.
- A gate asserted against a state or actor it doesn't apply to.
- A workflow that uses a Store or a state it doesn't `require`; one that requires more than it uses.
- A chain A → B → C → D where B, C and D each need only A.
- A workflow that changes something everyone shares, with no note saying so.
- A retry modelled as a re-run of the first pass.
- A Store with no consumer; two Stores producing one handle; a Store reused where the workflow dirties it; a
  redundant Store.
- `produces` used to mean "creates"; a returned state sharing the fresh state's handle.
- A hand-drawn inheritance line; a section wired to a farther ancestor.
- Code written from a node that still carries a `review` flag.
