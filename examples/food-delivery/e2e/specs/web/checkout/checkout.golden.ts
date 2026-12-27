/**
 * GOLDENS — FILL CART v1.1 and CHECKOUT v1.1 (flow: web/checkout). Always through the UI, in both setup modes.
 *
 *   fillCart()    FILL CART v1.1 → filled-cart   (2 × Pad Thai + 1 × Spring rolls = $31.00)
 *   payForCart()  CHECKOUT v1.1  → placed-order  (the sheet's baseline address, the accepted test card)
 *
 * The reacher that rebuilds "a placed order" is in checkout.reach.ts.
 */
import { expect, type Page } from '@playwright/test';
import { goldenCase, readSheet, valuesFor } from '../../../helpers/sheet';
import { CheckoutPage, TEST_CARDS } from '../../../pages/CheckoutPage';
import { HomePage } from '../../../pages/HomePage';
import { RestaurantPage } from '../../../pages/RestaurantPage';
import type { TabState } from '../../../helpers/session';
import type { Login, RestaurantLogin } from '../../../helpers/types';
import { PAD_THAI, SPRING_ROLLS } from '../menu/menu.golden';

export const ADDRESS_SHEET = readSheet('checkout', 'sheets/delivery-address.csv');

/** The note every filled cart carries, so the kitchen can be shown to get it word for word. */
export const KITCHEN_NOTE = 'Ring the bell twice, please';

/** A cart that is ready for checkout. It lives in the customer's browser tab, so the tab is a part of it. */
export interface FilledCart {
  readonly restaurant: RestaurantLogin;
  readonly customer: Login;
  readonly tab: TabState;
}

export interface PlacedOrder {
  readonly number: string; // "FK-1001"
  readonly total: string; // exactly as shown, "$36.49"
  readonly note: string;
}

/** The customer (already signed in) searches the restaurant, opens it and fills the cart. */
export async function fillCart(page: Page, restaurantName: string, note = KITCHEN_NOTE): Promise<void> {
  await page.goto('/');
  await new HomePage(page).openRestaurant(restaurantName);
  const shop = new RestaurantPage(page);
  await shop.add(PAD_THAI.name, 2);
  await shop.add(SPRING_ROLLS.name, 1);
  if (note) await shop.writeNote(note);
  await expect(shop.subtotal).toHaveText('Subtotal $31.00');
}

/** From a filled cart: Checkout → the baseline address → pay with the accepted test card. */
export async function payForCart(page: Page): Promise<Omit<PlacedOrder, 'note'>> {
  await new RestaurantPage(page).checkout();
  const checkout = new CheckoutPage(page);
  await checkout.enterAddress(valuesFor(ADDRESS_SHEET, goldenCase(ADDRESS_SHEET), '21'));
  await checkout.payWith(TEST_CARDS.accepted);
  return { number: await checkout.orderNumber(), total: await checkout.total.innerText() };
}
