/**
 * E2E-01 · CUSTOMER SIGN UP v1
 *
 * Flow:      web/accounts, workflow "CUSTOMER SIGN UP", version 1 (su-start → su-end)
 * Requires:  nothing (a visitor)            Produces: verified-customer
 * Roles:     visitor (actor) · admin (sees the new customer, or no customer at all)
 * Tests:     su-fill (looper, sheets/customer-signup.csv) → E2E-01-001…008 · su-verify → E2E-01-009
 * Goes on:   E2E-01-009 verifies the customer E2E-01-001 signed up, and saves them (specs/_store/saved-accounts.store.ts).
 * Reach:     su-open (home → header "Sign up") is driven inside every test, never tested on its own.
 * Known bugs held red: none.
 *
 * The looper reads the flow's own sheet, so the canvas and the tests read the SAME rows. Each row is the baseline
 * with ONE field changed, and each row is its own test: one red row never hides the others.
 */
import { expect, test } from '../../../fixtures';
import { expectKept } from '../../../helpers/checks';
import { passOn } from '../../../helpers/relay';
import { caseIds, textOf, valuesFor } from '../../../helpers/sheet';
import { startFrom } from '../../../helpers/start';
import type { Login } from '../../../helpers/types';
import { AdminCustomersPage } from '../../../pages/AdminPages';
import { HomePage } from '../../../pages/HomePage';
import { InboxPage } from '../../../pages/InboxPage';
import { SignInPage } from '../../../pages/SignInPage';
import { SignUpPage } from '../../../pages/SignUpPage';
import { getPlatformAdmin } from '../../_store/platform-admin.provided';
import { saveCustomer } from '../../_store/saved-accounts.store';
import { buildUnverifiedCustomer } from './accounts.reach';
import { SIGN_UP_SHEET, customerOf, submitSignUp, verifyEmail } from './customer-sign-up.golden';

// ---- su-fill: one test per sheet row --------------------------------------------------------------------------
const IDS = caseIds(SIGN_UP_SHEET, '01', [9]); // the numbers of the tests below
SIGN_UP_SHEET.cases.forEach((c, i) => {
  const id = IDS[i]!;
  const title =
    c.expected === 'accepted'
      ? `${id} · ${c.id} — accepted: "Check your email" shown, account waiting for verification`
      : `${id} · ${c.id} — refused in place: "${c.expectedMessage}", everything typed kept, no account`;

  test(title, { tag: '@env:all' }, async ({ page, actor }) => {
    const values = valuesFor(SIGN_UP_SHEET, c, '01');
    const email = textOf(values, 'email');
    const form = new SignUpPage(page);

    await test.step(`SUBJECT — sign up with ${c.field === '-' ? 'the baseline' : `${c.field} = "${c.value}"`}`, async () => {
      await submitSignUp(page, values);
    });

    if (c.expected === 'accepted') {
      await test.step('SUBJECT — the "Check your email" screen names the address', async () => {
        await expect(form.checkEmailHeading).toBeVisible();
        await expect(page.getByRole('main')).toContainText(email);
      });
    } else {
      await test.step('SUBJECT — refused next to the field, nothing typed is lost', async () => {
        await expect(form.input(c.field)).toHaveAccessibleDescription(c.expectedMessage);
        await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible(); // still on the form
        await expectKept((field) => form.input(field), values);
        await expect(page.getByRole('link', { name: 'Terms of use (version 3)' })).toBeVisible();
      });
    }

    await test.step(`AFFECTED — admin: ${c.expected === 'accepted' ? 'the customer is listed as Not verified' : 'no customer with this email'}`, async () => {
      const admin = await actor('admin', getPlatformAdmin());
      const customers = new AdminCustomersPage(admin);
      await customers.open();
      if (c.expected === 'accepted') {
        await expect(customers.row(email)).toContainText('Not verified');
      } else {
        // Load anchor first: the Customers table renders only after its data arrives, so its header proves the
        // list is loaded. Checking absence before that would pass on an empty, still-loading page.
        await expect(admin.getByRole('columnheader', { name: 'Email' })).toBeVisible();
        await expect(customers.row(email)).toHaveCount(0);
      }
    });

    if (c.expected === 'accepted') passOn('su-fill', customerOf(values));
  });
});

// ---- su-verify ------------------------------------------------------------------------------------------------
test('E2E-01-009 · verified: lands signed in with the first name, "Welcome" email sent, admin sees Verified', { tag: '@env:all' }, async ({ page, actor }) => {
  const login = await startFrom<Login>('su-fill', 'a customer who just signed up', async () => buildUnverifiedCustomer(page));

  await test.step('SUBJECT — open the verification email and click "Verify my email"', async () => {
    await verifyEmail(page, login);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hungry, Sam?');
    await expect(new HomePage(page).searchbox).toBeVisible();
  });

  await test.step('SUBJECT — a second email, "Welcome to Forkful", arrives', async () => {
    const inbox = new InboxPage(page);
    await inbox.openFor(login.email);
    await expect(inbox.email('Welcome to Forkful')).toHaveCount(1);
    await expect(inbox.email('Welcome to Forkful')).toContainText('Welcome, Sam! Your account is ready.');
  });

  await test.step('AFFECTED — admin: the customer is listed as Verified', async () => {
    const admin = await actor('admin', getPlatformAdmin());
    const customers = new AdminCustomersPage(admin);
    await customers.open();
    await expect(customers.row(login.email)).toContainText('Verified');
    await expect(customers.row(login.email)).not.toContainText('Not verified');
  });

  await test.step('SUBJECT — the new account works: sign in through the screen, in another browser', async () => {
    const elsewhere = await actor('the same customer, new browser');
    await new SignInPage(elsewhere).signIn(login);
    await expect(elsewhere.getByRole('heading', { level: 1 })).toHaveText('Hungry, Sam?');
  });

  saveCustomer(login);
});
