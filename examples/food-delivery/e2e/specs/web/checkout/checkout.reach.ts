/**
 * REACHER — "a placed order": a fresh live menu, then a fresh order on it from the given customer.
 * `kitchenPage` is left signed in as the new restaurant, `customerPage` as the customer.
 *
 * Two ways to build it, one name (e2e/CLAUDE.md, "Setup modes"); specs never know which one ran:
 *   ui   buildLiveMenu → sign in → FILL CART → CHECKOUT, all through the screens (the goldens)
 *   api  buildLiveMenu → the customer signs in and orders through the app's own API, then the customer's browser
 *        opens already signed in. (The menu itself is still built through the screens: see menu.reach.ts.)
 *
 * Parity (API mode), the UI tests that prove each replaced step through the screens:
 *   placing the order → E2E-21-006 (CHECKOUT v1.1: fill the cart, the address, the card, Pay)
 *   signing in        → every UI sign-in that opens a test (SignInPage asserts the header shows the user)
 *
 * Orders are CONSUMABLE (placed → accepted → delivered), so every call places a new one; never a Store.
 */
import type { Page } from '@playwright/test';
import { AccountsApi } from '../../../api/AccountsApi';
import { ForkfulApi } from '../../../api/ForkfulApi';
import { OrdersApi } from '../../../api/OrdersApi';
import { openSignedIn } from '../../../helpers/session';
import { setupMode } from '../../../helpers/setup-mode';
import { goldenCase, textOf, valuesFor } from '../../../helpers/sheet';
import type { Login, RestaurantLogin } from '../../../helpers/types';
import { TEST_CARDS } from '../../../pages/CheckoutPage';
import { SignInPage } from '../../../pages/SignInPage';
import { PAD_THAI, SPRING_ROLLS } from '../menu/menu.golden';
import { buildLiveMenu } from '../menu/menu.reach';
import { ADDRESS_SHEET, fillCart, payForCart, type PlacedOrder } from './checkout.golden';

export type BuiltOrder = PlacedOrder & { readonly restaurant: RestaurantLogin };

export async function buildPlacedOrder(customerPage: Page, kitchenPage: Page, customer: Login, note = ''): Promise<BuiltOrder> {
  const restaurant = await buildLiveMenu(kitchenPage);
  const placed = setupMode() === 'api' ? await viaApi(customerPage, customer, restaurant, note) : await viaUi(customerPage, customer, restaurant, note);
  return { ...placed, note, restaurant };
}

async function viaUi(page: Page, customer: Login, restaurant: RestaurantLogin, note: string): Promise<Omit<PlacedOrder, 'note'>> {
  await new SignInPage(page).signIn(customer);
  await fillCart(page, restaurant.restaurantName, note);
  return payForCart(page);
}

async function viaApi(customerPage: Page, customer: Login, restaurant: RestaurantLogin, note: string): Promise<Omit<PlacedOrder, 'note'>> {
  const api = new ForkfulApi(customerPage.request);
  const session = await new AccountsApi(api).signIn(customer);
  const orders = new OrdersApi(api.as(session));
  const slug = await orders.findRestaurant(restaurant.restaurantName); // = the search box, as a customer finds it
  const dishes = await orders.dishIds(slug);
  const address = valuesFor(ADDRESS_SHEET, goldenCase(ADDRESS_SHEET), '21'); // the same address the UI golden types
  const order = await orders.placeOrder({
    slug,
    items: [
      { dishId: dishes[PAD_THAI.name] ?? '', qty: 2 },
      { dishId: dishes[SPRING_ROLLS.name] ?? '', qty: 1 },
    ],
    note,
    address: {
      street: textOf(address, 'street'),
      apartment: textOf(address, 'apartment'),
      city: textOf(address, 'city'),
      state: textOf(address, 'state'),
      zip: textOf(address, 'zip'),
    },
    card: { number: TEST_CARDS.accepted, expiry: '12 / 34', cvc: '123' },
  });
  await openSignedIn(customerPage, session, customer.firstName);
  return { number: order.number, total: `$${(order.total / 100).toFixed(2)}` };
}
