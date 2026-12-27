/**
 * E2E-10 · ADD DISH v1
 *
 * Flow:      web/menu, workflow "ADD DISH", version 1 (md-start → md-end)
 * Requires:  store-restaurant            Produces: draft-dish
 * Roles:     restaurant (actor)
 * Tests:     md-fill (looper, sheets/dish.csv) → E2E-10-001…006
 * Reach:     md-open (header "Menu" → "Add dish") is driven inside every test.
 * Known bugs held red: none.
 *
 * Which restaurant each row uses, and why:
 *   - REFUSED rows use the saved restaurant: a refused dish changes nothing, so it stays clean.
 *   - The ACCEPTED row makes a fresh restaurant: a saved dish changes a restaurant for good, and the saved restaurant
 *     must keep an empty menu for every other test (rule: "dirties it → mint on the spot"). It passes that restaurant,
 *     with its draft dish, to E2E-11-001.
 */
import { expect, test } from '../../../fixtures';
import { passOn } from '../../../helpers/relay';
import { openAs } from '../../../helpers/session';
import { setupLabel } from '../../../helpers/setup-mode';
import { readSheet, textOf, valuesFor } from '../../../helpers/sheet';
import { MenuPage } from '../../../pages/MenuPage';
import { buildApprovedRestaurant } from '../accounts/accounts.reach';

const SHEET = readSheet('menu', 'sheets/dish.csv');

SHEET.cases.forEach((c, i) => {
  const id = `E2E-10-${String(i + 1).padStart(3, '0')}`;
  const title =
    c.expected === 'accepted'
      ? `${id} · ${c.id} — saved under Draft dishes with its exact name, price and category`
      : `${id} · ${c.id} — refused in place: "${c.expectedMessage}", nothing typed lost, no dish saved`;

  test(title, { tag: '@env:all' }, async ({ page, saved }) => {
    const values = valuesFor(SHEET, c, '10');
    const menu = new MenuPage(page);

    const restaurant =
      c.expected === 'accepted'
        ? await test.step(`${setupLabel()} — a fresh approved restaurant`, async () => buildApprovedRestaurant(page))
        : await saved.restaurant();
    if (c.expected !== 'accepted') await test.step('SETUP — in as the saved restaurant', async () => openAs(page, restaurant));

    await test.step(`SUBJECT — add a dish with ${c.field === '-' ? 'the baseline' : `${c.field} = "${c.value}"`}`, async () => {
      await menu.open();
      await menu.startAddDish();
      await menu.fillDish(values);
      await menu.saveDish();
    });

    if (c.expected === 'accepted') {
      await test.step('SUBJECT — the dish is under Draft dishes: "$12.50 · Mains", exactly', async () => {
        const dish = menu.dishIn(menu.drafts, textOf(values, 'name'));
        await expect(dish).toBeVisible();
        await expect(dish).toContainText('$12.50 · Mains'); // money is asserted exactly, never "a price is shown"
        await expect(menu.status).toHaveText('Not live'); // a draft is not on the menu yet
      });
      passOn('draft-dish', restaurant);
    } else {
      await test.step('SUBJECT — refused next to the field, still on the form, nothing typed lost', async () => {
        await expect(menu.input(c.field)).toHaveAccessibleDescription(c.expectedMessage);
        await expect(page.getByRole('heading', { name: 'Add dish' })).toBeVisible();
        for (const [field, v] of Object.entries(values)) {
          if (field !== c.field && v.type === 'text') await expect(menu.input(field)).toHaveValue(v.text);
        }
      });
      await test.step('SUBJECT — no dish was saved: the saved restaurant still has no draft dishes', async () => {
        await menu.open();
        await expect(menu.drafts).toHaveText('No draft dishes.'); // the loaded region's empty-state text
      });
    }
  });
});
