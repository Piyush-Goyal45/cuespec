/** Customer sign-up (app/src/pages/public.ts, signUp()). */
import type { Locator, Page } from '@playwright/test';
import type { FieldValue } from '../helpers/types';
import { SiteHeader } from './SiteHeader';

/** Sheet field name → the label on the form. */
const LABELS: Readonly<Record<string, string>> = {
  name: 'Full name',
  email: 'Email',
  phone: 'Phone number',
  password: 'Password',
  terms: 'I accept the Terms of use (version 3)',
};

export class SignUpPage {
  constructor(private readonly page: Page) {}

  /** Home → header "Sign up". */
  async open(): Promise<void> {
    await this.page.goto('/');
    await new SiteHeader(this.page).open('Sign up');
  }

  input(field: string): Locator {
    const label = LABELS[field];
    if (!label) throw new Error(`Sign-up form has no field "${field}"`);
    return this.page.getByLabel(label, { exact: true });
  }

  async fill(values: Readonly<Record<string, FieldValue>>): Promise<void> {
    for (const [field, v] of Object.entries(values)) {
      if (v.type === 'checkbox') await this.input(field).setChecked(v.checked);
      else if (v.type === 'text') await this.input(field).fill(v.text);
      else throw new Error(`Sign-up field "${field}" takes text or a tick, not a file`);
    }
  }

  async submit(): Promise<void> {
    await this.page.getByRole('button', { name: 'Create account' }).click();
  }

  /** The refusal banner at the top of the form (role="alert"). */
  get banner(): Locator {
    return this.page.getByRole('alert');
  }

  get checkEmailHeading(): Locator {
    return this.page.getByRole('heading', { name: 'Check your email' });
  }
}
