#!/usr/bin/env node
// Related specs: turn an agent's prediction (nodes a change affects) into the tests to run — the real detector.
//
//   node tools/tracking/related-specs.mjs --pack <pack dir> [--min high|medium|low]
//
// Reads <pack>/prediction.json + <pack>/canvas.json, writes <pack>/related.json and prints the run commands.
// Test ids: a web id matching `tests.webId` (default E2E-<NN>-<case>) lives in <tests.webSpecDir>/**/<NN>-*.spec.ts
// (the id is in the test title); other ids (E2E-DP-001, …) are found where they name a test(...) in a spec or a
// mobile script under `specDirs`. A `.web.spec.ts` is the web half of a cross-device flow and runs through its
// `.orch.mjs` recipe with the engine.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CFG, REPO, filesOnDisk, git } from './lib.mjs';
import { UserError, readJson } from '../config.mjs';

const E2E_DIR = path.resolve(REPO, CFG.e2eDir);
const ENGINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../orchestration/engine.mjs');
const SPEC_DIRS = CFG.specDirs;
const WEB_SPEC_DIR = CFG.tests.webSpecDir.replace(/\\/g, '/').replace(/\/$/, '');

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const pack = opt('--pack');
if (!pack) {
  console.error('usage: related-specs.mjs --pack <pack dir> [--min high|medium|low]');
  process.exit(2);
}
const RANK = { high: 3, medium: 2, low: 1 };
const min = RANK[opt('--min') ?? 'low'];
if (!fs.existsSync(path.join(pack, 'prediction.json')))
  throw new UserError(`There is no prediction.json in ${pack} yet. The impact-predictor writes it from the pack; then run this again`);
const prediction = readJson(path.join(pack, 'prediction.json'));
const nodes = new Map(
  readJson(path.join(pack, 'canvas.json')).map((n) => [n.key, n])
);

// every affected node, strongest confidence wins, with the commits that point at it
const picked = new Map();
for (const [commit, entry] of Object.entries(prediction.commits ?? {})) {
  for (const a of entry.affected ?? []) {
    if ((RANK[a.confidence] ?? 1) < min) continue;
    const prev = picked.get(a.node);
    const rank = Math.max(prev?.rank ?? 0, RANK[a.confidence] ?? 1);
    picked.set(a.node, {
      rank,
      commits: [...new Set([...(prev?.commits ?? []), commit])],
      why: [...(prev?.why ?? []), a.why],
    });
  }
}

const tracked = filesOnDisk(...SPEC_DIRS);
// A file owns an id only when the id names a test in it (test('E2E-CR-003 · …')), not when a comment mentions it.
const grepFiles = (id) =>
  git([
    'grep',
    '--untracked',
    '-l',
    '-E',
    `test(\\.\\w+)?\\(\\s*['"\`]${id}\\b`,
    '--',
    ...SPEC_DIRS,
  ])
    .split('\n')
    .filter((f) => f && !f.endsWith('.golden.ts'));

function locate(id) {
  const web = CFG.re.webId.exec(id);
  if (web) {
    const files = tracked.filter((f) =>
      new RegExp(`^${WEB_SPEC_DIR}/(.*/)?${web[1]}-[^/]*\\.spec\\.ts$`).test(f)
    );
    return files.map((f) => ({ id, kind: 'web', file: f }));
  }
  const files = grepFiles(id).filter((f) => /\.(spec\.ts|mobile\.dart)$/.test(f));
  const out = [];
  for (const f of files) {
    if (f.endsWith('.web.spec.ts') || f.endsWith('.mobile.dart')) {
      const base = path.basename(f).replace(/\.(web\.spec\.ts|mobile\.dart)$/, '');
      const orch =
        tracked.find((t) => t.endsWith(`/${base}.orch.mjs`)) ??
        filesOnDisk(`**/${base}.orch.mjs`)[0];
      out.push({ id, kind: 'cross-device', file: orch || f });
    } else out.push({ id, kind: 'web', file: f });
  }
  return out;
}

const rows = [];
const untested = [];
const unknown = [];
for (const [key, p] of picked) {
  const node = nodes.get(key);
  if (!node) {
    unknown.push(key);
    continue;
  }
  const ids = String(node.specRef ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!ids.length) {
    untested.push({ node: key, status: node.status, commits: p.commits });
    continue;
  }
  for (const id of ids) {
    const where = locate(id);
    if (!where.length)
      rows.push({ node: key, id, kind: 'unresolved', file: null, commits: p.commits });
    for (const w of where) rows.push({ node: key, ...w, commits: p.commits });
  }
}

const web = new Map();
const cross = new Set();
for (const r of rows) {
  if (r.kind === 'web') {
    const rel = path.relative(E2E_DIR, path.join(REPO, r.file)).replace(/\\/g, '/');
    if (!web.has(rel)) web.set(rel, new Set());
    web.get(rel).add(r.id);
  } else if (r.kind === 'cross-device')
    cross.add(path.relative(E2E_DIR, path.join(REPO, r.file)).replace(/\\/g, '/'));
}
const result = {
  pack: path.basename(pack),
  minConfidence: opt('--min') ?? 'low',
  affectedNodes: picked.size,
  tests: rows,
  untestedNodes: untested,
  unknownNodes: unknown,
  commands: {
    // WHOLE files, never `--grep <id>`: a test can rely on state an earlier test in the same file built (a
    // notification check that only reads the bell, after an earlier test in the file placed the bid) without the
    // file being marked serial. Measured: a grep-only run of such a test went red because its setup never ran.
    web: [...web].map(([file, ids]) => `npx --no-install playwright test ${file}   # affected: ${[...ids].join(', ')}`),
    crossDevice: [...cross].map((orch) => `${fs.existsSync(path.join(E2E_DIR, 'cuespec.cjs')) ? 'node cuespec.cjs engine' : `node ${ENGINE.replace(/\\/g, '/')}`} ${orch}`),
  },
};
fs.writeFileSync(path.join(pack, 'related.json'), JSON.stringify(result, null, 1));
console.log(
  `affected nodes: ${picked.size} | tests: ${rows.length} | nodes with no test: ${untested.length} | names not on the canvas: ${unknown.length}`
);
console.log(`\n# web (run from ${CFG.e2eDir})`);
for (const c of result.commands.web) console.log(c);
console.log(`\n# cross-device (run from ${CFG.e2eDir}, phone attached)`);
for (const c of result.commands.crossDevice) console.log(c);
const lost = rows.filter((r) => r.kind === 'unresolved');
if (lost.length)
  console.log(`\n# test NOT FOUND — the canvas names it, but no test file has it (renamed or deleted?):\n${lost.map((r) => `- ${r.id} (${r.node})`).join('\n')}`);
if (untested.length)
  console.log(
    `\n# no test — check by hand:\n${untested.map((u) => `- ${u.node} (${u.status ?? '-'})`).join('\n')}`
  );
if (unknown.length)
  console.log(`\n# not on the canvas (agent typo?):\n${unknown.map((u) => `- ${u}`).join('\n')}`);
