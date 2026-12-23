/** Home: the restaurant search (app/src/pages/public.ts, home()). */
import type { Locator, Page } from '@playwright/test';

export class HomePage {
  constructor(private readonly page: Page) {}

  get searchbox(): Locator {
    return this.page.getByRole('searchbox', { name: 'Search restaurants' });
  }

  get results(): Locator {
    return this.page.getByRole('list', { name: 'Restaurants' });
  }

  /** One result row, found by the restaurant's name. */
  result(name: string): Locator {
    return this.results.getByRole('listitem').filter({ has: this.page.getByRole('link', { name, exact: true }) });
  }

  async search(text: string): Promise<void> {
    await this.searchbox.fill(text);
  }

  /** Search by name, then open the result: the reach path a customer takes (never a direct URL). */
  async openRestaurant(name: string): Promise<void> {
    await this.search(name);
    await this.results.getByRole('link', { name, exact: true }).click();
    await this.page.getByRole('heading', { level: 1, name }).waitFor();
  }
}
