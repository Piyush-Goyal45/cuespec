/**
 * REACHERS for accounts: every call makes a NEW one, through the app's API or the screens (E2E_SETUP). The page is left
 * signed in as the account, except for the unverified customer, who can't sign in yet.
 *
 * Parity (API mode), the UI tests that prove each replaced step through the screens. In the parallel runner they have
 * passed before anything below them asks for a fresh account:
 *   sign up → E2E-01-001 · verify the email → E2E-01-009 · apply, held for review → E2E-03-011 · approve → E2E-04-001
 */
import type { Page } from '@playwright/test';
import { AccountsApi } from '../../../api/AccountsApi';
import { ForkfulApi } from '../../../api/ForkfulApi';
import { RestaurantsApi } from '../../../api/RestaurantsApi';
import { openAs, openSignedIn } from '../../../helpers/session';
import { setupMode } from '../../../helpers/setup-mode';
import type { Login, RestaurantLogin } from '../../../helpers/types';
import { getPlatformAdmin } from '../../_store/platform-admin.provided';
import { approveRestaurant } from './admin-review.golden';
import { newCustomer, signUpCustomer, verifyEmail } from './customer-sign-up.golden';
import { applyRestaurantHeldForReview, newApplication } from './restaurant-apply.golden';

/** Signed up; the verification email is waiting in the inbox. */
export async function buildUnverifiedCustomer(page: Page): Promise<Login> {
  if (setupMode() === 'ui') return signUpCustomer(page);
  const { values, login } = newCustomer();
  await new AccountsApi(new ForkfulApi(page.request)).signUp(values);
  return login;
}

export async function buildVerifiedCustomer(page: Page): Promise<Login> {
  const login = await buildUnverifiedCustomer(page);
  if (setupMode() === 'ui') await verifyEmail(page, login);
  else await openSignedIn(page, await new AccountsApi(new ForkfulApi(page.request)).verifyEmail(login), login.firstName);
  return login;
}

/** Applied with a licence the registry calls expired: waiting for the admin. */
export async function buildRestaurantInReview(page: Page): Promise<RestaurantLogin> {
  if (setupMode() === 'ui') return applyRestaurantHeldForReview(page);
  const { values, login } = newApplication('expired');
  await openSignedIn(page, await new RestaurantsApi(new ForkfulApi(page.request)).apply(values), login.firstName);
  return login;
}

/** Applied, then approved by the admin. */
export async function buildApprovedRestaurant(page: Page): Promise<RestaurantLogin> {
  const login = await buildRestaurantInReview(page);
  if (setupMode() === 'ui') {
    const context = await page.context().browser()!.newContext({ baseURL: process.env.E2E_BASE_URL });
    const admin = await context.newPage();
    await openAs(admin, getPlatformAdmin());
    await approveRestaurant(admin, login.restaurantName);
    await context.close();
  } else {
    const api = new ForkfulApi(page.request);
    await new RestaurantsApi(api.as(await new AccountsApi(api).signIn(getPlatformAdmin()))).approve(login.restaurantName);
  }
  await page.reload(); // the header still shows a restaurant that waits
  return login;
}
