/**
 * E2E-04 · ADMIN REVIEW v1
 *
 * Flow:      web/accounts, workflow "ADMIN REVIEW", version 1 (ar-start → ends 1.1 approved · 1.2 rejected ·
 *            1.3 no reason)
 * Requires:  restaurant-in-review (RESTAURANT APPLY v1.2, rebuilt through the UI for every test — never seeded)
 *            · admin-login (PROVIDED by the environment: specs/_store/platform-admin.provided.ts)
 * Produces:  approved-restaurant (1.1) · rejected-restaurant (1.2) · nothing (1.3)
 * Roles:     admin (actor) · restaurant (the applicant) · restaurant-other (must see nothing)
 * Tests:     ar-approve → E2E-04-001 · ar-reject → E2E-04-002 · ar-noreason → E2E-04-003
 * Reach:     ar-open (Partners → Review queue → search → click) is driven inside every test.
 * Known bugs held red: none.
 */
import { expect, test } from '../../../fixtures';
import { expectAbsentAfterLoad } from '../../../helpers/checks';
import { AdminPartnerPage, AdminPartnersPage } from '../../../pages/AdminPages';
import { InboxPage } from '../../../pages/InboxPage';
import { NotificationsPage } from '../../../pages/NotificationsPage';
import { RestaurantHomePage } from '../../../pages/RestaurantHomePage';
import { getPlatformAdmin } from '../../_store/platform-admin.provided';
import { applyRestaurantHeldForReview } from './restaurant-apply.golden';

test('E2E-04-001 · approved: leaves the queue, restaurant told and its menu unlocked, restaurant-other sees nothing', { tag: '@env:all' }, async ({ page, actor, cast }) => {
  const applicant = await test.step('SETUP — a restaurant held for review (RESTAURANT APPLY v1.2 golden)', async () =>
    applyRestaurantHeldForReview(page),
  );
  const admin = await actor('admin', getPlatformAdmin());
  const partners = new AdminPartnersPage(admin);
  const partner = new AdminPartnerPage(admin);

  await test.step("SUBJECT — the admin opens it from the queue, sees the registry's reason, approves", async () => {
    await partners.openFromQueue(applicant.restaurantName);
    await expect(partner.registrySays).toHaveText('Licence expired');
    await partner.approve();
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

  await test.step('AFFECTED — restaurant-other: no notice', async () => {
    const other = await actor('restaurant-other', cast.restaurantOther);
    const notices = new NotificationsPage(other);
    await notices.open();
    await expectAbsentAfterLoad(notices.list, notices.notice('Your restaurant is approved'));
  });
});

test('E2E-04-002 · rejected with a reason: listed as Rejected, the reason reaches the restaurant word for word, it can resubmit', { tag: '@env:all' }, async ({ page, actor }) => {
  const reason = 'The licence photo is unreadable';
  const applicant = await test.step('SETUP — a restaurant held for review (RESTAURANT APPLY v1.2 golden)', async () =>
    applyRestaurantHeldForReview(page),
  );
  const admin = await actor('admin', getPlatformAdmin());
  const partners = new AdminPartnersPage(admin);

  await test.step('SUBJECT — the admin rejects it with a reason', async () => {
    await partners.openFromQueue(applicant.restaurantName);
    await new AdminPartnerPage(admin).reject(reason);
  });

  await test.step('SUBJECT — admin: Rejected, with the reason, under All partners', async () => {
    const row = partners.row('All partners', applicant.restaurantName);
    await expect(row).toContainText('Rejected');
    await expect(row).toContainText(reason);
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
});

test('E2E-04-003 · reject without a reason: refused in place "Tell the restaurant why.", still in the queue', { tag: '@env:all' }, async ({ page, actor }) => {
  const applicant = await test.step('SETUP — a restaurant held for review (RESTAURANT APPLY v1.2 golden)', async () =>
    applyRestaurantHeldForReview(page),
  );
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
