/**
 * FILLER — the ONE script that builds the Forkful cast Store. It is not a test of the product: it calls the
 * onboarding GOLDENS (the only copies of those paths) and saves what they return.
 *
 * It runs first, as Playwright's "fill" project, and does nothing while the saved cast is still alive.
 * "Alive" is checked by signing in. "Dead" means REFUSED (the site says the email and password don't match,
 * e.g. after the site's data was cleared); any other failure stops the run instead of rebuilding everything.
 *
 * Why a filler and not a spec: a spec is allowed to go red. If a red spec were also the provisioner, every test
 * below it would die with it and a product bug would read as a broken test setup.
 */
import { expect, test } from '@playwright/test';
import type { Browser } from '@playwright/test';
import type { Login } from '../../helpers/types';
import { SiteHeader } from '../../pages/SiteHeader';
import { signUpVerifiedCustomer } from '../web/accounts/customer-sign-up.golden';
import { applyRestaurantAutoApproved } from '../web/accounts/restaurant-apply.golden';
import { getForkfulCast, hasForkfulCast, saveForkfulCast } from './forkful-cast.store';

/** true = signs in · false = refused (dead) · throws on anything else. */
async function stillSignsIn(browser: Browser, baseURL: string | undefined, login: Login): Promise<boolean> {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  try {
    await page.goto('/');
    await new SiteHeader(page).open('Sign in');
    await page.getByLabel('Email').fill(login.email);
    await page.getByLabel('Password').fill(login.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    const signedIn = new SiteHeader(page).signedInAs;
    const refused = page.getByRole('alert').filter({ hasText: "That email and password don't match." });
    await expect(signedIn.or(refused)).toBeVisible();
    return await signedIn.isVisible();
  } finally {
    await context.close();
  }
}

test('fill: Forkful cast (1 verified customer + 2 approved restaurants)', async ({ browser, baseURL }) => {
  test.setTimeout(5 * 60_000);

  if (hasForkfulCast()) {
    const cast = getForkfulCast();
    const alive = await test.step('check the saved cast still signs in', async () => {
      for (const login of [cast.customer, cast.restaurant, cast.restaurantOther]) {
        if (!(await stillSignsIn(browser, baseURL, login))) return false;
      }
      return true;
    });
    if (alive) return; // warm: nothing to build
  }

  const fresh = async () => (await browser.newContext({ baseURL })).newPage();
  const customer = await test.step('build: a verified customer', async () => signUpVerifiedCustomer(await fresh()));
  const restaurant = await test.step('build: an approved restaurant', async () => applyRestaurantAutoApproved(await fresh()));
  const restaurantOther = await test.step('build: a second approved restaurant', async () =>
    applyRestaurantAutoApproved(await fresh()),
  );
  saveForkfulCast({ customer, restaurant, restaurantOther, builtAt: new Date().toISOString() });
});
