// The first step of a test that sits right below another one on the canvas: go on with what that one made, or make a
// fresh one. The step's name says which, so a report shows where every start came from.

import { test } from '@playwright/test';
import { takeOver } from './relay';
import { setupLabel } from './setup-mode';

/**
 * @param line   what the test above passed on under (helpers/relay.ts)
 * @param what   the start, in plain words: "a placed order"
 * @param fresh  makes a new one (a reacher), and leaves the browser ready
 * @param goOn   gets the browser ready for one that was passed on (sign in as its owner, …)
 */
export async function startFrom<T extends object>(line: string, what: string, fresh: () => Promise<T>, goOn: (given: T) => Promise<void> = async () => {}): Promise<T> {
  const given = takeOver<T>(line);
  if (!given) return test.step(`${setupLabel()} — ${what}, a fresh one`, fresh);
  return test.step(`SETUP (goes on) — ${what}, from the test above`, async () => {
    await goOn(given);
    return given;
  });
}
