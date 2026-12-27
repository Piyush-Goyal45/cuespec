# Deferred coverage: the last pass, across all sections

Edge and depth cases on **built, working surfaces** that were deliberately sequenced last: tests are first
written with the happy paths and the negatives, then a careful final pass covers depth, **for every section**.
This file holds the rules and the sweeps for that pass. **The items themselves are listed per feature**, under "Left for
the last pass" in `features/<section>.md`. An item noticed and not written there is an item lost.

## What belongs here, and what does not

| Kind of gap | Where it goes | Why |
| --- | --- | --- |
| deep / edge case on a built surface | **the feature's file**, "Left for the last pass" | reachable today; we chose order, not omission |
| truly unbuilt surface (no UI, no observable channel) | a `comment` node on the canvas | nothing to observe |
| built but wrong (a real bug) | assert the rule → **correct red now** | never park a bug here to avoid a red |
| the harness can't reach a built surface | an H-* entry with a retirement trigger (the feature's file; `HARNESS_CONSTRAINTS.md` when it affects several) | a limit, not a choice |

A gap that is none of these reads as covered and nobody sees it.

**Never valid reasons to defer:** "it needs new page objects or helpers" (that is the work), "its message is
the same as a sibling field's" (a twin field or sub-section is its own unit), "low value" (a required field is
neither deep nor edge). And no **error-surface** case is ever deferred: a raw error reaching a user is a correct
red now (standing sweep 5).

## Standing sweeps: run these against EVERY section in the last pass

1. **Date and time floors and ceilings.** For every date input: a date before today, a date absurdly far in the
   future, and the ordering rule between related dates (delivery after pickup). Assert the app's real message,
   refused in place.
2. **Numeric bounds.** Zero, negative, non-integer and absurdly large, for every numeric field (quantity, price,
   weight, size).
3. **External-dependency failure.** Every third-party seam (payments, maps or address lookup, registries,
   storage, email): the dependency is **down** → refused, in place, clean message, nothing lost. A seam that
   **fails open** (accepts anything when the dependency is down) may itself be a bug: flag it.
4. **Optional sections.** Sub-forms a user can open but the golden never touches (special instructions, extra
   details): each still validates and saves.
5. **No raw or technical error may reach the user, on ANY failure path.** For every form and every action that
   can fail, **drive it to fail** and assert a clean, human, in-place message. Correct red **now** on any leak:
   a generic validation-envelope message, an exception string, "Internal Server Error", database or constraint
   text, a stack trace, a developer error id. Two traps: a looper that only trips **client-side** checks never
   reaches the server, so a server leak stays invisible; and "an error appeared" green-passes a raw leak.
   Include rows that reach the failing layer, and assert the exact clean message.
6. **Hostile text everywhere a user types:** emoji, zero-width, right-to-left, very long, control characters,
   script-like text. Accepted cleanly where valid; refused cleanly where not; never a crash or a raw error.
7. **Double actions and races:** double-click submit, two tabs acting on one entity, back-button after submit,
   acting on a stale screen after someone else changed the state.

## Needs a long-running test (not reachable by a normal run)

Behaviour that only happens after real time passes (an expiry after 24 hours, a scheduled job, a reminder).
Record it here with the decision about how, or whether, it will be covered.

| Behaviour | Why a normal run can't reach it | Decision | Date |
| --- | --- | --- | --- |
| <e.g. unpaid order expires after 24 h> | <timer, no UI to fast-forward> | <covered by …/not covered> | <date> |

## Out of QA scope, by decision (not gaps)

| What | Decided by | Date |
| --- | --- | --- |
| <e.g. the internal operations panel> | <who> | <date> |

## Keeping the items true

The items sit in the feature files. When one is covered, mark it with the test id (don't delete it: the history shows
what the last pass did). When one goes stale, correct it in place and mark it RESOLVED or RE-GROUNDED with the date.
