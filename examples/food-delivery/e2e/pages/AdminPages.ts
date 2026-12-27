/**
 * The platform admin's screens: Partners (review queue / all partners / one partner) and Customers
 * (app/src/pages/admin.ts). One class per screen.
 */
import type { Locator, Page } from '@playwright/test';
import { SiteHeader } from './SiteHeader';

export type PartnerTab = 'Review queue' | 'All partners';

export class AdminPartnersPage {
  constructor(private readonly page: Page) {}

  /** Header → "Partners" → the tab → search by name. */
  async openTab(tab: PartnerTab, search = ''): Promise<void> {
    await new SiteHeader(this.page).open('Partners');
    await this.page.getByRole('tab', { name: tab }).click();
    if (search) await this.page.getByRole('searchbox', { name: 'Search partners' }).fill(search);
  }

  list(tab: PartnerTab): Locator {
    return this.page.getByRole('list', { name: tab });
  }

  row(tab: PartnerTab, name: string): Locator {
    return this.list(tab).getByRole('listitem', { name, exact: true });
  }

  /** Review queue → search the name → click it (the reach path). */
  async openFromQueue(name: string): Promise<void> {
    await this.openTab('Review queue', name);
    await this.row('Review queue', name).getByRole('link', { name, exact: true }).click();
  }
}

export class AdminPartnerPage {
  constructor(private readonly page: Page) {}

  get status(): Locator {
    return this.page.getByLabel('Partner status');
  }

  /** The food licence number the restaurant gave. */
  get licence(): Locator {
    return this.page.getByRole('definition').nth(0);
  }

  /** What the licence registry said, e.g. "Licence expired". */
  get registrySays(): Locator {
    return this.page.getByRole('definition').nth(1);
  }

  get history(): Locator {
    return this.page.getByRole('list', { name: 'History' });
  }

  get banner(): Locator {
    return this.page.getByRole('alert');
  }

  async approve(): Promise<void> {
    await this.page.getByRole('button', { name: 'Approve' }).click();
  }

  /** Reject, then confirm with a reason ('' tries to reject without one). */
  async reject(reason: string): Promise<void> {
    await this.page.getByRole('button', { name: 'Reject' }).click();
    await this.page.getByLabel('Reason').fill(reason);
    await this.page.getByRole('button', { name: 'Confirm reject' }).click();
  }

  get reasonInput(): Locator {
    return this.page.getByLabel('Reason');
  }
}

export class AdminCustomersPage {
  constructor(private readonly page: Page) {}

  async open(): Promise<void> {
    await new SiteHeader(this.page).open('Customers');
  }

  /** The table row for one customer, found by email. */
  row(email: string): Locator {
    return this.page.getByRole('row').filter({ hasText: email });
  }
}
