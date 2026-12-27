/** The restaurant's menu and the "Add dish" form (app/src/pages/restaurant.ts, menu() / addDish()). */
import type { Locator, Page } from '@playwright/test';
import type { FieldValue } from '../helpers/types';
import { SiteHeader } from './SiteHeader';

/** Sheet field name → the label on the dish form. */
const LABELS: Readonly<Record<string, string>> = {
  name: 'Dish name',
  description: 'Description',
  price: 'Price ($)',
  category: 'Category',
  photo: 'Photo (optional)',
  allergens: 'Allergens (optional)',
};

export class MenuPage {
  constructor(private readonly page: Page) {}

  async open(): Promise<void> {
    await new SiteHeader(this.page).open('Menu');
  }

  get status(): Locator {
    return this.page.getByLabel('Menu status');
  }

  get banner(): Locator {
    return this.page.getByRole('alert');
  }

  get drafts(): Locator {
    return this.page.getByRole('region', { name: 'Draft dishes' });
  }

  get live(): Locator {
    return this.page.getByRole('region', { name: 'Live dishes' });
  }

  dishIn(area: Locator, name: string): Locator {
    return area.getByRole('article', { name, exact: true });
  }

  /** The "Sold out" tag on a live dish (the switch beside it carries the same words, as its label). */
  soldOutTag(name: string): Locator {
    return this.dishIn(this.live, name).locator('span').filter({ hasText: 'Sold out' });
  }

  async switchSoldOut(name: string): Promise<void> {
    await this.dishIn(this.live, name).getByRole('checkbox', { name: 'Sold out' }).click();
  }

  async publish(): Promise<void> {
    await this.page.getByRole('button', { name: 'Publish menu' }).click();
  }

  // ---- the "Add dish" form ----

  async startAddDish(): Promise<void> {
    await this.page.getByRole('link', { name: 'Add dish' }).click();
  }

  input(field: string): Locator {
    const label = LABELS[field];
    if (!label) throw new Error(`The dish form has no field "${field}"`);
    return this.page.getByLabel(label, { exact: true });
  }

  async fillDish(values: Readonly<Record<string, FieldValue>>): Promise<void> {
    for (const [field, v] of Object.entries(values)) {
      const input = this.input(field);
      if (v.type === 'text') {
        if (field === 'category') await input.selectOption(v.text === '' ? '' : v.text);
        else await input.fill(v.text);
      } else if (v.type === 'file') {
        await input.setInputFiles({ name: v.name, mimeType: 'image/jpeg', buffer: Buffer.alloc(v.bytes, 1) });
      } else if (v.type === 'no-file') {
        await input.setInputFiles([]);
      } else {
        throw new Error(`Dish field "${field}" is not a checkbox`);
      }
    }
  }

  async saveDish(): Promise<void> {
    await this.page.getByRole('button', { name: 'Save dish' }).click();
  }
}
