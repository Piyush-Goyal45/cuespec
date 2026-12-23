// cuespec.config.mjs — put this at the root of YOUR repo. Every CueSpec tool reads its paths from here.
// Anything you leave out uses the default shown (tools/config.mjs). Paths are relative to this file.
export default {
  repo: '.',
  flowData: 'e2e/data', // manifest.json + canvas/<canvas>/sections/<id>/graph.json
  e2eDir: 'e2e', // where playwright.config.ts lives; web tests run from here
  specDirs: ['e2e/specs', 'mobile/integration_test'], // searched for test ids
  ledger: 'e2e/run-ledger/runs.jsonl', // commit this file
  resultsDir: 'e2e/results', // disposable: screenshots, logs, report.json

  product: {
    screenDirs: ['frontend', 'mobile'], // code the user SEES
    serverDirs: ['backend'],
    features: [
      // file -> feature (group 1); first match wins
      '^frontend/src/features/([^/]+)',
      '^backend/modules/([^/]+)',
      '^mobile/lib/features/([^/]+)',
    ],
    webRouter: 'frontend/src/router',
    appRouter: 'mobile/lib/router',
    sharedCode: ['^frontend/src/(components|hooks|lib)/', '^mobile/lib/(components|core)/'],
    importRoots: { frontend: 'frontend/src', mobile: 'mobile/lib' },
  },

  tests: {
    webId: '^E2E-(\\d+)-(\\d+)$', // E2E-<file number>-<case>
    webSpecDir: 'e2e/specs/web',
  },

  // How reachers build a test's starting state (e2e/CLAUDE.md §4): 'api' (the app's own API, recommended) or
  // 'ui' (the screens, every time). A run can override it with E2E_SETUP. Chosen at /cuespec:start.
  setupMode: 'api',

  // Many web tests at once (tools/run; e2e/CLAUDE.md §5). 'auto' = what tools/run/size-workers.mjs measured on this
  // machine, 1 until it has. E2E_WORKERS or --workers overrides it for one run.
  run: {
    workers: 'auto',
    fillProject: 'fill', // the Playwright project that builds the saved accounts (Stores)
    // Optional: let the runner start your app when nothing answers at `url`, and stop it afterwards.
    // server: { command: 'npm run dev', cwd: '.', url: 'http://localhost:3000' },
    reserveMB: 1024, // memory kept free for the rest of the machine
    fullSpeed: true, // Windows: stay fast while you work in another window; false saves battery (docs/11-slow-runs.md)
  },

  tracking: {
    background:
      'Forkful is a food-delivery marketplace: customers order on the web app, restaurants run their kitchen on the web app, couriers deliver with a phone app, and a platform admin approves partners.',
  },

  mobile: {
    dir: 'mobile', // the Flutter project
    appId: 'com.example.forkful.courier', // android/app/build.gradle -> applicationId
    permissions: ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'ACCESS_BACKGROUND_LOCATION', 'CAMERA', 'POST_NOTIFICATIONS'],
    backendUrl: 'http://{host}:3000/api', // {host} = 10.0.2.2 (emulator) or localhost (USB phone)
    keepBuildCaches: 3,
  },
};
