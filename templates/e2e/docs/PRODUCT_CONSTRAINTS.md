# Product constraints (P-*)

Known limits of the **product** that tests must respect until they are fixed: bugs that keep a test correct-red,
and surfaces that are not built yet. **Mandatory read before writing or reviewing a test.** Its sibling,
`HARNESS_CONSTRAINTS.md` (H-*), holds what the test suite cannot reach.

**Only limits that affect two or more features live here** (`P-1`, `P-2`, …). A limit of one feature lives in
`features/<section>.md` and carries the feature in its id (`P-checkout-3`), so an id always says which file to open and
two entries can never share one. *Why: in the original project one file held every limit of every feature. It grew to
747 lines, every agent read all of it for every task, and more than half of the entries were already resolved.*

**A limit is a claim about code, and code moves: re-read the code before you cite one.** Writing, changing or retiring an
entry? The rules and the form are in `features/_TEMPLATE.md`.

_Last reviewed: `<date>` against `<commit>`._

---

_No entries yet._

## Resolved
