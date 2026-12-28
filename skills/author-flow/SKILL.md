---
name: author-flow
description: Draft or update CueSpec flows (graph.json sections on the canvas) for a product feature, for human review before any test code. Use when asked to add, change or review flows, map a feature into the canvas, or update flows after a product change.
---

# Draft or update a flow

**Read first, every time:** the project's `e2e/AGENTS.md`, `e2e/docs/FLOW_AUTHORING.md` (or
`../../docs/04-flow-authoring.md`), the business document for this feature, and what was already decided
and known: `node e2e/cuespec.cjs context <section>` prints which files (the project-wide ones, this feature's, and those of
the features it builds on). A feature that isn't on the canvas yet: read the project-wide files and those of the
features it will build on.

**No `e2e/cuespec.cjs` in the project?** It was set up by an older CueSpec. Say so and offer the upgrade (`e2e-setup`, "A
project set up by an older CueSpec") before you go on; the commands below need that file.

**Hide steps only when the user asks for it** ("hide the archive flows, the canvas is too crowded"): set `hidden: true` on exactly
those cards. Never hide, or suggest hiding, anything by yourself. By default every step is shown.

**One flow at a time, and only one the user asked for or agreed to.** Drafting a flow takes several minutes and real
usage: if you are suggesting it yourself, name it and wait for a yes.

## Steps

1. **Intent.** List what the feature must do, each item with its source (a decision or a document). Anything
   without a source is a **question** for the user, not a step.
2. **Trace the code.** For each journey, follow UI control → UI module → server handler → guards → what is saved.
   Note the exact labels and messages. Flag unreachable or dead code.
3. **Two lists → one coverage.** List 1: every way a real user could use or break it (business view). List 2:
   every rule the code enforces (validation schemas, status rules, server checks). Merge them. Each difference
   becomes a case, a deferred deep case, a harness constraint or a comment. Never nowhere.
4. **Write the section** (`e2e/data/canvas/<canvas>/sections/<id>/graph.json`, register it in `manifest.json`
   in spine order):
   - Workflows with versions (same start, different ends → `1`, `1.1`, `1.2`; never different starts → same end).
   - Steps in business language; `expectedByRole` for **every** party, including the passive or losing one; scoped
     visibility on both sides.
   - `kind: golden|variant` on every case step; `negative: true` on business negatives; loopers + CSV sheets for
     every validated input; both branches of any outside check.
   - State handles: ends `produce`, starts `require`; returned states get their own handle names; a Store only
     when durable and reused, one per account, `requires` the state whose test saves it.
   - **Draw it to run together** (`FLOW_AUTHORING.md` rules 29–31): one clear step before each producing end (its
     test is the gate for everything below); `requires` lists everything the workflow uses and nothing more; branches
     from one state instead of a long chain; a note on any workflow that changes something everyone shares.
   - **Every new or changed node: `status: "draft"` and `review: "<NEW|CHANGED …: why>"`.**
5. **Validate:** `node e2e/cuespec.cjs validate`. Fix every ERROR; explain or fix every WARN.
6. **Hand over for review.** Tell the user which sections have how many flagged nodes, which workflows will run at
   the same time once the state they share is proven. **Ask at most three questions at a time**, the ones that change the
   flow most, each with your suggested answer. Every other open point goes in the `review` note of the step it is about,
   with the assumption you drew, so the user can settle it while reading the canvas; say how many there are.
   **Stop. Do not write test code until the user approves on the canvas.**

## After a product change

Update only the nodes the change makes wrong. A coded node whose expected result changes goes back to `draft`
with a `review` reason. Record any decision the user makes the same turn, replacing what it
overturns: in `e2e/docs/features/<section>.md` (start from `_TEMPLATE.md`), or in `DECISIONS.md` when it affects several
features.
