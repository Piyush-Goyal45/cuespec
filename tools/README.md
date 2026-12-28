# tools/

Pure Node 20 scripts (no dependencies), except the TypeScript in `canvas/` and `reporters/triage.ts` (run with `tsx` /
Playwright) and `demo/` (the example's Playwright; the films also Python with Pillow). Every script reads project paths from `cuespec.config.mjs` at the root of **your**
repo (or the file named by `CUESPEC_CONFIG`); see [`config.mjs`](config.mjs) for every setting and its default.

| Folder | What | Docs |
| --- | --- | --- |
| `orchestration/` | `engine.mjs` runs a web + phone flow as one test (`node tools/orchestration/engine.mjs <recipe.orch.mjs>`); `baton.mjs` is the coordination server; `index-runs.mjs` / `regen-gallery.mjs` rebuild the run viewers | [06](../docs/06-mobile-and-cross-device.md) |
| `run/` | `run.mjs` runs many web tests at once, in the order the canvas allows (shows the plan first); `size-workers.mjs` measures how many this machine can take; `pace.mjs` says when a run was slower than usual, and where; `full-speed.mjs` keeps the run off the slow cores on Windows, where somebody said yes to it; `live-file.mjs` tells an open canvas what is running; `selftest.mjs` checks all of that on trick cases | [05](../docs/05-writing-web-tests.md#running-tests-in-parallel), [09](../docs/09-ci-cd-and-resources.md#how-many-tests-at-once), [11](../docs/11-slow-runs.md) |
| `tracking/` | `pack.mjs` → change cards + canvas snapshot + agent guide; `related-specs.mjs` → tests to run; `selftest.mjs` checks them on trick cases | [07](../docs/07-change-tracking.md) |
| `run-ledger/` | `ledger.mjs` (append / read), `status.mjs` (STATUS.md incl. never-run flows), `backfill.mjs` | [08](../docs/08-run-ledger-and-triage.md) |
| `reporters/` | Playwright reporters: `ledger.mjs` (web runs into the ledger), `triage.ts` (BROKEN vs VERDICT) | [08](../docs/08-run-ledger-and-triage.md) |
| `canvas/` | `validate.ts`: the flow checker (`npm run validate -- --data <dir>`); `context.mjs`: what to read before working on a feature; `selftest.ts`: trick cases about editing, undo, saving, comparing and the live view | [04](../docs/04-flow-authoring.md), [03](../docs/03-context-for-agents.md#one-file-per-feature-plus-the-project-wide-ones) |
| `demo/` | `build-docs.mjs` makes the website's docs and checks their links and quotes; `docs-shots.mjs` takes their pictures, `repo-shots.mjs` those of the README and `docs/`. `films.mjs` makes the films of running tests from two recorded runs (`runs/`). `build-demo.mjs`: builds the website, a static site (`npm run build:demo [-- --data <dir>]`); visitors' flows stay in their own browser | [canvas](../docs/canvas.md) |

In a project set up by CueSpec, run them as `node e2e/cuespec.cjs <tool>` (`run`, `size-workers`, `engine`, `pack`, …;
`--help` lists them): [that file](../templates/e2e/cuespec.cjs) finds this folder and reads `e2e/.env`. Directly, run them
**from your repo root** (where `cuespec.config.mjs` lives) or set `CUESPEC_CONFIG=<path>`.
Runtime needs beyond Node: the co-run engine calls your project's own Playwright (never a downloaded one),
`flutter` and `adb`.

## Environment settings

| Variable | Used by | Meaning |
| --- | --- | --- |
| `CUESPEC_CONFIG` | all | path to `cuespec.config.mjs` (default: `./cuespec.config.mjs`) |
| `CUESPEC_DIR` | `e2e/cuespec.cjs` | the CueSpec folder to use (default: `cuespec` next to the project, then in your home folder) |
| `CUESPEC_TRACKING_OUT` | tracking | where cards and packs go (default `<e2eDir>/tracking-out`) |
| `E2E_BASE_URL` | engine, tests | the running web app (required for web halves) |
| `E2E_DEVICE` | engine | adb device id (default: the only one connected and ready; a USB serial switches to `adb reverse`). No device: the test isn't started |
| `E2E_MOBILE_HOST` | engine | host the phone dials (default `10.0.2.2` for an emulator, `localhost` for USB) |
| `E2E_MOBILE_BASE_URL` | engine | the backend URL as the phone sees it (default: `mobile.backendUrl` from config) |
| `E2E_MOBILE_DIR` | engine, ledger | build the app from another checkout |
| `E2E_PRODUCT_DIR` / `E2E_PRODUCT_SHA` | ledger | which app code the run tested (local checkout / deployed build commit) |
| `E2E_KEEP_APP=0` | engine | don't reinstall the app after the run |
| `E2E_TRACE=0` | engine | no per-step screenshots |
| `E2E_UI_STRICT=true` | phone harness | layout findings fail the run |
| `E2E_WORKERS` | run | tests at the same time, for one run (default: `run.workers` in the config) |
| `E2E_FULL_SPEED` | run | `off` or `on`: keep the tests at full speed on Windows, for one run (default: `run.fullSpeed`) |
| `E2E_SETUP` | run, engine, tests | `api` or `ui`: how starting states are built, for one run (default: `setupMode`) |
| `E2E_LEDGER=off` | ledger reporter | don't record this web run |
| `HEADLESS=1` | engine | run the web half headless |
| `BATON_DEADLINE_MS` | engine, baton clients | crash backstop (default 30 min) |
| `CUESPEC_LAN=1` | canvas | expose the dev canvas on your network |
