/**
 * Playwright setup for the Forkful example.
 *
 *   npx playwright test            fill the Store if needed, then run every web test
 *   npx playwright test --ui       the same, in UI mode (pick a test on the left, press ▶)
 *   npm run parallel               many tests at once: shows the plan, asks, then runs
 *   E2E_SETUP=ui npx playwright test   build every starting state through the screens (full-UI mode)
 *
 * The run needs only a URL (CueSpec: "a portable black-box client"). By default it starts the Forkful site
 * itself on http://localhost:5300; point E2E_BASE_URL somewhere else to test another copy of the site.
 */
import { defineConfig, devices } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const BASE_URL = process.env.E2E_BASE_URL ?? 'http://localhost:5300';
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(BASE_URL);

// The run-ledger reporter reads its paths from the example's cuespec.config.mjs.
process.env.CUESPEC_CONFIG ??= path.resolve(__dirname, '../cuespec.config.mjs');
process.env.E2E_BASE_URL = BASE_URL;

// The platform admin is PROVIDED by the environment (there is no sign-up for it). The default below is the
// local demo site's documented password (see app/README.md). For any other target, set E2E_ADMIN_PASSWORD.
if (LOCAL) process.env.E2E_ADMIN_PASSWORD ??= 'forkful-admin-1';
process.env.E2E_ADMIN_EMAIL ??= 'admin@forkful.test';

// Setup mode (e2e/AGENTS.md, "Setup modes"): how REACHERS build a test's starting state.
//   api  through the app's own API: the endpoints the website itself calls, never the database
//   ui   through the screens, every time (full-UI mode). Run it nightly or before a release:
//        E2E_SETUP=ui npx playwright test
// The project's choice is `setupMode` in cuespec.config.mjs; E2E_SETUP overrides it for one run. (Read as text:
// this config file is loaded synchronously and can't import an ES module.)
const configured = /setupMode:\s*['"](api|ui)['"]/.exec(readFileSync(process.env.CUESPEC_CONFIG, 'utf8'))?.[1];
process.env.E2E_SETUP ??= configured ?? 'api';

const TOOLS = path.resolve(__dirname, '../../../tools');

export default defineConfig({
  testDir: './specs',
  fullyParallel: false,
  // One at a time for a plain run and for UI mode. `npm run parallel` runs many at once: it reads from the canvas
  // which test proves the state another one needs, and sets the workers itself (tools/run).
  workers: 1,
  retries: 0, // a red is read, never retried away
  timeout: 90_000,
  expect: { timeout: 7_000 },
  reporter: [
    ['list'],
    [path.join(TOOLS, 'reporters/triage.ts')], // prints "N BROKEN · N VERDICT" after the run
    [path.join(TOOLS, 'reporters/ledger.mjs')], // one line per spec file in run-ledger/runs.jsonl
    ['html', { open: 'never' }],
  ],
  use: {
    baseURL: BASE_URL,
    trace: 'on', // every run keeps its trace: open it from the HTML report or UI mode to replay each step
    screenshot: 'only-on-failure',
    ...devices['Desktop Chrome'],
  },
  // Playwright's window (--ui) opens with only the FIRST group ticked, so the real tests come first.
  projects: [
    {
      name: 'web',
      testMatch: /specs\/web\/.*\.spec\.ts$/,
      dependencies: ['fill'],
    },
    {
      // The Store filler. Builds the cast once (through the real UI) and is skipped while the saved cast still
      // signs in. A normal run does it first by itself; in the --ui window tick "fill" and run it once.
      name: 'fill',
      testMatch: /_store\/fill-.*\.ts$/,
    },
    // The web half of web + phone tests: only CueSpec's engine runs it, together with a phone.
    ...(process.env.BATON_URL || process.env.CUESPEC_PROJECTS_FILE ? [{ name: 'phone', testMatch: /\.web\.spec\.ts$/, dependencies: ['fill'] }] : []),
  ],
  webServer: LOCAL
    ? {
        command: 'npm run dev',
        cwd: path.resolve(__dirname, '../app'),
        url: BASE_URL,
        reuseExistingServer: true,
        timeout: 60_000,
      }
    : undefined,
});
