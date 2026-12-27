/**
 * GOLDEN — ADMIN REVIEW v1.1 (flow: web/accounts): the admin approves a restaurant that is held for review. Ends in
 * approved-restaurant, the only way a restaurant gets into the saved accounts.
 */
import { expect, type Page } from '@playwright/test';
import { AdminPartnerPage, AdminPartnersPage } from '../../../pages/AdminPages';

/** Partners → Review queue → search → open it → see what the registry said → Approve. */
export async function approveRestaurant(adminPage: Page, restaurantName: string): Promise<void> {
  const partners = new AdminPartnersPage(adminPage);
  const partner = new AdminPartnerPage(adminPage);
  await partners.openFromQueue(restaurantName);
  await expect(partner.registrySays).toHaveText('Licence expired');
  await partner.approve();
  await expect(partners.row('All partners', restaurantName)).toContainText('Approved');
}
