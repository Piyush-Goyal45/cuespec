---
name: write-test
description: Turn APPROVED CueSpec flow nodes into end-to-end tests — Playwright web specs, goldens, Stores, and cross-device web + Flutter trios — then get them independently reviewed and run live. Use when asked to code, script or implement approved flows or to write E2E tests from the canvas.
---

# Write tests from approved flows

**Read first:** the project's `e2e/CLAUDE.md` (the QA contract) and, for phone halves,
`e2e/docs/MOBILE_SCRIPT_AUTHORING.md`. Background: `${CLAUDE_PLUGIN_ROOT}/docs/05-writing-web-tests.md` and
`${CLAUDE_PLUGIN_ROOT}/docs/06-mobile-and-cross-device.md`. Worked samples:
`${CLAUDE_PLUGIN_ROOT}/examples/food-delivery/e2e/`.

## Gate

Only nodes **without** a `review` flag and with status `refined` (or `draft` that the user explicitly approved)
may be coded. If a node is still flagged, stop and say so.

## Steps

1. **Read the screens** the workflow touches. Derive every locator from the component source (role, label, text,
   position in the tree). Note the source file next to the locator in the page object.
2. **State supply.** Reuse goldens (`*.golden.ts`) for every precondition: `build*` reachers for consumables,
   `get*` from a Store for durable identities. Never seed, never re-implement a path. A Store is filled by its
   filler script, never by a spec.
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
   **Written to run next to other tests** (`e2e/CLAUDE.md` §5): each test builds its own start and checks only its
   own records. `describe.serial` only when a test uses the previous test's result. `@serial` only when it changes or
   counts something everyone shares and can't have its own account.
4. **Assert the flow's `expectedByRole`, all of it**: every party (separate browser contexts), tab moves on every
   side, exact computed values, absence only after a load anchor, errors refused + in place + clean. If the app
   breaks the rule, the test stays red. Never loosen it.
5. **Cross-device:** `<workflow>-vN.web.spec.ts` + `.orch.mjs` recipe + `.mobile.dart` (inside the Flutter app),
   coordinated through the baton (`${CLAUDE_PLUGIN_ROOT}/harness/`).
6. **Independent review.** Spawn the `test-reviewer` agent with the spec paths and the flow section. Fix what it
   proves.
7. **Live run**, file by file first, against the real stack (`npx --no-install playwright test <file>` in the test
   folder, so only the project's own Playwright runs; or
   `node e2e/cuespec.cjs engine <recipe>` with a phone attached). Both read the address and test logins from `e2e/.env`;
   if it doesn't exist yet, offer to create it (`e2e-setup`, step 2) instead of typing them into every command. Use the
   `triage-red` skill for every red.
8. **Link.** Set each node's `specRef` (comma-separated ids) and `status: "coded"`. On the step before a producing
   end, **the first id is the gate** (everything below waits for it), so a known-bug id goes after it. Everything the
   tests take from a Store must be in the workflow's `requires`; if it isn't, that is a flow change: flag it for
   review. Update every doc the change made untrue in the same pass.
9. **Run them together.** `node e2e/cuespec.cjs run <ids or folder>` prints the plan: what starts right away and what each gate unlocks. **Show it to the user in plain words and wait for their
   OK**, then run the same command with `--yes`. A test that passes alone but fails here shares something with
   another test: find what, don't lower the worker count. If the machine was never measured, offer
   `node e2e/cuespec.cjs size-workers` first.

Ask before spawning more than one agent, and say which model. Escalate instead of improvising: if a step can't
be driven through the UI, stop and ask. Never fall back to an API call to get past a step in a test's subject.
