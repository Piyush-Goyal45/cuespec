# e2e — Phone script authoring (Flutter) — agent instructions

> **Binding** for every `.mobile.dart`: the phone half of a cross-device flow, and any phone-only test. Read
> before writing or editing one. The **flow** it implements is authored the same way on every canvas
> (`FLOW_AUTHORING.md`); the **QA rules** come from `e2e/AGENTS.md`. This file is their **Flutter mirror**, plus
> the phone-only mechanics, each of which was paid for with lost runs.
>
> Replace `<…>` with your app's facts. Delete this block when done.

---

## 1. Sync rule (read first)

**`e2e/AGENTS.md` and `e2e/docs/TEST_CODE.md` are the source of truth for the shared QA rules; this file mirrors them in
Flutter terms.** The
QA principles (assert intended, reach and observe like a user, every party, no raw errors, collection
visibility, coverage is a union, computed values exact, ticket references, user's eyes × code truth) and the
**structural conventions** (the trio, workflow naming, **import depth**, the Store / golden / reacher model) are
**platform-shared**: only the mechanics differ.

**So any change to a shared rule in one of those two changes here in the same pass, and the reverse.** That
includes "small" structural changes: a folder nesting or depth change, a naming change, a new or retired rule.
When you touch one of them, ask *"is this shared with the phone?"*; if yes, edit this file in the same turn,
and the `.mobile.dart` files if a mechanic changed.

**Not shared** (phone-only, safe to change here alone): finders, the boot helper, fakes, the UI-findings lane,
the natural viewport, device setup, screenshots. When you add phone-only material, append a dated line to the
*Sync log* at the end saying why no change to the shared rules was needed.

| Concern | Governed by |
| --- | --- |
| the flow (nodes, workflow boundaries, Stores, spine) | `FLOW_AUTHORING.md` (canvas-neutral) |
| the QA rules: what and how to assert, reach, cover | `e2e/AGENTS.md` and `TEST_CODE.md` → mirrored here |
| Flutter engineering style | `<phone app>/AGENTS.md`. It binds `lib/`; test code under `integration_test/` follows it in spirit (a test may `find.byType`, pump raw widgets) |

---

## 2. The shared rules, in Flutter terms

| Shared rule (`e2e/AGENTS.md`, `TEST_CODE.md`) | Web mechanic | **Phone mechanic** |
| --- | --- | --- |
| Locators from the real tree (HR 5) | `getByRole` / `getByLabel` / text read off the component | `find.text`, `find.widgetWithText(Type, 'label')`, `find.byType`, derived from the real widget source (`lib/**`). Scope duplicates with `find.ancestor` / `find.descendant`. Never a guessed tree. |
| Never seed; setup modes (§4) | a reacher builds scenery through the goldens (full-UI) or the app's own API (API-setup); or a Store | **Same, with one limit.** Server state may come from the app's own API in API-setup mode (from the web half before it passes the baton, or from a Dart reacher before boot). **Device state never does** (see "API-setup mode on the phone" below). A legacy seeder in the tree is off-limits. |
| Reach like a user (HR 6) | `goto('/orders')` → search → row click | `router.go('/list-or-entry')`, then `find` → `tap` the real row or button. Routing straight to the subject is forbidden; an auth-free entry route (an invitation link) is an accepted entry, like opening the list page. |
| Off-screen ≠ absent | elements are in the DOM | A real phone viewport clips and lazily builds. `reveal(tester, finder)` before interacting; `scrollToEnd(tester)` for content at the tail. Never tap something not rendered. |
| Deep end state, not a toast (HR 7) | tab + status + attributes | `waitForFinder(tester, find.text('<status>'))` on the rendered, navigated-to screen, not an acknowledgement banner. |
| Every party (HR 8) | every party's view | The phone asserts the phone user's end state; the **web half of the trio** asserts every other party. Neither alone is enough. |
| Assert intended (HR 1) | correct red when the app misbehaves | Same: a `.mobile.dart` encodes what the phone flow *should* do; a real bug is a correct red. Never soften. |
| No raw errors (HR 19) | read the component's message | Read your banner / snackbar widget's **own `message` property** and assert refused + in place + clean. A leaked exception string shown to the user is a correct red, never tolerated. Gate on the structural banner, never on a raw string's presence. |
| Coverage = union (HR 21) | sheet ∪ code validators | A phone looper drives **every** sheet row, reconciled against the code's validators. Rows can arrive over the baton from the web half. |
| Computed values exact (HR 17) | exact rendered value | Same, against known inputs. |
| Ticket references (HR 31) | exact title + surface + dated state, or fetched live | Same, in `.mobile.dart` comments and looper notes. |
| Built to run together (§5, HR 34) | many tests at once, gated by the canvas; `@serial` runs alone | **One phone runs one test at a time**, so phone tests queue. The rest holds: each test checks only its own records and needs its parent state proven first. **Passing results on (`relay.ts`) is web only:** a phone test's web half always makes its own job. |
| User's eyes × code truth (§3) | reason from the screen, cross with a code trace | Same: what the phone user sees and does, crossed with the code, surfaces cases nobody listed. |

---

## 3. Layout and import depth (shared structure: changes propagate per the sync rule)

A cross-device flow is a **trio**; its three files mirror the same canvas path:

```
e2e/specs/<canvas>/<section>/[<path>/]<workflow>-vN.web.spec.ts        (the web parties, Playwright)
e2e/specs/<canvas>/<section>/[<path>/]<workflow>-vN.orch.mjs           (the recipe: names both halves)
<phone app>/integration_test/<canvas>/<section>/[<path>/]<workflow>-vN.mobile.dart   (the phone user)
```

- Named after the **workflow** (not a node id); no `NN-` prefix on cross-device files.
- A golden lives beside the workflow whose produced state it re-creates.
- **Import depth is a function of nesting: adding a `<path>/` sub-folder adds one `../` to every relative import
  on both sides.** Fix the web spec, the recipe paths and the `.mobile.dart` together; they move as one.

| From a `.mobile.dart` at `integration_test/<canvas>/<section>/<path>/` | Import |
| --- | --- |
| `integration_test/support/*` | `../../../support/…` |
| `<phone app>/test/support/*` | `../../../../test/support/…` |

---

## 4. The support toolkit (`integration_test/support/`): use it, never re-copy it

- **`baton.dart`** (from CueSpec): `waitForTurn()`, `passToWeb()`, `handoff<T>(key)`, `putHandoff(key, value)`,
  `markDone()`, `markFailed(file, step, error)`, `openCase(name)`, `caseResult(ok:, error:)`,
  `putUiFindings(...)`, `close()`. Tracing: set `traceBaton = baton` once, then `traceStep(name)`,
  `traceCase(name)`, `traceCaseResult(ok:, error:)`.
- **`ui_harness.dart`** (yours): `bootLiveApp(tester)` (returns the router), `reveal`, `scrollToEnd`,
  `drain(tester, ticks:)`, `waitForFinder`, `dismissKeyboard`, `loginAs…`, `open…ByReference`, pickers
  (`pickDate`, `pickRegion`), and **answer helpers for every in-app gate** (§6).
- **A harness per complex screen** (yours): e.g. `stop_verify_harness.dart` for a proof-of-delivery form:
  `capturePhoto`, `signAndSave`, `submitVerify`, `expectScreenClosed`, `expectSynced`, and a
  `…Golden(tester)` that does the whole happy path.
- **`ui_findings.dart`** (from CueSpec): `installUiFindingCollector()`, `publishUiFindings()`.
- **`raw_error.dart`** (from CueSpec): `expectCleanError(text, contains: '<reason>')`.

**Fix a trap in the harness, never in one script.** *Why: private copies of a form helper existed in ten scripts;
one drifted, and it hid two bugs that were already fixed.* A section-local helper is fine while one section uses
it; flag it in its header for promotion to `support/` when a second section needs it.

---

## 5. Device and engine setup

- **Runtime permissions are granted by the engine, not the test.** Before each run, and repeatedly during it, it
  issues `adb shell pm grant` for every permission in `cuespec.config.mjs → mobile.permissions` (location,
  background location, camera, media, notifications). *Why: `flutter test` installs the app mid-run and a fresh
  install wipes grants; Android's own permission dialog then renders on top of the app, a tap aimed at the form
  lands on it, and the failure reads as a broken button.* Add every new runtime permission your app asks for.
- **Permissions after a run say nothing about the run.** `flutter test` uninstalls the app at teardown; the engine then
  installs it again and grants again. Poll during a run if you must measure.
- **Some phones block remote grants.** On OnePlus / Oppo / Realme (ColorOS, OxygenOS 14) the grant fails with
  `SecurityException: GRANT_RUNTIME_PERMISSIONS`: enable *Developer options → Disable permission monitoring*
  (OxygenOS 14: under the **Apps** section, not Debugging). Xiaomi: *USB debugging (Security settings)*. The
  engine prints a loud warning when a device refuses a grant; read it.
- **The phone must be awake and unlocked.** Tests pump the widget tree and can pass while locked, but
  screenshots capture the physical screen: a locked phone yields a gallery of lock screens. The engine wakes it,
  dismisses the keyguard and keeps it on; a secure lock can't be dismissed remotely.
- **The phone needs internet** if the app downloads anything at boot (a web font, remote config). *Why: a font
  fetched from a CDN at boot failed whenever the phone's Wi-Fi dropped; the app opened and closed, and it looked
  like random flakiness for five runs.* Check connectivity first on any boot crash.
- **Emulator vs real device:** an emulator reaches the host at `10.0.2.2`; a real device needs `adb reverse`
  tunnels to `localhost` (the engine sets them up for the baton and the server port).
- **Install signature mismatch** (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`): a differently signed build is already
  installed. Uninstall it once (`adb uninstall <app id>`).
- **`E2E_*` values can't contain spaces.** The engine forwards each as a `--dart-define` through a shell; a
  space splits the argument and `flutter test` aborts with a misleading error. Unset such variables for phone
  runs.
- **The build cache grows without bound.** Each test entrypoint gets its own `.dart_tool/flutter_build/<hash>/`
  (~100 MB) and nothing prunes them. The engine keeps the newest few. *Why: it once reached 31 GB, filled the
  disk, and voided two whole batches. Tests died late for unrelated-looking reasons, and no log mentioned
  space.* **On any strange batch failure, check free disk first.** Check memory too: a lingering Gradle daemon
  holds over a gigabyte.
- **Don't try to skip the build by reusing an APK** with `flutter drive --use-application-binary`. *Why: it was
  measured at 14× slower than a warm rebuild, because the drive runner stalls on device; Gradle's own up-to-date
  checks already do most of the skipping.*
- **Cross-device timing.** The web half's test timeout must exceed the baton deadline (a cold phone build takes
  minutes). The engine stops both halves when either fails, and attributes the **first** failure as the root
  cause and the other side as "aborted partner".

---

## 6. Phone-only rules (each one was paid for)

### Boot and gates

- **Boot the real app root once per test** with `bootLiveApp(tester)`. Re-booting within one test needs
  `pumpWidget(SizedBox())` between boots, or providers bleed between them.
- **Fail fast on a blocking gate at boot.** If the environment can lock the build out ("App update required"),
  `bootLiveApp` asserts that screen is absent and says why, so the failure happens at boot, not three steps later
  on an unrelated screen. The fix is the environment's policy or a newer build, not the script.
- **In-app gates cover every screen** (updated terms to re-accept, a location-sharing consent, a what's-new
  sheet). The widgets underneath are still in the tree, so text assertions pass while taps land on the modal.
  - Answer each gate **through the UI** in one shared helper, scoped to the gate's widget, that taps its real
    button (**never the dimmed background**: a stray tap there can record a *decline*) and asserts it closed.
  - Run the answer helper inside `drain`, `waitForFinder` and `reveal`, and with a short poll after sign-in (the
    gate check lands a beat later). A raw `tester.tap` with no helper before it can still meet the gate.
  - **Fail loudly on an unexpected follow-up** (a second "enable background tracking" dialog). Quietly saying
    "not now" would change the state under test.
  - A gate that is **not** an Android permission can't be granted by the engine; it must be answered in the app.
  - A test whose **subject** is the gate turns the auto-answer off before boot and makes no stray taps while it
    is up.
  - Find a gate by its title when your test branch may predate its widget class.
- **Gate-sensitive tests get their own test user**, untouched by other tests, and run **first** in a batch.
  *Why: a consent dialog appears at sign-in whenever the user holds an active or recently finished job; every
  other phone flow finishes jobs with the shared users, so the consent test's "first time asked" precondition
  was destroyed by whatever ran before it.*

### API-setup mode on the phone

The same rules as `e2e/docs/TEST_CODE.md` §4, applied to a phone. The subject (go online, accept the offer, verify the
pickup) and every assertion are always driven through the phone's UI.

| Starting state | API-setup mode | Full-UI mode |
| --- | --- | --- |
| Server state (a job assigned to this user, an order made ready) | the app's own API: from the **web half** before it passes the baton, or from a **Dart reacher** (`support/api_setup.dart`) before boot | the producing workflow through the screens (usually the web half's golden) |
| Signing the phone user in | the app's own login endpoint; save the token **where the app keeps it** (its secure storage), then boot already signed in. The login screen keeps its own UI test | the login screen |
| Device state: permissions, consent answers, GPS, the offline queue, the keyboard | **never through the API**: the engine grants permissions, the gate helpers answer in-app dialogs, fakes replace sensors | same |

- **Gates still appear after an API sign-in.** Terms and consent dialogs show on start; answer them through the
  UI with the same shared helper, before the first tap.
- **The mode comes from the run**: `--dart-define=E2E_SETUP=api|ui`, passed by the engine from the same setting
  the web half reads. Both halves of a trio run in the same mode.
- **Parity** (as on the web): every Dart API reacher names the UI test that proves the same state through the
  screens.
- **Use the app's own API client** (its HTTP layer, with its auth handling) or plain HTTP to the same endpoints.
  Never its repositories' local caches or the device database: that is seeding the phone.

### Viewport, scrolling, keyboard

- **Natural viewport.** The app renders at the device's real size; never enlarge the test surface. *Why: an
  oversized synthetic surface hid layout bugs structurally; removing it immediately reproduced a 24-pixel
  overflow on a real screen on a green run.*
- **`reveal` before every interaction.** At a real viewport an off-screen list child is **not built**, so a
  finder matches nothing. `reveal` hunts down and then up (a one-way scroll hunts away from a field that is
  back above you), and accepts `.first` / `.last` finders (evaluating `.first` over an empty lazy list throws
  "No element", which only means "not built yet").
- **Content at the tail** (an error banner appended after the form) does not exist until scrolled to:
  `scrollToEnd` before asserting about it, or every row falsely reads "no banner". A field scrolled far off
  can be disposed: check near the top before concluding nothing was reported.
- **Dismiss the keyboard before tapping anything below a text field.** It covers roughly the bottom half of the
  screen; `reveal` makes a widget visible in the scrollable, not touchable. The tap lands on a key, logs
  "would not hit test", nothing happens, and the failure surfaces later as something unrelated. *Why: three
  separate misdiagnoses in one day.*
- **With the keyboard open, a list can drop an off-screen button from the tree entirely**: the finder returns
  empty, not merely off-screen. Dismiss, then find.
- **After dismissing, tap the field before the next `enterText`.** Text entered into an unfocused field on a real
  device is silently dropped, so the next looper row keeps the previous row's text and fails for the wrong
  reason. Tap → drain → enter.
- **Pickers:** a platform date picker and a searchable region sheet are not free text. Search a region sheet by
  **name only** if it filters name-or-code (the combined "Massachusetts (MA)" matches nothing), and scope the
  result row to the list: an unscoped `find.text` also matches the search box's own text, taps the field, and
  leaves the sheet open to swallow later taps.
- **Icon-only tabs:** an unselected tab may show only its icon, so `find.text('Accepted')` finds nothing. Select
  by the tab's icon scoped to the `TabBar` (so a card icon never matches), then wait for the label that appears.
  Anchor absence checks on a rendered card or the tab's own empty message.
- **Multi-step wizards:** only the current step's fields are in the tree; "Continue" may advance without saving
  or validating; submit exists on the last step only; a refused submit may jump back to the first step with a
  problem. Use shared wizard helpers (`goToStep`, `fillField`, `submit`) and a field → step map, never assume
  the error is on screen.

### Fakes

- **Camera:** feed a real placeholder image that is **actually uploaded** through the real endpoint. Fake the
  source, never the upload.
- **Location:** fake the coordinates, keep the real location-report endpoint and the real server-side geofence
  logic.
- **Install a fake right before the one case that needs it, and swap back after.** *Why: a "location services
  off" fake installed at the top of a script made the app refuse every stop verification before any request was
  sent; the failure surfaced three steps later as "the screen never closed" and cost an afternoon blaming
  permissions.* Read the message before blaming permissions: "turn on location services" means a fake, not a
  failed grant.
- **Signatures:** draw on the **canvas widget itself** (`find.descendant(of: pad, matching:
  find.byType(Signature))`), not the pad's column: revealing the column shows its bottom (the Save row) and
  pushes the canvas off the top, so the stroke never reaches the controller, the save is refused client-side,
  and **no request is ever sent**. A run log with no request where one should be is this signature. Assert the
  pad relabels itself after saving, so a miss fails at the pad.
- **Scope a capture tap to its tile** when a form has two capture tiles (photo and document): an unscoped
  `.first` attaches to the wrong one or nothing. Assert the tile relabelled itself.

### Offline-first and sync

- **"The form closed" means "queued", not "done"** in an offline-first app. After submitting, wait for the
  **server** state (the row stops reading "Pending sync"), with a generous poll. The **web half** of the trio
  must also wait for the sync before observing.
- **Where a refusal surfaces depends on the operation.** One that is synced inline shows a server refusal **on the
  form**; one that waits on an earlier upload (a document attached first) pops the form as "queued" and the
  refusal arrives **later**, in a sync queue or a "needs attention" strip. Assert it where it actually appears.
- **A live status stream refreshes itself**: poll it, don't force-refresh around it.

### Jobs, users and cleanup

- **A consumable job must be finished in the same test.** If a phone user can hold only one active job, and a job
  can't be reassigned once in progress, a test that starts a job and stops leaves that user stranded for every
  later test, which then fails on a perfectly working screen. Drive the job to its end.
- **Clean up at the start as well as the end.** A test that fails never reaches its own cleanup, and that is
  exactly when the next test suffers. A cleanup helper releases what can be released and reports **why** a
  release was refused.
- **Vary every value behind a uniqueness rule** per run (email **and** phone **and** any unique id). A
  hardcoded unique value makes a test pass exactly once per database.
- **Legacy, non-canvas phone suites go stale.** Only the canvas suite is maintained; don't trust or extend old
  scripts that bypass it.

### Reporting

- **One screenshot per step:** `traceStep(name)` makes the engine capture the phone's real screen
  (`adb exec-out screencap`) **before** answering, so each picture is the screen as that action left it. A run
  produces a gallery (`index.html`): case → step → screenshot, reds badged, first failure at the top.
- **Layout bugs have their own lane.** `installUiFindingCollector()` routes only layout errors (overflows) to a
  separate list, tagged with the step and screenshot, so a cosmetic overflow never reds a functional test; every
  other error passes through. `E2E_UI_STRICT=true` makes them hard failures for a dedicated layout pass. This is
  routing, not tolerance: raw errors are still never tolerated.
- **`publishUiFindings()` runs in `finally`**, so findings are reported on a red run too.

---

## 7. Skeleton

```dart
void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  testWidgets('<workflow> · <subject>', (tester) async {
    final baton = Baton();
    traceBaton = baton;                                // one screenshot per step
    installUiFindingCollector();                       // layout defects → their own lane
    try {
      await baton.waitForTurn();                       // the web half goes first
      final orderNo = await baton.handoff<String>('orderNumber');   // inputs the web half produced
      await traceCase('courier: accepts the offer');
      final router = await bootLiveApp(tester);        // real app root; fails fast on blocking gates
      // reach: router.go('/offers') → reveal → tap the real row
      // assert the INTENDED end state with waitForFinder on the rendered screen
      await traceCaseResult(ok: true);
      await baton.passToWeb();                         // the web half asserts the other parties
    } catch (e) {
      await traceCaseResult(ok: false, error: e.toString());
      await baton.markFailed('<file>', '<subject>', e.toString());
      rethrow;
    } finally {
      await publishUiFindings();                       // reported on a red run too
      baton.close();
    }
  });
}
```

---

## 8. Forbidden (rejected in review)

- A guessed widget tree; an unscoped finder where duplicates exist.
- Seeding, or a legacy seeder, from a `.mobile.dart` (in either setup mode).
- Device state (permissions, consent answers, GPS, the offline queue) set through the API; writing the app's
  local database or caches to fake a state; a phone half running in a different setup mode from its web half.
- Routing straight to the subject screen.
- Tapping something not revealed; tapping below a text field with the keyboard up; typing into an unfocused
  field.
- Asserting a server result from "the form closed".
- A fake installed for the whole script when one case needs it.
- Granting permissions in the test; judging grants after a run.
- A gate answered by tapping the background; a gate silently declined.
- A test that leaves a consumable job unfinished; cleanup only at the end.
- A hardcoded value behind a uniqueness rule.
- A helper copied into a script instead of fixed in the harness.
- An enlarged test surface.
- A shared rule changed here but not in `e2e/AGENTS.md`, or the reverse.

---

## Sync log

- `<yyyy-mm-dd>`: `<what phone-only mechanic was added>`; no `e2e/AGENTS.md` change needed because `<reason>`.
- (template): "Built to run together" added to both files in the same pass (`e2e/docs/TEST_CODE.md` §5 and the table in §2
  here).
- (template): setup modes added to both files in the same pass (`e2e/docs/TEST_CODE.md` §4 and "API-setup mode on the
  phone" here).
