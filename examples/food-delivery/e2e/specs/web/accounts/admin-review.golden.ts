/**
 * GOLDENS — ADMIN REVIEW v1 (flow: web/accounts): the admin answers a restaurant that is held for review.
 *
 *   approveRestaurant()  v1.1 → approved-restaurant, the only way a restaurant gets into the saved accounts
 *   rejectRestaurant()   v1.2 → rejected-restaurant (what RESUBMIT APPLICATION starts from)
 */
import { expect, type Page } from '@playwright/test';
import { AdminPartnerPage, AdminPartnersPage } from '../../../pages/AdminPages';
import { LICENCES } from './restaurant-apply.golden';

/** Partners → Review queue → search → open it → see the licence number and what the registry said → Approve. */
export async function approveRestaurant(adminPage: Page, restaurantName: string): Promise<void> {
  const partners = new AdminPartnersPage(adminPage);
  const partner = new AdminPartnerPage(adminPage);
  await partners.openFromQueue(restaurantName);
  await expect(partner.licence).toHaveText(LICENCES.expired);
  await expect(partner.registrySays).toHaveText('Licence expired');
  await partner.approve();
  await expect(partners.row('All partners', restaurantName)).toContainText('Approved');
}

/** The same way in, → Reject → the reason → Confirm reject. */
export async function rejectRestaurant(adminPage: Page, restaurantName: string, reason: string): Promise<void> {
  const partners = new AdminPartnersPage(adminPage);
  await partners.openFromQueue(restaurantName);
  await new AdminPartnerPage(adminPage).reject(reason);
  await expect(partners.row('All partners', restaurantName)).toContainText('Rejected');
}
