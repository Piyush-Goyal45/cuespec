/**
 * E2E-03 · RESTAURANT APPLY v1
 *
 * Flow:      web/accounts, workflow "RESTAURANT APPLY", version 1 (ra-start → ends 1.1 approved automatically · 1.2 held
 *            for review · 1.3 the licence registry is down)
 * Requires:  nothing (a restaurant owner without an account)
 * Produces:  auto-approved-restaurant (1.1) · restaurant-in-review (1.2) · nothing (1.3)
 * Roles:     restaurant (actor) · admin
 * Tests:     ra-fill (looper, sheets/restaurant-apply.csv) → E2E-03-001…009 · ra-auto → E2E-03-010 · ra-manual →
 *            E2E-03-011 · ra-down → E2E-03-012
 * Goes on:   E2E-03-010 goes on with the restaurant of E2E-03-001. E2E-03-011 passes its restaurant to E2E-04-001.
 * Known bugs held red: none.
 * Stand-ins: the licence registry answers by the number: FL-1… valid, FL-9… expired, FL-0… unreachable.
 */
import { expect, test } from '../../../fixtures';
import { expectAbsentAfterLoad, expectCleanMessage, expectKept } from '../../../helpers/checks';
import { passOn } from '../../../helpers/relay';
import { openAs } from '../../../helpers/session';
import { caseIds, textOf, valuesFor } from '../../../helpers/sheet';
import { startFrom } from '../../../helpers/start';
import type { RestaurantLogin } from '../../../helpers/types';
import { AdminPartnerPage, AdminPartnersPage } from '../../../pages/AdminPages';
import { PartnerApplicationPage, STEP_NAMES, stepOf } from '../../../pages/PartnerApplicationPage';
import { RestaurantHomePage } from '../../../pages/RestaurantHomePage';
import { SignInPage } from '../../../pages/SignInPage';
import { getPlatformAdmin } from '../../_store/platform-admin.provided';
import { APPLY_SHEET, applicantOf, applyRestaurantAutoApproved, applyRestaurantHeldForReview, newApplication, submitApplication } from './restaurant-apply.golden';

// ---- ra-fill: one test per sheet row ------------------------------------------------------------------------------
const IDS = caseIds(APPLY_SHEET, '03', [10, 11, 12]); // the numbers of the tests below
APPLY_SHEET.cases.forEach((c, i) => {
  const id = IDS[i]!;
  const title =
    c.expected === 'accepted'
      ? `${id} · ${c.id} — submitted: the restaurant has its own page, with "Application submitted" in the history`
      : `${id} · ${c.id} — refused on its own step: "${c.expectedMessage}", nothing typed lost, no account`;

  test(title, { tag: '@env:all' }, async ({ page, actor }) => {
    const values = valuesFor(APPLY_SHEET, c, '03');
    const application = new PartnerApplicationPage(page);

    await test.step(`SUBJECT — apply with ${c.field === '-' ? 'the baseline' : `${c.field} = "${c.value}"`}`, async () => {
      await submitApplication(page, values);
    });

    if (c.expected === 'accepted') {
      const login = applicantOf(values);
      await test.step('SUBJECT — the application is in', async () => {
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(login.restaurantName);
        await expect(new RestaurantHomePage(page).history).toContainText('Application submitted');
      });
      await test.step('SUBJECT — the new account works: sign in through the screen, in another browser', async () => {
        const elsewhere = await actor('the same owner, new browser');
        await new SignInPage(elsewhere).signIn(login);
        await expect(elsewhere.getByRole('heading', { level: 1 })).toHaveText(login.restaurantName);
      });
      passOn('ra-fill', login);
      return;
    }

    await test.step('SUBJECT — back on the step with the problem, with its message; nothing typed is lost', async () => {
      await expect(application.currentStep).toHaveText(`${stepOf(c.field) + 1}. ${STEP_NAMES[stepOf(c.field)]}`);
      await expect(application.input(c.field)).toHaveAccessibleDescription(c.expectedMessage);
      await expectKept((field) => application.input(field), values);
    });

    await test.step('SUBJECT — no account was made: this email can\'t sign in', async () => {
      const door = new SignInPage(await actor('the same owner, new browser'));
      await door.submit({ email: textOf(values, 'email'), password: textOf(values, 'password') });
      await expectCleanMessage(door.banner, "That email and password don't match.");
    });
  });
});

// ---- ra-auto ------------------------------------------------------------------------------------------------------
test('E2E-03-010 · licence checks out: live straight away, menu unlocked, admin sees Approved (auto) and nothing to review', { tag: '@env:all' }, async ({ page, actor }) => {
  const restaurant = await startFrom<RestaurantLogin>(
    'ra-fill',
    'an application with a valid licence, just submitted',
    async () => applyRestaurantAutoApproved(page),
    async (given) => openAs(page, given),
  );

  await test.step('SUBJECT — restaurant: "You\'re live! Add your menu." and the menu is open', async () => {
    const home = new RestaurantHomePage(page);
    await home.open();
    await expect(home.status).toHaveText("You're live! Add your menu.");
    await expect(home.menuLink).toBeVisible();
  });

  await test.step('AFFECTED — admin: Approved (auto) under All partners, not in the review queue', async () => {
    const partners = new AdminPartnersPage(await actor('admin', getPlatformAdmin()));
    await partners.openTab('All partners', restaurant.restaurantName);
    await expect(partners.row('All partners', restaurant.restaurantName)).toContainText('Approved (auto)');
    await partners.openTab('Review queue', restaurant.restaurantName);
    await expectAbsentAfterLoad(partners.list('Review queue'), partners.row('Review queue', restaurant.restaurantName));
  });
});

// ---- ra-manual ----------------------------------------------------------------------------------------------------
test('E2E-03-011 · licence flagged: "Under review", menu locked, in the admin\'s queue with the registry\'s reason', { tag: '@env:all' }, async ({ page, actor }) => {
  const restaurant = await test.step('SUBJECT — apply with an expired licence', async () => applyRestaurantHeldForReview(page));

  await test.step('SUBJECT — restaurant: under review, the menu is still locked', async () => {
    const home = new RestaurantHomePage(page);
    await expect(home.status).toHaveText("Under review — we'll email you within 2 working days");
    await expect(page.getByText('Your menu unlocks once your restaurant is approved.')).toBeVisible();
    await expect(home.menuLink).toHaveCount(0);
  });

  await test.step('AFFECTED — admin: in the review queue, with "Licence expired"', async () => {
    const admin = await actor('admin', getPlatformAdmin());
    await new AdminPartnersPage(admin).openFromQueue(restaurant.restaurantName);
    await expect(new AdminPartnerPage(admin).status).toHaveText('Under review');
    await expect(new AdminPartnerPage(admin).registrySays).toHaveText('Licence expired');
  });

  passOn('restaurant-in-review', restaurant);
});

// ---- ra-down ------------------------------------------------------------------------------------------------------
test('E2E-03-012 · licence registry down: refused in place, nothing typed lost, nothing in the admin\'s queue', { tag: '@env:all' }, async ({ page, actor }) => {
  const { values, login } = newApplication('unreachable');
  const application = new PartnerApplicationPage(page);

  await test.step('SUBJECT — submit while the registry can\'t be reached', async () => {
    await submitApplication(page, values);
    await expectCleanMessage(application.banner, "We couldn't check your licence right now. Please try again in a few minutes.");
  });

  await test.step('SUBJECT — still on the form, everything typed is kept', async () => {
    await expect(page.getByRole('heading', { name: 'Partner with us' })).toBeVisible();
    await expectKept((field) => application.input(field), values);
  });

  await test.step('AFFECTED — admin: no such restaurant anywhere', async () => {
    const partners = new AdminPartnersPage(await actor('admin', getPlatformAdmin()));
    for (const tab of ['Review queue', 'All partners'] as const) {
      await partners.openTab(tab, login.restaurantName);
      await expectAbsentAfterLoad(partners.list(tab), partners.row(tab, login.restaurantName));
    }
  });
});
