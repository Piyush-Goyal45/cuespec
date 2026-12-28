# 4. Flow authoring

A **flow** is the reviewable statement of what the product should do. Tests are written *from* approved flows,
never the other way round. This page is the contract an agent follows when it drafts or edits flows. A copy
for your repo is [`templates/e2e/docs/FLOW_AUTHORING.md`](../templates/e2e/docs/FLOW_AUTHORING.md). Examples come from
the Forkful demo in [`examples/food-delivery`](../examples/food-delivery).

## Vocabulary

| Term | Meaning |
| --- | --- |
| **Canvas** | A surface for one app, e.g. *Web App* and *Courier App*. |
| **Section** | One feature = one `graph.json` (e.g. *Cart & Checkout*). |
| **Feature box** | The `feature` tag groups a section's workflows into boxes (e.g. *cart*, *payment*). |
| **Workflow** | One coloured start → … → end journey (e.g. `CHECKOUT v1`). |
| **Version** | `1`, `1.1`, `2`: which start and which end a journey uses (rules below). |
| **State handle** | A named state a workflow leaves behind (`produces`) or needs (`requires`), e.g. `placed-order`. |
| **Store** | State built once and reused, e.g. a cast of approved users. |

Data layout (the canvas server reads and writes these files; agents edit them directly):

```
e2e/data/
  manifest.json                                   canvases + sections in spine order
  canvas/<canvas>/sections/<section>/graph.json   one section
  canvas/<canvas>/sections/<section>/sheets/*.csv looper data sheets
```

## Node types

| Type in the file (*name on the canvas*) | Use | Key fields |
| --- | --- | --- |
| `workflow-start` / `workflow-end` (*Flow start / Flow end*) | Entry and exit of one journey | `workflowTitle`, `version`, `requires` (start), `produces` (end) |
| `action` (*Step*) | One step: what the actor does + what each party should see | `action`, `expectedByRole`, `kind`, `variantOf`, `negative`, `status`, `specRef` |
| `looper` (*Step with data sheet*) | A step run once per row of a CSV sheet: the golden row + every single-fault negative | the above + `sheetRef` |
| `credential` (*Saved account*) | A **Store**: identities or state the run reuses instead of rebuilding | `key`, `produces`, `requires`, `describes` |
| `precondition` (*Starting state*) | Describes the input state a workflow inherits (information only, never a seeder) | `describes` |
| `comment` (*Note*) | A note: `global` (`!!`, applies everywhere), `feature` (`!`), or `personal` | `text`, `flavor` |
| `reference` (*Link*) | A rare pure pointer to a node in another section | `target` |

Any node may also carry:

- `review`: why a human must look at it. The canvas shows a yellow REVIEW badge.
- `hidden`: shown only under *Show detail*. Set it only when a person asks for a calmer canvas; by default every card is shown.

Edges are `flow` (a step), `reference` (attach a precondition) or `comment` (attach a note).

## How a node maps to tests

| Node | Tests |
| --- | --- |
| `action` with `kind: golden` or `variant` | 1 |
| `looper` | one per sheet row |
| reach / navigation step (notes start with "Reach") | 0: driven as setup inside other tests |
| start, end, comment, credential, precondition | 0 |

`specRef` holds the test ids, comma-separated (`"E2E-21-001,E2E-21-002"`). A node may own more than one test
when one of its outcomes is broken by a known bug: that outcome becomes its own correct-red test, so one known
bug cannot hide the node's other checks. On the step before a producing end the **first id is the gate**: the tests
below wait for it (rule 25), so a known-bug id goes after it.

## Hard rules

1. **Business language only.** A node says what a user does and what each party sees. No URLs, endpoints,
   permission codes, status codes, internal rule numbers or test jargon. ✔ *"The customer pays with a valid test
   card."* ✘ *"POST /orders returns 201."*
2. **One action = one step.** Don't split a step into UI mechanics ("open dialog" → "pick" → "confirm"). The
   outcomes live in `expectedByRole`, never as their own nodes.
3. **`expectedByRole` names every affected party**: the actor, every counterparty, and the **passive or losing
   party** that the actor's view never shows. For anything scoped (who may see X), assert both halves: the
   intended recipient **sees** it, and someone who should not, **does not**.
4. **Stable actor names** across the whole canvas (`customer`, `restaurant`, `restaurant-other`, `courier`,
   `courier-other`, `admin`), so one actor's experience can be traced.
5. **Segment by feature.** A section holds many workflows; a big area may be split into several sections. Never
   one section per workflow, never unrelated features in one section.
6. **Sections connect through state handles, never through a raw edge.** The producer's end `produces` a
   handle, the consumer's start `requires` it, and the canvas draws the hand-off. A raw edge across sections fuses
   them into one chain that can no longer be built or tested on its own.
7. **Versioning.** Same start, different ends → sub-versions (`1` / `1.1`, `1.2`). Different start *and* end →
   distinct versions (`1`, `2`). **Different starts → same end is forbidden.**
8. **Every case step has a `kind`.** `golden` = the happy path; `variant` = one deviation from it (with
   `variantOf`). A bare step with no alternatives is still `golden`. Exempt: reach steps and loopers.
9. **Assert the intended behaviour. A correct red beats a comment.** If the app breaks the rule, the node still
   states the rule and its test ships red. Only a truly unbuilt surface (nothing to drive or observe) stays a
   comment. Intent has a named source; see [02](02-source-of-truth.md).
10. **Preconditions describe, they never build.**
11. **Business negatives, not test machinery.** A negative is a rule a user can hit ("can't order below the
    minimum"), authored as an `action` with `negative: true`. Permission canaries and seeding seams don't belong
    in a flow.
12. **Coverage is a union of two lists, built separately, then merged.**
    - **List 1, what a QA imagines:** every field, state, sequence and way a real user could break it.
    - **List 2, what the code enforces:** read the validation schema, the status rules, every server check.

    Every difference between the two lists is resolved: a test case, a deferred deep case, a harness constraint
    or a comment. Never nowhere. A rule the business obviously needs is a case **even when no validation exists**.
    That is the most valuable case, because it is unguarded. (In the original project a form's sheet had 10
    negatives while its schema enforced about 20 rules; half the validated surface looked covered and wasn't.)
13. **A failing outside service is a business negative** ("the licence registry is down"): the user really meets
    it. Every external seam owes a failure path: refused, in place, clean message, nothing lost.
14. **"More work" never justifies deferring.** Needing new page objects, or showing the same message as a sibling
    field, is not a reason to defer a reachable, validated field. Twin sub-sections (billing vs business address)
    are separate coverage units.
15. **Complete end to end.** No "deferred to unit tests". The single-fault matrix runs in E2E, one test per row.
16. **A workflow that acts on existing state starts from its producer.** Cancel-from-placed, cancel-from-preparing
    and cancel-from-ready are three versions, each with its own start that requires its own state. Never one
    "cancel" with a mixed branch, never an invented "open from the list" start with no producer.
17. **Same form ⇒ same looper.** An edit that reopens the create form reuses the create form's matrix.
18. **Every validated input is a looper**, even a one-box form. Exclude only faults the UI physically prevents,
    and name the exclusion in `notes`.
19. **An inline field error and a server refusal after submit are different surfaces.** The server refusal (a
    banner, a toast, needing existing state) is its own assertion, and often its own workflow.
20. **When an outside check splits the path (auto-approve vs manual review), build both branches.** A comment
    that mentions the other branch is a to-do, not coverage.
21. **Scope a gate to exactly the states that trigger it.** An auto-approved account is never "locked pending
    review".
22. **A second pass is a different state.** Resubmit / retry gets its own workflow asserting what differs the
    second time (history visible, different notice).
23. **Verify the mechanics in code.** The intent comes from the source of truth. The exact recipients, status
    labels and gate conditions you assert against are read from the code.
24. **No raw error surfaces.** Every error path asserts three things:
    - **Refused:** the bad input is not accepted.
    - **In place:** the reason is shown on the same screen, and the form and the user's input are kept.
    - **Clean:** a human message that contains the real reason, with no exception names, stack traces, status
      codes or generic "something went wrong".

    "An error is shown" is not enough: it greenlights a raw leak.
25. **Draw it to run together.** `requires` and `produces` are also the run plan: when the step before a producing end
    passes, every workflow that requires that state may start at the same time; when it fails, none of them run. Inside a
    workflow each step waits for the one above it, and goes on with its result.
    - Require **everything** the workflow uses, bystanders from a Store included, and **nothing** it doesn't.
    - Prefer **branches** (B, C and D each start from what A leaves) over a chain A → B → C → D. Branches run at the
      same time and fail separately.
    - Say in `notes` when a workflow changes something everyone shares: its tests run alone.

    More: [Running tests in parallel](05-writing-web-tests.md#running-tests-in-parallel).

## State: Stores, handles and the spine

- **The flow states what the product does; the scripts decide who builds it.** If four routes reach "approved
  account", all four ends say so: that is product truth. Exactly one of them fills the Store, the one whose test saves the
  account, so it has its own handle name. A handle is a stop marker for the walk that rebuilds preconditions, not a write instruction.
- **Durable vs consumable.**
  - **Durable:** reusing it does not change it, such as a login or an approved account. It may live in a Store.
  - **Consumable:** the test destroys it, such as an order that gets placed, accepted and delivered. It is never
    a Store: one test goes on with it, every other test mints a fresh one.
- **Dirties it → mint fresh.** If a workflow changes an identity so that a sibling test would start in the wrong
  state, it builds its own instead of reading the Store.
- **A Store must have a consumer.** Two Stores must not produce the same handle unless the states really differ.
- **Name returned states separately.** A declined payment leaves the cart `returned-to-cart`, not `filled-cart`.
  `produces` means the state the workflow *leaves*, never "creates a new one".
- **Declare dependencies, don't draw them.** Put sections in spine order in `manifest.json`. The canvas draws only
  direct n → n+1 dependencies and hides inherited ones.

Line types on the canvas:

| Line | Meaning |
| --- | --- |
| grey solid | a step inside one workflow |
| indigo solid | one workflow's end feeds the next start, same section |
| red dotted | a hand-off between sections (including feeding a Store) |
| faint dashed | an inherited dependency, or another way to the same state (shown when selected) |

## The review loop

1. **Agent drafts.** Every new node is `status: draft` and carries a `review` reason, e.g. *"NEW step: …"* or
   *"CHANGED expected result: …"*.
2. **Human reviews on the canvas.** The section list shows "N to review".
3. **Human approves** with *Mark reviewed*, then saves, or asks for changes.
4. **Agent codes the approved nodes** and sets `status: coded` and `specRef`.

A flagged node is **not approved**: do not script it. Run `node e2e/cuespec.cjs validate` after every
edit.

## Forbidden patterns

- A matrix built from one list only (business **or** code).
- An error expectation that says only "an error is shown".
- Backend detail inside a node.
- Over-decomposed UI mechanics as separate steps.
- An outcomes map that skips the counterparty or the losing party, or scoping proven on one side only.
- A raw edge across sections, or a reference node used for a forward hand-off.
- Different starts → same end; a workflow node with no version.
- An intended assertion watered down to a comment when it can be observed.
- A precondition used as a seeder.
- A case step with no `kind`.
- A dangling start with no producer; different source states lumped into one branch.
- A golden-only step for a validated input or a reused form.
- Only the manual branch of an outside check built.
- A gate asserted against a state it doesn't apply to.
- A retry modelled as a re-run of the first pass.
- A recipient, label or gate condition taken from a plan doc or a guess instead of traced in code.
- A Store reused where the workflow dirties it; a redundant Store.
- A hand-drawn inheritance line.
- A workflow that uses a state it doesn't `require`, or requires one it doesn't use.
