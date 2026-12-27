/**
 * E2E-11 · PUBLISH MENU v2
 *
 * Flow:      web/menu, workflow "PUBLISH MENU", version 2 (mp2-start → mp2-end)
 * Requires:  store-restaurant (the saved restaurant: its menu is always empty)            Produces: nothing
 * Roles:     restaurant (actor) · customer (must not find it)
 * Tests:     mp2-empty → E2E-11-002
 * Known bugs held red: none.
 */
import { expect, test } from '../../../fixtures';
import { expectAbsentAfterLoad, expectCleanMessage } from '../../../helpers/checks';
import { openAs } from '../../../helpers/session';
import { HomePage } from '../../../pages/HomePage';
import { MenuPage } from '../../../pages/MenuPage';

test('E2E-11-002 · no dishes: refused in place "Add at least one dish before publishing.", still Not live, customers don\'t find it', { tag: '@env:all' }, async ({ page, actor, saved }) => {
  const restaurant = await saved.restaurant();
  const menu = new MenuPage(page);
  await test.step('SETUP — in as the saved restaurant', async () => openAs(page, restaurant));

  await test.step('SUBJECT — publish an empty menu', async () => {
    await menu.open();
    await expect(menu.drafts).toHaveText('No draft dishes.');
    await menu.publish();
    await expectCleanMessage(menu.banner, 'Add at least one dish before publishing.');
    await expect(menu.status).toHaveText('Not live');
  });

  await test.step('AFFECTED — customer: not in search (read after the search has answered)', async () => {
    const visitor = await actor('customer');
    await visitor.goto('/');
    const home = new HomePage(visitor);
    await home.search(restaurant.restaurantName);
    await expect(home.results).toHaveText('No restaurants match your search.');
    await expectAbsentAfterLoad(home.results, home.result(restaurant.restaurantName));
  });
});
