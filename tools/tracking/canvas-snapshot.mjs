#!/usr/bin/env node
// Canvas snapshot: every case node (web + mobile), UNTRIMMED, with its workflow(s), status and tests.
// This is the second input an agent gets next to a change card (see docs/07-change-tracking.md).
//
//   node tools/tracking/canvas-snapshot.mjs [--at <git-ref>] [--out <file>]
//
// --at reads the canvas as it was at that commit (history proofs); default = the committed / staged canvas.
import fs from 'node:fs';
import path from 'node:path';
import { OUT_DIR, caseNodes, readCanvas, shortSha, resolveSha } from './lib.mjs';

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const at = opt('--at');
const nodes = caseNodes(readCanvas(at));

const lines = [
  `# Canvas snapshot — ${nodes.length} case nodes${at ? ` as at ${shortSha(resolveSha(at))}` : ' (working tree)'}`,
  '# One block per node: key | type | status | tests, then workflow(s), action, expected (per role), notes.',
  '',
];
for (const n of nodes) {
  lines.push(
    `## ${n.key} | ${n.type}${n.kind ? `/${n.kind}` : ''} | ${n.status ?? '-'} | tests: ${n.specRef ?? '-'}`
  );
  if (n.workflows.length) lines.push(`workflow: ${n.workflows.join(' ; ')}`);
  lines.push(`action: ${n.action.replace(/\s+/g, ' ')}`);
  for (const [role, text] of Object.entries(n.expectedByRole))
    lines.push(`expected[${role}]: ${String(text).replace(/\s+/g, ' ')}`);
  if (n.notes) lines.push(`notes: ${n.notes.replace(/\s+/g, ' ')}`);
  lines.push('');
}

const out = opt('--out') ?? path.join(OUT_DIR, 'canvas.txt');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, lines.join('\n'));
fs.writeFileSync(out.replace(/\.txt$/, '.json'), JSON.stringify(nodes, null, 1));
const tested = nodes.filter((n) => n.specRef).length;
console.log(
  `canvas snapshot: ${nodes.length} case nodes (${tested} with tests) → ${path.relative(process.cwd(), out)}`
);
