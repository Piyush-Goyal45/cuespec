# Product constraints (P-*)

Known limits of the **product** that tests must respect until they are fixed: bugs that keep a test correct-red,
and surfaces that are not built yet. **Mandatory read before writing or reviewing a test.** Its sibling,
`HARNESS_CONSTRAINTS.md` (H-*), holds what the test suite cannot reach. The two number independently: **always
cite the file and the id** ("PRODUCT_CONSTRAINTS P-3"), never a bare number.

## Rules for this file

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
   the same pass** (mark it RETIRED with the date and why, so old citations still resolve).
6. **The file must shrink over time.** An entry that never retires is a smell: surface it.
7. **Not for coverage gaps** (those go to `DEFERRED_COVERAGE.md`) and not for test-quality feedback.
8. **Reconcile, never append.** When an entry's status changes, fix its title, its body and its status markers
   together. An entry whose title says one thing and whose body says another is worse than none.

_Last reviewed: `<date>` against `<commit>`._

---

## P-1 · <short title> (BUG | UNBUILT)

- **Intended:** <what the product should do> — source: <decision date / document section>
- **Actual:** <what it does instead>, at `<file:line>`; ticket `<#id>` "<exact title>", <state> as of <date>
- **Tests:** <ids held correct-red because of it> / <canvas comment for UNBUILT>
- **Retire when:** <the fix that makes this untrue>
- **Verified:** <date> against <commit>
