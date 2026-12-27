/**
 * REACHER — "a live menu": a FRESH approved restaurant with Pad Thai ($12.50) and Spring rolls ($6.00) live.
 * The page is left signed in as that restaurant.
 *
 * UI in BOTH setup modes, on purpose: the parity rule (e2e/docs/TEST_CODE.md §4, API rule 2). An API version may only
 * replace steps whose own UI tests exist and pass, and two of the three are designed on the canvas but not written
 * in this 5-spec example:
 *   RESTAURANT APPLY v1.1 → E2E-03-010 (not written) · ADD DISH → E2E-10-001 (written) · PUBLISH MENU v1 →
 *   E2E-11-001 (not written)
 * Once those tests exist, add `viaApi` here the way checkout.reach.ts does, and the menu is built in seconds.
 *
 * Why a new restaurant every call instead of the Store's: adding dishes changes a restaurant for good, and the
 * next test would find yesterday's "Pad Thai" twice (rule: "dirties it → mint on the spot").
 */
import type { Page } from '@playwright/test';
import type { RestaurantLogin } from '../../../helpers/types';
import { applyRestaurantAutoApproved } from '../accounts/restaurant-apply.golden';
import { PAD_THAI, SPRING_ROLLS, addDish, publishMenu } from './menu.golden';

export async function buildLiveMenu(page: Page): Promise<RestaurantLogin> {
  const restaurant = await applyRestaurantAutoApproved(page);
  await addDish(page, PAD_THAI);
  await addDish(page, SPRING_ROLLS);
  await publishMenu(page);
  return restaurant;
}
