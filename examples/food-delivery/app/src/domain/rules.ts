// Forkful's business rules and every message a user can read. One place, so the tests and the canvas sheets can
// be checked against it (CueSpec: "coverage = what a QA imagines ∪ what the code enforces" — this file is the
// second list).

import type { Address, RestaurantApplication } from './types';

export const DELIVERY_FEE = 399; // cents
export const SERVICE_FEE = 150;
export const MINIMUM_ORDER = 1500;
export const COURIER_PAYOUT = 625;
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

export const money = (cents: number): string => `$${(cents / 100).toFixed(2)}`;

export const STATES: Record<string, string> = {
  CA: 'California',
  IL: 'Illinois',
  NY: 'New York',
  TX: 'Texas',
  WA: 'Washington',
  AK: 'Alaska',
};

/** Which three-digit ZIP prefixes belong to which state (enough for the demo). */
const ZIP_RANGES: [number, number, string][] = [
  [100, 149, 'NY'],
  [600, 629, 'IL'],
  [750, 799, 'TX'],
  [900, 961, 'CA'],
  [980, 994, 'WA'],
  [995, 999, 'AK'],
];

export function stateOfZip(zip: string): string | undefined {
  const prefix = Number(zip.slice(0, 3));
  return ZIP_RANGES.find(([lo, hi]) => prefix >= lo && prefix <= hi)?.[2];
}

/** Forkful delivers in Illinois and New York only. */
export const deliversTo = (zip: string): boolean => ['IL', 'NY'].includes(stateOfZip(zip) ?? '');

const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

export function checkSignUp(input: {
  name: string;
  email: string;
  phone: string;
  password: string;
  terms: boolean;
}): Record<string, string> {
  const e: Record<string, string> = {};
  if (!input.name.trim()) e.name = 'Enter your name';
  if (!EMAIL.test(input.email.trim())) e.email = 'Enter a valid email address';
  if (input.phone.replace(/\D/g, '').length !== 10) e.phone = 'Enter a 10-digit phone number';
  if (input.password.length < 8) e.password = 'Use at least 8 characters';
  else if (!/\d/.test(input.password)) e.password = 'Include at least one number';
  if (!input.terms) e.terms = 'Accept the Terms to continue';
  return e;
}

/** The restaurant application has five steps; each problem names the step it belongs to. */
export const APPLICATION_STEPS = ['Business', 'Address', 'Food licence', 'Bank details', 'Review'] as const;

export function checkApplication(a: RestaurantApplication): { fields: Record<string, string>; step?: number } {
  const f: Record<string, string> = {};
  const stepOf: Record<string, number> = {};
  const add = (field: string, step: number, message: string): void => {
    f[field] = message;
    stepOf[field] = step;
  };
  // 0 · Business
  if (!a.businessName.trim()) add('businessName', 0, 'Enter the business name');
  if (a.phone.replace(/\D/g, '').length !== 10) add('phone', 0, 'Enter a 10-digit phone number');
  if (!a.opens || !a.closes) add('closes', 0, 'Enter your opening hours');
  else if (a.closes <= a.opens) add('closes', 0, 'Closing time must be after opening time');
  // 1 · Address
  if (!a.street.trim()) add('street', 1, 'Enter the street address');
  if (!a.city.trim()) add('city', 1, 'Enter the city');
  if (!a.state) add('state', 1, 'Choose a state');
  if (!/^\d{5}$/.test(a.zip)) add('zip', 1, 'Enter a 5-digit ZIP code');
  else if (a.state && stateOfZip(a.zip) !== a.state)
    add('zip', 1, `That ZIP code isn't in ${STATES[a.state] ?? a.state}`);
  // 2 · Food licence
  if (!a.licenceNumber.trim()) add('licenceNumber', 2, 'Enter your food licence number');
  if (!a.licenceFile) add('licenceFile', 2, 'Upload your food licence');
  else if (a.licenceFileBytes > MAX_PHOTO_BYTES) add('licenceFile', 2, 'Files must be under 5 MB');
  // 3 · Bank details
  if (!/^\d{9}$/.test(a.routingNumber)) add('routingNumber', 3, 'Enter the 9-digit routing number');
  if (!/^\d{4,17}$/.test(a.accountNumber)) add('accountNumber', 3, 'Enter the account number (4 to 17 digits)');
  if (!a.billingAddress.trim()) add('billingAddress', 3, 'Enter the billing address');
  const steps = Object.values(stepOf);
  return { fields: f, step: steps.length ? Math.min(...steps) : undefined };
}

/**
 * The licence registry is an outside service. Forkful talks to a STAND-IN for it (CueSpec: replace only the
 * external service, at its boundary). The stand-in answers by the number's prefix:
 *   FL-1…  valid        → auto-approve
 *   FL-9…  expired      → manual review, with the registry's reason
 *   FL-0…  unreachable  → the registry is down
 *   other  not found    → manual review
 */
export function askLicenceRegistry(licence: string): 'valid' | 'unreachable' | { flagged: string } {
  const n = licence.trim().toUpperCase();
  if (n.startsWith('FL-1')) return 'valid';
  if (n.startsWith('FL-0')) return 'unreachable';
  if (n.startsWith('FL-9')) return { flagged: 'Licence expired' };
  return { flagged: 'Licence number not found' };
}

export function checkDish(d: {
  name: string;
  price: string;
  category: string;
  photoBytes: number;
}): Record<string, string> {
  const e: Record<string, string> = {};
  if (!d.name.trim()) e.name = 'Name the dish';
  const price = d.price.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(price)) {
    e.price = /^\d+\.\d{3,}$/.test(price) ? 'Use dollars and cents (for example 12.50)' : 'Enter a price';
  } else if (Number(price) <= 0) e.price = 'Price must be more than $0';
  if (!d.category) e.category = 'Choose a category';
  if (d.photoBytes > MAX_PHOTO_BYTES) e.photo = 'Photos must be under 5 MB';
  return e;
}

export function checkAddress(a: Address): Record<string, string> {
  const e: Record<string, string> = {};
  if (!a.street.trim()) e.street = 'Enter the street address';
  if (a.apartment.length > 40) e.apartment = 'Use 40 characters or fewer';
  if (!a.city.trim()) e.city = 'Enter the city';
  if (!a.state) e.state = 'Choose a state';
  if (!/^\d{5}$/.test(a.zip)) e.zip = 'Enter a 5-digit ZIP code';
  else if (!deliversTo(a.zip)) e.zip = "Sorry, we don't deliver to this address yet";
  return e;
}

/** Test cards, as a payment provider's sandbox would have them. */
export function chargeCard(card: { number: string; expiry: string; cvc: string }): 'ok' | 'declined' | string {
  const number = card.number.replace(/\s/g, '');
  if (!/^\d{16}$/.test(number)) return 'Check the card number';
  if (!/^\d{2}\s?\/\s?\d{2}$/.test(card.expiry)) return 'Check the expiry date';
  if (!/^\d{3,4}$/.test(card.cvc)) return 'Check the security code';
  if (number === '4000000000000002') return 'declined';
  return 'ok';
}

export function checkDeliveryCode(typed: string, expected: string): string | null {
  if (!typed) return 'Enter the delivery code';
  if (!/^\d{4}$/.test(typed)) return 'Enter all 4 digits';
  if (typed !== expected) return "That code doesn't match. Ask the customer to check the app.";
  return null;
}
