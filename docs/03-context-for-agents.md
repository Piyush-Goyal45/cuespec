# 3. Context for agents: instructions that survive every conversation

Coding agents forget everything between conversations, and long conversations get summarised. If a rule, a
decision or a finding is not written into a file the next session reads, it is lost and the next session repeats
the mistake. Everything below exists to make **any conversation able to start cold and still have the full
context**.

## Three layers of instructions

| Layer | File | Holds | Example rules |
| --- | --- | --- | --- |
| **Global**: how this human wants to work | `~/.claude/CLAUDE.md` | Working style, approvals, tone | "Tell me each step before you do it." "Never publish a report I didn't ask for." "Ask, don't improvise." |
| **Project**: how the product is built | `<repo>/CLAUDE.md` and per-package `CLAUDE.md` | Stack contracts, coding conventions | "Types live in sibling `types.ts`." "No `any`." |
| **E2E**: how QA is done here | `<repo>/e2e/CLAUDE.md` | The QA contract: method, hard rules, forbidden patterns, where things live | "Never seed; set up through the UI or the app's own API." "Assert intended, not observed." |

The E2E file is the heart. A **routing table** at its top tells the agent which other document to read for which
kind of task. Templates for all three: [`templates/`](../templates/).

## Routing: read the right document before touching anything

```markdown
## Always read first (any e2e task)
| File | What it governs |
| e2e/CLAUDE.md                      | the suite contract |
| e2e/docs/PRODUCT_CONSTRAINTS.md    | known product limits, numbered P-1… |
| e2e/docs/HARNESS_CONSTRAINTS.md    | known test-harness limits, numbered H-1… |
| e2e/docs/DECISIONS.md              | what the humans decided, dated (beats every document) |

## Then, by target
- Web spec        → docs/FLOW_AUTHORING.md, docs/DEFERRED_COVERAGE.md
- Phone script    → docs/MOBILE_SCRIPT_AUTHORING.md
- A stub or fake  → docs/TEST_WORKAROUNDS.md (every boundary workaround, for sign-off)
- Notifications   → <the business notification matrix> (the truth for recipients)
```

Name the two constraint files with **different prefixes** (P-*, H-*). In the original project both used C-1, C-2,
…, and eleven numbers collided. Agents then cited "C-6" for the wrong file.

## Constraint files: known limits, kept honest

A constraint is a **claim about code**, for example *"the order list does not refresh after pickup (bug #123)"*.
Code moves, so constraints go stale. An audit in the original project found **19 of 34 entries stale**, and one
stale entry was cited as the cause of seven red tests. That produced a wrong bug report, which had to be
withdrawn. Rules:

1. Each entry states the **intended** behaviour, then labels the gap **UNBUILT** (no surface to drive) or **BUG**
   (built but wrong). Never word a bug as "don't assert X", because that wording teaches the next agent to assert
   the bug.
2. Each entry has a **retirement trigger**: what would make it untrue.
3. **Re-verify against the code before citing.** If a constraint is the reason a test is red, re-read the
   implementing code first.

## Every gap has a home, never nowhere

When the agent notices a gap it is not fixing now, it goes into exactly one of four places:

| Gap | Home |
| --- | --- |
| Built but wrong | Assert the intended rule now and ship a **correct red** |
| Built and right, but a deep / edge case for later | `DEFERRED_COVERAGE.md` |
| No surface exists to drive or observe | A **comment** node on the canvas |
| Built, but the harness can't reach it | A numbered **harness constraint** with a retirement trigger |

A gap that is none of these is invisible and reads as covered.

## Docs ship with the change

Before calling anything done, the agent asks: **what did I just make untrue?** It then fixes that in the same
pass: a constraint whose bug is now fixed, a spec header claiming a gap that was just filled, a renamed path, a
doc describing behaviour that changed. A doc that outlives the code it describes is worse than no doc: it is
trusted and wrong.

If the same rule lives in two files (e.g. the web contract and its Flutter mirror), it changes in both files in
the same pass.

## A decision is a change

A call made in conversation ("past dates aren't allowed", "the notification matrix wins") goes into the docs
**in the same turn**, and **replaces** what it overturns. Check the title, the body, any "decision pending"
marker, and every other file repeating the old stance.

## Ticket references: complete or live

A doc or test that cites a ticket either records its **exact** title, scope and current state with a date, or
the agent **fetches the ticket live** before relying on it. A loose paraphrase ("the raw-error bug") outlives the
fix and mis-scopes the defect. In the original project, a ticket closed months earlier kept being cited as an open
general bug.

## Write rules the way they will be read

What made the instruction files work:

- **Every rule carries its reason and the incident that installed it.** *"Absence checks need a load anchor:
  this exact gap let a leaked row pass while the list still said 'Loading…'."* Agents generalise from the story.
- **A forbidden-patterns list** at the end of each contract. Reviewers (human or agent) check against it.
- **Plain product language** in flows; exact technical language in test rules.
- **One owner per rule.** A rule shared by two files names which file is the source and which is the mirror.

## Long work: handoff and progress notes

Laptops shut down and conversations get summarised mid-task. For any multi-hour job, keep a `PROGRESS.md`
outside the chat with:

- what ran, with results and where the evidence is
- what is still to run, in order
- open decisions waiting on the human
- how to restart the environment (exact commands)

Update it after every meaningful step. A new session reads it first and continues. A one-line pointer to it in
the agent's memory makes this automatic.

## Memory

If your agent has persistent memory, keep it for things that are **not** in the repo: the human's preferences,
decisions with their reasons, pointers to external resources. Don't duplicate code facts or git history there.
Re-verify any memory that names a file or flag before acting on it.
