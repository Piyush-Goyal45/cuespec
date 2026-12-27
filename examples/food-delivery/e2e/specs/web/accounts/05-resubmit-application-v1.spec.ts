/**
 * E2E-05 · RESUBMIT APPLICATION v1
 *
 * Flow:      web/accounts, workflow "RESUBMIT APPLICATION", version 1 (ar2-start → ar2-end)
 * Requires:  rejected-restaurant            Produces: restaurant-in-review (a second time, marked "Resubmitted")
 * Roles:     restaurant (actor) · admin
 * Tests:     ar2-resubmit → E2E-05-001
 * Goes on:   with the restaurant of E2E-04-002.
 * Known bugs held red: none.
 */
import { expect, test } from '../../../fixtures';
import { openAs } from '../../../helpers/session';
import { startFrom } from '../../../helpers/start';
import type { RestaurantLogin } from '../../../helpers/types';
import { AdminPartnerPage, AdminPartnersPage } from '../../../pages/AdminPages';
import { RestaurantHomePage } from '../../../pages/RestaurantHomePage';
import { getPlatformAdmin } from '../../_store/platform-admin.provided';
import { REJECT_REASON, buildRejectedRestaurant } from './accounts.reach';
import { LICENCES } from './restaurant-apply.golden';

test('E2E-05-001 · resubmitted: "Resubmitted — under review", back in the queue with the old reason and what changed', { tag: '@env:all' }, async ({ page, actor }) => {
  const restaurant = await startFrom<RestaurantLogin>(
    'rejected-restaurant',
    'a restaurant the admin has rejected',
    async () => buildRejectedRestaurant(page),
    async (given) => openAs(page, given),
  );
  const home = new RestaurantHomePage(page);
  const changed = `Resubmitted — licence number changed from ${LICENCES.expired} to ${LICENCES.valid}`;

  await test.step('SUBJECT — the owner fixes the licence number and resubmits', async () => {
    await home.open();
    await home.resubmit(LICENCES.valid);
  });

  await test.step('SUBJECT — restaurant: under review again, the rejection stays in the history, the menu stays locked', async () => {
    await expect(home.status).toHaveText('Resubmitted — under review');
    await expect(home.history).toContainText(`Rejected: ${REJECT_REASON}`);
    await expect(home.history).toContainText(changed);
    await expect(home.menuLink).toHaveCount(0);
  });

  await test.step('AFFECTED — admin: back in the queue as "Resubmitted", with the previous reason and what changed', async () => {
    const admin = await actor('admin', getPlatformAdmin());
    const partners = new AdminPartnersPage(admin);
    await partners.openTab('Review queue', restaurant.restaurantName);
    await expect(partners.row('Review queue', restaurant.restaurantName)).toContainText('Resubmitted');
    await partners.openFromQueue(restaurant.restaurantName);
    const partner = new AdminPartnerPage(admin);
    await expect(partner.status).toHaveText('Resubmitted');
    await expect(partner.history).toContainText(`Rejected: ${REJECT_REASON}`);
    await expect(partner.history).toContainText(changed);
  });
});
