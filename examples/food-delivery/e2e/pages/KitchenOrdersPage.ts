/**
 * The restaurant's orders: tabs Incoming → Preparing → Ready → History, and one order's page with Accept /
 * Reject / Ready for pickup (app/src/pages/restaurant.ts, orders() / restaurantOrder()).
 */
import type { Locator, Page } from '@playwright/test';
import { SiteHeader } from './SiteHeader';

export type KitchenTab = 'Incoming' | 'Preparing' | 'Ready' | 'History';

export class KitchenOrdersPage {
  constructor(private readonly page: Page) {}

  /** Header → "Orders" → the tab. */
  async openTab(tab: KitchenTab): Promise<void> {
    await new SiteHeader(this.page).open('Orders');
    await this.page.getByRole('tab', { name: tab }).click();
  }

  list(tab: KitchenTab): Locator {
    return this.page.getByRole('list', { name: `${tab} orders` });
  }

  row(tab: KitchenTab, orderNumber: string): Locator {
    return this.list(tab).getByRole('listitem', { name: `Order ${orderNumber}` });
  }

  /** Incoming → click the order (the reach path). */
  async openIncoming(orderNumber: string): Promise<void> {
    await this.openTab('Incoming');
    await this.row('Incoming', orderNumber).getByRole('link', { name: `Order ${orderNumber}` }).click();
  }

  // ---- one order's page ----

  get status(): Locator {
    return this.page.getByLabel('Order status');
  }

  get detail(): Locator {
    return this.page.getByRole('main');
  }

  get banner(): Locator {
    return this.page.getByRole('alert');
  }

  async accept(prepMinutes: 10 | 20 | 30 | 45): Promise<void> {
    await this.page.getByLabel('Prep time').selectOption(String(prepMinutes));
    await this.page.getByRole('button', { name: 'Accept' }).click();
  }

  /** Reject, then confirm with a reason ('' tries to reject without one). */
  async reject(reason: string): Promise<void> {
    await this.page.getByRole('button', { name: 'Reject' }).click();
    await this.page.getByLabel('Reason for rejecting').fill(reason);
    await this.page.getByRole('button', { name: 'Confirm reject' }).click();
  }

  get reasonInput(): Locator {
    return this.page.getByLabel('Reason for rejecting');
  }

  async markReady(): Promise<void> {
    await this.page.getByRole('button', { name: 'Ready for pickup' }).click();
  }
}
