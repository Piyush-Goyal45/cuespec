# <Feature name>

Everything decided and known about **this feature only**. File name = the section's id on the canvas
(`checkout.md` for the section `checkout`; one file even when the feature is on two canvases). Something that affects
two or more features goes into the project-wide files instead (`DECISIONS.md`, `PRODUCT_CONSTRAINTS.md`,
`HARNESS_CONSTRAINTS.md`), never into both. The rules for writing an entry are at the end of this file. Copy only what is above them. Create this
file when there is a first thing to write down, and leave out the headings you don't need.

## Decisions

What the humans decided, newest first. It beats every document.

| Date | Question | Decision | Who | Files updated |
| --- | --- | --- | --- | --- |
| <yyyy-mm-dd> | <the question, in plain words> | <the answer> | <name / role> | <docs, flows, tests changed> |

## Product limits

### P-<section>-1 · <short title> (BUG | UNBUILT)

- **Intended:** <what the product should do> — source: <decision date / document section>
- **Actual:** <what it does instead>, at `<file:line>`; ticket `<#id>` "<exact title>", <state> as of <date>
- **Tests:** <ids held correct-red because of it> / <canvas comment for UNBUILT>
- **Retire when:** <the fix that makes this untrue>
- **Verified:** <date> against <commit>

## Test limits

### H-<section>-1 · <short title>

- **Not reachable:** <surface or channel the suite can't drive or observe>
- **Why:** <the technical reason, with file:line>
- **Cost:** <which flow steps stay unasserted because of it>
- **Workaround in use:** <none / what, where it lives — see TEST_WORKAROUNDS.md #n>
- **Retire when:** <what would make it reachable>
- **Verified:** <date> against <commit>

## Left for the last pass

Deep and edge cases, deliberately later (what may go here: `DEFERRED_COVERAGE.md`).

| Case (in user terms) | Why it is deep / edge | Added | Status |
| --- | --- | --- | --- |
| <case> | <reason> | <date> | open / covered by E2E-NN-NNN / retired |

## Resolved

One line each, so old mentions of an id still lead somewhere. Never use the number again.

- P-<section>-0 · <short title>: <what changed>, <date>, now covered by <test id>

---

# Rules for entries (project-wide and per feature)

## Product limits (P-*)

1. **A constraint is a claim about code, and code moves.** Every entry is as of its verification date.
   **Re-read the implementing code before citing an entry**: an audit once found 19 of 34 entries stale, and one
   stale entry, cited as the cause of seven red tests, produced a wrong bug report that had to be retracted.
2. **State the intended behaviour first**, with its source (a decision or a document).
3. **Classify the gap:**
   - **BUG** (built but wrong): tests assert the intended rule; the divergent assertion is a **correct red**
     until the retirement trigger.
   - **UNBUILT** (no surface to drive or observe): no test, a `comment` node on the canvas.
4. **Never instruct writing to the bug.** Never word a BUG as "don't assert X" or "assert the current
   behaviour": that bakes the defect in as a green test and blinds the suite. *Why: an entry once said "do not
   assert that unconnected restaurants can't see it"; the resulting test passed and hid a real leak.* "Don't
   assert" is valid only for UNBUILT surfaces.
5. **Give a retirement trigger**: what makes this entry untrue. When it fires, **narrow or retire the entry in
   the same pass**: delete its body and leave one line under "Resolved" (id, what changed, date, the test that now covers
   it), so old mentions still lead somewhere. Never use the number again.
6. **A file must shrink over time.** An entry that never retires is a smell: surface it.
7. **Not for coverage gaps** (those go to `DEFERRED_COVERAGE.md`) and not for test-quality feedback.
8. **Reconcile, never append.** When an entry's status changes, fix its title, its body and its status markers
   together. An entry whose title says one thing and whose body says another is worse than none.

## Test limits (H-*)

1. **Every entry is as of its date. Re-verify against the code before citing it**: harness code moves too, and
   a stale entry sends the next reader hunting in the wrong place.
2. **Say what is not reachable, why (the technical cause), and the cost** (which flow steps stay unasserted).
3. **Name the workaround if one is in use**, and list it in `TEST_WORKAROUNDS.md` for sign-off.
4. **Give a retirement trigger.** When it fires, retire the entry in the same pass: delete its body and leave one
   line under "Resolved" (id, what changed, date, the test that now covers it). Never use the number again.
5. **A file must shrink over time.** A harness limit that never retires is a smell.
6. **Never instruct writing to a bug** here either: a product bug belongs in `PRODUCT_CONSTRAINTS.md`.
