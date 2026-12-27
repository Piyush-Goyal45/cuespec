#!/usr/bin/env node
/**
 * e2e/cuespec.cjs — runs CueSpec's tools for this project. Commit it: it holds no path of anyone's computer.
 *
 *   node e2e/cuespec.cjs run [ids or folders]   many web tests at once: shows the plan first (--yes starts it)
 *   node e2e/cuespec.cjs size-workers           how many tests at once can this machine take?
 *   node e2e/cuespec.cjs canvas [--port 7790]   open the flows on the canvas
 *   node e2e/cuespec.cjs validate               check the flow files
 *   node e2e/cuespec.cjs context <section>      what to read before working on a feature
 *   node e2e/cuespec.cjs skill [name]           the instructions for an AI agent: draft a flow, write a test, triage, …
 *   node e2e/cuespec.cjs engine <recipe>        one web + phone test
 *   node e2e/cuespec.cjs pack | related-specs   after a product change: what it touched, which tests to run
 *   node e2e/cuespec.cjs status | backfill      the run history
 *   node e2e/cuespec.cjs setup                  install and build the canvas (once per CueSpec version)
 *   node e2e/cuespec.cjs where                  which CueSpec is used
 *
 * On the canvas every card is shown. A map too crowded? Ask your agent to hide some flows; "Show detail" brings them back.
 *
 * It looks for CueSpec in this order: CUESPEC_DIR, a folder "cuespec" next to this project, a folder "cuespec" in your
 * home folder. That differs per computer, so it is looked up on every run and never written into the project.
 *
 * It also reads e2e/.env (git-ignored: the app's address and test logins, see .env.example). A variable that is
 * already set wins over the file. playwright.config.ts imports this file, so both work the same way.
 */
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { parseEnv } = require('node:util');

// ---- this project ----
const configFile = (() => {
  const say = (message) => {
    if (require.main !== module) throw new Error(message);
    console.error(message);
    process.exit(2);
  };
  if (process.env.CUESPEC_CONFIG) return path.resolve(process.env.CUESPEC_CONFIG);
  for (let dir = __dirname; ; dir = path.dirname(dir)) {
    const file = path.join(dir, 'cuespec.config.mjs');
    if (fs.existsSync(file)) return file;
    if (dir === path.dirname(dir)) return say(`No cuespec.config.mjs in ${__dirname} or any folder above it. Copy it from CueSpec's templates folder to the root of your project.`);
  }
})();
// the tools and reporters start in other folders: tell them where the settings are
process.env.CUESPEC_CONFIG = configFile;

const envFile = path.join(__dirname, '.env');
if (fs.existsSync(envFile)) {
  for (const [name, value] of Object.entries(parseEnv(fs.readFileSync(envFile, 'utf8').replace(/^\uFEFF/, '')))) {
    if (value !== '') process.env[name] ??= value; // `NAME=` means "not filled in yet"
  }
}

// ---- finding CueSpec ----
const isCueSpec = (dir) => fs.existsSync(path.join(dir, 'tools', 'run', 'run.mjs'));
const versionOf = (dir) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version ?? '?';
  } catch {
    return '?';
  }
};
/** @returns {{ dir: string | null, problem: string }} */
function findCueSpec() {
  const root = path.dirname(configFile);
  const chosen = process.env.CUESPEC_DIR;
  if (chosen) {
    const dir = path.resolve(root, chosen); // a relative path means: from the repo root
    return isCueSpec(dir) ? { dir, problem: '' } : { dir: null, problem: `CUESPEC_DIR is ${chosen}, but CueSpec isn't there. Correct it (it may be in e2e/.env).` };
  }
  const beside = path.resolve(root, '..', 'cuespec');
  const dir = [beside, path.join(os.homedir(), 'cuespec')].find(isCueSpec) ?? null;
  return {
    dir,
    problem: dir ? '' : `CueSpec was not found on this computer. Get it once, next to your project:\n  git clone https://github.com/Piyush-Goyal45/cuespec "${beside}"\nIs it somewhere else already? Then set CUESPEC_DIR to that folder in e2e/.env.`,
  };
}

/**
 * For playwright.config.ts: the run history, the BROKEN / VERDICT summary, and the live view on an open canvas. The tests themselves don't need CueSpec,
 * so without it they still run, and it says once that the run isn't recorded.
 * @returns {[string][]}
 */
function cuespecReporters() {
  const { dir, problem } = findCueSpec();
  if (dir) return [[path.join(dir, 'tools', 'reporters', 'ledger.mjs')], [path.join(dir, 'tools', 'reporters', 'triage.ts')]];
  // Playwright reads its config again in every worker process, which inherits this
  if (!process.env.CUESPEC_MISSING_SAID) process.stderr.write(`\n[cuespec] This run is NOT added to the run history. ${problem}\n\n`);
  process.env.CUESPEC_MISSING_SAID = '1';
  return [];
}

/**
 * For playwright.config.ts: `setupMode` from cuespec.config.mjs (read as text: an ES module can't be loaded here).
 * @returns {'api' | 'ui'}
 */
function setupMode() {
  return /^\s*setupMode:\s*['"]ui['"]/m.test(fs.readFileSync(configFile, 'utf8')) ? 'ui' : 'api';
}

/**
 * For playwright.config.ts: the project with the web halves of web + phone tests (`<flow>.web.spec.ts` beside its
 * `.orch.mjs`). Empty in a normal run and in the --ui window; there when the engine runs a test together with its phone.
 * @template T
 * @param {T} settings
 * @returns {(T & { name: string, testMatch: RegExp })[]}
 */
function phoneHalf(settings) {
  return process.env.BATON_URL || process.env.CUESPEC_PROJECTS_FILE ? [{ ...settings, name: 'phone', testMatch: /\.web\.spec\.\w+$/ }] : [];
}

module.exports = { cuespecReporters, findCueSpec, phoneHalf, setupMode };

// ---- the instructions for an AI agent ----
/** [text, exit code]: the instructions called `name`, or the list of them. */
function skill(dir, name) {
  const all = new Map();
  for (const n of fs.readdirSync(path.join(dir, 'skills'))) all.set(n, path.join(dir, 'skills', n, 'SKILL.md'));
  for (const f of fs.readdirSync(path.join(dir, 'agents'))) if (f.endsWith('.md')) all.set(f.slice(0, -3), path.join(dir, 'agents', f));
  const file = all.get(name);
  if (file) return [`(From ${file}. Paths in it that start with ../ are relative to that file.)\n\n${fs.readFileSync(file, 'utf8')}`, 0];
  const about = (f) => /^description: (.*?)(\. |$)/m.exec(fs.readFileSync(f, 'utf8'))?.[1] ?? '';
  const list = [...all].map(([n, f]) => `  ${n.padEnd(17)} ${about(f)}`).join('\n');
  return [`${name ? `There are no instructions called "${name}". ` : ''}Print one with: node e2e/cuespec.cjs skill <name>\n\n${list}`, name ? 2 : 0];
}

// ---- the command line ----
const TOOLS = {
  run: 'run/run.mjs',
  'size-workers': 'run/size-workers.mjs',
  context: 'canvas/context.mjs',
  engine: 'orchestration/engine.mjs',
  pack: 'tracking/pack.mjs',
  'related-specs': 'tracking/related-specs.mjs',
  status: 'run-ledger/status.mjs',
  backfill: 'run-ledger/backfill.mjs',
};

async function main([command, ...args]) {
  const stop = (message, code = 2) => {
    console.log(message);
    process.exit(code);
  };
  const help = fs.readFileSync(__filename, 'utf8').split('*/')[0].replace(/^#!.*\n\/\*\*\n|^ \* ?/gm, '');
  if (!command || ['help', '--help', '-h'].includes(command) || (['setup', 'where'].includes(command) && args.length)) stop(help, command ? 0 : 2);
  if (!TOOLS[command] && !['canvas', 'validate', 'skill', 'setup', 'where'].includes(command)) stop(`Unknown command "${command}".\n\n${help}`);

  const { dir, problem } = findCueSpec();
  if (!dir) stop(problem);
  const root = path.dirname(configFile);
  if (command === 'where') stop(`CueSpec ${versionOf(dir)} in ${dir}`, 0);
  if (command === 'skill') stop(...skill(dir, args[0]));
  if (command === 'setup') {
    console.log(`Preparing the canvas in ${dir}`);
    for (const step of ['npm install', 'npm run build']) {
      const { status } = spawnSync(step, { cwd: dir, shell: true, stdio: 'inherit' });
      if (status !== 0) stop(`"${step}" failed in ${dir}`, status ?? 1);
    }
    return;
  }

  let program;
  if (command === 'engine' && args[0]) {
    // the recipe's path may be given from where you are, from the repo root or from the test folder
    args[0] = [process.cwd(), root, __dirname].map((from) => path.resolve(from, args[0])).find((file) => fs.existsSync(file)) ?? args[0];
  }
  if (TOOLS[command]) {
    program = [path.join(dir, 'tools', TOOLS[command]), ...args];
  } else {
    const tsx = path.join(dir, 'node_modules', 'tsx', 'dist', 'cli.mjs');
    const web = path.join(dir, 'packages', 'web', 'dist');
    if (!fs.existsSync(tsx) || (command === 'canvas' && !fs.existsSync(path.join(web, 'index.html')))) {
      stop(`CueSpec ${versionOf(dir)} isn't prepared yet. Run this once: node ${path.relative(process.cwd(), __filename)} setup`);
    }
    const settings = (await import(pathToFileURL(configFile).href)).default ?? {};
    const data = path.resolve(root, settings.repo ?? '.', settings.flowData ?? 'e2e/data');
    program =
      command === 'validate'
        ? [tsx, path.join(dir, 'tools', 'canvas', 'validate.ts'), '--data', data, ...args]
        : [tsx, path.join(dir, 'packages', 'server', 'src', 'cli.ts'), '--web', web, '--data', data, ...args];
  }

  const child = spawn(process.execPath, program, { cwd: root, stdio: 'inherit' });
  // Ctrl+C reaches the tool by itself; wait for it to clean up. Other stop signals are passed on.
  process.on('SIGINT', () => {});
  for (const signal of ['SIGTERM', 'SIGHUP']) process.on(signal, () => child.kill(signal));
  child.once('error', (e) => stop(e.message, 1));
  child.once('close', (code) => process.exit(code ?? 1));
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
