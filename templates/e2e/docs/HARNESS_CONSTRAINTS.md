# Harness constraints (H-*)

What the **test suite** cannot reach or must work around, although the product has it: a surface with no way to
drive it from a test, behaviour reachable only one way, a clarification a test must respect. **Mandatory read
before writing or reviewing a test.** Its sibling, `PRODUCT_CONSTRAINTS.md` (P-*), holds product bugs and
unbuilt surfaces.

**Only limits that affect two or more features live here** (`H-1`, `H-2`, …), which is most of them. A limit of one
feature lives in `features/<section>.md` as `H-<section>-<n>`.

**A limit is a claim about code, and code moves: re-read the code before you cite one.** Writing, changing or retiring an
entry? The rules and the form are in `features/_TEMPLATE.md`.

_Last reviewed: `<date>` against `<commit>`._

---

_No entries yet._

## Resolved
