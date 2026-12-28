/**
 * E2E-21 · CHECKOUT v1
 *
 * Flow:      web/checkout, workflow "CHECKOUT", version 1 (co-start → ends 1.1 paid · 1.2 card declined)
 * Requires:  filled-cart. E2E-21-001 goes on with the cart of E2E-20-001 and passes it to E2E-21-006, which passes the
 *            paid order to E2E-30-001. Every other test makes its own: a fresh live menu (reacher buildLiveMenu), then
 *            the saved customer fills the cart through the UI (FILL CART v1.1 golden)
 * Produces:  placed-order (1.1) · returned-to-cart (1.2)
 * Roles:     customer (actor) · restaurant (receives the order) · restaurant-other (must see nothing)
 *            · courier (nothing yet: NOT covered, it needs a phone that is online meanwhile)
 * Tests:     co-address (looper, sheets/delivery-address.csv) → E2E-21-001…005 · co-pay → E2E-21-006
 *            · co-declined → E2E-21-007
 * Known bugs held red: none.
 * Stand-ins: the card form is the site's own test frame; 4242… is accepted, 4000 0000 0000 0002 always declined.
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures';
import { expectAbsentAfterLoad, expectCleanMessage, expectKept } from '../../../helpers/checks';
import { passOn } from '../../../helpers/relay';
import { openAs, openTab, tabState } from '../../../helpers/session';
import { caseIds, valuesFor } from '../../../helpers/sheet';
import { setupLabel } from '../../../helpers/setup-mode';
import { startFrom } from '../../../helpers/start';
import type { Login } from '../../../helpers/types';
import { CheckoutPage, TEST_CARDS } from '../../../pages/CheckoutPage';
import { HomePage } from '../../../pages/HomePage';
import { KitchenOrdersPage } from '../../../pages/KitchenOrdersPage';
import { MyOrdersPage } from '../../../pages/MyOrdersPage';
import { RestaurantPage } from '../../../pages/RestaurantPage';
import { SiteHeader } from '../../../pages/SiteHeader';
import { buildApprovedRestaurant } from '../accounts/accounts.reach';
import { buildLiveMenu } from '../menu/menu.reach';
import { ADDRESS_SHEET, KITCHEN_NOTE, fillCart, payForCart, type FilledCart } from './checkout.golden';
import type { BuiltOrder } from './checkout.reach';

const COURIER = { type: 'not-covered', description: 'courier: "is not offered anything yet" — no test proves it. It needs a phone that is online while the order waits' };

/** SETUP: the customer (`page`) with a filled cart, and the restaurant (`kitchen`) signed in. Always a fresh one. */
async function freshCart(page: Page, kitchen: Page, customer: Login): Promise<FilledCart> {
  const restaurant = await buildLiveMenu(kitchen);
  await openAs(page, customer);
  await fillCart(page, restaurant.restaurantName);
  return { restaurant, customer, tab: await tabState(page) };
}

/** The same, but go on with the cart of the test above when this run has it. `line` = the name it was passed on under. */
async function cartFrom(line: string, page: Page, kitchen: Page, customer: Login): Promise<FilledCart> {
  return startFrom<FilledCart>(
    line,
    'a filled cart',
    async () => freshCart(page, kitchen, customer),
    async (given) => {
      await openAs(kitchen, given.restaurant);
      await openTab(page, given.tab, given.customer.firstName);
      await new HomePage(page).openRestaurant(given.restaurant.restaurantName);
    },
  );
}

// ---- co-address: one test per sheet row -------------------------------------------------------------------------
const IDS = caseIds(ADDRESS_SHEET, '21', [6, 7]); // the numbers of the tests below
ADDRESS_SHEET.cases.forEach((c, i) => {
  const id = IDS[i]!;
  const title =
    c.expected === 'accepted'
      ? `${id} · ${c.id} — address accepted: fees shown exactly, Pay $36.49 enabled`
      : `${id} · ${c.id} — refused in place: "${c.expectedMessage}", address kept, Pay disabled`;

  test(title, { tag: '@env:all' }, async ({ page, actor, saved }) => {
    const values = valuesFor(ADDRESS_SHEET, c, '21');
    const checkout = new CheckoutPage(page);
    const kitchen = await actor('restaurant');
    const customer = await saved.customer();
    const cart = await (c.expected === 'accepted'
      ? cartFrom('filled-cart', page, kitchen, customer)
      : test.step(`${setupLabel()} — a fresh filled cart`, async () => freshCart(page, kitchen, customer)));

    await test.step(`SUBJECT — checkout with ${c.field === '-' ? 'the baseline address' : `${c.field} = "${c.value}"`}`, async () => {
      await new RestaurantPage(page).checkout();
      await checkout.enterAddress(values);
    });

    if (c.expected === 'accepted') {
      await test.step('SUBJECT — "Delivery $3.99 · Service fee $1.50" and "Pay $36.49"', async () => {
        await expect(checkout.fees).toHaveText('Delivery $3.99 · Service fee $1.50');
        await expect(checkout.payButton).toHaveText('Pay $36.49');
        await expect(checkout.payButton).toBeEnabled();
      });
      passOn('co-address', cart); // an accepted address uses nothing up: the cart is still full
    } else {
      await test.step('SUBJECT — refused next to the field, the rest of the address kept, Pay disabled', async () => {
        await expect(checkout.input(c.field)).toHaveAccessibleDescription(c.expectedMessage);
        await expectKept((field) => checkout.input(field), values);
        await expect(checkout.payButton).toBeDisabled();
      });
    }
  });
});

// ---- co-pay ---------------------------------------------------------------------------------------------------
test('E2E-21-006 · paid: confirmation with Total $36.49, order under My orders, the restaurant has it, restaurant-other does not', { tag: '@env:all', annotation: COURIER }, async ({ page, actor, saved }) => {
  const kitchenPage = await actor('restaurant');
  const otherPage = await actor('restaurant-other');
  const { restaurant, customer } = await cartFrom('co-address', page, kitchenPage, await saved.customer());
  await test.step(`${setupLabel()} — another approved restaurant`, async () => buildApprovedRestaurant(otherPage));

  const order = await test.step('SUBJECT — pay with the accepted test card', async () => payForCart(page));

  await test.step('SUBJECT — customer: Total $36.49 ($31.00 + $3.99 + $1.50) and "Waiting for the restaurant"', async () => {
    expect(order.total).toBe('$36.49');
    await expect(new SiteHeader(page).cartCount).toHaveText('0'); // the cart is emptied
    const orders = new MyOrdersPage(page);
    await orders.open();
    await expect(orders.row(order.number)).toContainText('Waiting for the restaurant');
    await expect(orders.row(order.number)).toContainText('$36.49');
  });

  await test.step('AFFECTED — restaurant: the same order under Incoming, exact items and the note', async () => {
    const kitchen = new KitchenOrdersPage(kitchenPage);
    await kitchen.openTab('Incoming');
    const row = kitchen.row('Incoming', order.number);
    await expect(row).toContainText('2 × Pad Thai, 1 × Spring rolls');
    await expect(row).toContainText(`Note: ${KITCHEN_NOTE}`);
  });

  await test.step('AFFECTED — restaurant-other: no such order (checked on a loaded list)', async () => {
    const other = new KitchenOrdersPage(otherPage);
    await other.openTab('Incoming');
    await expectAbsentAfterLoad(other.list('Incoming'), other.row('Incoming', order.number));
  });

  passOn('placed-order', { ...order, note: KITCHEN_NOTE, restaurant, customer } satisfies BuiltOrder);
});

// ---- co-declined ------------------------------------------------------------------------------------------------
test('E2E-21-007 · card declined: refused in place, cart and address kept, no order reaches the restaurant', { tag: '@env:all' }, async ({ page, actor, saved }) => {
  const kitchenPage = await actor('restaurant');
  const customer = await saved.customer();
  await test.step(`${setupLabel()} — a fresh filled cart`, async () => freshCart(page, kitchenPage, customer));
  const checkout = new CheckoutPage(page);

  const address = valuesFor(ADDRESS_SHEET, ADDRESS_SHEET.cases[0], '21');

  await test.step('SUBJECT — the baseline address, then the card the bank always declines', async () => {
    await new RestaurantPage(page).checkout();
    await checkout.enterAddress(address);
    await checkout.payWith(TEST_CARDS.declined);
  });

  await test.step('SUBJECT — "Your card was declined. Try another card.", still on the checkout, the address kept', async () => {
    await expectCleanMessage(checkout.banner, 'Your card was declined. Try another card.');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Checkout'); // still here, no confirmation
    await expectKept((field) => checkout.input(field), address);
  });

  await test.step('SUBJECT — the cart is kept: open it, everything is still in it (returned-to-cart)', async () => {
    // Opened, not read from the header: the number there was drawn before the card was declined and proves nothing.
    await new SiteHeader(page).openCart();
    const shop = new RestaurantPage(page);
    await expect(shop.cart).toContainText('2 × Pad Thai');
    await expect(shop.cart).toContainText('1 × Spring rolls');
    await expect(shop.subtotal).toHaveText('Subtotal $31.00');
    await expect(shop.noteInput).toHaveValue(KITCHEN_NOTE);
  });

  await test.step('AFFECTED — restaurant: Incoming is empty (the list loaded, and there is no order)', async () => {
    const kitchen = new KitchenOrdersPage(kitchenPage);
    await kitchen.openTab('Incoming');
    // A fresh restaurant: its only possible order is the one that must not exist, so the loaded list shows the
    // empty-state text. That text is both the load anchor and the proof.
    await expect(kitchen.list('Incoming')).toHaveText('No orders here yet.');
  });
});
