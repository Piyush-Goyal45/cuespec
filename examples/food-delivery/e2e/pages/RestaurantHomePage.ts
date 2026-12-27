/** The restaurant's own page: application status and history (app/src/pages/restaurant.ts, restaurantHome()). */
import type { Locator, Page } from '@playwright/test';
import { SiteHeader } from './SiteHeader';

export class RestaurantHomePage {
  constructor(private readonly page: Page) {}

  async open(): Promise<void> {
    await new SiteHeader(this.page).open('My restaurant');
  }

  get status(): Locator {
    return this.page.getByLabel('Application status');
  }

  get history(): Locator {
    return this.page.getByRole('list', { name: 'Application history' });
  }

  get menuLink(): Locator {
    return this.page.getByRole('link', { name: 'Go to your menu' });
  }

  /** Shown only to a rejected restaurant. */
  get resubmitButton(): Locator {
    return this.page.getByRole('button', { name: 'Resubmit application' });
  }

  async resubmit(licenceNumber: string): Promise<void> {
    await this.page.getByLabel('Food licence number').fill(licenceNumber);
    await this.resubmitButton.click();
  }
}
