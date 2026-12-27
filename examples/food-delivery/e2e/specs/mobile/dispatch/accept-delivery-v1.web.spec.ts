/**
 * ACCEPT DELIVERY v1.1 — WEB half of a cross-device flow (flow: mobile/dispatch, E2E-DP-001).
 * Phone half: mobile/integration_test/mobile/dispatch/accept-delivery-v1.mobile.dart
 * Recipe:     accept-delivery-v1.orch.mjs (run with tools/orchestration/engine.mjs)
 *
 * Story, in turn order:
 *   web    — restaurant marks a fresh order Ready (rebuilt through the UI); hands the order number over
 *   phone  — courier goes online, sees the offer with the exact payout, accepts it
 *   web    — customer sees "Courier on the way"; the restaurant sees the assigned courier
 *
 * NOT asserted here: "courier-other's offer disappears" (flow node dp-accept). Proving it needs a SECOND phone,
 * which the harness does not drive yet — recorded as e2e/docs/HARNESS_CONSTRAINTS.md H-2 with its retirement
 * trigger (a second device in the engine), so the gap is visible instead of reading as covered.
 */
import { expect, test } from '../../../fixtures';
import { caseResult, getHandoff, openCase, passTo, putHandoff, reportFailure, step, waitForTurn } from '../../../../../../harness/playwright/baton';
import { KitchenOrdersPage } from '../../../pages/KitchenOrdersPage';
import { MyOrdersPage } from '../../../pages/MyOrdersPage';
import { setupLabel } from '../../../helpers/setup-mode';
import { buildPlacedOrder } from '../../web/checkout/checkout.reach';
import { acceptOrder } from '../../web/order-handling/accept-order.golden';
import { markReady } from '../../web/order-handling/mark-ready.golden';

test.afterEach(async ({}, info) => reportFailure(info)); // a web red frees the waiting phone immediately

test('E2E-DP-001 · a ready order is offered to an online courier, who accepts it', async ({ page, actor, saved }) => {
  test.setTimeout(30 * 60_000);
  const kitchenPage = await actor('restaurant (new)');

  await waitForTurn('web');
  await openCase('restaurant: a fresh order marked Ready');
  const order = await test.step(`${setupLabel()} — placed (reacher), then accepted → ready through the UI`, async () => {
    const placed = await buildPlacedOrder(page, kitchenPage, await saved.customer()); // consumable: minted fresh, never stored
    await acceptOrder(kitchenPage, placed.number, 20);
    await markReady(kitchenPage, placed.number);
    return placed;
  });
  await step(kitchenPage, 'order marked ready');
  await caseResult(true);
  await putHandoff('orderNumber', order.number);
  await passTo('mobile');

  // ---- the phone half runs: online → offer → accept ----

  await waitForTurn('web');
  await openCase('web: every other party after the accept');
  const courierName = (await getHandoff<string>('courierFirstName')) ?? '';
  await test.step('AFFECTED — customer: "Courier on the way to the restaurant" with the courier\'s name', async () => {
    const orders = new MyOrdersPage(page);
    await orders.open();
    await expect(orders.row(order.number)).toContainText(`Courier on the way to the restaurant — ${courierName}`);
  });
  await test.step('AFFECTED — restaurant: the Ready order shows the assigned courier', async () => {
    const kitchen = new KitchenOrdersPage(kitchenPage);
    await kitchen.openTab('Ready');
    await expect(kitchen.row('Ready', order.number)).toContainText(`Courier: ${courierName}`);
  });
  await step(page, 'customer sees the courier');
  await caseResult(true);
});
