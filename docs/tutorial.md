# Playwright in 15 minutes, with the Forkful tests

A short, hands-on start. You run real tests against the Forkful site, then read three of them line by line.
No testing background needed.

## 1. What Playwright does

Playwright opens a real browser and uses a website the way a person would: it clicks, types and reads the
screen. A **test** is a list of those actions, plus **checks** ("the page should say Total $36.49"). If a check
fails, the test is **red**: either the site is wrong, or the test is.

## 2. Run it and watch

The tests use the Forkful example website, so install that first. (This is only for the tutorial. For your own app you
never need Forkful.) Run the lines one by one; they work in PowerShell and in bash.

```bash
cd examples/food-delivery/app
npm install                       # the website
cd ../e2e
npm install                       # the tests
npx playwright install chromium
npx playwright test --ui
```

A window opens:

- **Left:** every test. Press ▶ next to one.
- **Middle:** a picture of the page at each step. Click a step to jump to that moment.
- **Bottom:** what Playwright did and any error.

You don't start the site yourself: the config starts it.

Pick any test: each one makes what it needs. The first one that needs a saved account takes a few seconds longer, because
it makes that account.

## 3. Five words you need

| Word | Means | Example |
| --- | --- | --- |
| `test` | one scenario, with a name | `test('E2E-30-001 · accepted …', async ({ page }) => { … })` |
| `page` | one browser tab | `page.goto('/')` |
| locator | how to find something on the page, **the way a user would** | `page.getByRole('button', { name: 'Accept' })` |
| action | do something to it | `.click()`, `.fill('12 Elm St')`, `.selectOption('IL')` |
| `expect` | a check that waits until it's true or times out | `await expect(status).toHaveText('New')` |

`await` in front of each line means "wait for this to finish before the next one". Every browser action needs it.

**Find things by what people see**, never by hidden code names:

```ts
page.getByRole('button', { name: 'Save dish' })   // a button labelled "Save dish"
page.getByLabel('Street address')                 // the box with that label
page.getByText('No orders here yet.')             // visible text
```

If a test can't find the button by its label, a screen-reader user can't either. That is a real bug.

## 4. How our tests are organised

Six kinds of file, each with one job:

| File | Job | Example |
| --- | --- | --- |
| **Spec** `NN-…-vN.spec.ts` | the tests for one flow version, and nothing but checks | `30-accept-order-v1.spec.ts` |
| **Golden** `….golden.ts` | the one copy of a happy path, reused by everyone | `acceptOrder()`, `payForCart()` |
| **Reacher** `….reach.ts` | builds a starting point fresh, through the API or the screens | `buildPlacedOrder()` |
| **Page object** `pages/…` | how to use one screen; no checks | `KitchenOrdersPage.accept(20)` |
| **Store** `_store/…` | accounts saved by the test that proved them | `saved.customer()` |
| **Fixtures** `fixtures/index.ts` | what every test gets for free | `page`, `saved`, `actor` |

Each test is split into named **steps**, so a red tells you at a glance where it broke:

- `SETUP —` getting to the starting point (folds into one line in UI mode; `SETUP (api)` or `SETUP (ui)` says how,
  `SETUP (goes on)` means it took over what the test above it made)
- `SUBJECT —` the thing being tested
- `AFFECTED —` what **other people** should now see

## 5. Read one: the kitchen accepts an order

From [`30-accept-order-v1.spec.ts`](../examples/food-delivery/e2e/specs/web/order-handling/30-accept-order-v1.spec.ts), shortened:

```ts
test('E2E-30-001 · accepted with 20 min: …', async ({ page, actor, saved }) => {
```

The name starts with the id that also sits on the canvas step, and it says the **result**, not the action.
`page` is the customer's browser. `actor` opens a browser for someone else. `saved` holds the saved accounts.

```ts
  const kitchenPage = await actor('restaurant');
```

A **second browser** for the restaurant: a different person on a different computer.

```ts
  const order = await startFrom('placed-order', 'a placed order',
    async () => buildPlacedOrder(page, kitchenPage, customer),   // a fresh one
    async (given) => { … },                                      // or: sign in as the people of the one passed on
  );
```

The starting point. In a parallel run (`npm run parallel`) this test goes on with the order that the checkout test just paid for. On its own, like
now, nobody passed one on, so it makes one: a new restaurant with a menu, then the customer orders from it. The other two
tests in this file always make their own, because accepting an order uses it up. Nothing is typed into the database.

`buildPlacedOrder` can build it two ways ([`checkout.reach.ts`](../examples/food-delivery/e2e/specs/web/checkout/checkout.reach.ts)):
everything through the site's own API (the default), or by clicking through every screen. An API shortcut is only allowed
for a step that has its own UI test. That's the "parity" rule. Try both and compare in UI mode:

```bash
npx playwright test -g "E2E-30-001"                  # API-setup mode: the step reads "SETUP (api)"
# full-UI mode: "SETUP (ui)", every click visible
E2E_SETUP=ui npx playwright test -g "E2E-30-001"            # bash
$env:E2E_SETUP="ui"; npx playwright test -g "E2E-30-001"    # PowerShell
```

```ts
  await test.step('SUBJECT — the restaurant … accepts it with 20 minutes', async () => {
    await kitchen.openIncoming(order.number);
    await kitchen.accept(20);
  });
```

The thing under test. The page object hides *how* (open Orders, click the order, pick 20 minutes, press Accept),
so the spec reads like the flow on the canvas.

```ts
  await test.step('SUBJECT — restaurant: present in Preparing, gone from Incoming', async () => {
    await expect(kitchen.row('Preparing', order.number)).toContainText('Preparing (20 min)');
    await kitchen.openTab('Incoming');
    await expectAbsentAfterLoad(kitchen.list('Incoming'), kitchen.row('Incoming', order.number));
  });
```

Checking it **moved**: present in one tab, gone from the other. `expectAbsentAfterLoad` waits for the list to
finish loading first. A plain "not there" check passes instantly on a list that is still loading.

```ts
  await test.step('AFFECTED — customer: "Preparing — ready in about 20 min" and the notice', async () => {
    await orders.open();
    await expect(orders.row(order.number)).toContainText('Preparing — ready in about 20 min');
    …
```

The other person. An action is only done when **everyone** it affects sees the right thing.

## 6. Read one: a declined card

From [`21-checkout-v1.spec.ts`](../examples/food-delivery/e2e/specs/web/checkout/21-checkout-v1.spec.ts), test `E2E-21-007`:

```ts
await checkout.payWith(TEST_CARDS.declined);
await expectCleanMessage(checkout.banner, 'Your card was declined. Try another card.');
await expectKept((field) => checkout.input(field), address);       // the address is kept
await new SiteHeader(page).openCart();                             // the cart is kept: open it and look
await expect(shop.subtotal).toHaveText('Subtotal $31.00');
```

A "bad path" test checks three things:

1. It is **refused**, with the app's exact words.
2. The message is **clean**: no error codes or crash text (`expectCleanMessage`).
3. **Nothing is lost**: what the person typed is still there.

Then it checks that the restaurant got nothing, so no half-made order leaked through.

## 7. Read one: one test per row of a sheet

From [`01-customer-sign-up-v1.spec.ts`](../examples/food-delivery/e2e/specs/web/accounts/01-customer-sign-up-v1.spec.ts). The sign-up
form's cases live in a spreadsheet next to the flow,
[`customer-signup.csv`](../examples/food-delivery/data/canvas/web/sections/accounts/sheets/customer-signup.csv):

```
id,field,value,kind,expected,expectedMessage
baseline,name,Sam Rivera,positive-baseline,accepted,
…
empty-name,name,,empty-required,refused,Enter your name
short-phone,phone,555-01,boundary,refused,Enter a 10-digit phone number
```

The `baseline` rows are one valid form. The `golden` row is that form, unchanged. Each of the others changes **one** field, so
when it is refused you know exactly why. The spec turns each row into its own test:

```ts
const IDS = caseIds(SIGN_UP_SHEET, '01', [9]);   // 9 is the number of the other test in this file
SIGN_UP_SHEET.cases.forEach((c, i) => {
  const id = IDS[i]!;
  test(`${id} · ${c.id} — …`, async ({ page, actor }) => {
    await submitSignUp(page, valuesFor(SIGN_UP_SHEET, c, '01'));
    …
    await expect(form.input(c.field)).toHaveAccessibleDescription(c.expectedMessage);
```

Add a row at the end of the sheet and you get a new test, with no new code. Put its id on the card too (`specRef`). The card on the canvas names the same sheet,
and Compare shows which rows changed, so the person reviewing the flow and the test work from the same cases.

`toHaveAccessibleDescription` reads the error the way a screen reader does: it is the message linked to that
exact field, not just text somewhere on the page.

## 8. Tools worth knowing

| Command | What for |
| --- | --- |
| `npx playwright test --ui` | watch and re-run tests (start here) |
| `npx playwright test -g "E2E-21-007"` | run one test by its id |
| `npx playwright test --headed` | see the browser while it runs |
| `npm run parallel` | many tests at once: shows which test unlocks which, asks, then runs ([how it works](05-writing-web-tests.md#running-tests-in-parallel)) |
| `npx playwright show-report` | the last run's report; click a test, then **Trace** to replay it |
| `npx playwright codegen localhost:5300` | click around and Playwright writes the locators for you |

## 9. Where to go next

- Try it: add a row to [`dish.csv`](../examples/food-delivery/data/canvas/web/sections/menu/sheets/dish.csv)
  (a price of `-5`) and find its new test in UI mode. Is it red or green, and is the app right?
- The rules behind every choice above: [05 — Writing web tests](05-writing-web-tests.md).
- Playwright's own guide: [playwright.dev/docs/intro](https://playwright.dev/docs/intro).
