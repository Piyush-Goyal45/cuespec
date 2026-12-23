// The local Forkful server, as a Vite plugin: `npm run dev` / `npm run preview` serve the site AND this API from
// one port. State lives in memory and is saved to `.data/forkful.json`, so a Store built by one test run is still
// there for the next (CueSpec's Stores rely on that). Never used by the hosted playground.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, resolve } from 'node:path';
import type { Plugin } from 'vite';
import { READS, emptyDb, run } from '../domain/actions';
import type { Db } from '../domain/types';

const DATA_FILE = resolve(process.cwd(), '.data/forkful.json');
const ADMIN_PASSWORD = process.env.FORKFUL_ADMIN_PASSWORD ?? 'forkful-admin-1';
/** Lists answer a little slowly, like a real server: absence checks without a load anchor will be caught. */
const LIST_DELAY_MS = Number(process.env.FORKFUL_LIST_DELAY_MS ?? 300);
const SLOW = new Set(['searchRestaurants', 'myOrders', 'restaurantOrders', 'adminPartners', 'courierHome', 'inbox']);

let db: Db = load();

function load(): Db {
  if (existsSync(DATA_FILE)) return JSON.parse(readFileSync(DATA_FILE, 'utf8')) as Db;
  return emptyDb(ADMIN_PASSWORD);
}

function save(): void {
  mkdirSync(dirname(DATA_FILE), { recursive: true });
  writeFileSync(DATA_FILE, JSON.stringify(db, null, 2));
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((done) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => done(body));
  });
}

function send(res: ServerResponse, status: number, data: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
}

async function handle(req: IncomingMessage, res: ServerResponse, next: () => void): Promise<void> {
  if (!req.url?.startsWith('/api/')) return next();
  if (req.url === '/api/rpc' && req.method === 'POST') {
    const { name, args, session } = JSON.parse(await readBody(req)) as {
      name: string;
      args: unknown;
      session: string | null;
    };
    if (SLOW.has(name)) await new Promise((r) => setTimeout(r, LIST_DELAY_MS));
    try {
      const result = run(db, { userId: session }, name, args);
      if (!READS.has(name)) save();
      return send(res, 200, result);
    } catch (e) {
      // A real bug. The UI shows a clean message; the details go to the server log, never to the user.
      console.error(`[forkful] ${name} failed:`, e);
      return send(res, 500, { ok: false, banner: 'Sorry, something broke on our side. Please try again.' });
    }
  }
  // Deliberately NO reset endpoint: tests never wipe shared data. To start over, stop the server and delete
  // .data/forkful.json (npm run reset).
  send(res, 404, { ok: false, banner: 'Not found' });
}

export function forkfulApi(): Plugin {
  return {
    name: 'forkful-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => void handle(req, res, next));
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => void handle(req, res, next));
    },
  };
}
