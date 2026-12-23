/**
 * STORE — the Forkful cast: 1 verified customer + 2 approved restaurants, built ONCE through the real UI and reused
 * by every test below it (flow: web/cast-store, "Forkful cast (built once)"). Built by us, not provided.
 *
 *   getForkfulCast()   Store read — what the tests use (fails loudly if the filler has not run)
 *   saveForkfulCast()  used ONLY by the filler (fill-forkful-cast.ts), never by a test
 *
 * Durable identities only: reusing a sign-in doesn't change it. Two rules keep it durable:
 *   - Orders are consumable (placed → accepted → delivered), so tests mint them fresh; never stored here.
 *   - Nothing ever adds dishes to these restaurants. A test that needs a menu mints its own restaurant
 *     (rule: "dirties it → mint on the spot"), so `restaurant` stays a restaurant with an empty menu.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Login, RestaurantLogin } from '../../helpers/types';

export interface ForkfulCast {
  readonly customer: Login;
  readonly restaurant: RestaurantLogin;
  /** A second, unrelated restaurant: proves scoping ("restaurant-other sees nothing"). */
  readonly restaurantOther: RestaurantLogin;
  readonly builtAt: string;
}

/** One file per target, so a cast built on one copy of the site is never used on another. */
function storeFile(): string {
  const target = (process.env.E2E_BASE_URL ?? 'local').replace(/^https?:\/\//, '').replace(/[^a-z0-9]+/gi, '-');
  return path.resolve(__dirname, `../../.store/forkful-cast.${target}.json`);
}

export function hasForkfulCast(): boolean {
  return existsSync(storeFile());
}

export function getForkfulCast(): ForkfulCast {
  const file = storeFile();
  if (!existsSync(file)) {
    throw new Error('The Forkful cast is not built yet. Run the filler: npx playwright test --project=fill');
  }
  return JSON.parse(readFileSync(file, 'utf8')) as ForkfulCast;
}

export function saveForkfulCast(cast: ForkfulCast): void {
  const file = storeFile();
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(cast, null, 2));
}
