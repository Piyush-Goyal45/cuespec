/**
 * Flow checker — `npm run validate -- --data <your flow data dir>`
 *
 * The schema decides whether a graph LOADS. This also checks the authoring rules that reviewers kept catching by
 * hand (docs/04-flow-authoring.md), so an agent can run it after every edit and fix what it reports:
 *
 *   ERROR  schema / versioning violation             (the canvas cannot load it)
 *   ERROR  looper whose sheet file is missing        (its rows can never become tests)
 *   ERROR  coded case step with no specRef           (claims coverage nothing backs; reach steps exempt)
 *   WARN   a start `requires` a handle nobody produces (a dangling start: nothing can rebuild its state)
 *   WARN   a Store (credential) nothing requires     (inert decoration)
 *   WARN   two Stores producing the same handle      (the DFS would pick one by coin-flip)
 *   WARN   a case step with no kind                  (golden / variant missing; reach steps say "Reach" in notes)
 *   INFO   nodes flagged for review                  (not approved: do not script them yet)
 *
 * Exit code 1 when there is any ERROR.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { graphSchema, manifestSchema, validateWorkflowVersioning } from '@cuespec/schema';
import type { Graph } from '@cuespec/schema';

const args = process.argv.slice(2);
const dataArg = args[args.indexOf('--data') + 1];
const dataDir = resolve(process.env.INIT_CWD ?? process.cwd(), args.includes('--data') && dataArg ? dataArg : 'e2e/data');

type Level = 'ERROR' | 'WARN' | 'INFO';
const findings: { level: Level; where: string; text: string }[] = [];
const add = (level: Level, where: string, text: string) => findings.push({ level, where, text });

if (!existsSync(join(dataDir, 'manifest.json'))) {
  console.error(`no manifest.json in ${dataDir} (pass --data <dir>)`);
  process.exit(2);
}
const manifest = manifestSchema.parse(JSON.parse(readFileSync(join(dataDir, 'manifest.json'), 'utf8')));

const graphs: { id: string; canvas: string; file: string; graph: Graph }[] = [];
for (const s of manifest.sections) {
  const file = join(dataDir, s.graph);
  if (!existsSync(file)) {
    add('ERROR', s.id, `graph file missing: ${s.graph}`);
    continue;
  }
  const parsed = graphSchema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
  if (!parsed.success) {
    add('ERROR', s.id, `schema: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
    continue;
  }
  if (parsed.data.id !== s.id) add('ERROR', s.id, `graph id "${parsed.data.id}" does not match the manifest id`);
  for (const v of validateWorkflowVersioning(parsed.data)) add('ERROR', s.id, `versioning: ${v}`);
  graphs.push({ id: s.id, canvas: s.canvas ?? '(default)', file, graph: parsed.data });
}

// ---- handles: who produces what, who needs what (per canvas: a canvas is its own world) ----
const producers = new Map<string, string[]>(); // `${canvas}|${handle}` -> producer node refs
const storeProducers = new Map<string, string[]>();
const required = new Set<string>();
for (const { id, canvas, graph } of graphs) {
  for (const n of graph.nodes) {
    const ref = `${id}/${n.id}`;
    if ((n.type === 'workflow-end' || n.type === 'credential') && n.produces) {
      for (const h of n.produces) {
        const k = `${canvas}|${h}`;
        producers.set(k, [...(producers.get(k) ?? []), ref]);
        if (n.type === 'credential') storeProducers.set(k, [...(storeProducers.get(k) ?? []), ref]);
      }
    }
    if ((n.type === 'workflow-start' || n.type === 'credential') && n.requires) {
      for (const h of n.requires) required.add(`${canvas}|${h}`);
    }
  }
}

for (const { id, canvas, file, graph } of graphs) {
  for (const n of graph.nodes) {
    const where = `${id}/${n.id}`;
    if (n.review) add('INFO', where, `REVIEW: ${n.review}`);
    if (n.type === 'workflow-start') {
      for (const h of n.requires ?? []) {
        if (!producers.has(`${canvas}|${h}`))
          add('WARN', where, `requires "${h}" but nothing on the ${canvas} canvas produces it (dangling start — or a deliberate stub for a producer not built yet)`);
      }
    }
    if (n.type === 'credential') {
      const consumed = (n.produces ?? []).some((h) => required.has(`${canvas}|${h}`));
      if (!consumed) add('WARN', where, 'Store that nothing requires — give it a consumer or remove it');
    }
    if (n.type === 'action' || n.type === 'looper') {
      // A reach step (notes start with "Reach") owns no test: it is driven as SETUP inside other tests.
      const isReach = n.type === 'action' && !n.kind && /^\s*reach\b/i.test(n.notes ?? '');
      if (n.status === 'coded' && !n.specRef && !isReach)
        add('ERROR', where, 'status coded but no specRef — which test backs it?');
      if (n.type === 'looper') {
        const sheet = join(dirname(file), n.sheetRef);
        if (!existsSync(sheet)) add('ERROR', where, `looper sheet not found: ${n.sheetRef}`);
      }
      if (n.type === 'action' && !n.kind && !/^\s*reach\b/i.test(n.notes ?? ''))
        add('WARN', where, 'case step with no kind (golden / variant) — if it is only navigation, start its notes with "Reach"');
    }
  }
}
for (const [k, refs] of storeProducers) {
  if (refs.length > 1) add('WARN', refs.join(', '), `two Stores produce the same handle "${k.split('|')[1]}"`);
}

const order: Record<Level, number> = { ERROR: 0, WARN: 1, INFO: 2 };
findings.sort((a, b) => order[a.level] - order[b.level]);
for (const f of findings) console.log(`${f.level.padEnd(5)} ${f.where}  ${f.text}`);
const count = (l: Level) => findings.filter((f) => f.level === l).length;
const nodes = graphs.reduce((sum, g) => sum + g.graph.nodes.length, 0);
console.log(
  `\n${graphs.length} sections, ${nodes} nodes — ${count('ERROR')} errors, ${count('WARN')} warnings, ${count('INFO')} to review`,
);
process.exit(count('ERROR') ? 1 : 0);
