/** A restaurant's page as a customer sees it: the dishes and the cart (app/src/pages/customer.ts, restaurantPage()). */
import type { Locator, Page } from '@playwright/test';

export class RestaurantPage {
  constructor(private readonly page: Page) {}

  /** A dish card: <article aria-label="<dish name>">. */
  dish(name: string): Locator {
    return this.page.getByRole('article', { name, exact: true });
  }

  async add(dish: string, quantity: number): Promise<void> {
    for (let i = 0; i < quantity; i += 1) await this.dish(dish).getByRole('button', { name: 'Add' }).click();
  }

  async removeOne(dish: string): Promise<void> {
    await this.cart.getByRole('button', { name: `Remove one ${dish}` }).click();
  }

  get status(): Locator {
    return this.page.getByText('Open', { exact: true });
  }

  get cart(): Locator {
    return this.page.getByRole('complementary', { name: 'Your cart' });
  }

  /** "Subtotal $31.00" (a test id: the line has no label of its own). */
  get subtotal(): Locator {
    return this.page.getByTestId('cart-subtotal');
  }

  get noteInput(): Locator {
    return this.cart.getByLabel('Note for the restaurant');
  }

  async writeNote(note: string): Promise<void> {
    await this.noteInput.fill(note);
  }

  get checkoutButton(): Locator {
    return this.cart.getByRole('button', { name: 'Checkout' });
  }

  async checkout(): Promise<void> {
    await this.checkoutButton.click();
  }
}
