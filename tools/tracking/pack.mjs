#!/usr/bin/env node
// Pack: the sealed input for one change-impact judgement — change cards + canvas snapshot + the agent guide.
// The agent reads ONLY this folder (see AGENT_GUIDE.md), which is what makes its prediction scoreable.
//
//   node tools/tracking/pack.mjs --from <ref> [--to <ref>] [--canvas-at <git-ref>] [--out <dir>]
//
// Writes <e2eDir>/tracking-out/packs/<from>..<to>/ with cards/, canvas.txt and AGENT_GUIDE.md. A prediction already in
// the folder is kept (re-packing never throws away an agent's answer).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { CFG, OUT_DIR, TRACKING_DIR, resolveSha, shortSha } from './lib.mjs';

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const fromRef = opt('--from');
const toRef = opt('--to') ?? 'HEAD';
if (!fromRef) {
  console.error('usage: pack.mjs --from <ref> [--to <ref>] [--canvas-at <git-ref>] [--out <dir>]');
  process.exit(2);
}
const from = resolveSha(fromRef);
const to = resolveSha(toRef);
const name = `${shortSha(from)}..${shortSha(to)}`;
const dir = opt('--out') ?? path.join(OUT_DIR, 'packs', name);
const run = (script, extra) => {
  // the script has already said what is wrong
  const { status } = spawnSync(process.execPath, [path.join(TRACKING_DIR, script), ...extra], { stdio: 'inherit' });
  if (status !== 0) process.exit(status ?? 1);
};

const keep = path.join(dir, 'prediction.json');
const saved = fs.existsSync(keep) ? fs.readFileSync(keep, 'utf8') : null;
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(dir, { recursive: true });
run('change-card.mjs', ['--from', from, '--to', to, '--out', path.join(dir, 'cards')]);
run('canvas-snapshot.mjs', [
  ...(opt('--canvas-at') ? ['--at', opt('--canvas-at')] : []),
  '--out',
  path.join(dir, 'canvas.txt'),
]);
// The guide is generic; the one product-specific line (what the app is, who uses it) comes from the config.
fs.writeFileSync(
  path.join(dir, 'AGENT_GUIDE.md'),
  fs
    .readFileSync(path.join(TRACKING_DIR, 'AGENT_GUIDE.md'), 'utf8')
    .replace('{{BACKGROUND}}', CFG.tracking.background)
);
if (saved) fs.writeFileSync(keep, saved);
if (/^\s*<|Describe yours in cuespec\.config/.test(CFG.tracking.background))
  console.log('CAREFUL: the judging agent is not told what your product is. Fill in tracking.background in cuespec.config.mjs, then pack again.');
console.log(
  `pack ready: ${path.relative(process.cwd(), dir)}${saved ? ' (kept the existing prediction.json)' : ''}`
);
