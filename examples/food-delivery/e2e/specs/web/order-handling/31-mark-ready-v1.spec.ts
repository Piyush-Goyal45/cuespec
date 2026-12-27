/**
 * E2E-31 · MARK READY v1
 *
 * Flow:      web/order-handling, workflow "MARK READY", version 1 (or-start → or-end)
 * Requires:  accepted-order            Produces: ready-order
 * Roles:     restaurant (actor) · customer (told on My orders) · courier (offered it: proven on the phone, Dispatch)
 * Tests:     or-ready → E2E-31-001
 * Goes on:   with the order of E2E-30-001; passes the ready order to E2E-32-003.
 * Known bugs held red: none.
 */
import { expect, test } from '../../../fixtures';
import { expectAbsentAfterLoad } from '../../../helpers/checks';
import { passOn } from '../../../helpers/relay';
import { openAs } from '../../../helpers/session';
import { startFrom } from '../../../helpers/start';
import { KitchenOrdersPage } from '../../../pages/KitchenOrdersPage';
import { MyOrdersPage } from '../../../pages/MyOrdersPage';
import type { BuiltOrder } from '../checkout/checkout.reach';
import { markReady } from './mark-ready.golden';
import { buildAcceptedOrder } from './orders.reach';

const COURIER = { type: 'covered-elsewhere', description: 'courier: gets the delivery offer — proven on the phone (Courier App canvas, Dispatch)' };

test('E2E-31-001 · ready: moves Preparing → Ready, the customer sees "Ready — finding a courier"', { tag: '@env:all', annotation: COURIER }, async ({ page, actor, saved }) => {
  const kitchenPage = await actor('restaurant');
  const customer = await saved.customer();
  const order = await startFrom<BuiltOrder>(
    'accepted-order',
    'an order that is being prepared',
    async () => buildAcceptedOrder(page, kitchenPage, customer),
    async (given) => {
      await openAs(page, given.customer);
      await openAs(kitchenPage, given.restaurant);
    },
  );
  const kitchen = new KitchenOrdersPage(kitchenPage);

  await test.step('SUBJECT — the restaurant opens it from Preparing and marks it "Ready for pickup"', async () => {
    await markReady(kitchenPage, order.number);
  });

  await test.step('SUBJECT — restaurant: present in Ready, gone from Preparing', async () => {
    await expect(kitchen.row('Ready', order.number)).toContainText('Ready — waiting for a courier');
    await kitchen.openTab('Preparing');
    await expectAbsentAfterLoad(kitchen.list('Preparing'), kitchen.row('Preparing', order.number));
  });

  await test.step('AFFECTED — customer: "Ready — finding a courier"', async () => {
    const orders = new MyOrdersPage(page);
    await orders.open();
    await expect(orders.row(order.number)).toContainText('Ready — finding a courier');
  });

  passOn('ready-order', order);
});
