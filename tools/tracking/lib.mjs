// Shared helpers for the tracking tools (see docs/07-change-tracking.md). Pure Node, no dependencies.
// Project paths come from cuespec.config.mjs (tools/config.mjs); nothing here knows your folder names.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import { UserError, loadConfig, plainErrors } from '../config.mjs';

plainErrors();

export const TRACKING_DIR = path.dirname(fileURLToPath(import.meta.url));
export const CFG = await loadConfig();
export const REPO = CFG.root;
/** Generated cards, packs and snapshots. Kept inside your repo so a pack can be committed as a record. */
export const OUT_DIR = path.resolve(REPO, process.env.CUESPEC_TRACKING_OUT ?? path.join(CFG.e2eDir, 'tracking-out'));

/** Run git in the repo (or `cwd`) and return stdout; '' on failure unless `strict`. */
export function git(args, { cwd = REPO, strict = false } = {}) {
  try {
    return execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', maxBuffer: 512 << 20, stdio: ['ignore', 'pipe', strict ? 'inherit' : 'ignore'] });
  } catch (err) {
    if (strict) throw err;
    return '';
  }
}

export function resolveSha(ref) {
  const sha = git(['rev-parse', '--verify', `${ref}^{commit}`]).trim();
  if (!sha) {
    if (!git(['rev-parse', '--git-dir'])) throw new UserError(`${REPO} is not a Git repository. Change tracking compares two commits, so it needs one`);
    throw new UserError(`Git doesn't know "${ref}" (a commit, branch or tag). See the commits with: git log --oneline`);
  }
  return sha;
}

export function shortSha(sha) {
  return sha.slice(0, 9);
}

/** Top-level product folders (screen + server). */
export const PRODUCT_DIRS = [...CFG.product.screenDirs, ...CFG.product.serverDirs];

const under = (dirs, file) => dirs.some((d) => file === d || file.startsWith(`${d.replace(/\/$/, '')}/`));

/** Product code = the app the suite tests. Tests, generated files and the e2e tree are not product code. */
export function isProductFile(file) {
  if (!under(PRODUCT_DIRS, file)) return false;
  return !CFG.re.notProduct.some((re) => re.test(file));
}

export const isScreenFile = (file) => under(CFG.product.screenDirs, file);
export const isServerFile = (file) => under(CFG.product.serverDirs, file);

/** The top folder a product file lives in (e.g. frontend | backend | mobile). */
export function appOf(file) {
  return file.split('/')[0];
}

/** The feature / module a product file belongs to — the unit a flow section usually maps onto. */
export function featureOf(file) {
  for (const re of CFG.re.features) {
    const m = re.exec(file);
    if (m) return m[1];
  }
  return '(other)';
}

/** Repo-relative folder of the flow data (manifest + canvas/). */
export const FLOW_DATA = CFG.flowData.replace(/\\/g, '/').replace(/\/$/, '');

/** Files Git knows plus new ones it doesn't yet (ignored files excluded): a test written today must be found too. */
export const filesOnDisk = (...dirs) =>
  [...new Set(git(['ls-files', '--cached', '--others', '--exclude-standard', '--', ...dirs]).split('\n'))].filter((f) => f && fs.existsSync(path.join(REPO, f)));

/** All canvas section graphs present at `ref` (default: the files as they are now). */
export function readCanvas(ref = null) {
  const base = `${FLOW_DATA}/canvas`;
  const files = (ref ? git(['ls-tree', '-r', '--name-only', ref, base]).split('\n') : filesOnDisk(base))
    .filter((f) => f.endsWith('/graph.json'));
  const sections = [];
  for (const f of files) {
    const raw = ref ? git(['show', `${ref}:${f}`]) : fs.readFileSync(path.join(REPO, f), 'utf8');
    let graph;
    try {
      graph = JSON.parse(raw);
    } catch {
      continue;
    }
    const [, canvas, section] = /canvas\/([^/]+)\/sections\/(.+)\/graph\.json$/.exec(f) ?? [];
    if (!canvas || section === 'loose-cards') continue; // a sketch, not a flow
    sections.push({ canvas, section, file: f, graph });
  }
  return sections;
}

/** Flatten a canvas into case nodes (action + looper) with the workflow each belongs to. */
export function caseNodes(sections) {
  const out = [];
  for (const { canvas, section, graph } of sections) {
    const byId = new Map((graph.nodes ?? []).map((n) => [n.id, n]));
    const next = new Map();
    for (const e of graph.edges ?? []) {
      if (!next.has(e.source)) next.set(e.source, []);
      next.get(e.source).push(e.target);
    }
    // workflow membership: walk forward from every workflow-start
    const workflowOf = new Map();
    for (const start of (graph.nodes ?? []).filter((n) => n.type === 'workflow-start')) {
      const seen = new Set([start.id]);
      const queue = [start.id];
      while (queue.length) {
        const id = queue.shift();
        for (const t of next.get(id) ?? []) {
          if (seen.has(t)) continue;
          seen.add(t);
          if (!workflowOf.has(t)) workflowOf.set(t, []);
          workflowOf.get(t).push(start.workflowTitle ?? start.id);
          if (byId.get(t)?.type !== 'workflow-start') queue.push(t);
        }
      }
    }
    for (const n of graph.nodes ?? []) {
      if (!['action', 'looper'].includes(n.type)) continue;
      out.push({
        key: `${canvas}/${section}/${n.id}`,
        canvas,
        section,
        id: n.id,
        type: n.type,
        kind: n.kind ?? null,
        status: n.status ?? null,
        specRef: n.specRef ?? null,
        workflows: [...new Set(workflowOf.get(n.id) ?? [])],
        action: n.action ?? '',
        expectedByRole: n.expectedByRole ?? {},
        notes: n.notes ?? '',
      });
    }
  }
  return out;
}
