/**
 * THE place specs import `test` and `expect` from (never from '@playwright/test' directly).
 *
 *   saved   the saved accounts: `await saved.customer()`, `await saved.restaurant()` (specs/_store/saved-accounts.store.ts)
 *   actor   opens a NEW browser for another party, signed in if you pass a login. Each party gets its own
 *           browser context, like a different person on a different computer.
 *
 *     const kitchen = await actor('restaurant', placed.restaurant);
 */
import { test as base, expect, type BrowserContext, type Page } from '@playwright/test';
import type { Login } from '../helpers/types';
import { SignInPage } from '../pages/SignInPage';
import { savedAccounts, type SavedAccounts } from '../specs/_store/saved-accounts.store';

export interface Fixtures {
  saved: SavedAccounts;
  actor: (role: string, login?: Login) => Promise<Page>;
}

export const test = base.extend<Fixtures>({
  saved: async ({ browser }, use) => {
    await use(savedAccounts(browser));
  },
  actor: async ({ browser, baseURL }, use) => {
    const opened: BrowserContext[] = [];
    await use(async (role, login) =>
      test.step(`new context for ${role}${login ? ` opened as ${login.email}` : ''}`, async () => {
        const context = await browser.newContext({ baseURL }); // a new person: own cookies, own tabs
        opened.push(context);
        const page = await context.newPage();
        if (login) await new SignInPage(page).signIn(login);
        return page;
      }),
    );
    for (const context of opened) await context.close();
  },
});

export { expect };
