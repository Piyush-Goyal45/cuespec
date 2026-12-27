/**
 * WHAT TO READ BEFORE WORKING ON A FEATURE: the project-wide decisions and limits, the feature's own file, and the files
 * of the features it builds on. The canvas knows those: they produce the states this feature `requires`.
 *
 *   node tools/canvas/context.mjs checkout    the files for one section
 *   node tools/canvas/context.mjs             every section, and which ones have a file
 */
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { abs, loadConfig, plainErrors } from '../config.mjs';
import { readCanvas } from '../run/suite.mjs';

plainErrors();
const cfg = await loadConfig();
const docs = path.join(abs(cfg, cfg.e2eDir), 'docs');
const show = (file) => path.relative(cfg.root, file).split(path.sep).join('/');
const size = (file) => `${Math.max(1, Math.round(statSync(file).size / 1024))} KB`;
const featureFile = (section) => path.join(docs, 'features', `${section}.md`);
const list = (rows) => {
  const width = Math.max(...rows.map(([file]) => file.length));
  for (const [file, note] of rows) console.log(`  ${file.padEnd(width)}  ${note}`);
};

const graphs = readCanvas(cfg);
const sections = [...new Set(graphs.map((g) => g.section))];
const wanted = process.argv[2];

if (!wanted) {
  if (!sections.length) console.log('No sections on the canvas yet.');
  else list(sections.map((s) => [s, existsSync(featureFile(s)) ? `${show(featureFile(s))} (${size(featureFile(s))})` : 'no file yet: nothing recorded']));
  process.exit(0);
}
if (!sections.includes(wanted)) {
  console.log(`No section "${wanted}" on the canvas. Sections: ${sections.join(', ') || 'none yet'}`);
  process.exit(2);
}

// ---- the features it builds on: whoever produces the states it requires ----
const builtOn = new Map(); // section -> states
for (const { canvas, section, graph } of graphs.filter((g) => g.section === wanted)) {
  const nodes = graphs.filter((g) => g.canvas === canvas).flatMap((g) => g.graph.nodes.map((n) => ({ ...n, section: g.section })));
  const todo = graph.nodes.flatMap((n) => n.requires ?? []);
  const seen = new Set();
  for (let state; (state = todo.pop()) !== undefined; ) {
    if (seen.has(state)) continue;
    seen.add(state);
    for (const n of nodes.filter((x) => x.produces?.includes(state))) {
      if (n.section !== section) builtOn.set(n.section, [...(builtOn.get(n.section) ?? []), state]);
      if (n.type === 'credential') todo.push(...(n.requires ?? [])); // a Store only saves a state: go on to who makes it
    }
  }
}

const rows = [];
for (const f of ['DECISIONS.md', 'PRODUCT_CONSTRAINTS.md', 'HARNESS_CONSTRAINTS.md']) {
  const file = path.join(docs, f);
  if (existsSync(file)) rows.push([show(file), `${size(file)} · the whole project`]);
}
if (existsSync(featureFile(wanted))) rows.push([show(featureFile(wanted)), `${size(featureFile(wanted))} · this feature`]);
const silent = [];
for (const [section, states] of builtOn) {
  if (existsSync(featureFile(section))) rows.push([show(featureFile(section)), `${size(featureFile(section))} · makes ${[...new Set(states)].join(', ')}`]);
  else silent.push(section);
}
console.log(`Read before working on "${wanted}":`);
if (rows.length) list(rows);
if (!existsSync(featureFile(wanted))) console.log(`\nNothing recorded about "${wanted}" itself yet. Its first decision or limit starts ${show(featureFile(wanted))} (from _TEMPLATE.md).`);
if (silent.length) console.log(`Also builds on ${silent.join(', ')}: nothing recorded there.`);
