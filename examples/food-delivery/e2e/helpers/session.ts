// API-setup mode: open the browser already signed in, the way Playwright's storageState does for a cookie.
// The account was signed in through the API (AccountsApi.signIn), so the login RULES still ran; only the
// clicks on the sign-in screen are skipped. The sign-in screen keeps its own UI test.

import { expect, type Page } from '@playwright/test';
import type { SessionId } from '../api/ForkfulApi';
import { SiteHeader } from '../pages/SiteHeader';

/** Forkful keeps its session in the tab's sessionStorage; a real app would use a cookie or a token. */
export async function openSignedIn(page: Page, session: SessionId, firstName: string): Promise<void> {
  await page.addInitScript((id) => {
    if (id && !sessionStorage.getItem('forkful-session')) sessionStorage.setItem('forkful-session', id);
  }, session);
  await page.goto('/');
  await expect(new SiteHeader(page).signedInAs).toHaveText(firstName);
}
