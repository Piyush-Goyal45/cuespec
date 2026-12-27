/**
 * E2E-11 · PUBLISH MENU v1
 *
 * Flow:      web/menu, workflow "PUBLISH MENU", version 1 (mp-start → mp-end)
 * Requires:  draft-dish            Produces: active-menu
 * Roles:     restaurant (actor) · customer (finds it) · restaurant-other (its menu doesn't change)
 * Tests:     mp-do → E2E-11-001
 * Goes on:   with the restaurant and dish of E2E-10-001; passes the live menu to E2E-20-001.
 * Known bugs held red: none.
 */
import { expect, test } from '../../../fixtures';
import { passOn } from '../../../helpers/relay';
import { openAs } from '../../../helpers/session';
import { setupLabel } from '../../../helpers/setup-mode';
import { startFrom } from '../../../helpers/start';
import type { RestaurantLogin } from '../../../helpers/types';
import { HomePage } from '../../../pages/HomePage';
import { MenuPage } from '../../../pages/MenuPage';
import { RestaurantPage } from '../../../pages/RestaurantPage';
import { buildApprovedRestaurant } from '../accounts/accounts.reach';
import { PAD_THAI, SPRING_ROLLS, addDish, publishMenu } from './menu.golden';
import { buildDraftMenu } from './menu.reach';

test('E2E-11-001 · published: both dishes move from Draft to Live, a customer finds the restaurant with exact prices, another restaurant\'s menu is unchanged', { tag: '@env:all' }, async ({ page, actor }) => {
  const menu = new MenuPage(page);
  const restaurant = await startFrom<RestaurantLogin>(
    'draft-dish',
    'a restaurant with Pad Thai as a draft',
    async () => buildDraftMenu(page),
    async (given) => openAs(page, given),
  );
  await test.step('SETUP — a second draft: Spring rolls (ADD DISH golden)', async () => addDish(page, SPRING_ROLLS));
  const otherPage = await actor('restaurant-other');
  await test.step(`${setupLabel()} — another restaurant, with an empty menu`, async () => buildApprovedRestaurant(otherPage));

  await test.step('SUBJECT — publish: the menu is Live, both dishes moved, no draft is left', async () => {
    await publishMenu(page);
    for (const dish of [PAD_THAI, SPRING_ROLLS]) await expect(menu.dishIn(menu.live, dish.name)).toContainText(`$${dish.price} · ${dish.category}`);
    await expect(menu.drafts).toHaveText('No draft dishes.');
  });

  await test.step('AFFECTED — customer: search finds it, Open, with the exact prices', async () => {
    const visitor = await actor('customer');
    await visitor.goto('/');
    const home = new HomePage(visitor);
    await home.search(restaurant.restaurantName);
    await expect(home.result(restaurant.restaurantName)).toContainText('Open');
    await home.openRestaurant(restaurant.restaurantName);
    for (const dish of [PAD_THAI, SPRING_ROLLS]) await expect(new RestaurantPage(visitor).dish(dish.name)).toContainText(`$${dish.price}`);
  });

  await test.step('AFFECTED — restaurant-other: still Not live, still no dishes', async () => {
    const other = new MenuPage(otherPage);
    await other.open();
    await expect(other.status).toHaveText('Not live');
    await expect(other.live).toHaveText('No live dishes yet.');
    await expect(other.drafts).toHaveText('No draft dishes.');
  });

  passOn('active-menu', restaurant);
});
