/**
 * E2E-20 · FILL CART v1
 *
 * Flow:      web/checkout, workflow "FILL CART", version 1 (ct-start → ends 1.1 filled · 1.2 below the minimum)
 * Requires:  active-menu · store-customer (the saved customer)            Produces: filled-cart (1.1) · nothing (1.2)
 * Roles:     customer (actor). Nobody else sees a cart: it lives in the customer's own browser until they pay.
 * Tests:     ct-add → E2E-20-001 · ct-min → E2E-20-002
 * Reach:     ct-browse (search by name → open the result) is driven inside every test.
 * Goes on:   E2E-20-001 with the live menu of E2E-11-001; it passes the filled cart to E2E-21-001.
 * Known bugs held red: none.
 */
import { expect, test } from '../../../fixtures';
import { passOn } from '../../../helpers/relay';
import { openAs, tabState } from '../../../helpers/session';
import { setupLabel } from '../../../helpers/setup-mode';
import { startFrom } from '../../../helpers/start';
import type { RestaurantLogin } from '../../../helpers/types';
import { HomePage } from '../../../pages/HomePage';
import { RestaurantPage } from '../../../pages/RestaurantPage';
import { SiteHeader } from '../../../pages/SiteHeader';
import { SPRING_ROLLS } from '../menu/menu.golden';
import { buildLiveMenu } from '../menu/menu.reach';
import { KITCHEN_NOTE, fillCart, type FilledCart } from './checkout.golden';

test('E2E-20-001 · 2 × Pad Thai + 1 × Spring rolls: 3 items, Subtotal $31.00, Checkout enabled', { tag: '@env:all' }, async ({ page, actor, saved }) => {
  const customer = await saved.customer();
  const restaurant = await startFrom<RestaurantLogin>('active-menu', 'a restaurant with a live menu', async () => buildLiveMenu(await actor('restaurant (new)')));
  await test.step('SETUP — in as the saved customer', async () => openAs(page, customer));

  await test.step('SUBJECT — search it and open it: Open, with an empty cart', async () => {
    const shop = new RestaurantPage(page);
    await new HomePage(page).openRestaurant(restaurant.restaurantName);
    await expect(shop.status).toBeVisible();
    await expect(shop.cart).toContainText('Your cart is empty.');
    await expect(shop.checkoutButton).toBeDisabled();
  });

  await test.step('SUBJECT — search it, open it, add the dishes and a note', async () => {
    await fillCart(page, restaurant.restaurantName, KITCHEN_NOTE);
  });

  await test.step('SUBJECT — 3 items, Subtotal $31.00 exactly ($12.50 × 2 + $6.00), Checkout enabled', async () => {
    const shop = new RestaurantPage(page);
    await expect(shop.cart).toContainText('2 × Pad Thai');
    await expect(shop.cart).toContainText('1 × Spring rolls');
    await expect(shop.subtotal).toHaveText('Subtotal $31.00');
    await expect(new SiteHeader(page).cartCount).toHaveText('3');
    await expect(shop.checkoutButton).toBeEnabled();
  });

  passOn('filled-cart', { restaurant, customer, tab: await tabState(page) } satisfies FilledCart);
});

test('E2E-20-002 · below the $15.00 minimum: "Add $9.00 more to order", Checkout disabled', { tag: '@env:all' }, async ({ page, actor, saved }) => {
  const customer = await saved.customer();
  const restaurant = await test.step(`${setupLabel()} — a fresh live menu`, async () => buildLiveMenu(await actor('restaurant (new)')));
  await test.step('SETUP — in as the saved customer', async () => openAs(page, customer));
  const shop = new RestaurantPage(page);

  await test.step('SUBJECT — only 1 × Spring rolls ($6.00)', async () => {
    await new HomePage(page).openRestaurant(restaurant.restaurantName);
    await shop.add(SPRING_ROLLS.name, 1);
    await expect(shop.subtotal).toHaveText('Subtotal $6.00');
  });

  await test.step('SUBJECT — the exact difference to $15.00, and no way to check out', async () => {
    await expect(shop.cart.getByText('Add $9.00 more to order', { exact: true })).toBeVisible();
    await expect(shop.checkoutButton).toBeDisabled();
  });
});
