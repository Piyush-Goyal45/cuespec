/**
 * E2E-04 · ADMIN REVIEW v1
 *
 * Flow:      web/accounts, workflow "ADMIN REVIEW", version 1 (ar-start → ends 1.1 approved · 1.2 rejected ·
 *            1.3 no reason)
 * Requires:  restaurant-in-review (RESTAURANT APPLY v1.2). The approval goes on with the restaurant of E2E-03-011; the
 *            other two make a fresh one with the reacher buildRestaurantInReview — never seeded
 *            · admin-login (PROVIDED by the environment: specs/_store/platform-admin.provided.ts)
 * Produces:  approved-restaurant (1.1) · rejected-restaurant (1.2) · nothing (1.3)
 * Goes on:   E2E-04-002 passes the rejected restaurant to E2E-05-001
 * Saves:     E2E-04-001 saves the approved restaurant (specs/_store/saved-accounts.store.ts)
 * Roles:     admin (actor) · restaurant (the applicant) · restaurant-other (another applicant: must see nothing)
 * Tests:     ar-approve → E2E-04-001 · ar-reject → E2E-04-002 · ar-noreason → E2E-04-003
 * Reach:     ar-open (Partners → Review queue → search → click) is driven inside every test.
 * Known bugs held red: none.
 */
import { expect, test } from '../../../fixtures';
import { expectAbsentAfterLoad } from '../../../helpers/checks';
import { passOn } from '../../../helpers/relay';
import { openAs } from '../../../helpers/session';
import { setupLabel } from '../../../helpers/setup-mode';
import { startFrom } from '../../../helpers/start';
import type { RestaurantLogin } from '../../../helpers/types';
import { AdminPartnerPage, AdminPartnersPage } from '../../../pages/AdminPages';
import { InboxPage } from '../../../pages/InboxPage';
import { NotificationsPage } from '../../../pages/NotificationsPage';
import { RestaurantHomePage } from '../../../pages/RestaurantHomePage';
import { getPlatformAdmin } from '../../_store/platform-admin.provided';
import { saveRestaurant } from '../../_store/saved-accounts.store';
import { REJECT_REASON, buildRestaurantInReview } from './accounts.reach';
import { approveRestaurant, rejectRestaurant } from './admin-review.golden';

test('E2E-04-001 · approved: leaves the queue, restaurant told and its menu unlocked, restaurant-other sees nothing', { tag: '@env:all' }, async ({ page, actor }) => {
  const applicant = await startFrom<RestaurantLogin>(
    'restaurant-in-review',
    'a restaurant held for review',
    async () => buildRestaurantInReview(page),
    async (given) => openAs(page, given),
  );
  const otherPage = await actor('restaurant-other');
  await test.step(`${setupLabel()} — another restaurant that waits for review`, async () => buildRestaurantInReview(otherPage));
  const admin = await actor('admin', getPlatformAdmin());
  const partners = new AdminPartnersPage(admin);

  await test.step("SUBJECT — the admin opens it from the queue, sees the registry's reason, approves", async () => {
    await approveRestaurant(admin, applicant.restaurantName);
  });

  await test.step('SUBJECT — admin: gone from the queue, Approved under All partners', async () => {
    await expect(partners.row('All partners', applicant.restaurantName)).toContainText('Approved');
    await partners.openTab('Review queue', applicant.restaurantName);
    await expectAbsentAfterLoad(partners.list('Review queue'), partners.row('Review queue', applicant.restaurantName));
  });

  await test.step('AFFECTED — restaurant: email + notice "Your restaurant is approved", menu unlocked', async () => {
    const home = new RestaurantHomePage(page);
    await home.open();
    await expect(home.status).toHaveText("You're live! Add your menu.");
    await expect(home.menuLink).toBeVisible();
    const notices = new NotificationsPage(page);
    await notices.open();
    await expect(notices.notice('Your restaurant is approved')).toHaveCount(1);
    const inbox = new InboxPage(page);
    await inbox.openFor(applicant.email);
    await expect(inbox.email('Your restaurant is approved')).toHaveCount(1);
  });

  await test.step('AFFECTED — restaurant-other: no notice, still under review', async () => {
    const notices = new NotificationsPage(otherPage);
    await notices.open();
    await expectAbsentAfterLoad(notices.list, notices.notice('Your restaurant is approved'));
    const home = new RestaurantHomePage(otherPage);
    await home.open();
    await expect(home.status).toHaveText("Under review — we'll email you within 2 working days");
  });

  saveRestaurant(applicant);
});

test('E2E-04-002 · rejected with a reason: listed as Rejected, the reason reaches the restaurant word for word, it can resubmit', { tag: '@env:all' }, async ({ page, actor }) => {
  const reason = REJECT_REASON;
  const applicant = await test.step(`${setupLabel()} — a fresh restaurant held for review`, async () => buildRestaurantInReview(page));
  const admin = await actor('admin', getPlatformAdmin());
  const partners = new AdminPartnersPage(admin);

  await test.step('SUBJECT — the admin rejects it with a reason', async () => {
    await rejectRestaurant(admin, applicant.restaurantName, reason);
  });

  await test.step('SUBJECT — admin: Rejected, with the reason, under All partners; gone from the queue', async () => {
    const row = partners.row('All partners', applicant.restaurantName);
    await expect(row).toContainText('Rejected');
    await expect(row).toContainText(reason);
    await partners.openTab('Review queue', applicant.restaurantName);
    await expectAbsentAfterLoad(partners.list('Review queue'), partners.row('Review queue', applicant.restaurantName));
  });

  await test.step('AFFECTED — restaurant: email + notice carry the reason, menu still locked, can resubmit', async () => {
    const text = `Your application was not approved: ${reason}`;
    const home = new RestaurantHomePage(page);
    await home.open();
    await expect(home.status).toHaveText('Your application was not approved');
    await expect(home.menuLink).toHaveCount(0);
    await expect(home.resubmitButton).toBeVisible();
    const notices = new NotificationsPage(page);
    await notices.open();
    await expect(notices.notice(text)).toHaveCount(1);
    const inbox = new InboxPage(page);
    await inbox.openFor(applicant.email);
    await expect(inbox.email('Your Forkful application')).toContainText(text);
  });

  passOn('rejected-restaurant', applicant);
});

test('E2E-04-003 · reject without a reason: refused in place "Tell the restaurant why.", still in the queue', { tag: '@env:all' }, async ({ page, actor }) => {
  const applicant = await test.step(`${setupLabel()} — a fresh restaurant held for review`, async () => buildRestaurantInReview(page));
  const admin = await actor('admin', getPlatformAdmin());
  const partners = new AdminPartnersPage(admin);
  const partner = new AdminPartnerPage(admin);

  await test.step('SUBJECT — the admin confirms a reject with the reason left empty', async () => {
    await partners.openFromQueue(applicant.restaurantName);
    await partner.reject('');
    await expect(partner.reasonInput).toHaveAccessibleDescription('Tell the restaurant why.');
    await expect(partner.status).toHaveText('Under review');
  });

  await test.step('SUBJECT — the application is still in the review queue', async () => {
    await partners.openTab('Review queue', applicant.restaurantName);
    await expect(partners.row('Review queue', applicant.restaurantName)).toContainText('Under review');
  });
});
