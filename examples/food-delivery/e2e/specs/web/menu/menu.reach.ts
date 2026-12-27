/**
 * REACHERS for menus: a FRESH approved restaurant every call, through the app's API or the screens (E2E_SETUP). The page
 * is left signed in as that restaurant.
 *
 *   buildDraftMenu()   Pad Thai ($12.50) saved as a draft, not live
 *   buildLiveMenu()    Pad Thai ($12.50) and Spring rolls ($6.00), live
 *
 * Parity (API mode): approve → E2E-04-001 · add a dish → E2E-10-001 · publish → E2E-11-001.
 *
 * Why a new restaurant and not the saved one: adding dishes changes a restaurant for good, and the next test would find
 * yesterday's "Pad Thai" twice (rule: "dirties it → mint on the spot").
 */
import type { Page } from '@playwright/test';
import { AccountsApi } from '../../../api/AccountsApi';
import { ForkfulApi } from '../../../api/ForkfulApi';
import { RestaurantsApi } from '../../../api/RestaurantsApi';
import { setupMode } from '../../../helpers/setup-mode';
import type { RestaurantLogin } from '../../../helpers/types';
import { buildApprovedRestaurant } from '../accounts/accounts.reach';
import { PAD_THAI, SPRING_ROLLS, addDish, publishMenu, type Dish } from './menu.golden';

async function addDishes(page: Page, restaurant: RestaurantLogin, dishes: Dish[], publish: boolean): Promise<void> {
  if (setupMode() === 'ui') {
    for (const dish of dishes) await addDish(page, dish);
    if (publish) await publishMenu(page);
    return;
  }
  const api = new ForkfulApi(page.request);
  const own = new RestaurantsApi(api.as(await new AccountsApi(api).signIn(restaurant)));
  for (const { name, price, category } of dishes) await own.addDish({ name, price, category });
  if (publish) await own.publishMenu();
}

export async function buildDraftMenu(page: Page): Promise<RestaurantLogin> {
  const restaurant = await buildApprovedRestaurant(page);
  await addDishes(page, restaurant, [PAD_THAI], false);
  return restaurant;
}

export async function buildLiveMenu(page: Page): Promise<RestaurantLogin> {
  const restaurant = await buildApprovedRestaurant(page);
  await addDishes(page, restaurant, [PAD_THAI, SPRING_ROLLS], true);
  return restaurant;
}
