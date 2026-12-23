/**
 * Checkout: the delivery address, then the card (app/src/pages/customer.ts, checkout()). The card fields live in a
 * separate frame, as with a real payment provider, so they are reached with frameLocator.
 */
import type { Locator, Page } from '@playwright/test';
import type { FieldValue } from '../helpers/types';

/** Sheet field name → the label on the address form. */
const LABELS: Readonly<Record<string, string>> = {
  street: 'Street address',
  apartment: 'Apartment, suite (optional)',
  city: 'City',
  state: 'State',
  zip: 'ZIP code',
};

export const TEST_CARDS = { accepted: '4242424242424242', declined: '4000000000000002' } as const;

export class CheckoutPage {
  private readonly form: Locator;

  constructor(private readonly page: Page) {
    this.form = page.getByRole('form', { name: 'Delivery address' });
  }

  input(field: string): Locator {
    const label = LABELS[field];
    if (!label) throw new Error(`The address form has no field "${field}"`);
    return this.form.getByLabel(label, { exact: true });
  }

  async enterAddress(values: Readonly<Record<string, FieldValue>>): Promise<void> {
    for (const [field, v] of Object.entries(values)) {
      if (v.type !== 'text') throw new Error(`Address field "${field}" takes text`);
      if (field === 'state') await this.input(field).selectOption(v.text);
      else await this.input(field).fill(v.text);
    }
    await this.form.getByRole('button', { name: 'Use this address' }).click();
  }

  /** The fees line that appears once an address is accepted: "Delivery $3.99 · Service fee $1.50". */
  get fees(): Locator {
    return this.page.getByText(/^Delivery \$/);
  }

  get payButton(): Locator {
    return this.page.getByRole('button', { name: /^Pay \$/ });
  }

  async payWith(cardNumber: string): Promise<void> {
    const card = this.page.frameLocator('iframe[title="Secure card payment input frame"]');
    await card.getByLabel('Card number').fill(cardNumber);
    await card.getByLabel('Expiry date').fill('12 / 34');
    await card.getByLabel('Security code').fill('123');
    await this.payButton.click();
  }

  /** The refusal banner of the payment step (role="alert"). */
  get banner(): Locator {
    return this.page.getByRole('alert');
  }

  /** On the confirmation screen: "Order #FK-1001" → "FK-1001". */
  async orderNumber(): Promise<string> {
    const text = await this.page.getByText(/^Order #FK-\d+$/).innerText();
    return text.replace('Order #', '').trim();
  }

  get total(): Locator {
    return this.page.getByTestId('confirmation-total');
  }
}
