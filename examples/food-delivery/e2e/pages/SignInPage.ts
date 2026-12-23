/** Sign in (app/src/pages/public.ts, signIn()). Reached through the header link, like a user would. */
import { expect, type Locator, type Page } from '@playwright/test';
import type { Login } from '../helpers/types';
import { SiteHeader } from './SiteHeader';

export class SignInPage {
  constructor(private readonly page: Page) {}

  get banner(): Locator {
    return this.page.getByRole('alert');
  }

  /** Home → header "Sign in" → email + password → the header shows the first name. */
  async signIn(login: Login): Promise<void> {
    const header = new SiteHeader(this.page);
    await this.page.goto('/');
    await header.open('Sign in');
    await this.page.getByLabel('Email').fill(login.email);
    await this.page.getByLabel('Password').fill(login.password);
    await this.page.getByRole('button', { name: 'Sign in' }).click();
    await expect(header.signedInAs).toHaveText(login.firstName);
  }
}
