/**
 * Flow checker — `npm run validate -- --data <your flow data dir>`
 *
 * The schema decides whether a graph LOADS. This also checks the authoring rules that reviewers kept catching by
 * hand (docs/04-flow-authoring.md), so an agent can run it after every edit and fix what it reports:
 *
 *   ERROR  schema violation                          (the canvas cannot load it)
 *   ERROR  versioning violation, or an unfinished card (the canvas saves both, tests can't use them)
 *   ERROR  looper whose sheet file is missing        (its rows can never become tests)
 *   ERROR  a sheet row whose `expected` is neither accepted nor refused
 *   ERROR  coded case step with no specRef           (claims coverage nothing backs; reach steps exempt)
 *   WARN   a start `requires` a handle nobody produces (a dangling start: nothing can rebuild its state)
 *   WARN   a Store (credential) nothing requires     (inert decoration)
 *   WARN   two Stores producing the same handle      (the DFS would pick one by coin-flip)
 *   WARN   a case step with no kind                  (golden / variant missing; reach steps say "Reach" in notes)
 *   WARN   a feature file (e2e/docs/features/) named after no section, or an entry in the wrong file or with a used id
 *   INFO   workflows with no test yet, and straight lines on which no test passes its result on
 *   INFO   nodes flagged for review                  (not approved: do not script them yet)
 *
 * Exit code 1 when there is any ERROR.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { LOOSE_SECTION, describeProblems, graphSchema, manifestSchema, parseJsonFile, validateWorkflowVersioning } from '@cuespec/schema';
import type { Graph } from '@cuespec/schema';
import { flowsWithoutTests, linesNotPassedOn } from './gaps.mjs';

const args = process.argv.slice(2);
const dataArg = args[args.lastIndexOf('--data') + 1]; // the last one wins: cuespec.cjs passes the project's folder first
const dataDir = resolve(process.env.INIT_CWD ?? process.cwd(), args.includes('--data') && dataArg ? dataArg : 'e2e/data');

type Level = 'ERROR' | 'WARN' | 'INFO';
const findings: { level: Level; where: string; text: string }[] = [];
const add = (level: Level, where: string, text: string) => findings.push({ level, where, text });

if (!existsSync(join(dataDir, 'manifest.json'))) {
  console.error(`no manifest.json in ${dataDir} (pass --data <dir>)`);
  process.exit(2);
}
const readManifest = () => {
  try {
    const raw = parseJsonFile(readFileSync(join(dataDir, 'manifest.json'), 'utf8'), 'manifest.json');
    const result = manifestSchema.safeParse(raw);
    if (result.success) return result.data;
    throw new Error(`manifest.json: ${describeProblems(result.error, raw)}`);
  } catch (error: unknown) {
    console.error((error as Error).message);
    process.exit(2);
  }
};
const manifest = readManifest();

const graphs: { id: string; canvas: string; file: string; graph: Graph }[] = [];
for (const s of manifest.sections) {
  const file = join(dataDir, s.graph);
  if (!existsSync(file)) {
    add('ERROR', s.id, `graph file missing: ${s.graph}`);
    continue;
  }
  let raw: unknown;
  try {
    raw = parseJsonFile(readFileSync(file, 'utf8'), s.graph);
  } catch (error: unknown) {
    add('ERROR', s.id, (error as Error).message);
    continue;
  }
  const parsed = graphSchema.safeParse(raw);
  if (!parsed.success) {
    add('ERROR', s.id, describeProblems(parsed.error, raw));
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
  if (id === LOOSE_SECTION) {
    if (graph.nodes.length) add('INFO', `${canvas} canvas`, `${graph.nodes.length} loose card(s) in no section: not checked, and never turned into tests`);
    continue;
  }
  for (const n of graph.nodes) {
    const where = `${id}/${n.id}`;
    const unfinished =
      n.type === 'action' || n.type === 'looper' ? (!n.action.trim() && 'what happens') || (n.type === 'looper' && !n.sheetRef.trim() && 'its data sheet')
      : n.type === 'workflow-start' || n.type === 'workflow-end' ? !n.workflowTitle.trim() && 'its flow title'
      : n.type === 'reference' ? (!n.target.section || !n.target.nodeId) && 'the card it points to'
      : n.type === 'credential' ? !n.key.trim() && 'its key'
      : !(n.type === 'comment' ? n.text : n.describes).trim() && 'its text';
    if (unfinished) add('ERROR', where, `unfinished card: ${unfinished} is still empty`);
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
        if (!n.sheetRef.trim()) continue; // reported above
        if (!existsSync(sheet)) add('ERROR', where, `looper sheet not found: ${n.sheetRef}`);
        else {
          // `id,field,value,kind,expected,expectedMessage`: the tests read these two words, any other stops them
          const [head, ...rows] = readFileSync(sheet, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/);
          const at = head.split(',').indexOf('expected');
          const wrong = at < 0 ? [] : rows.filter((r) => /,(accept|reject|accepts|rejects|rejected|refuse|pass|fail|valid|invalid)(,|$)/i.test(r));
          if (wrong.length) add('ERROR', where, `${n.sheetRef}: "expected" must be accepted or refused (see row "${wrong[0].split(',')[0]}")`);
        }
      }
      if (n.type === 'action' && !n.kind && !/^\s*reach\b/i.test(n.notes ?? ''))
        add('WARN', where, 'case step with no kind (golden / variant) — if it is only navigation, start its notes with "Reach"');
    }
  }
}
for (const [k, refs] of storeProducers) {
  if (refs.length > 1) add('WARN', refs.join(', '), `two Stores produce the same handle "${k.split('|')[1]}"`);
}

// ---- decisions and limits, one file per feature (docs/03-context-for-agents.md) ----
const docsDir = resolve(dataDir, '../docs');
const featuresDir = join(docsDir, 'features');
if (existsSync(featuresDir)) {
  const home = new Map<string, string>(); // entry id -> the file it is written in
  const wide = ['PRODUCT_CONSTRAINTS.md', 'HARNESS_CONSTRAINTS.md'].map((f) => ({ file: f, section: '' }));
  const features = readdirSync(featuresDir)
    .filter((f) => f.endsWith('.md') && !f.startsWith('_'))
    .map((f) => ({ file: `features/${f}`, section: f.slice(0, -3) }));
  for (const { file, section } of [...wide, ...features]) {
    if (!existsSync(join(docsDir, file))) continue;
    if (section && !manifest.sections.some((s) => s.id === section)) add('WARN', file, 'named after no section on the canvas, so nobody will be sent to it');
    // an entry is a heading ("### P-checkout-3 · …") or a line under "Resolved" ("- P-checkout-3 · …")
    const text = readFileSync(join(docsDir, file), 'utf8').replace(/^```[\s\S]*?^```/gm, '');
    for (const m of text.matchAll(/^(?:#{1,6}|[-*]) +\**([PH])-(?:([a-z0-9][a-z0-9-]*)-)?(\d+)\**(?=\s*(?:[·:(–—]|- ))/gm)) {
      const id = `${m[1]}-${m[2] ? `${m[2]}-` : ''}${m[3]}`;
      if ((m[2] ?? '') !== section)
        add('WARN', file, `${id} belongs in ${m[2] ? `features/${m[2]}.md` : 'the project-wide file'}${section ? `; an entry here is called ${m[1]}-${section}-<n>` : ''}`);
      if (home.has(id)) add('WARN', file, `${id} is already used in ${home.get(id)}`);
      home.set(id, file);
    }
  }
}

// ---- what the map has and the tests don't ----
{
  const all = graphs.filter((g) => g.id !== LOOSE_SECTION).map((g) => ({ canvas: g.canvas, section: g.id, graph: g.graph }));
  const isTested = (n: { status?: string; specRef?: string }) => n.status === 'coded' && Boolean(n.specRef);
  const missing = flowsWithoutTests(all, isTested);
  if (missing.length) add('INFO', 'no test yet', missing.map((m) => `${m.canvas}/${m.section} ${m.flow}${m.all ? '' : ' (partly)'}`).join(' · '));
  // the tests: beside the flows (e2e/data + e2e/specs), or in the e2e folder next to them
  const specs = [join(dataDir, '../specs'), join(dataDir, '../e2e/specs')].find((d) => existsSync(d));
  if (specs) {
    const text = (readdirSync(specs, { recursive: true }) as string[]).filter((f) => /\.(ts|js|mjs)$/.test(f)).map((f) => readFileSync(join(specs, f), 'utf8')).join('\n');
    // web + phone tests don't pass results on, so a canvas counts only when one of its own tests does
    for (const l of linesNotPassedOn(all.filter((g) => existsSync(join(specs, g.canvas)) && !/orch\.mjs/.test((readdirSync(join(specs, g.canvas), { recursive: true }) as string[]).join())), isTested, text))
      add('INFO', l.line, `nothing is passed on along this line (from ${l.from}), so the test below makes the same thing again`);
  }
}

const order: Record<Level, number> = { ERROR: 0, WARN: 1, INFO: 2 };
findings.sort((a, b) => order[a.level] - order[b.level]);
for (const f of findings) console.log(`${f.level.padEnd(5)} ${f.where}  ${f.text}`);
const count = (l: Level) => findings.filter((f) => f.level === l).length;
const flows = graphs.filter((g) => g.id !== LOOSE_SECTION);
const nodes = flows.reduce((sum, g) => sum + g.graph.nodes.length, 0);
console.log(
  `\n${flows.length} sections, ${nodes} nodes — ${count('ERROR')} errors, ${count('WARN')} warnings, ${count('INFO')} to review`,
);
process.exit(count('ERROR') ? 1 : 0);
