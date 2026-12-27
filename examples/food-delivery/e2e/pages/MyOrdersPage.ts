/** The customer's order list and one order's page (app/src/pages/customer.ts, myOrders() / myOrder()). */
import type { Locator, Page } from '@playwright/test';
import { SiteHeader } from './SiteHeader';

export class MyOrdersPage {
  constructor(private readonly page: Page) {}

  /** Header → "My orders". */
  async open(): Promise<void> {
    await new SiteHeader(this.page).open('My orders');
  }

  get list(): Locator {
    return this.page.getByRole('list', { name: 'My orders' });
  }

  row(orderNumber: string): Locator {
    return this.list.getByRole('listitem', { name: `Order ${orderNumber}` });
  }

  /** Click the order in the list (the reach path), landing on its own page. */
  async openOrder(orderNumber: string): Promise<void> {
    await this.row(orderNumber).getByRole('link', { name: `Order ${orderNumber}` }).click();
  }

  /** On an order's page. */
  get status(): Locator {
    return this.page.getByLabel('Order status');
  }

  get detail(): Locator {
    return this.page.getByRole('main');
  }

  /** The button that opens the dialog. The dialog's own button has the same name, so it is left out here. */
  get cancelButton(): Locator {
    return this.detail.locator('button:not([role="dialog"] button)').filter({ hasText: 'Cancel order' });
  }

  get cancelDialog(): Locator {
    return this.page.getByRole('dialog', { name: 'Cancel order' });
  }

  async askToCancel(): Promise<void> {
    await this.cancelButton.click();
  }

  async confirmCancel(): Promise<void> {
    await this.cancelDialog.getByRole('button', { name: 'Cancel order' }).click();
  }
}
