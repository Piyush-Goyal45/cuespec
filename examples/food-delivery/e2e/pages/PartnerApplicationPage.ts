/**
 * "Partner with us": the five-step restaurant application (app/src/pages/restaurant.ts, partner()).
 * Only the current step is shown, so filling walks the steps in order with "Continue".
 */
import type { Locator, Page } from '@playwright/test';
import type { FieldValue } from '../helpers/types';
import { SiteHeader } from './SiteHeader';

/** Field → [step index, label]. Steps: 0 Business · 1 Address · 2 Food licence · 3 Bank details · 4 Review. */
const FIELDS: Readonly<Record<string, readonly [number, string]>> = {
  businessName: [0, 'Business name'],
  ownerName: [0, 'Your name'],
  email: [0, 'Email'],
  password: [0, 'Password'],
  phone: [0, 'Business phone'],
  opens: [0, 'Opens at'],
  closes: [0, 'Closes at'],
  street: [1, 'Street address'],
  city: [1, 'City'],
  state: [1, 'State'],
  zip: [1, 'ZIP code'],
  licenceNumber: [2, 'Food licence number'],
  licenceFile: [2, 'Licence document'],
  routingNumber: [3, 'Routing number'],
  accountNumber: [3, 'Account number'],
  billingAddress: [3, 'Billing address'],
};
/** The step a field is on (0 = Business). */
export function stepOf(field: string): number {
  const f = FIELDS[field];
  if (!f) throw new Error(`The application has no field "${field}"`);
  return f[0];
}
export const STEP_NAMES = ['Business', 'Address', 'Food licence', 'Bank details', 'Review'] as const;

export class PartnerApplicationPage {
  constructor(private readonly page: Page) {}

  /** Signed out: home → header "Partner with us". */
  async open(): Promise<void> {
    await this.page.goto('/');
    await new SiteHeader(this.page).open('Partner with us');
  }

  input(field: string): Locator {
    const f = FIELDS[field];
    if (!f) throw new Error(`The application has no field "${field}"`);
    return this.page.getByLabel(f[1], { exact: true });
  }

  /** The step the form is showing, e.g. "2. Address". */
  get currentStep(): Locator {
    return this.page.getByRole('list', { name: 'Application steps' }).locator('[aria-current="step"]');
  }

  /** Fill every step in order, then submit on the Review step. */
  async fillAndSubmit(values: Readonly<Record<string, FieldValue>>): Promise<void> {
    for (let step = 0; step < 4; step += 1) {
      for (const [field, v] of Object.entries(values)) {
        if (FIELDS[field]?.[0] !== step) continue;
        await this.put(field, v);
      }
      await this.page.getByRole('button', { name: 'Continue' }).click();
    }
    await this.page.getByRole('button', { name: 'Submit application' }).click();
  }

  private async put(field: string, v: FieldValue): Promise<void> {
    const input = this.input(field);
    if (v.type === 'text') {
      if (field === 'state') await input.selectOption(v.text);
      else await input.fill(v.text);
    } else if (v.type === 'file') {
      await input.setInputFiles({ name: v.name, mimeType: 'image/jpeg', buffer: Buffer.alloc(v.bytes, 1) });
    } else if (v.type === 'no-file') {
      await input.setInputFiles([]);
    } else {
      throw new Error(`Application field "${field}" is not a checkbox`);
    }
  }

  get banner(): Locator {
    return this.page.getByRole('alert');
  }
}
