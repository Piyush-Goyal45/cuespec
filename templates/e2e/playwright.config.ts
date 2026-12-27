// e2e/playwright.config.ts — the settings this method relies on.
import { defineConfig, devices } from '@playwright/test';
// Also reads e2e/.env, so the address and the test logins are typed once, and finds CueSpec on this computer.
import { cuespecReporters, phoneHalf, setupMode } from './cuespec.cjs';

const baseURL = process.env.E2E_BASE_URL;
if (!baseURL) throw new Error('E2E_BASE_URL is not set: the address of the running web app. Copy e2e/.env.example to e2e/.env and fill it in (the suite never starts the app itself).');

// Setup mode (e2e/docs/TEST_CODE.md §4): how reachers build a test's starting state. The project's choice is `setupMode`
// in cuespec.config.mjs; override it per run with E2E_SETUP=ui (e.g. the nightly full-UI run) or E2E_SETUP=api.
process.env.E2E_SETUP ??= setupMode();

export default defineConfig({
  testDir: './specs',
  // One at a time for a plain `npx playwright test`: Playwright alone doesn't know which test proves the state another
  // one needs. To run many at once, use the runner, which reads that from the canvas and sets the workers itself:
  //   node e2e/cuespec.cjs run        (e2e/docs/TEST_CODE.md §5 and §13)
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
  // cuespecReporters: one line per spec file in e2e/run-ledger/, and "N BROKEN · N VERDICT" after the run
  reporter: [['list'], ...cuespecReporters()],
  // Groups of tests ("projects"). Playwright's window (--ui) opens with only the FIRST one ticked, so the real tests come first.
  projects: [
    { name: 'web', testMatch: /specs\/web\/.*\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    // Saved accounts (Stores) are saved by the tests that prove them, so nothing has to run first. Only for an account that no
    // test produces: write a script e2e/specs/_store/fill-<name>.ts whose title names the Store's key, add
    //   { name: 'fill', testMatch: /_store\/fill-.*\.ts$/, use: { ...devices['Desktop Chrome'] } },
    // and give the groups that need it `dependencies: ['fill']`.
    // The web half of web + phone tests. Alone it would wait forever for its phone, so only CueSpec's engine sees it.
    ...phoneHalf({ use: { ...devices['Desktop Chrome'] } }),
  ],
});
