#!/usr/bin/env node
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { buildServer } from './server';
import { loadEnv } from './config/env';
import type { ServerConfig } from './config/types';

type Args = Record<string, string | boolean>;

function parseArgs(argv: string[]): Args {
  const out: Args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      out[key] = next;
      i += 1;
    } else {
      out[key] = true;
    }
  }
  return out;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const env = loadEnv();

  const dataDir = resolve(process.cwd(), typeof args.data === 'string' ? args.data : './data');
  const webArg = typeof args.web === 'string' ? resolve(process.cwd(), args.web) : null;

  const config: ServerConfig = {
    host: typeof args.host === 'string' ? args.host : env.CUESPEC_HOST,
    port: typeof args.port === 'string' ? Number(args.port) : env.CUESPEC_PORT,
    logLevel: env.CUESPEC_LOG_LEVEL,
    appName: env.CUESPEC_APP_NAME,
    dataDir,
    webDir: webArg && existsSync(webArg) ? webArg : null,
  };

  if (!existsSync(config.dataDir)) {
    process.stderr.write(`[cuespec] data dir not found: ${config.dataDir}\n`);
    process.exit(1);
  }

  const app = await buildServer(config);
  await app.listen({ host: config.host, port: config.port });
  app.log.info(
    { url: `http://${config.host}:${config.port}`, dataDir: config.dataDir, web: config.webDir ?? 'vite-dev' },
    'cuespec.ready',
  );
}

main().catch((error: unknown) => {
  const { code, port } = error as { code?: string; port?: number };
  const message =
    code === 'EADDRINUSE'
      ? `port ${port} is already in use: another canvas may be open. Close it, or add --port <another number>`
      : code === 'ERR_SOCKET_BAD_PORT' || code === 'EACCES'
        ? 'this port cannot be used. Give another one: --port <number between 1024 and 65535>'
        : `fatal: ${error instanceof Error ? error.stack ?? error.message : String(error)}`;
  process.stderr.write(`[cuespec] ${message}\n`);
  process.exit(1);
});
