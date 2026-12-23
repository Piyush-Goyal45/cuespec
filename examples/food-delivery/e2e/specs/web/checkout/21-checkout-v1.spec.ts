/**
 * E2E-21 · CHECKOUT v1
 *
 * Flow:      web/checkout, workflow "CHECKOUT", version 1 (co-start → ends 1.1 paid · 1.2 card declined)
 * Requires:  filled-cart: a fresh live menu (reacher buildLiveMenu: API or UI, per E2E_SETUP), then the Store
 *            customer fills the cart through the UI (FILL CART v1.1 golden)
 * Produces:  placed-order (1.1) · returned-to-cart (1.2)
 * Roles:     customer (actor) · restaurant (receives the order) · restaurant-other (must see nothing)
 *            · courier (nothing yet: proven on the Courier App canvas, Dispatch)
 * Tests:     co-address (looper, sheets/delivery-address.csv) → E2E-21-001…005 · co-pay → E2E-21-006
 *            · co-declined → E2E-21-007
 * Known bugs held red: none.
 * Stand-ins: the card form is the site's own test frame; 4242… is accepted, 4000 0000 0000 0002 always declined.
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../../../fixtures';
import { expectAbsentAfterLoad, expectCleanMessage } from '../../../helpers/checks';
import { textOf, valuesFor } from '../../../helpers/sheet';
import { setupLabel } from '../../../helpers/setup-mode';
import type { Login, RestaurantLogin } from '../../../helpers/types';
import { CheckoutPage, TEST_CARDS } from '../../../pages/CheckoutPage';
import { KitchenOrdersPage } from '../../../pages/KitchenOrdersPage';
import { MyOrdersPage } from '../../../pages/MyOrdersPage';
import { RestaurantPage } from '../../../pages/RestaurantPage';
import { SiteHeader } from '../../../pages/SiteHeader';
import { SignInPage } from '../../../pages/SignInPage';
import { buildLiveMenu } from '../menu/menu.reach';
import { ADDRESS_SHEET, fillCart, payForCart } from './checkout.golden';

const COURIER = { type: 'covered-elsewhere', description: 'courier: not offered anything yet — proven on the phone (Courier App canvas, Dispatch)' };

/** SETUP shared by every test here: a fresh live menu (kitchen page) and the Store customer's filled cart. */
async function filledCart(page: Page, kitchen: Page, customer: Login, note = ''): Promise<RestaurantLogin> {
  return test.step(`${setupLabel()} — a fresh live menu, then the customer fills the cart (FILL CART v1.1 golden)`, async () => {
    const restaurant = await buildLiveMenu(kitchen);
    await new SignInPage(page).signIn(customer);
    await fillCart(page, restaurant.restaurantName, note);
    return restaurant;
  });
}

// ---- co-address: one test per sheet row -------------------------------------------------------------------------
ADDRESS_SHEET.cases.forEach((c, i) => {
  const id = `E2E-21-${String(i + 1).padStart(3, '0')}`;
  const title =
    c.expected === 'accepted'
      ? `${id} · ${c.id} — address accepted: fees shown exactly, Pay $36.49 enabled`
      : `${id} · ${c.id} — refused in place: "${c.expectedMessage}", address kept, Pay disabled`;

  test(title, { tag: '@env:all' }, async ({ page, actor, cast }) => {
    const values = valuesFor(ADDRESS_SHEET, c, '21');
    const checkout = new CheckoutPage(page);
    await filledCart(page, await actor('restaurant (new)'), cast.customer);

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
    } else {
      await test.step('SUBJECT — refused next to the field, the rest of the address kept, Pay disabled', async () => {
        await expect(checkout.input(c.field)).toHaveAccessibleDescription(c.expectedMessage);
        for (const field of ['street', 'city', 'zip'].filter((f) => f !== c.field)) {
          await expect(checkout.input(field)).toHaveValue(textOf(values, field));
        }
        await expect(checkout.payButton).toBeDisabled();
      });
    }
  });
});

// ---- co-pay ---------------------------------------------------------------------------------------------------
test('E2E-21-006 · paid: confirmation with Total $36.49, order under My orders, the restaurant has it, restaurant-other does not', { tag: '@env:all', annotation: COURIER }, async ({ page, actor, cast }) => {
  const note = 'Ring the bell twice, please';
  const kitchenPage = await actor('restaurant (new)');
  await filledCart(page, kitchenPage, cast.customer, note);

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
    await expect(row).toContainText(`Note: ${note}`);
  });

  await test.step('AFFECTED — restaurant-other: no such order (checked on a loaded list)', async () => {
    const other = new KitchenOrdersPage(await actor('restaurant-other', cast.restaurantOther));
    await other.openTab('Incoming');
    await expectAbsentAfterLoad(other.list('Incoming'), other.row('Incoming', order.number));
  });
});

// ---- co-declined ------------------------------------------------------------------------------------------------
test('E2E-21-007 · card declined: refused in place, cart and address kept, no order reaches the restaurant', { tag: '@env:all' }, async ({ page, actor, cast }) => {
  const kitchenPage = await actor('restaurant (new)');
  await filledCart(page, kitchenPage, cast.customer);
  const checkout = new CheckoutPage(page);

  await test.step('SUBJECT — the baseline address, then the card the bank always declines', async () => {
    await new RestaurantPage(page).checkout();
    await checkout.enterAddress(valuesFor(ADDRESS_SHEET, ADDRESS_SHEET.cases[0], '21'));
    await checkout.payWith(TEST_CARDS.declined);
  });

  await test.step('SUBJECT — "Your card was declined. Try another card." and nothing is lost', async () => {
    await expectCleanMessage(checkout.banner, 'Your card was declined. Try another card.');
    await expect(checkout.input('street')).toHaveValue('12 Elm St'); // the address is kept
    await expect(new SiteHeader(page).cartCount).toHaveText('3'); // the cart is kept (returned-to-cart)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Checkout'); // still here, no confirmation
  });

  await test.step('AFFECTED — restaurant: Incoming is empty (the list loaded, and there is no order)', async () => {
    const kitchen = new KitchenOrdersPage(kitchenPage);
    await kitchen.openTab('Incoming');
    // A fresh restaurant: its only possible order is the one that must not exist, so the loaded list shows the
    // empty-state text. That text is both the load anchor and the proof.
    await expect(kitchen.list('Incoming')).toHaveText('No orders here yet.');
  });
});
