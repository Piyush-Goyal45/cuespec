// e2e/playwright.config.ts — the settings this method relies on.
import { defineConfig, devices } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const baseURL = process.env.E2E_BASE_URL;
if (!baseURL) throw new Error('Set E2E_BASE_URL to the running web app (the suite never starts the stack itself).');

// Setup mode (e2e/CLAUDE.md §4): how reachers build a test's starting state. The project's choice is `setupMode`
// in cuespec.config.mjs (read as text: this file can't import an ES module synchronously); override it per run
// with E2E_SETUP=ui (e.g. the nightly full-UI run) or E2E_SETUP=api.
const cuespecConfig = path.resolve(__dirname, '../cuespec.config.mjs');
const configured = /setupMode:\s*['"](api|ui)['"]/.exec(readFileSync(cuespecConfig, 'utf8'))?.[1];
process.env.E2E_SETUP ??= configured ?? 'api';

export default defineConfig({
  testDir: './specs',
  // One at a time for a plain `npx playwright test`: Playwright alone doesn't know which test proves the state another
  // one needs. To run many at once, use the runner, which reads that from the canvas and sets the workers itself:
  //   node <cuespec>/tools/run/run.mjs        (e2e/CLAUDE.md §5 and §13)
  workers: 1,
  fullyParallel: false,
  timeout: 150_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL,
    // Debuggability over cost: every test keeps its evidence. The ledger keeps the facts when results are cleared.
    trace: 'on',
    video: 'on',
    screenshot: 'on',
  },
  reporter: [
    ['list'],
    // Paths to a CueSpec checkout (or wherever you copied tools/):
    ['../cuespec/tools/reporters/ledger.mjs'],
    ['../cuespec/tools/reporters/triage.ts'],
  ],
  projects: [
    // Builds the saved accounts (Stores) before the tests that use them. A filler test's title names its Store's key.
    { name: 'fill', testMatch: /_store\/fill-.*\.ts$/, use: { ...devices['Desktop Chrome'] } },
    { name: 'web', testMatch: /web\/.*\.spec\.ts$/, dependencies: ['fill'], use: { ...devices['Desktop Chrome'] } },
  ],
});
