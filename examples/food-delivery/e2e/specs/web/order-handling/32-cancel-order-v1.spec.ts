/**
 * E2E-32 · CANCEL ORDER v1 — before the restaurant has accepted
 *
 * Flow:      web/order-handling, workflow "CANCEL ORDER", version 1 (cx1-start → cx1-end)
 * Requires:  placed-order, a fresh one: cancelling uses it up, and E2E-30-001 goes on with the one that was passed on
 * Produces:  cancelled-order
 * Roles:     customer (actor) · restaurant (the order leaves its Incoming list)
 * Tests:     cx1-do → E2E-32-001
 * Known bugs held red: none.
 */
import { expect, test } from '../../../fixtures';
import { setupLabel } from '../../../helpers/setup-mode';
import { KitchenOrdersPage } from '../../../pages/KitchenOrdersPage';
import { MyOrdersPage } from '../../../pages/MyOrdersPage';
import { buildPlacedOrder, orderAgain } from '../checkout/checkout.reach';

test('E2E-32-001 · cancelled while waiting: "Full refund of $36.49", gone from Incoming, in History as "Cancelled by customer"', { tag: '@env:all' }, async ({ page, actor, saved }) => {
  const kitchenPage = await actor('restaurant');
  const customer = await saved.customer();
  const { order, other } = await test.step(`${setupLabel()} — two fresh placed orders at the same restaurant`, async () => {
    const first = await buildPlacedOrder(page, kitchenPage, customer);
    return { order: first, other: await orderAgain(page, first) };
  });
  const orders = new MyOrdersPage(page);

  await test.step('SUBJECT — the customer opens the order and cancels it; the dialog names the full refund', async () => {
    await orders.open();
    await orders.openOrder(order.number);
    await orders.askToCancel();
    await expect(orders.cancelDialog).toContainText('You get a full refund of $36.49.');
    await orders.confirmCancel();
  });

  await test.step('SUBJECT — customer: Cancelled, "Full refund of $36.49"', async () => {
    await expect(orders.status).toHaveText('Cancelled');
    await expect(orders.detail).toContainText('Full refund of $36.49');
  });

  await test.step('AFFECTED — restaurant: gone from Incoming (the other order is still there), in History', async () => {
    const kitchen = new KitchenOrdersPage(kitchenPage);
    await kitchen.openTab('Incoming');
    await expect(kitchen.row('Incoming', other)).toContainText('New'); // the list has loaded, and only this one is left
    await expect(kitchen.row('Incoming', order.number)).toHaveCount(0);
    await kitchen.openTab('History');
    await expect(kitchen.row('History', order.number)).toContainText('Cancelled by customer');
    await expect(kitchen.row('History', order.number)).not.toContainText('kitchen paid');
  });
});
