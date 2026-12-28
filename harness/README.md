# harness/

Test-side helpers to copy into your suites.

| File | Copy to | What |
| --- | --- | --- |
| `playwright/baton.ts` | `e2e/helpers/baton.ts` | Web side of the baton: `waitForTurn`, `passTo`, `putHandoff` / `getHandoff`, `step` (browser screenshot per step), `openCase` / `caseResult`, `reportFailure`. A no-op when `BATON_URL` is unset. |
| `flutter/baton.dart` | `<app>/integration_test/support/` | Phone side of the baton (needs `dio` as a dev dependency); `traceStep` / `traceCase` for the run viewer. |
| `flutter/ui_findings.dart` | same | Routes layout overflows to their own lane instead of failing a functional test; `E2E_UI_STRICT=true` makes them fail. |
| `flutter/raw_error.dart` | same | `expectCleanError(message, contains: …)`: no raw/technical markers in a user-facing error. |

Your app-specific harness (`ui_harness.dart`: boot the app, `reveal`, `waitForFinder`, sign-in, answering in-app
gates) is written per app. [06](../docs/06-mobile-and-cross-device.md) lists what it needs and why.
