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
 *   - REFUSED rows use the Store restaurant: a refused dish changes nothing, so the Store stays clean.
 *   - The ACCEPTED row mints a fresh restaurant: a saved dish changes a restaurant for good, and the Store
 *     restaurant must keep an empty menu for every other test (rule: "dirties it → mint on the spot").
 */
import { expect, test } from '../../../fixtures';
import { readSheet, textOf, valuesFor } from '../../../helpers/sheet';
import { MenuPage } from '../../../pages/MenuPage';
import { SignInPage } from '../../../pages/SignInPage';
import { applyRestaurantAutoApproved } from '../accounts/restaurant-apply.golden';

const SHEET = readSheet('menu', 'sheets/dish.csv');

SHEET.cases.forEach((c, i) => {
  const id = `E2E-10-${String(i + 1).padStart(3, '0')}`;
  const title =
    c.expected === 'accepted'
      ? `${id} · ${c.id} — saved under Draft dishes with its exact name, price and category`
      : `${id} · ${c.id} — refused in place: "${c.expectedMessage}", nothing typed lost, no dish saved`;

  test(title, { tag: '@env:all' }, async ({ page, cast }) => {
    const values = valuesFor(SHEET, c, '10');
    const menu = new MenuPage(page);

    await test.step(
      c.expected === 'accepted' ? 'SETUP — a fresh approved restaurant (RESTAURANT APPLY v1.1 golden)' : 'SETUP — sign in as the Store restaurant',
      async () => {
        if (c.expected === 'accepted') await applyRestaurantAutoApproved(page);
        else await new SignInPage(page).signIn(cast.restaurant);
      },
    );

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
    } else {
      await test.step('SUBJECT — refused next to the field, still on the form, nothing typed lost', async () => {
        await expect(menu.input(c.field)).toHaveAccessibleDescription(c.expectedMessage);
        await expect(page.getByRole('heading', { name: 'Add dish' })).toBeVisible();
        for (const [field, v] of Object.entries(values)) {
          if (field !== c.field && v.type === 'text') await expect(menu.input(field)).toHaveValue(v.text);
        }
      });
      await test.step('SUBJECT — no dish was saved: the Store restaurant still has no draft dishes', async () => {
        await menu.open();
        await expect(menu.drafts).toHaveText('No draft dishes.'); // the loaded region's empty-state text
      });
    }
  });
});
