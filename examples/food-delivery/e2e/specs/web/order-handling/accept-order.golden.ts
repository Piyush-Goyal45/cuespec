/**
 * GOLDEN — ACCEPT ORDER v1.1 (flow: web/order-handling). The kitchen (already signed in) accepts an incoming order.
 * Ends in accepted-order, which MARK READY and CANCEL ORDER v2 start from.
 */
import { expect, type Page } from '@playwright/test';
import { KitchenOrdersPage } from '../../../pages/KitchenOrdersPage';

export async function acceptOrder(kitchenPage: Page, orderNumber: string, prepMinutes: 10 | 20 | 30 | 45 = 20): Promise<void> {
  const kitchen = new KitchenOrdersPage(kitchenPage);
  await kitchen.openIncoming(orderNumber);
  await kitchen.accept(prepMinutes);
  await expect(kitchen.row('Preparing', orderNumber)).toBeVisible();
}
