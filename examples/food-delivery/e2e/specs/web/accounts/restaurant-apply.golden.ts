/**
 * GOLDENS — RESTAURANT APPLY v1 (flow: web/accounts). One function per END that something downstream inherits:
 *
 *   applyRestaurantAutoApproved()  v1.1 → approved-restaurant   (the Store filler; any test needing a restaurant)
 *   applyRestaurantHeldForReview() v1.2 → restaurant-in-review  (the precondition of ADMIN REVIEW)
 *
 * v1.3 (the licence registry is down) ends in a state nobody inherits, so it has no golden.
 * The licence registry is a stand-in that answers by prefix: FL-1… valid, FL-9… expired (app/src/domain/rules.ts).
 */
import { expect, type Page } from '@playwright/test';
import { goldenCase, readSheet, textOf, valuesFor } from '../../../helpers/sheet';
import type { RestaurantLogin } from '../../../helpers/types';
import { PartnerApplicationPage } from '../../../pages/PartnerApplicationPage';
import { RestaurantHomePage } from '../../../pages/RestaurantHomePage';

export const APPLY_SHEET = readSheet('accounts', 'sheets/restaurant-apply.csv');

/** Fill the baseline application (optionally with another licence number) and submit it. */
async function apply(page: Page, licenceNumber?: string): Promise<RestaurantLogin> {
  const values = valuesFor(APPLY_SHEET, goldenCase(APPLY_SHEET), '03');
  if (licenceNumber) values.licenceNumber = { type: 'text', text: licenceNumber };
  const application = new PartnerApplicationPage(page);
  await application.open();
  await application.fillAndSubmit(values);
  return {
    email: textOf(values, 'email'),
    password: textOf(values, 'password'),
    firstName: textOf(values, 'ownerName').split(' ')[0] ?? '',
    restaurantName: textOf(values, 'businessName'),
  };
}

/** v1.1 — the licence checks out: approved straight away. The page is left signed in as the restaurant. */
export async function applyRestaurantAutoApproved(page: Page): Promise<RestaurantLogin> {
  const login = await apply(page);
  await expect(new RestaurantHomePage(page).status).toHaveText("You're live! Add your menu.");
  return login;
}

/** v1.2 — the registry flags the licence (expired): held for an admin. */
export async function applyRestaurantHeldForReview(page: Page): Promise<RestaurantLogin> {
  const login = await apply(page, 'FL-900300');
  await expect(new RestaurantHomePage(page).status).toHaveText("Under review — we'll email you within 2 working days");
  return login;
}
