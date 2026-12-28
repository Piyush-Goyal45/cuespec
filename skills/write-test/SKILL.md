---
name: write-test
description: Turn APPROVED CueSpec flow nodes into end-to-end tests — Playwright web specs, goldens, Stores, and cross-device web + Flutter trios — then get them independently reviewed and run live. Use when asked to code, script or implement approved flows or to write E2E tests from the canvas.
---

# Write tests from approved flows

**No `e2e/cuespec.cjs` in the project?** It was set up by an older CueSpec. Say so and offer the upgrade (`e2e-setup`, "A
project set up by an older CueSpec") before you go on; the commands below need that file.

**Read first:** the project's `e2e/AGENTS.md` (what is correct), `e2e/docs/TEST_CODE.md` (how tests are built), the files `node e2e/cuespec.cjs context <section>` prints
(decisions and known limits for this feature) and, for phone halves, `e2e/docs/MOBILE_SCRIPT_AUTHORING.md`. The rules are complete there. Only if one is unclear, or for a first
phone test, open the background in `../../docs/` (05 web, 06 phone). Worked samples:
`../../examples/food-delivery/e2e/`.

## Gate

Only nodes **without** a `review` flag and with status `refined` (or `draft` that the user explicitly approved)
may be coded. If a node is still flagged, stop and say so.

## Steps

1. **Read the screens** the workflow touches. Derive every locator from the component source (role, label, text,
   position in the tree). Note the source file next to the locator in the page object.
2. **State supply: follow the line on the canvas** (`e2e/docs/TEST_CODE.md` §5, principle 6). Never seed, never
   re-implement a path.
   - **A straight line:** the test goes on with what the test above made (`takeOver`), and makes a fresh one when there is
     none. Where the line splits, the golden test takes it over and the others always make a fresh one. You decide which,
     and say it in the spec's header ("Goes on: …").
   - The test whose result is needed below ends with `passOn(…)`, after its last assertion.
   - **Durable accounts** come from a Store (`get*`). The test that proves the account saves it as its last line.
   - **Fresh states** come from a `build*` reacher.
   - **Reachers live in `<workflow>.reach.ts`, both setup modes behind one name.** The `ui` version calls the
     goldens. In API-setup mode (`setupMode` in `cuespec.config.mjs`), also write the `api` version on
     **API objects** in `e2e/api/`: one class per area, each method naming the screen action it replaces, and
     only endpoints the app's own screens call (read them from the UI's data layer, never invent one).
   - Every API reacher names its **parity** test (the UI test proving that state through the screens). No parity
     test yet → the reacher stays UI-only and you say so.
   - Label reacher-built setup `SETUP (<mode>) — …`. Specs never branch on the mode.
   - Phone: server state may come from the API; device state (permissions, consent, GPS) never does.
3. **One spec file per flow version** (`NN-<workflow>-v<version>.spec.ts`), with a header naming the flow,
   version, roles and source of truth. Wrap preconditions in `test.step('SETUP — …')` and the behaviour in
   `test.step('SUBJECT — …')`. Test ids `E2E-<NN>-<case>` in title order.
   **Written to run next to other tests** (`e2e/docs/TEST_CODE.md` §5): each test can make its own start and checks only its
   own records. `describe.serial` only when the order itself is the subject. `@serial` only when it changes or
   counts something everyone shares and can't have its own account.
4. **Assert the flow's `expectedByRole`, all of it**: every party (separate browser contexts), tab moves on every
   side, exact computed values, absence only after a load anchor, errors refused + in place + clean. If the app
   breaks the rule, the test stays red. Never loosen it. **Fail fast:** the first check waits for the screen, the soft checks
   after it use a 2-second limit (`e2e/docs/TEST_CODE.md`, rule 29).
5. **Cross-device:** `<workflow>-vN.web.spec.ts` + `.orch.mjs` recipe + `.mobile.dart` (inside the Flutter app),
   coordinated through the baton (`../../harness/`).
6. **Independent review.** Have a **fresh** agent (a sub-agent, or a new conversation the user opens) review them with
   `node e2e/cuespec.cjs skill test-reviewer`, the spec paths and the flow section. Never review your own tests instead. Fix what it
   proves.
7. **Live run** against the real stack, **with the runner**: `node e2e/cuespec.cjs run <ids or folder>`. It prints the plan: what
   starts right away and what each gate unlocks. Tell the user that plan in plain words. If they already asked you to run
   the tests, that is the OK: start it with `--yes`. Otherwise wait for it. Plain Playwright (`npx --no-install playwright test <file>`, inside the test
   folder) is only for working on **one** file: it knows no gates and runs one test at a time. Web + phone:
   `node e2e/cuespec.cjs engine <recipe>` with a phone or an Android emulator connected; without one it stops before starting anything. All read the address and test logins from `e2e/.env`;
   if it doesn't exist yet, offer to create it (`e2e-setup`, step 2) instead of typing them into every command. Use the
   `triage-red` skill for every red; a new failure isn't labelled "correct-red" before the user confirms it.
   The plan says "not measured yet"? After this first run, **green or red**, offer `node e2e/cuespec.cjs size-workers` (about three
   minutes with short tests; it leaves out tests that are red anyway). After a whole run the runner reminds you: pass its offer on
   to the user, and on a no run it with `--never`.
8. **Link.** Set each node's `specRef` (comma-separated ids) and `status: "coded"`. On the step before a producing
   end, **the first id is the gate** (everything below waits for it), so a known-bug id goes after it. On a data-sheet step the first
   id is the normal row: only that one can block what is below. Everything the
   tests take from a Store must be in the workflow's `requires`; if it isn't, that is a flow change: flag it for
   review. Update every doc the change made untrue in the same pass.
9. **Run once more, linked.** The runner reads the gates from `specRef`, so run the folder again after step 8: `node e2e/cuespec.cjs run
   <folder> --yes`. A test that passes alone but fails here shares something with
   another test: find what, don't lower the worker count. In the notes, write the runner's command as the way to run the tests.

Ask before starting more than one agent, and say which model. Escalate instead of improvising: if a step can't
be driven through the UI, stop and ask. Never fall back to an API call to get past a step in a test's subject.
