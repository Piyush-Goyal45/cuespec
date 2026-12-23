// How the screens talk to Forkful. Two modes, one interface:
//   server mode (default)  → POST /api/rpc on the local server (tests, `npm run dev`)
//   playground mode        → the same actions, run on a database kept in this browser tab's storage
// The session (who is signed in) is per browser TAB (sessionStorage), so each Playwright browser context is its
// own person, like real life.

import type { ActionName, Actions } from '../domain/actions';
import { emptyDb, run } from '../domain/actions';
import type { Db, Result } from '../domain/types';
import { demoWorld } from '../domain/demo-world';

export const PLAYGROUND = import.meta.env.VITE_FORKFUL_PLAYGROUND === '1';

const SESSION_KEY = 'forkful-session';
const PLAYGROUND_KEY = 'forkful-playground-db';

export const session = {
  get: (): string | null => sessionStorage.getItem(SESSION_KEY),
  set: (userId: string | null): void =>
    userId ? sessionStorage.setItem(SESSION_KEY, userId) : sessionStorage.removeItem(SESSION_KEY),
};

type Args<K extends ActionName> = Parameters<Actions[K]>[2];
type Value<K extends ActionName> = ReturnType<Actions[K]> extends Result<infer T> ? T : never;

export async function call<K extends ActionName>(
  name: K,
  ...args: Args<K> extends undefined ? [] : [Args<K>]
): Promise<Result<Value<K>>> {
  if (PLAYGROUND) return (await playgroundCall(name, args[0])) as Result<Value<K>>;
  try {
    const res = await fetch('/api/rpc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, args: args[0] ?? {}, session: session.get() }),
    });
    return (await res.json()) as Result<Value<K>>;
  } catch {
    return { ok: false, banner: "We can't reach Forkful right now. Check your connection and try again." };
  }
}

// ---- playground: the database lives in this browser --------------------------------------------------------

function loadPlayground(): Db {
  const saved = localStorage.getItem(PLAYGROUND_KEY);
  if (saved) return JSON.parse(saved) as Db;
  const db = demoWorld(emptyDb('forkful-admin-1'));
  localStorage.setItem(PLAYGROUND_KEY, JSON.stringify(db));
  return db;
}

async function playgroundCall(name: string, args: unknown): Promise<Result<unknown>> {
  await new Promise((r) => setTimeout(r, 120)); // feel like a real request
  const db = loadPlayground();
  try {
    const result = run(db, { userId: session.get() }, name, args);
    localStorage.setItem(PLAYGROUND_KEY, JSON.stringify(db));
    return result;
  } catch (e) {
    console.error(e);
    return { ok: false, banner: 'Sorry, something broke. Reset the playground and try again.' };
  }
}

export function resetPlayground(): void {
  localStorage.removeItem(PLAYGROUND_KEY);
  session.set(null);
}

/** Playground only: the demo accounts a visitor can switch between with one click. */
export function playgroundAccounts(): { id: string; label: string }[] {
  const db = loadPlayground();
  const label: Record<string, string> = { admin: 'Admin', customer: 'Customer', restaurant: 'Restaurant', courier: 'Courier' };
  return db.users.map((u) => ({
    id: u.id,
    label: `${label[u.role]}: ${u.role === 'restaurant' ? db.restaurants.find((r) => r.ownerId === u.id)?.businessName ?? u.name : u.name}`,
  }));
}
