# 1. The method, end to end

CueSpec QA is a way of doing **complete end-to-end QA with AI coding agents** while a human keeps control of what
"correct" means. The agent does the volume: reading code, drafting flows, writing and running tests, tracing
failures. The human does the judgment: approving the flows, answering business questions, deciding what a red
means.

It was built and used on a real product: a multi-party marketplace with a web app, a server and a Flutter phone
app, over about six months. That project's suite (private, not in this repo) had 300+ Playwright and Flutter tests across 33 product features,
630 flow steps on the canvas, and 280 recorded runs.

## The loop

```
 ┌───────────────┐   ┌──────────────┐   ┌──────────────┐   ┌──────────────┐   ┌──────────────┐
 │ 1. Context    │──▶│ 2. Draft the │──▶│ 3. Human     │──▶│ 4. Write the │──▶│ 5. Review +  │
 │ (truth first) │   │    flows     │   │    reviews   │   │    tests     │   │    live run  │
 └───────────────┘   └──────────────┘   └──────────────┘   └──────────────┘   └──────┬───────┘
        ▲                                                                            │
        │            ┌──────────────┐   ┌──────────────┐   ┌──────────────┐          │
        └────────────│ 8. Product   │◀──│ 7. Record    │◀──│ 6. Triage    │◀─────────┘
                     │    changes   │   │   (ledger)   │   │   every red  │
                     └──────────────┘   └──────────────┘   └──────────────┘
```

### 1. Context — establish what is true

Before any flow is drawn, the agent needs to know what the product is *supposed* to do. That comes from people
and documents first and from code second. See [02 — Source of truth](02-source-of-truth.md). Set up the
instruction files so every new conversation starts with the same context. See [03 — Context for agents](03-context-for-agents.md).

### 2. Draft the flows

The agent cuts the product into **sections** (one feature each) on one or more **canvases** (e.g. *Web App* and
*Courier App*). Each section is a `graph.json`. Inside it, each user journey is a **workflow**: a coloured start →
steps → end. Every step says, in plain product language, **what the user does and what every affected party
should see**. All drafted nodes are `status: draft`. Rules: [04 — Flow authoring](04-flow-authoring.md).

### 3. Human review on the canvas

The human opens the canvas and reads the flows, not code. New or changed nodes carry a yellow **REVIEW** flag
saying why. The human approves (*Mark reviewed*), edits, or answers the agent's questions. **Nothing is coded
from an unreviewed draft.** This is the single most important gate: reviewing intent before code made the
generated tests far more reliable, and it is cheap, because the reviewer reads plain sentences.

### 4. Write the tests

Only now does the agent write code. It reads the real UI code for *how* to drive each step (exact labels,
roles, routes) and the approved flow for *what* to assert. Nothing is ever seeded: a test's starting state is
built through the screens or the app's own API (the [setup mode](05-writing-web-tests.md#two-setup-modes)), and its
subject always runs through the UI.
Shared expensive state is built once and reused (a **Store**). Each flow version becomes one test file, and each
test id goes back onto its node (`specRef`). Rules: [05 — Writing web tests](05-writing-web-tests.md) and
[06 — Mobile and cross-device](06-mobile-and-cross-device.md).

### 5. Independent review + live run

Two gates before a test counts as done:

- **Independent review.** A fresh agent with no authoring context reads the test against the rules and the flow
  and tries to prove it wrong: unverified locators, asserting what the app does instead of what it should do,
  skipping the real navigation, a missing party.
- **Live run.** The test runs against the real running stack. A test that has only been written has not been
  tested.

### 6. Triage every red

A red is sorted by **how the test died**, never by its name:

- **Broken**: it never reached its assertion (a timeout, a helper crash). It says nothing about the product. Fix
  the test.
- **Verdict**: it reached its assertion and the app disagreed. Either the test asserted something the product
  never promised (correct the test, and say so) or **the product is wrong**. That is a **correct red**: a caught
  bug. It stays red, and the bug is reported with evidence. **Never loosen a test to make it pass.**

See [08 — Run ledger and triage](08-run-ledger-and-triage.md).

### 7. Record

Every run is appended to a durable ledger: verdict, per-case results, why it failed, and **which commit of the
app it ran against**. Screenshots are disposable; the record is not.

### 8. When the product changes

A change card is generated for every new product commit. A sealed agent predicts which flow steps the change
breaks, **before anything runs**. The related tests are then run
against the new code as the real detector, and the prediction is scored. See [07 — Change tracking](07-change-tracking.md).

## Who does what

| Step | Agent | Human |
| --- | --- | --- |
| Context | Reads docs and code, lists open questions | Answers questions, provides the business documents, decides |
| Draft flows | Writes `graph.json`, flags every new or changed node | — |
| Review | Explains choices when asked | Reads the canvas, approves or corrects |
| Write tests | Reads UI code, writes goldens, Stores, specs | — |
| Review + run | A second agent reviews; the first runs and fixes | Watches the evidence for anything surprising |
| Triage | Classifies every red, traces the cause in code | Decides whether a correct red is filed as a bug |
| Change tracking | Predicts, reviews, runs, scores | Approves the flow updates the change requires |

## What makes it work

1. **The flow is the reviewable artifact.** Intent lives in one place a human can read in minutes, and every test
   points back to it.
2. **Never seed.** Every test checks its subject through the real UI. Its starting point is reached through the
   screens or the app's own API (your choice of setup mode), never through the database, so a test cannot pass
   on wiring that no user could ever walk.
3. **Assert the intended behaviour.** Code tells the agent *how* to drive the app, never *what is right*.
4. **Instructions that carry their own reasons.** Every rule in the instruction files says why it exists and
   which real mistake installed it. Agents follow rules they understand far better than rules they don't.
5. **Proof over plausibility.** Strategies are simulated against real history before they are adopted, and the
   change-impact agent is scored on every real use.
