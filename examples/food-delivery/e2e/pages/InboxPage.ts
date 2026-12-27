/**
 * The demo inbox: the site's mail catcher (app/src/pages/public.ts, inbox()). It sits outside the product under
 * test, so opening it by URL is fine; the emails in it are what the product sent.
 */
import type { Locator, Page } from '@playwright/test';

export class InboxPage {
  private recipient = '';

  constructor(private readonly page: Page) {}

  /** Show the emails sent to one address. */
  async openFor(email: string): Promise<void> {
    this.recipient = email;
    await this.page.goto('/inbox');
    await this.page.getByLabel('Show emails to').fill(email);
    await this.page.getByRole('button', { name: 'Show' }).click();
  }

  get list(): Locator {
    return this.page.getByRole('list', { name: 'Emails' });
  }

  /**
   * Every email with this subject sent to the address passed to `openFor` (one list item each). The inbox is shared
   * by every test, so the recipient is part of the match: other tests' emails can be on screen while it loads.
   */
  email(subject: string): Locator {
    return this.list.getByRole('listitem', { name: `Email: ${subject}` }).filter({ hasText: `To ${this.recipient}` });
  }

  /** Every email to the address passed to `openFor`, whatever its subject. */
  get toRecipient(): Locator {
    return this.list.getByRole('listitem').filter({ hasText: `To ${this.recipient}` });
  }

  async clickLinkIn(subject: string, linkText: string): Promise<void> {
    await this.email(subject).getByRole('link', { name: linkText }).click();
  }
}
