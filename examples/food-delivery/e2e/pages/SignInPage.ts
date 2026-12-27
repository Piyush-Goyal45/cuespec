/** Sign in (app/src/pages/public.ts, signIn()). Reached through the header link, like a user would. */
import { expect, type Locator, type Page } from '@playwright/test';
import type { Login } from '../helpers/types';
import { SiteHeader } from './SiteHeader';

export class SignInPage {
  constructor(private readonly page: Page) {}

  get banner(): Locator {
    return this.page.getByRole('alert');
  }

  /** Home → header "Sign in" → email + password → Sign in. Leaves the page on whatever the site answered. */
  async submit(login: Pick<Login, 'email' | 'password'>): Promise<void> {
    await this.page.goto('/');
    await new SiteHeader(this.page).open('Sign in');
    await this.page.getByLabel('Email').fill(login.email);
    await this.page.getByLabel('Password').fill(login.password);
    await this.page.getByRole('button', { name: 'Sign in' }).click();
  }

  /** The same, and it works: the header shows the first name. */
  async signIn(login: Login): Promise<void> {
    await this.submit(login);
    await expect(new SiteHeader(this.page).signedInAs).toHaveText(login.firstName);
  }
}
