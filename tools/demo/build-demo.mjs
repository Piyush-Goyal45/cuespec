/**
 * Build the hosted playground: the canvas in demo mode plus the Forkful example's flow files as static data.
 *   npm run build:demo            -> packages/web/dist-demo (deploy that folder anywhere static: Vercel, Netlify, Pages)
 *                                    Not `dist`: that is the real canvas, which would then open the example and save nothing.
 *   npm run build:demo -- --data <dir>   use your own flow data instead of the example
 * No server ships with it. Visitors' edits stay in their own browser tab and vanish on reload.
 */
import { execSync } from 'node:child_process';
import { cpSync, existsSync, rmSync } from 'node:fs';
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

execSync('npm run build -w @cuespec/web -- --mode demo --outDir dist-demo', { cwd: root, stdio: 'inherit' });

const out = join(root, 'packages', 'web', 'dist-demo', 'demo-data');
rmSync(out, { recursive: true, force: true });
// JSON only: the canvas never reads the CSV sheets, so they are not shipped.
cpSync(dataDir, out, { recursive: true, filter: (src) => !/\.(csv|md)$/i.test(src) });
console.log(`playground built: packages/web/dist-demo (flow data from ${dataDir})`);
