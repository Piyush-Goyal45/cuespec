// Getting into the site without testing the sign-in screen again, and carrying a browser tab over to the next test.

import { expect, type Page } from '@playwright/test';
import { AccountsApi } from '../api/AccountsApi';
import { ForkfulApi, type SessionId } from '../api/ForkfulApi';
import { SignInPage } from '../pages/SignInPage';
import { SiteHeader } from '../pages/SiteHeader';
import { setupMode } from './setup-mode';
import type { Login } from './types';

/** What a browser tab remembers: who is signed in, and the cart. (Forkful keeps both in sessionStorage.) */
export type TabState = Readonly<Record<string, string>>;

/**
 * API-setup mode: open the browser already signed in, the way Playwright's storageState does for a cookie. The account
 * was signed in through the API (AccountsApi.signIn), so the login RULES still ran; only the clicks are skipped. The
 * sign-in screen itself is tested in E2E-01-009 (a customer) and E2E-03-001 (a restaurant).
 */
export async function openSignedIn(page: Page, session: SessionId, firstName: string): Promise<void> {
  if (session) await openTab(page, { 'forkful-session': session }, firstName);
}

/** Open the site as this person: through the API or the sign-in screen, whichever the setup mode says. */
export async function openAs(page: Page, login: Login): Promise<void> {
  if (setupMode() === 'ui') return new SignInPage(page).signIn(login);
  await openSignedIn(page, await new AccountsApi(new ForkfulApi(page.request)).signIn(login), login.firstName);
}

/** The tab as it is now, to pass on to the test that continues with it. */
export async function tabState(page: Page): Promise<TabState> {
  return page.evaluate(() => ({ ...sessionStorage }));
}

/** Go on in the tab another test left: same person, same cart. */
export async function openTab(page: Page, tab: TabState, firstName: string): Promise<void> {
  await page.addInitScript((state) => {
    // once per tab: a later page of this test must find what the test itself did, not this again
    if (sessionStorage.getItem('e2e-opened')) return;
    sessionStorage.setItem('e2e-opened', '1');
    for (const [k, v] of Object.entries(state)) sessionStorage.setItem(k, v);
  }, tab);
  await page.goto('/');
  await expect(new SiteHeader(page).signedInAs).toHaveText(firstName);
}
