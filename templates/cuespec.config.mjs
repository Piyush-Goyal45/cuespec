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

  // How reachers build a test's starting state (e2e/docs/TEST_CODE.md §4): 'api' (the app's own API, recommended) or
  // 'ui' (the screens, every time). A run can override it with E2E_SETUP. Chosen at /cuespec:start.
  setupMode: 'api',

  // Many web tests at once (tools/run; e2e/docs/TEST_CODE.md §5). 'auto' = what tools/run/size-workers.mjs measured on this
  // machine, 1 until it has. E2E_WORKERS or --workers overrides it for one run.
  run: {
    workers: 'auto',
    fillProject: 'fill', // only if you have scripts that make accounts no test produces: their Playwright project
    // Optional: let the runner start your app when nothing answers at `url`, and stop it afterwards.
    // server: { command: 'npm run dev', cwd: '.', url: 'http://localhost:3000' },
    reserveMB: 1024, // memory kept free for the rest of the machine
    fullSpeed: false, // Windows: true = stay fast while you work in another window, but use more battery. Asked at setup (docs/11-slow-runs.md)
  },

  tracking: {
    background:
      '<What your product is and who uses which app, in one or two plain sentences. The agent that judges a change reads this first.>',
  },

  mobile: {
    dir: 'mobile', // the Flutter project
    appId: 'com.example.app', // android/app/build.gradle -> applicationId
    permissions: ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'ACCESS_BACKGROUND_LOCATION', 'CAMERA', 'POST_NOTIFICATIONS'],
    backendUrl: 'http://{host}:3000/api', // {host} = 10.0.2.2 (emulator) or localhost (USB phone)
    keepBuildCaches: 3,
  },
};
