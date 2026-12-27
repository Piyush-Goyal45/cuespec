/**
 * E2E-32 · CANCEL ORDER v3 — too late: the order is ready
 *
 * Flow:      web/order-handling, workflow "CANCEL ORDER", version 3 (cx3-start → cx3-end)
 * Requires:  ready-order            Produces: nothing
 * Roles:     customer (actor) · restaurant (nothing changes)
 * Tests:     cx3-do → E2E-32-003
 * Goes on:   with the order of E2E-31-001. It isn't used up: nothing can be cancelled any more.
 * Known bugs held red: none.
 */
import { expect, test } from '../../../fixtures';
import { openAs } from '../../../helpers/session';
import { startFrom } from '../../../helpers/start';
import { KitchenOrdersPage } from '../../../pages/KitchenOrdersPage';
import { MyOrdersPage } from '../../../pages/MyOrdersPage';
import type { BuiltOrder } from '../checkout/checkout.reach';
import { buildReadyOrder } from './orders.reach';

test('E2E-32-003 · ready for pickup: no Cancel button, "can no longer be cancelled", the order stays in Ready', { tag: '@env:all' }, async ({ page, actor, saved }) => {
  const kitchenPage = await actor('restaurant');
  const customer = await saved.customer();
  const order = await startFrom<BuiltOrder>(
    'ready-order',
    'an order that is ready for pickup',
    async () => buildReadyOrder(page, kitchenPage, customer),
    async (given) => {
      await openAs(page, given.customer);
      await openAs(kitchenPage, given.restaurant);
    },
  );

  await test.step('SUBJECT — the customer opens the order: help text instead of a Cancel button', async () => {
    const orders = new MyOrdersPage(page);
    await orders.open();
    await orders.openOrder(order.number);
    await expect(orders.detail).toContainText('Your order is ready and can no longer be cancelled. Contact support.');
    await expect(orders.cancelButton).toHaveCount(0);
    await expect(orders.status).toHaveText('Ready — finding a courier');
  });

  await test.step('AFFECTED — restaurant: still in Ready', async () => {
    const kitchen = new KitchenOrdersPage(kitchenPage);
    await kitchen.openTab('Ready');
    await expect(kitchen.row('Ready', order.number)).toContainText('Ready — waiting for a courier');
  });
});
