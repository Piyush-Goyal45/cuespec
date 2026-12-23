/**
 * GOLDENS — ADD DISH v1 and PUBLISH MENU v1 (flow: web/menu). Always through the UI, in both setup modes.
 *
 *   addDish()        ADD DISH v1     → draft-dish
 *   publishMenu()    PUBLISH MENU v1 → active-menu
 *
 * The reacher that rebuilds "a live menu" is in menu.reach.ts.
 */
import { expect, type Page } from '@playwright/test';
import type { FieldValue } from '../../../helpers/types';
import { MenuPage } from '../../../pages/MenuPage';

export interface Dish {
  readonly name: string;
  readonly price: string; // as typed, e.g. "12.50"
  readonly category: 'Starters' | 'Mains' | 'Desserts' | 'Drinks';
}

export const PAD_THAI: Dish = { name: 'Pad Thai', price: '12.50', category: 'Mains' };
export const SPRING_ROLLS: Dish = { name: 'Spring rolls', price: '6.00', category: 'Starters' };

const text = (t: string): FieldValue => ({ type: 'text', text: t });

/** Menu → Add dish → fill → Save. The dish lands under Draft dishes. */
export async function addDish(page: Page, dish: Dish): Promise<void> {
  const menu = new MenuPage(page);
  await menu.open();
  await menu.startAddDish();
  await menu.fillDish({ name: text(dish.name), price: text(dish.price), category: text(dish.category) });
  await menu.saveDish();
  await expect(menu.dishIn(menu.drafts, dish.name)).toBeVisible();
}

/** Menu → Publish menu. Every draft dish goes live. */
export async function publishMenu(page: Page): Promise<void> {
  const menu = new MenuPage(page);
  await menu.open();
  await menu.publish();
  await expect(menu.status).toHaveText('Live');
}
