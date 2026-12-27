/**
 * E2E-30 · ACCEPT ORDER v1
 *
 * Flow:      web/order-handling, workflow "ACCEPT ORDER", version 1 (oa-start → ends 1.1 accepted · 1.2 rejected ·
 *            1.3 no reason)
 * Requires:  placed-order. E2E-30-001 goes on with the order of E2E-21-006; the other two make a fresh one with the reacher
 *            buildPlacedOrder (orders are consumable). E2E_SETUP=api builds it through the app's own API, E2E_SETUP=ui
 *            through the screens.
 * Produces:  accepted-order (1.1) · rejected-order (1.2) · nothing (1.3)
 * Roles:     restaurant (actor) · customer (told) · courier (never offered a rejected order: NOT covered, it needs a phone)
 * Tests:     oa-accept → E2E-30-001 · oa-reject → E2E-30-002 · oa-noreason → E2E-30-003
 * Goes on:   E2E-30-001 passes the accepted order to E2E-31-001
 * Reach:     oa-open (Orders → Incoming → click the order) is driven inside every test.
 * Known bugs held red: none.
 *
 * Two people, two browsers: `page` is the customer; `kitchenPage` is the restaurant, in its own context.
 */
import { expect, test } from '../../../fixtures';
import { expectAbsentAfterLoad } from '../../../helpers/checks';
import { passOn } from '../../../helpers/relay';
import { openAs } from '../../../helpers/session';
import { setupLabel } from '../../../helpers/setup-mode';
import { startFrom } from '../../../helpers/start';
import { KitchenOrdersPage } from '../../../pages/KitchenOrdersPage';
import { MyOrdersPage } from '../../../pages/MyOrdersPage';
import { NotificationsPage } from '../../../pages/NotificationsPage';
import { buildPlacedOrder, type BuiltOrder } from '../checkout/checkout.reach';

test('E2E-30-001 · accepted with 20 min: moves Incoming → Preparing, the customer sees "ready in about 20 min" and a notice', { tag: '@env:all' }, async ({ page, actor, saved }) => {
  const kitchenPage = await actor('restaurant');
  const customer = await saved.customer();
  const order = await startFrom<BuiltOrder>(
    'placed-order',
    'a placed order',
    async () => buildPlacedOrder(page, kitchenPage, customer),
    async (given) => {
      await openAs(page, given.customer);
      await openAs(kitchenPage, given.restaurant);
    },
  );
  const kitchen = new KitchenOrdersPage(kitchenPage);

  await test.step('SUBJECT — the restaurant opens the order from Incoming and accepts it with 20 minutes', async () => {
    await kitchen.openIncoming(order.number);
    await expect(kitchen.detail).toContainText('2 × Pad Thai');
    await expect(kitchen.detail).toContainText('1 × Spring rolls');
    await expect(kitchen.detail).toContainText(`Note: ${order.note}`);
    await kitchen.accept(20);
  });

  await test.step('SUBJECT — restaurant: present in Preparing, gone from Incoming', async () => {
    await expect(kitchen.row('Preparing', order.number)).toContainText('Preparing (20 min)');
    await kitchen.openTab('Incoming');
    await expectAbsentAfterLoad(kitchen.list('Incoming'), kitchen.row('Incoming', order.number));
  });

  await test.step('AFFECTED — customer: "Preparing — ready in about 20 min" and the notice', async () => {
    const orders = new MyOrdersPage(page);
    await orders.open();
    await expect(orders.row(order.number)).toContainText('Preparing — ready in about 20 min');
    const notices = new NotificationsPage(page);
    await notices.open();
    await expect(notices.notice(`The restaurant accepted your order ${order.number}`)).toHaveCount(1);
  });

  passOn('accepted-order', order);
});

test('E2E-30-002 · rejected "Out of rice noodles": in History as Rejected, the customer sees the reason and the $36.49 refund', {
  tag: '@env:all',
  annotation: { type: 'not-covered', description: 'courier: "is never offered the order" — no test proves it. It needs a phone that is online meanwhile' },
}, async ({ page, actor, saved }) => {
  const reason = 'Out of rice noodles';
  const kitchenPage = await actor('restaurant');
  const customer = await saved.customer();
  const order = await test.step(`${setupLabel()} — a fresh placed order`, async () => buildPlacedOrder(page, kitchenPage, customer));
  const kitchen = new KitchenOrdersPage(kitchenPage);

  await test.step('SUBJECT — the restaurant rejects it with a reason', async () => {
    await kitchen.openIncoming(order.number);
    await kitchen.reject(reason);
  });

  await test.step('SUBJECT — restaurant: moved from Incoming to History, as Rejected', async () => {
    await expect(kitchen.row('History', order.number)).toContainText('Rejected');
    await kitchen.openTab('Incoming');
    await expect(kitchen.list('Incoming')).toHaveText('No orders here yet.'); // a fresh restaurant: this was its only order
  });

  await test.step('AFFECTED — customer: Rejected, the reason word for word, the exact amount paid refunded', async () => {
    const orders = new MyOrdersPage(page);
    await orders.open();
    await expect(orders.row(order.number)).toContainText('Rejected');
    await orders.openOrder(order.number);
    await expect(orders.status).toHaveText('Rejected');
    await expect(orders.detail).toContainText(`Reason: ${reason}. Refund of $36.49 on its way.`);
  });
});

test('E2E-30-003 · reject without a reason: refused in place "Tell the customer why.", the order stays in Incoming', { tag: '@env:all' }, async ({ page, actor, saved }) => {
  const kitchenPage = await actor('restaurant');
  const customer = await saved.customer();
  const order = await test.step(`${setupLabel()} — a fresh placed order`, async () => buildPlacedOrder(page, kitchenPage, customer));
  const kitchen = new KitchenOrdersPage(kitchenPage);

  await test.step('SUBJECT — the restaurant confirms a reject with the reason left empty', async () => {
    await kitchen.openIncoming(order.number);
    await kitchen.reject('');
    await expect(kitchen.reasonInput).toHaveAccessibleDescription('Tell the customer why.');
    await expect(kitchen.status).toHaveText('New');
  });

  await test.step('SUBJECT — the order is still under Incoming; the customer still sees "Waiting for the restaurant"', async () => {
    await kitchen.openTab('Incoming');
    await expect(kitchen.row('Incoming', order.number)).toContainText('New');
    const orders = new MyOrdersPage(page);
    await orders.open();
    await expect(orders.row(order.number)).toContainText('Waiting for the restaurant');
  });
});
