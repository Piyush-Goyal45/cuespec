/**
 * STORE — the two saved accounts (flow: web/cast-store): a verified customer and an approved restaurant.
 *
 *   saveCustomer() / saveRestaurant()   called ONLY by the test that proves the account, as its last line:
 *                                         E2E-01-009 (the customer verified their email)
 *                                         E2E-04-001 (the admin approved the restaurant)
 *   savedAccounts(browser)              what the tests use. They wait for those two tests in the parallel runner.
 *
 * Run a test on its own and there may be no saved account yet, or a dead one (the site's data was cleared). Then it is
 * made on the spot with the reacher and saved, so every test can run alone.
 *
 * Durable accounts only: signing in doesn't change them. Two rules keep it that way:
 *   - Orders are consumable (placed → accepted → delivered), so they are never saved here.
 *   - Nothing adds a dish to the saved restaurant: its menu stays empty. A test that needs a menu, or adds a dish that
 *     is accepted, makes its own restaurant (rule: "dirties it → mint on the spot").
 */
import { test, type Browser, type Page } from '@playwright/test';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { AccountsApi } from '../../api/AccountsApi';
import { ForkfulApi } from '../../api/ForkfulApi';
import { RestaurantsApi } from '../../api/RestaurantsApi';
import type { Login, RestaurantLogin } from '../../helpers/types';
import { buildApprovedRestaurant, buildVerifiedCustomer } from '../web/accounts/accounts.reach';

interface Saved<T extends Login> {
  readonly login: T;
  /** The run that made it. In that same run it needs no check. */
  readonly run: string;
}

const run = (): string => path.basename(process.env.CUESPEC_RUN_DIR ?? '');

/** One file per target, so an account made on one copy of the site is never used on another. */
function fileOf(kind: 'customer' | 'restaurant'): string {
  const target = (process.env.E2E_BASE_URL ?? 'local').replace(/^https?:\/\//, '').replace(/[^a-z0-9]+/gi, '-');
  return path.resolve(__dirname, `../../.store/${kind}.${target}.json`);
}

function save(kind: 'customer' | 'restaurant', login: Login): void {
  const file = fileOf(kind);
  mkdirSync(path.dirname(file), { recursive: true });
  const draft = `${file}.${process.pid}`;
  writeFileSync(draft, JSON.stringify({ login, run: run() }, null, 2));
  renameSync(draft, file); // all of it or nothing: another test may be reading
}
export const saveCustomer = (login: Login): void => save('customer', login);
export const saveRestaurant = (login: RestaurantLogin): void => save('restaurant', login);

function read<T extends Login>(kind: 'customer' | 'restaurant'): Saved<T> | null {
  try {
    return JSON.parse(readFileSync(fileOf(kind), 'utf8')) as Saved<T>;
  } catch {
    return null;
  }
}

/** It still signs in, and the restaurant's menu is still empty: a bug that saved a dish by mistake must not spoil later runs. */
async function usable(api: ForkfulApi, kind: 'customer' | 'restaurant', login: Login): Promise<boolean> {
  const accounts = new AccountsApi(api);
  if (!(await accounts.stillWorks(login))) return false;
  return kind === 'customer' || (await new RestaurantsApi(api.as(await accounts.signIn(login))).dishCount()) === 0;
}

async function get<T extends Login>(browser: Browser, kind: 'customer' | 'restaurant', build: (page: Page) => Promise<T>): Promise<T> {
  const saved = read<T>(kind);
  if (saved && run() && saved.run === run()) return saved.login;
  return test.step(`SETUP — the saved ${kind}`, async () => {
    const context = await browser.newContext({ baseURL: process.env.E2E_BASE_URL });
    try {
      if (saved && (await usable(new ForkfulApi(context.request), kind, saved.login))) return saved.login;
      const login = await build(await context.newPage());
      save(kind, login);
      return login;
    } finally {
      await context.close();
    }
  });
}

export interface SavedAccounts {
  customer(): Promise<Login>;
  restaurant(): Promise<RestaurantLogin>;
}

export function savedAccounts(browser: Browser): SavedAccounts {
  return {
    customer: () => get(browser, 'customer', buildVerifiedCustomer),
    restaurant: () => get(browser, 'restaurant', buildApprovedRestaurant),
  };
}
