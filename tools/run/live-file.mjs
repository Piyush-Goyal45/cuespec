/**
 * WHAT IS RUNNING RIGHT NOW, for the canvas. Whoever runs tests (the parallel runner, a plain `playwright test`, or
 * Playwright's own window) writes one line per event; the canvas server reads them back and the map lights up.
 *
 * It only tells. If the canvas is closed or this file can't be written, the tests run exactly the same. It is one small
 * file in the computer's temporary folder, one per flow-data folder, replaced by the next run: no record of anything
 * (that is the run ledger) and nothing to keep out of Git.
 */
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** The codes that make a terminal colourful. */
const COLOURS = /\u001b\[[0-9;]*m/g;

/** The same file for the same flow data, however its path was written. */
export function liveFile(dataDir) {
  let dir = path.resolve(dataDir);
  try {
    dir = realpathSync.native(dir);
  } catch {
    // not there (yet): the path as given will do
  }
  if (process.platform === 'win32') dir = dir.toLowerCase();
  return path.join(os.tmpdir(), `cuespec-live-${createHash('sha1').update(dir).digest('hex').slice(0, 16)}.jsonl`);
}

/** Start telling. `tests` = the ids of everything that will run. Nothing here ever throws. */
export function tellLive(dataDir, { by, tests }) {
  const file = liveFile(dataDir);
  const run = `${Date.now()}-${process.pid}`;
  let over = false;
  const quiet = (write) => {
    try {
      write();
    } catch {
      // a full or locked temporary folder must not stop a test run
    }
  };
  const line = (o) => quiet(() => appendFileSync(file, `${JSON.stringify({ run, at: Date.now(), ...o })}\n`));
  quiet(() => writeFileSync(file, `${JSON.stringify({ run, at: Date.now(), e: 'begin', by, pid: process.pid, tests: [...new Set(tests)] })}\n`));
  return {
    start: (id) => line({ e: 'start', id }),
    end: (id, { status, ms = 0, error = null, known = false }) => line({ e: 'end', id, status, ms, error: error ? String(error).replace(COLOURS, '').slice(0, 1500) : null, known }),
    blocked: (id, cause) => line({ e: 'blocked', id, cause }),
    /** The first time counts: making the report afterwards is not testing. */
    done: () => {
      if (!over) line({ e: 'done' });
      over = true;
    },
  };
}

const alive = (pid) => {
  try {
    process.kill(pid, 0); // asks only whether it exists
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
};

/** The events as one picture, or null when there is no run. */
export function readEvents(text, isAlive = alive) {
  const events = text.split('\n').flatMap((l) => {
    try {
      return l ? [JSON.parse(l)] : [];
    } catch {
      return []; // the last line may still be on its way
    }
  });
  const first = events.find((e) => e.e === 'begin');
  if (!first) return null;
  const tests = Object.fromEntries(first.tests.map((id) => [id, { s: 'waiting' }]));
  let endedAt = null;
  for (const e of events) {
    if (e.run !== first.run) continue; // a run that was already going when this one started
    if (e.e === 'start') tests[e.id] = { s: 'running', at: e.at };
    // the same id can run in two Playwright projects: a failure stays
    else if (e.e === 'end' && !(tests[e.id]?.s === 'failed' && !tests[e.id].known)) tests[e.id] = { s: e.status, ms: e.ms, ...(e.error ? { error: e.error } : {}), ...(e.known ? { known: true } : {}) };
    else if (e.e === 'blocked') tests[e.id] = { s: 'blocked', cause: e.cause };
    else if (e.e === 'done') endedAt = e.at;
  }
  // stopped by hand, or the computer went to sleep: nothing is running any more, whatever the last line says
  const stopped = endedAt === null && !isAlive(first.pid);
  if (stopped) for (const [id, t] of Object.entries(tests)) if (t.s === 'running') tests[id] = { s: 'waiting' };
  return { id: first.run, by: first.by, startedAt: first.at, endedAt: stopped ? events.at(-1).at : endedAt, stopped, tests };
}

/** What a canvas gets when it asks: { stamp, run }, or null when nothing has changed since `seen`. */
export function readLive(dataDir, seen) {
  const file = liveFile(dataDir);
  let stamp = 'none';
  try {
    const { mtimeMs, size } = statSync(file);
    stamp = `${mtimeMs}-${size}`;
  } catch {
    return seen === stamp ? null : { stamp, run: null };
  }
  const run = readEvents(readFileSync(file, 'utf8'));
  stamp += run?.stopped ? '-stopped' : '';
  return seen === stamp ? null : { stamp, run };
}
