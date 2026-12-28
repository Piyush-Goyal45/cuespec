// CueSpec settings for the Forkful example (see templates/cuespec.config.mjs for every option).
export default {
  repo: '.',
  flowData: 'data',
  e2eDir: 'e2e',
  specDirs: ['e2e/specs', 'mobile/integration_test'],
  ledger: 'e2e/run-ledger/runs.jsonl',
  resultsDir: 'e2e/results',
  tests: { webId: '^E2E-(\\d+)-(\\d+)$', webSpecDir: 'e2e/specs/web' },
  // How reachers build a test's starting state: 'api' (the app's own API) or 'ui' (the screens). The run can
  // override it with E2E_SETUP. Chosen at /cuespec:start.
  setupMode: 'api',
  // Parallel runs (tools/run). 'auto' = the number `size-workers` measured on this machine; E2E_WORKERS overrides it.
  run: {
    workers: 'auto',
    server: { command: 'npm run dev', cwd: 'app', url: 'http://localhost:5300' },
    fullSpeed: true, // Windows: stays fast while you work in another window, and uses more battery
  },
  tracking: {
    background:
      'Forkful is a food-delivery marketplace: customers order on the web app, restaurants run their kitchen on the web app, couriers deliver with a phone app, and a platform admin approves partners.',
  },
  mobile: {
    dir: 'mobile',
    appId: 'com.example.forkful.courier',
    permissions: ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'ACCESS_BACKGROUND_LOCATION', 'CAMERA', 'POST_NOTIFICATIONS'],
    backendUrl: 'http://{host}:3000/api',
  },
};
