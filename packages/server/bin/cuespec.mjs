#!/usr/bin/env node
// npx entry point. Runs the TypeScript CLI via tsx (shipped as a dependency),
// so there is no separate build step for the local server.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const cli = join(here, '..', 'src', 'cli.ts');

const child = spawn('tsx', [cli, ...process.argv.slice(2)], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
child.on('exit', (code) => process.exit(code ?? 0));
