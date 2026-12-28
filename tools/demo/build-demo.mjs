/**
 * Build the hosted canvas: the canvas without a server, plus the Forkful example's flow files as static data.
 *   npm run build:demo            -> packages/web/dist-demo (deploy that folder anywhere static: Vercel, Netlify, Pages)
 *                                    Not `dist`: that is the real canvas, which would then open the example and save nothing.
 *   npm run build:demo -- --data <dir>   use your own flow data instead of the example
 * What visitors try stays in their own browser (packages/web/src/lib/hosted.ts).
 */
import { execSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const dataArg = args.includes('--data') ? args[args.indexOf('--data') + 1] : null;
const dataDir = dataArg ? resolve(process.env.INIT_CWD ?? process.cwd(), dataArg) : join(root, 'examples', 'food-delivery', 'data');
if (!existsSync(join(dataDir, 'manifest.json'))) {
  console.error(`no manifest.json in ${dataDir}`);
  process.exit(1);
}

// The tutorial and the docs teach yellow cards on this one. Somebody pressing "Mark reviewed" in the example must not break them.
if (!dataArg) {
  const menu = JSON.parse(readFileSync(join(dataDir, 'canvas', 'web', 'sections', 'menu', 'graph.json'), 'utf8'));
  if (!menu.nodes.find((n) => n.id === 'ms-do')?.review) {
    console.error('The card "ms-do" (Mark sold out) has no question any more, but the tutorial shows it as the yellow card. Give it one (field "review") or change packages/web/src/components/tour.ts.');
    process.exit(1);
  }
}

execSync('npm run build -w @cuespec/web -- --mode demo --outDir dist-demo', { cwd: root, stdio: 'inherit' });

const out = join(root, 'packages', 'web', 'dist-demo', 'demo-data');
rmSync(out, { recursive: true, force: true });
// JSON only: the canvas never reads the CSV sheets, so they are not shipped.
cpSync(dataDir, out, { recursive: true, filter: (src) => !/\.(csv|md)$/i.test(src) });
// the website's own pages: the docs. They are not a part of the canvas people run themselves.
cpSync(join(root, 'packages', 'web', 'site'), join(root, 'packages', 'web', 'dist-demo'), { recursive: true });
// the films are shown on GitHub and here; the repo keeps them once
for (const film of ['film-passed.webp', 'film-failed.webp']) cpSync(join(root, 'docs', 'images', film), join(root, 'packages', 'web', 'dist-demo', 'docs', film));
// files a project may not have; empty ones save every visitor a failed request
for (const [file, empty] of [['links.json', { links: [] }], ['all-layout.json', { positions: {} }]]) {
  if (!existsSync(join(out, file))) writeFileSync(join(out, file), JSON.stringify(empty));
}
// Other versions of the same flows, to try Compare with: a folder per version, holding only the files that differ.
const versionsDir = join(dataDir, '..', 'versions');
const NAMES = { 'gift-cards': 'With gift cards' };
if (existsSync(versionsDir)) {
  const versions = readdirSync(versionsDir).map((id) => {
    const json = (file) => JSON.parse(readFileSync([join(versionsDir, id, file), join(dataDir, file)].find(existsSync), 'utf8'));
    const manifest = json('manifest.json');
    const graphs = Object.fromEntries(manifest.sections.map((s) => [`${s.canvas ?? ''}/${s.id}`, json(s.graph)]));
    return { id, name: NAMES[id] ?? id, at: '', manifest, graphs, links: [] };
  });
  writeFileSync(join(out, 'versions.json'), JSON.stringify(versions));
}
console.log(`hosted canvas built: packages/web/dist-demo (flow data from ${dataDir})`);
