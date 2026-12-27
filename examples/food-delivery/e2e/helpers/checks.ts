// Small assertions every spec reuses.

import { expect, type Locator } from '@playwright/test';
import type { FieldValue } from './types';

/** Words that must never reach a user: raw errors, stack traces, status codes (e2e/AGENTS.md, "clean errors"). */
const RAW = /Exception|stack|undefined|\bnull\b|\b(400|401|403|404|409|422|500)\b|Something went wrong|schema/i;

/** A refusal must be the app's exact message and clean: never a raw error. */
export async function expectCleanMessage(where: Locator, message: string): Promise<void> {
  await expect(where).toHaveText(message);
  await expect(where).not.toHaveText(RAW);
}

/** Nothing typed is lost: every field still holds what was put in, the refused one too. (Browsers never give a file back.) */
export async function expectKept(input: (field: string) => Locator, values: Readonly<Record<string, FieldValue>>): Promise<void> {
  for (const [field, v] of Object.entries(values)) {
    if (v.type === 'text') await expect(input(field), `${field} is kept`).toHaveValue(v.text);
    if (v.type === 'checkbox') await expect(input(field), `${field} is kept`).toBeChecked({ checked: v.checked });
  }
}

/**
 * Absence, the safe way. "X is not in the list" passes instantly while the list is still loading, so first wait
 * until the list has really loaded (a real row or its empty-state text is showing), then check X is absent.
 *
 *   await expectAbsentAfterLoad(incoming.list, incoming.row(order.number));
 */
export async function expectAbsentAfterLoad(list: Locator, target: Locator): Promise<void> {
  const loaded = list.getByRole('listitem').filter({ hasNotText: 'Loading…' }).first();
  await expect(loaded, 'load anchor: the list has finished loading').toBeVisible();
  await expect(target).toHaveCount(0);
}
