/** What the runner needs to know about YOUR suite: its tests (asked from Playwright) and its flows (the canvas). */
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { abs, readJson } from '../config.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export function playwrightCli(e2eDir) {
  try {
    return createRequire(path.join(e2eDir, 'package.json')).resolve('@playwright/test/cli');
  } catch {
    throw new Error(`Playwright isn't installed in ${e2eDir}. Run "npm install" there first.`);
  }
}

/**
 * Every test Playwright finds, without running any, and how its projects depend on each other. `phoneHalves` = web halves of web + phone tests (a recipe,
 * `<flow>.orch.mjs`, sits beside them): alone they would wait forever for their phone, so the engine runs them.
 */
export async function listTests(cfg, env) {
  const cwd = abs(cfg, cfg.e2eDir);
  const dir = mkdtempSync(path.join(os.tmpdir(), 'cuespec-list-'));
  const out = path.join(dir, 'list.json');
  const projectsFile = path.join(dir, 'projects.json');
  try {
    const log = await new Promise((resolve) =>
      execFile(
        process.execPath,
        [playwrightCli(cwd), 'test', '--list', `--reporter=json,${path.join(HERE, 'projects-reporter.mjs')}`],
        { cwd, env: { ...env, CUESPEC_PROJECTS_FILE: projectsFile, PLAYWRIGHT_JSON_OUTPUT_FILE: out, PLAYWRIGHT_JSON_OUTPUT_NAME: out }, maxBuffer: 64 << 20 },
        (_error, stdout, stderr) => resolve(`${stdout}\n${stderr}`),
      ),
    );
    if (!existsSync(out)) throw new Error(`Playwright could not list the tests:\n${log.trim()}`);
    const report = JSON.parse(readFileSync(out, 'utf8'));
    if (report.errors?.length) throw new Error(`Playwright could not load the tests:\n${report.errors.map((e) => e.message).join('\n')}`);
    const idRe = new RegExp(cfg.tests.webId.replace(/^\^|\$$/g, ''));
    const tests = [];
    const phoneHalves = new Set();
    const phoneIds = new Set();
    const projects = existsSync(projectsFile) ? JSON.parse(readFileSync(projectsFile, 'utf8')) : [];
    const deps = Object.fromEntries(projects.map((p) => [p.name, p.dependencies]));
    const teardowns = new Set(projects.map((p) => p.teardown).filter(Boolean));
    const isPhoneHalf = (file) => /\.web\.spec\.\w+$/.test(file) && existsSync(path.join(cwd, file.replace(/\.web\.spec\.\w+$/, '.orch.mjs')));
    const walk = (suite, describes) => {
      for (const spec of suite.specs ?? []) {
        const file = path.relative(cwd, path.resolve(report.config.rootDir, spec.file)).replace(/\\/g, '/');
        const id = idRe.exec(spec.title)?.[0] ?? null;
        if (isPhoneHalf(file)) {
          phoneHalves.add(file);
          // their ids look different from the web ones (E2E-DP-001), so take everything that looks like an id
          for (const x of spec.title.match(/\b[A-Z0-9]+(?:-[A-Z0-9]+)+\b/g) ?? []) phoneIds.add(x);
          continue;
        }
        const where = [...describes, spec.title].join(' › '); // two describes may each hold a test called "saves"
        for (const t of spec.tests) {
          if (teardowns.has(t.projectName)) continue;
          tests.push({
            key: id ?? `${file} › ${where}`,
            id,
            title: spec.title,
            path: where,
            file,
            line: spec.line,
            project: t.projectName,
            tags: (spec.tags ?? []).map((x) => x.replace(/^@/, '')),
            fill: t.projectName === cfg.run.fillProject,
          });
        }
      }
      for (const s of suite.suites ?? []) walk(s, s.title ? [...describes, s.title] : describes);
    };
    for (const s of report.suites) walk(s, []); // the first level is the file itself
    const sources = new Map([...new Set(tests.map((t) => t.file))].map((f) => [f, readFileSync(path.join(cwd, f), 'utf8')]));
    return { tests, sources, phoneHalves: [...phoneHalves], phoneIds, deps, teardowns: [...teardowns] };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Every section's graph, with the canvas it belongs to. */
export function readCanvas(cfg) {
  const data = abs(cfg, cfg.flowData);
  const manifest = readJson(path.join(data, 'manifest.json'), `${cfg.flowData}/manifest.json`);
  // cards that belong to no section are somebody's sketch: they never lead to a test
  return manifest.sections.filter((s) => s.id !== 'loose-cards').map((s) => ({ canvas: s.canvas ?? 'default', section: s.id, graph: readJson(path.join(data, s.graph), `${cfg.flowData}/${s.graph}`) }));
}
