# Harness constraints (H-*)

What the **test suite** cannot reach or must work around, although the product has it: a surface with no way to
drive it from a test, behaviour reachable only one way, a clarification a test must respect. **Mandatory read
before writing or reviewing a test.** Its sibling, `PRODUCT_CONSTRAINTS.md` (P-*), holds product bugs and
unbuilt surfaces. **Always cite the file and the id**, never a bare number.

## Rules for this file

1. **Every entry is as of its date. Re-verify against the code before citing it**: harness code moves too, and
   a stale entry sends the next reader hunting in the wrong place.
2. **Say what is not reachable, why (the technical cause), and the cost** (which flow steps stay unasserted).
3. **Name the workaround if one is in use**, and list it in `TEST_WORKAROUNDS.md` for sign-off.
4. **Give a retirement trigger.** When it fires, retire the entry in the same pass (mark it RETIRED with the date
   and the test that now covers it).
5. **The file must shrink over time.** A harness limit that never retires is a smell.
6. **Never instruct writing to a bug** here either: a product bug belongs in `PRODUCT_CONSTRAINTS.md`.

_Last reviewed: `<date>` against `<commit>`._

---

## H-1 · <short title>

- **Not reachable:** <surface or channel the suite can't drive or observe>
- **Why:** <the technical reason, with file:line>
- **Cost:** <which flow steps stay unasserted because of it>
- **Workaround in use:** <none / what, where it lives — see TEST_WORKAROUNDS.md #n>
- **Retire when:** <what would make it reachable>
- **Verified:** <date> against <commit>
