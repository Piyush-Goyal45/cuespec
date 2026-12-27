/**
 * GOLDENS — RESTAURANT APPLY v1 (flow: web/accounts). One function per END that something downstream inherits:
 *
 *   applyRestaurantAutoApproved()  v1.1 → auto-approved-restaurant
 *   applyRestaurantHeldForReview() v1.2 → restaurant-in-review  (what ADMIN REVIEW starts from)
 *
 * v1.3 (the licence registry is down) ends in a state nobody inherits, so it has no golden: its test calls submitApplication().
 * The licence registry is a stand-in that answers by prefix: FL-1… valid, FL-9… expired (app/src/domain/rules.ts).
 */
import { expect, type Page } from '@playwright/test';
import { goldenCase, readSheet, textOf, valuesFor } from '../../../helpers/sheet';
import type { FieldValue, RestaurantLogin } from '../../../helpers/types';
import { PartnerApplicationPage } from '../../../pages/PartnerApplicationPage';
import { RestaurantHomePage } from '../../../pages/RestaurantHomePage';

export const APPLY_SHEET = readSheet('accounts', 'sheets/restaurant-apply.csv');

/** What the registry's stand-in answers to each licence number. */
export const LICENCES = { valid: 'FL-100200', expired: 'FL-900300', unreachable: 'FL-000400' } as const;
export type Licence = keyof typeof LICENCES;

/** Who this application makes an account for. */
export function applicantOf(values: Readonly<Record<string, FieldValue>>): RestaurantLogin {
  return {
    email: textOf(values, 'email'),
    password: textOf(values, 'password'),
    firstName: textOf(values, 'ownerName').split(' ')[0] ?? '',
    restaurantName: textOf(values, 'businessName'),
  };
}

/** The sheet's normal row for a new restaurant every time, with the licence that gets this answer. */
export function newApplication(licence: Licence): { values: Record<string, FieldValue>; login: RestaurantLogin } {
  const values = valuesFor(APPLY_SHEET, goldenCase(APPLY_SHEET), '03');
  values.licenceNumber = { type: 'text', text: LICENCES[licence] };
  return { values, login: applicantOf(values) };
}

/** Partner with us → the five steps → Submit application. Leaves the page on whatever the site answered. */
export async function submitApplication(page: Page, values: Readonly<Record<string, FieldValue>>): Promise<void> {
  const application = new PartnerApplicationPage(page);
  await application.open();
  await application.fillAndSubmit(values);
}

async function apply(page: Page, licence: Licence): Promise<RestaurantLogin> {
  const { values, login } = newApplication(licence);
  await submitApplication(page, values);
  return login;
}

/** v1.1 — the licence checks out: approved straight away. The page is left signed in as the restaurant. */
export async function applyRestaurantAutoApproved(page: Page): Promise<RestaurantLogin> {
  const login = await apply(page, 'valid');
  await expect(new RestaurantHomePage(page).status).toHaveText("You're live! Add your menu.");
  return login;
}

/** v1.2 — the registry flags the licence (expired): held for an admin. */
export async function applyRestaurantHeldForReview(page: Page): Promise<RestaurantLogin> {
  const login = await apply(page, 'expired');
  await expect(new RestaurantHomePage(page).status).toHaveText("Under review — we'll email you within 2 working days");
  return login;
}
