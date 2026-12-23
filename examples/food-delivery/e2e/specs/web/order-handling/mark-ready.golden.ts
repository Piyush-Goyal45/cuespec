/**
 * GOLDEN — MARK READY v1 (flow: web/order-handling). The kitchen marks a preparing order "Ready for pickup".
 * Ends in ready-order, which the courier side (Courier App canvas, Dispatch) starts from.
 */
import { expect, type Page } from '@playwright/test';
import { KitchenOrdersPage } from '../../../pages/KitchenOrdersPage';

export async function markReady(kitchenPage: Page, orderNumber: string): Promise<void> {
  const kitchen = new KitchenOrdersPage(kitchenPage);
  await kitchen.openTab('Preparing');
  await kitchen.row('Preparing', orderNumber).getByRole('link', { name: `Order ${orderNumber}` }).click();
  await kitchen.markReady();
  await expect(kitchen.row('Ready', orderNumber)).toBeVisible();
}
