// Passing a result on: the card below continues with what the card above made, as the line on the canvas says.
//
//   passOn('placed-order', order)            the LAST line of a test, after every assertion
//   takeOver<PlacedOrder>('placed-order')    the first line of the ONE test that continues with it, or null
//
// Name it after the line: the state between two workflows ("placed-order"), or the card above inside one ("su-fill").
//
//   - Only a test that got to its last line passes anything on, and the runner starts what is below only when it passed.
//   - A result is taken ONCE. The other tests below make a fresh one with their reacher.
//   - null is normal: this test runs on its own (UI mode, one test, a plain `playwright test`), or it is a retry. Then
//     it makes its own start: `takeOver(…) ?? (await buildPlacedOrder(…))`. So every test can still run alone.
//
// It lives in a folder of this run (the parallel runner sets CUESPEC_RUN_DIR and removes it afterwards).

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const folder = (): string | null => (process.env.CUESPEC_RUN_DIR ? path.join(process.env.CUESPEC_RUN_DIR, 'relay') : null);

export function passOn(name: string, result: object): void {
  const dir = folder();
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${name}.json`);
  writeFileSync(`${file}.new`, JSON.stringify(result));
  renameSync(`${file}.new`, file); // all of it or nothing: nobody can read half a file
}

export function takeOver<T extends object>(name: string): T | null {
  const dir = folder();
  if (!dir) return null;
  const file = path.join(dir, `${name}.json`);
  const mine = `${file}.taken-${process.pid}-${Date.now()}`;
  try {
    renameSync(file, mine); // two tests can't both win this
  } catch {
    return null;
  }
  return JSON.parse(readFileSync(mine, 'utf8')) as T;
}
