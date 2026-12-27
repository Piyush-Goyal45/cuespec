/**
 * GOLDEN — CUSTOMER SIGN UP v1 (flow: web/accounts). The only copy of this happy path: the spec calls it and
 * asserts; the reachers call it in full-UI mode. It fills the sheet's baseline row, so the valid
 * values live in one place: data/canvas/web/sections/accounts/sheets/customer-signup.csv.
 */
import { expect, type Page } from '@playwright/test';
import { goldenCase, readSheet, textOf, valuesFor } from '../../../helpers/sheet';
import type { FieldValue, Login } from '../../../helpers/types';
import { InboxPage } from '../../../pages/InboxPage';
import { SiteHeader } from '../../../pages/SiteHeader';
import { SignUpPage } from '../../../pages/SignUpPage';

export const SIGN_UP_SHEET = readSheet('accounts', 'sheets/customer-signup.csv');

/** Home → Sign up → fill → Create account. Leaves the page on whatever the site answered. */
export async function submitSignUp(page: Page, values: Readonly<Record<string, FieldValue>>): Promise<void> {
  const form = new SignUpPage(page);
  await form.open();
  await form.fill(values);
  await form.submit();
}

/** Open the verification email in the demo inbox and click its link; the visitor lands signed in. */
export async function verifyEmail(page: Page, login: Login): Promise<void> {
  const inbox = new InboxPage(page);
  await inbox.openFor(login.email);
  await inbox.clickLinkIn('Verify your Forkful email', 'Verify my email');
  await expect(new SiteHeader(page).signedInAs).toHaveText(login.firstName);
}

/** Who this form signs up. */
export function customerOf(values: Readonly<Record<string, FieldValue>>): Login {
  return { email: textOf(values, 'email'), password: textOf(values, 'password'), firstName: textOf(values, 'name').split(' ')[0] ?? '' };
}

/** The sheet's normal row, for a new person every time. */
export function newCustomer(): { values: Record<string, FieldValue>; login: Login } {
  const values = valuesFor(SIGN_UP_SHEET, goldenCase(SIGN_UP_SHEET), '01');
  return { values, login: customerOf(values) };
}

/** Sign up with the normal values, up to "Check your email". `verifyEmail` is the second half. */
export async function signUpCustomer(page: Page): Promise<Login> {
  const { values, login } = newCustomer();
  await submitSignUp(page, values);
  await expect(new SignUpPage(page).checkEmailHeading).toBeVisible();
  return login;
}
