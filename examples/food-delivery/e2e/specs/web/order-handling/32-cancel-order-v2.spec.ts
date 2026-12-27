/**
 * E2E-32 · CANCEL ORDER v2 — while the kitchen is preparing
 *
 * Flow:      web/order-handling, workflow "CANCEL ORDER", version 2 (cx2-start → cx2-end)
 * Requires:  accepted-order, a fresh one: cancelling uses it up, and E2E-31-001 goes on with the one that was passed on
 * Produces:  cancelled-order
 * Roles:     customer (actor) · restaurant (is paid for the food)
 * Tests:     cx2-do → E2E-32-002
 * Money:     paid $36.49 = food $31.00 (the kitchen keeps it) + delivery $3.99 + service fee $1.50 (back: $5.49)
 * Known bugs held red: none.
 */
import { expect, test } from '../../../fixtures';
import { expectAbsentAfterLoad } from '../../../helpers/checks';
import { setupLabel } from '../../../helpers/setup-mode';
import { KitchenOrdersPage } from '../../../pages/KitchenOrdersPage';
import { MyOrdersPage } from '../../../pages/MyOrdersPage';
import { buildAcceptedOrder } from './orders.reach';

test('E2E-32-002 · cancelled while preparing: warned first, refund $5.49 (fees only), the kitchen is paid $31.00', { tag: '@env:all' }, async ({ page, actor, saved }) => {
  const kitchenPage = await actor('restaurant');
  const customer = await saved.customer();
  const order = await test.step(`${setupLabel()} — a fresh order that is being prepared`, async () => buildAcceptedOrder(page, kitchenPage, customer));
  const orders = new MyOrdersPage(page);

  await test.step('SUBJECT — the customer asks to cancel: the dialog warns "you get $5.49 back (fees only)"', async () => {
    await orders.open();
    await orders.openOrder(order.number);
    await orders.askToCancel();
    await expect(orders.cancelDialog).toContainText('Food already being made: you get $5.49 back (fees only).');
    await expect(orders.status).toHaveText('Preparing — ready in about 20 min'); // nothing has happened yet
    await orders.confirmCancel();
  });

  await test.step('SUBJECT — customer: Cancelled, "Refund of $5.49"', async () => {
    await expect(orders.status).toHaveText('Cancelled');
    await expect(orders.detail).toContainText('Refund of $5.49');
    await expect(orders.detail).not.toContainText('Full refund');
  });

  await test.step('AFFECTED — restaurant: moved from Preparing to History, "kitchen paid $31.00"', async () => {
    const kitchen = new KitchenOrdersPage(kitchenPage);
    await kitchen.openTab('History');
    await expect(kitchen.row('History', order.number)).toContainText('Cancelled by customer — kitchen paid $31.00');
    await kitchen.openTab('Preparing');
    await expectAbsentAfterLoad(kitchen.list('Preparing'), kitchen.row('Preparing', order.number));
  });
});
