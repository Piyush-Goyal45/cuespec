/**
 * E2E-02 · CUSTOMER SIGN UP v2
 *
 * Flow:      web/accounts, workflow "CUSTOMER SIGN UP", version 2 (su2-start → su2-end)
 * Requires:  verified-customer (CUSTOMER SIGN UP v1): the saved customer, whose email is already taken
 * Produces:  nothing
 * Roles:     visitor (actor) · customer (the owner of the email: must not notice anything) · admin
 * Tests:     su2-dup → E2E-02-001
 * Known bugs held red: none.
 */
import { expect, test } from '../../../fixtures';
import { expectCleanMessage, expectKept } from '../../../helpers/checks';
import type { FieldValue } from '../../../helpers/types';
import { AdminCustomersPage } from '../../../pages/AdminPages';
import { InboxPage } from '../../../pages/InboxPage';
import { SignInPage } from '../../../pages/SignInPage';
import { SignUpPage } from '../../../pages/SignUpPage';
import { getPlatformAdmin } from '../../_store/platform-admin.provided';
import { newCustomer, submitSignUp } from './customer-sign-up.golden';

test('E2E-02-001 · email already used: refused with "Sign in instead?", everything typed kept, no second account, no email', { tag: '@env:all' }, async ({ page, actor, saved }) => {
  const owner = await saved.customer();
  // somebody else's name and password, so that overwriting the owner's account would show
  const values: Record<string, FieldValue> = {
    ...newCustomer().values,
    name: { type: 'text', text: 'Robin Vale' },
    password: { type: 'text', text: 'another-pass-2' },
    email: { type: 'text', text: owner.email },
  };
  const form = new SignUpPage(page);

  await test.step('SUBJECT — sign up with an email that already has an account', async () => {
    await submitSignUp(page, values);
    await expectCleanMessage(form.banner, 'An account with this email already exists. Sign in instead?');
  });

  await test.step('SUBJECT — still on the form, everything typed is kept', async () => {
    await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
    await expectKept((field) => form.input(field), values);
  });

  await test.step('AFFECTED — customer: no email of any kind, only the two from their own sign-up', async () => {
    const inbox = new InboxPage(page);
    await inbox.openFor(owner.email);
    await expect(inbox.email('Welcome to Forkful')).toHaveCount(1); // the list has loaded
    await expect(inbox.email('Verify your Forkful email')).toHaveCount(1);
    await expect(inbox.toRecipient).toHaveCount(2);
  });

  await test.step('AFFECTED — customer: their account is untouched, their own password still works', async () => {
    await new SignInPage(await actor('customer')).signIn(owner);
  });

  await test.step('AFFECTED — admin: still one customer with this email, still Verified', async () => {
    const customers = new AdminCustomersPage(await actor('admin', getPlatformAdmin()));
    await customers.open();
    await expect(customers.row(owner.email)).toHaveCount(1);
    await expect(customers.row(owner.email)).not.toContainText('Not verified');
    await expect(customers.row(owner.email)).not.toContainText('Robin Vale');
  });
});
