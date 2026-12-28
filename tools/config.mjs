// CueSpec tool settings. Every script in tools/ reads its project paths from here, so nothing in the tools
// knows your folder names. Put a `cuespec.config.mjs` at the root of YOUR repo (copy
// templates/cuespec.config.mjs) or point CUESPEC_CONFIG at one. Anything you leave out falls back to the
// defaults below, which describe a common monorepo: a React web app in `frontend/`, a Node server in `backend/`
// and a Flutter app in `mobile/`.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const DEFAULTS = {
  /** The git repo that holds the product code AND the e2e suite (paths below are relative to it). */
  repo: '.',
  /** CueSpec flow data: manifest.json + canvas/<canvas>/sections/<id>/graph.json. */
  flowData: 'e2e/data',
  /** Where the Playwright suite lives (playwright.config.ts) — the tools run web tests from here. */
  e2eDir: 'e2e',
  /** Folders whose files are scanned for test ids (web specs, mobile scripts, cross-device recipes). */
  specDirs: ['e2e/specs', 'mobile/integration_test'],
  /** How reachers build a test's starting state: 'api' (the app's own API) or 'ui' (the screens). E2E_SETUP overrides. */
  setupMode: 'api',
  /** Durable run record (one JSON line per run). */
  ledger: 'e2e/run-ledger/runs.jsonl',
  /** Where engine runs write screenshots, logs and report.json (disposable — the ledger is the record). */
  resultsDir: 'e2e/results',

  /** Parallel web runs (tools/run). */
  run: {
    /** Tests at the same time. 'auto' = what tools/run/size-workers.mjs measured on this machine (1 until it has). */
    workers: 'auto',
    /** The Playwright project that fills the Stores (saved accounts). It runs as the Stores' gate. */
    fillProject: 'fill',
    /** Optional: { command, cwd, url }. The runner starts the app when nothing answers at `url`, and stops it after. */
    server: null,
    /** Memory (MB) to leave free for the rest of the machine when choosing or checking a worker count. */
    reserveMB: 1024,
    /** Windows only: keep the run on the fast cores while you work in another window (tools/run/full-speed.mjs).
     *  It uses more battery, so it is on only where a person said yes. */
    fullSpeed: false,
  },

  product: {
    /** Folders that hold code a user SEES (wording here is screen text). */
    screenDirs: ['frontend', 'mobile'],
    /** Folders that hold server code (rules, messages, notifications). */
    serverDirs: ['backend'],
    /** Paths inside the product folders that are NOT product code (tests, generated files, lockfiles). */
    notProduct: [
      '^mobile/(integration_test|test)/',
      '(\\.test\\.|\\.spec\\.|_test\\.dart$|/__tests__/|/test/)',
      '\\.(g|freezed)\\.dart$',
      '(^|/)(package-lock\\.json|pubspec\\.lock|yarn\\.lock|pnpm-lock\\.yaml)$',
    ],
    /** File -> feature (the unit a flow section usually maps onto). First match wins; group 1 is the name. */
    features: [
      '^frontend/src/features/([^/]+)',
      '^backend/modules/([^/]+)',
      '^mobile/lib/features/([^/]+)',
      '^mobile/lib/core/([^/]+)',
      '^backend/utilities/([^/]+)',
      '^frontend/src/(components|layouts|lib|hooks|router)\\b',
      '^mobile/lib/(components|router|app)\\b',
      '^backend/(prisma|config|jobs|scripts)\\b',
    ],
    /** Route tables: a changed `path:` line here is a moved / added / removed page or screen. */
    webRouter: 'frontend/src/router',
    appRouter: 'mobile/lib/router',
    /** Shared UI code: when one of these changes, the card lists every feature that imports it. */
    sharedCode: [
      '^frontend/src/(components|hooks|lib|layouts)/',
      '^frontend/src/features/[^/]+/(components|hooks)/',
      '^mobile/lib/(components|core)/',
      '^mobile/lib/features/[^/]+/presentation/(widgets|providers)/',
    ],
    /** Where to look for importers of a shared file, by its top folder. */
    importRoots: { mobile: 'mobile/lib', frontend: 'frontend/src' },
    /** Server diffs longer than this are cut on the card (the runs, not the card, are the real detector). */
    serverDiffCap: 2500,
  },

  /** Test ids. `webSpec` finds a web id's file by its number (E2E-<NN>-<case> -> <NN>-*.spec.ts). */
  tests: {
    webId: '^E2E-(\\d+)-(\\d+)$',
    webSpecDir: 'e2e/specs/web',
  },

  /** Change tracking (tools/tracking). */
  tracking: {
    /** One or two sentences the judging agent reads first: what the product is and who uses which app. */
    background:
      'A product with a web app and a mobile app. (Describe yours in cuespec.config.mjs -> tracking.background: who uses which app, in plain words.)',
  },

  /** Cross-device runs (tools/orchestration/engine.mjs). */
  mobile: {
    /** The Flutter project the phone half is built from (E2E_MOBILE_DIR overrides it per run). */
    dir: 'mobile',
    /** Android applicationId — runtime permissions are granted to it before and during every run. */
    appId: 'com.example.app',
    /** Runtime permissions granted with `adb shell pm grant` so Android's own dialog never covers the app. */
    permissions: ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'CAMERA', 'POST_NOTIFICATIONS'],
    /** Backend URL as the device sees it; {host} becomes 10.0.2.2 (emulator) or localhost (USB + adb reverse). */
    backendUrl: 'http://{host}:3000/api',
    /** Keep only the newest N Flutter build-cache entries (each is ~100 MB and nothing else prunes them). */
    keepBuildCaches: 3,
  },
};

/** Something the person running the tool can fix. Printed as one sentence, without a stack trace. */
export class UserError extends Error {}

/** For command-line files only (not for code that Playwright loads). */
export function plainErrors() {
  process.on('uncaughtException', (error) => {
    console.error(error instanceof UserError ? error.message : error);
    process.exit(error instanceof UserError ? 2 : 1);
  });
}

/** JSON.parse that names the file and the line. */
export function readJson(file, name = file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  } catch (error) {
    throw new UserError(error.code === 'ENOENT' ? `${name} doesn't exist` : `${name} can't be read (${error.code})`);
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    const at = /position (\d+)/.exec(error.message);
    const line = (at ? text.slice(0, Number(at[1])) : text).split('\n').length;
    throw new UserError(`${name} is not valid JSON: look near line ${line} (often a missing comma, quote or bracket)`);
  }
}

function merge(base, over) {
  if (!over || typeof over !== 'object' || Array.isArray(over)) return over ?? base;
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) {
    out[k] = base && typeof base[k] === 'object' && !Array.isArray(base[k]) ? merge(base[k], v) : v;
  }
  return out;
}

let cached = null;

/** The merged settings, with `root` = absolute path of the repo and a few compiled regexes. */
export async function loadConfig() {
  if (cached) return cached;
  const file = process.env.CUESPEC_CONFIG
    ? path.resolve(process.env.CUESPEC_CONFIG)
    : path.resolve(process.cwd(), 'cuespec.config.mjs');
  let user = {};
  if (fs.existsSync(file)) {
    const mod = await import(pathToFileURL(file).href).catch((error) => {
      throw new UserError(`${file} can't be read: ${error.message}`);
    });
    user = mod.default ?? mod;
  }
  const cfg = merge(DEFAULTS, user);
  const base = fs.existsSync(file) ? path.dirname(file) : process.cwd();
  cfg.root = path.resolve(base, cfg.repo);
  cfg.configFile = fs.existsSync(file) ? file : null;
  cfg.re = {
    notProduct: cfg.product.notProduct.map((s) => new RegExp(s)),
    features: cfg.product.features.map((s) => new RegExp(s)),
    sharedCode: cfg.product.sharedCode.map((s) => new RegExp(s)),
    webId: new RegExp(cfg.tests.webId),
  };
  cached = cfg;
  return cfg;
}

/** Absolute path of a repo-relative setting. */
export function abs(cfg, rel) {
  return path.resolve(cfg.root, rel);
}
