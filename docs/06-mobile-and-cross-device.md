# 6. Mobile and cross-device flows

Many real journeys cross devices: a restaurant marks an order ready **on the web**, a courier accepts it **on a
phone**, the customer watches the courier **on the web**. Testing each half separately misses exactly the part
that breaks most: the hand-off. CueSpec runs both halves as **one test**, coordinated by a small server called
the **baton**.

## The trio

A cross-device flow version is three files that mirror one canvas path:

```
e2e/specs/<canvas>/<section>/<workflow>-vN.web.spec.ts      web half (Playwright)
e2e/specs/<canvas>/<section>/<workflow>-vN.orch.mjs         recipe: names both halves
mobile/integration_test/<canvas>/<section>/<workflow>-vN.mobile.dart   phone half (Flutter)
```

The phone half must live inside the Flutter app (it compiles against the app). When you move a folder, fix the
relative import depth on **both** sides together.

## The baton

Two programs that cannot call each other (a Playwright run and a `flutter test` run) stay alive at the same time
and coordinate through one in-memory HTTP server ([`tools/orchestration/baton.mjs`](../tools/orchestration/baton.mjs)):

| Endpoint | Meaning |
| --- | --- |
| `GET /state` | whose turn, run status, the hand-off bag |
| `POST /pass {to}` | hand the turn to the other side |
| `POST /handoff {key,value}` | share a value (the order number the phone must find) |
| `POST /fail {side,file,step,error}` | first caller wins: this is the root cause, and it frees the waiting partner at once |
| `POST /case`, `/case-result`, `/step` | name the test case and the step, so the report can say *which* case failed at *which* step, with a screenshot |

**Messages, not timeouts.** A side waits by re-asking every 400 ms. It throws the moment its partner marks
failed. The deadline (30 min) is only a backstop for a hard crash. Before it was raised, a correct six-row phone
form run (13 minutes) was reported as a "partner crash".

Clients: [`harness/playwright/baton.ts`](../harness/playwright/baton.ts) and
[`harness/flutter/baton.dart`](../harness/flutter/baton.dart). The phone half does nothing with the
baton when `BATON_URL` is unset, so it can still run alone while you iterate. The web half runs only through the engine.

## The recipe

```js
// e2e/specs/mobile/dispatch/accept-delivery-v1.orch.mjs
export default {
  flow: 'dispatch.accept-delivery-v1',
  web: 'specs/mobile/dispatch/accept-delivery-v1.web.spec.ts',
  mobile: 'integration_test/mobile/dispatch/accept-delivery-v1.mobile.dart',
  initialTurn: 'web',                      // web marks the order ready, then passes
  roles: { web: 'restaurant', mobile: 'courier' },   // labels in the run viewer
  env: { E2E_COURIER: 'courier-1' },       // optional: pin E2E_* settings for this version
};
```

Run it: `node e2e/cuespec.cjs engine specs/mobile/dispatch/accept-delivery-v1.orch.mjs`

## What the engine does for you

[`tools/orchestration/engine.mjs`](../tools/orchestration/engine.mjs):

- Starts the baton on a free port and launches both halves concurrently. A red on either side stops both.
- **Emulator or real phone.** An emulator reaches the computer at `10.0.2.2`. For a real phone on USB it opens
  `adb reverse` tunnels and the phone uses its own `localhost`.
- **Grants runtime permissions** (`adb pm grant`) and **keeps re-granting for the whole run**, because
  `flutter test` installs the app mid-run and a fresh install wipes grants. Android's own permission dialog
  covers the app, so taps land on it and the test fails somewhere unrelated.
- **Wakes and unlocks a real phone**, so screenshots show the app and not the lock screen.
- **One screenshot per step on both sides** (the phone via `adb exec-out screencap`, the browser via
  Playwright), plus a self-contained run viewer (`index.html`): a tree of test case → step → screenshot, with the
  first failure pinned.
- **A separate lane for layout bugs.** Flutter overflow errors go to a UI-findings list with their screenshot
  instead of failing the functional test. Set `E2E_UI_STRICT=true` to make them fail.
- **Prunes the Flutter build cache.** Each entry point gets its own ~110 MB build folder and nothing deletes
  them. In the original project this reached 31 GB, filled the disk and silently voided two whole batches.
- **Reinstalls the app after the run** (flutter uninstalls it) and re-grants permissions, so the phone is left
  usable for inspection.
- **Records the run in the ledger**, including the app commits that both halves ran against.

Settings live in [`cuespec.config.mjs`](../templates/cuespec.config.mjs) → `mobile`: Android app id,
permissions, Flutter dir, backend URL pattern.

## The QA rules on a phone

Same rules, different mechanics. Keep a Flutter mirror of your web contract
([`templates/e2e/docs/MOBILE_SCRIPT_AUTHORING.md`](../templates/e2e/docs/MOBILE_SCRIPT_AUTHORING.md)) and change both files
in the same pass.

| Rule | Flutter mechanics |
| --- | --- |
| Locators from the real tree | `find.text`, `find.widgetWithText`, `find.byType`, scoped with `find.ancestor` / `find.descendant`, read from the widget source |
| Reach like a user | `router.go` to a list or entry point, then find → tap the real row. Never route to the subject. |
| Off-screen ≠ absent | Real phone viewport: **reveal** (scroll) before interacting. Lazy lists don't build off-screen rows. |
| Deep end state | Wait for the rendered status on the screen, not an acknowledgement banner |
| Both parties | The phone asserts the phone user; the web half of the same test asserts the other parties |
| No raw errors | Read your banner widget's own message; [`harness/flutter/raw_error.dart`](../harness/flutter/raw_error.dart) |

## Phone traps that cost real hours

Write these into your mirror contract. Each one was paid for:

- **Dismiss the keyboard before tapping anything below a text field.** It covers ~40% of the screen. The tap
  lands on a key and the failure shows up three steps later. With the keyboard open, a lazy list can also drop
  the off-screen button from the tree entirely. And after dismissing, **tap a field before typing** into it: text
  entered into an unfocused field is silently dropped, so a looper's next row keeps the previous row's text.
- **Install a fake for one test case only, immediately before it.** A "location services off" fake installed for
  the whole test also breaks the steps that reach the subject, and the failure reads like a broken submit button.
- **Offline-first apps: "the form closed" means "queued", not "saved".** Wait for the server state, and make the
  web half wait for the sync too.
- **In-app dialogs are not Android permissions.** A consent dialog ("share your location?"), an "updated terms"
  modal or an app-update gate covers every screen. Answer it through the UI in a shared helper that runs before
  every tap. Fail loudly if an unexpected follow-up dialog appears. Never let a stray tap on the dim background
  record an answer.
- **Some phones block `adb pm grant`.** OnePlus/Oppo/Realme need *Developer options → Disable permission
  monitoring* (under **Apps**); Xiaomi needs *USB debugging (Security settings)*. The engine warns loudly when a
  grant is refused.
- **Checking permissions after a run is a trap.** The app was just reinstalled, so it always reads "not granted".
  Measure during the run.
- **Draw a signature on the drawing surface itself**, not on the column around it.
- **Forward settings carefully.** The engine forwards every `E2E_*` variable as a `--dart-define`. A value
  containing a space breaks the command on Windows.

## Test users on a phone

- **A user who holds something consumable must finish it.** A courier mid-delivery cannot be given another order,
  so a test that starts a delivery must complete it, or every later test fails on a "broken" assign screen that
  is behaving correctly. Clean up at the **start** of a test as well as the end: a failed test never reaches its
  own cleanup.
- **Give state-sensitive tests their own user.** If the app shows a dialog whenever a user holds a recent tracked
  delivery, a test about that dialog needs a user that never delivers.
- **Order matters.** Run the state-sensitive tests first in a batch.
- **Pins and free-up scripts:** keep a small script that frees stranded test users before a batch.

## Running one half alone

- Web: not on its own. Playwright knows the web halves only during an engine run, so a plain `playwright test <spec>` answers
  "No tests found".
- Phone: `flutter test integration_test/.../x.mobile.dart -d <device> --dart-define=E2E_BASE_URL=...`

Alone, the phone half has no partner to take turns with. Use this to iterate on its steps; use the engine for the
real cross-device assertion.
