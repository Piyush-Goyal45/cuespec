/**
 * REACHERS for orders the kitchen has already worked on: a FRESH order every call (orders are used up), through the app's
 * API or the screens (E2E_SETUP). `customerPage` is left signed in as the customer, `kitchenPage` as the restaurant.
 *
 *   buildAcceptedOrder()   placed, then accepted with 20 minutes: it is being prepared
 *   buildReadyOrder()      the same, then marked ready for pickup
 *
 * Parity (API mode): place → E2E-21-006 · accept → E2E-30-001 · ready → E2E-31-001.
 */
import type { Page } from '@playwright/test';
import { AccountsApi } from '../../../api/AccountsApi';
import { ForkfulApi } from '../../../api/ForkfulApi';
import { KitchenApi } from '../../../api/KitchenApi';
import { setupMode } from '../../../helpers/setup-mode';
import type { Login } from '../../../helpers/types';
import { buildPlacedOrder, type BuiltOrder } from '../checkout/checkout.reach';
import { acceptOrder } from './accept-order.golden';
import { markReady } from './mark-ready.golden';

async function kitchen(page: Page, restaurant: Login): Promise<KitchenApi> {
  const api = new ForkfulApi(page.request);
  return new KitchenApi(api.as(await new AccountsApi(api).signIn(restaurant)));
}

export async function buildAcceptedOrder(customerPage: Page, kitchenPage: Page, customer: Login): Promise<BuiltOrder> {
  const order = await buildPlacedOrder(customerPage, kitchenPage, customer);
  if (setupMode() === 'ui') await acceptOrder(kitchenPage, order.number, 20);
  else await (await kitchen(kitchenPage, order.restaurant)).accept(order.number, 20);
  return order;
}

export async function buildReadyOrder(customerPage: Page, kitchenPage: Page, customer: Login): Promise<BuiltOrder> {
  const order = await buildAcceptedOrder(customerPage, kitchenPage, customer);
  if (setupMode() === 'ui') await markReady(kitchenPage, order.number);
  else await (await kitchen(kitchenPage, order.restaurant)).markReady(order.number);
  return order;
}
