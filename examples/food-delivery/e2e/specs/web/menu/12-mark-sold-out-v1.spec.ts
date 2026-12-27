/**
 * E2E-12 · MARK SOLD OUT v1
 *
 * Flow:      web/menu, workflow "MARK SOLD OUT", version 1 (ms-start → ms-end)
 * Requires:  active-menu, a fresh one: a sold-out dish would spoil the menu for E2E-20-001 · store-customer
 * Produces:  nothing
 * Roles:     restaurant (actor) · customer (with the dish already in the cart)
 * Tests:     ms-do → E2E-12-001
 * Known bugs held red: none.
 */
import { expect, test } from '../../../fixtures';
import { openAs } from '../../../helpers/session';
import { setupLabel } from '../../../helpers/setup-mode';
import { HomePage } from '../../../pages/HomePage';
import { MenuPage } from '../../../pages/MenuPage';
import { RestaurantPage } from '../../../pages/RestaurantPage';
import { PAD_THAI, SPRING_ROLLS } from './menu.golden';
import { buildLiveMenu } from './menu.reach';

test('E2E-12-001 · sold out: tagged on both sides, can\'t be added, and a cart that holds it can\'t check out until it is removed', { tag: '@env:all' }, async ({ page, actor, saved }) => {
  const customer = await saved.customer();
  const restaurant = await test.step(`${setupLabel()} — a fresh live menu`, async () => buildLiveMenu(page));
  const customerPage = await actor('customer');
  const shop = new RestaurantPage(customerPage);
  const openShop = async (): Promise<void> => {
    await customerPage.goto('/');
    await new HomePage(customerPage).openRestaurant(restaurant.restaurantName);
  };
  await test.step('SETUP — the customer has 1 × Pad Thai and 3 × Spring rolls in the cart, ready to check out', async () => {
    await openAs(customerPage, customer);
    await openShop();
    await shop.add(PAD_THAI.name, 1);
    await shop.add(SPRING_ROLLS.name, 3); // $18.00 on their own, so the $15.00 minimum is still met without the Pad Thai
    await expect(shop.checkoutButton).toBeEnabled();
  });

  await test.step('SUBJECT — the restaurant switches Pad Thai to "Sold out": tagged, and only that dish', async () => {
    const menu = new MenuPage(page);
    await menu.open();
    await menu.switchSoldOut(PAD_THAI.name);
    await expect(menu.soldOutTag(PAD_THAI.name)).toBeVisible();
    await expect(menu.soldOutTag(SPRING_ROLLS.name)).toHaveCount(0);
  });

  await test.step('AFFECTED — customer: Pad Thai shows "Sold out" and can\'t be added; Spring rolls still can', async () => {
    await openShop();
    await expect(shop.dish(PAD_THAI.name)).toContainText('Sold out');
    await expect(shop.dish(PAD_THAI.name).getByRole('button', { name: 'Add' })).toBeDisabled();
    await expect(shop.dish(SPRING_ROLLS.name).getByRole('button', { name: 'Add' })).toBeEnabled();
  });

  await test.step('AFFECTED — customer: the cart says "One item is no longer available", no checkout until it is removed', async () => {
    const warning = shop.cart.getByText('One item is no longer available', { exact: true });
    await expect(warning).toBeVisible();
    await expect(shop.checkoutButton).toBeDisabled();
    await shop.removeOne(PAD_THAI.name);
    await expect(shop.cart).not.toContainText(PAD_THAI.name);
    await expect(warning).toHaveCount(0);
    await expect(shop.checkoutButton).toBeEnabled();
  });
});
