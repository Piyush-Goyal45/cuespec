# Example: Forkful (food delivery)

A made-up marketplace used to show the method end to end. It has three parts:

- **`app/`**: a small, working Forkful website (customer, restaurant, admin, and the courier in the browser).
  See [app/README.md](app/README.md).
- **`data/`**: the flows, open in the canvas.
- **`e2e/`**: example Playwright tests for the site, written the CueSpec way. Five specs, not full coverage:
  each one shows a different pattern.

| Party | App |
| --- | --- |
| customer | web: browse, cart, checkout, follow the order |
| restaurant | web: apply, menu, accept / reject, mark ready |
| courier | **phone** (Flutter): apply, go online, accept offers, pick up, deliver |
| admin | web: review restaurants, invite and approve couriers |

## The flows: `data/`

9 sections, 123 nodes, 2 canvases. Open them:

```bash
npm install          # from the repo root
npm run dev          # → http://localhost:5290
```

| Canvas | Sections (spine order) | Shows |
| --- | --- | --- |
| Web App | Accounts & Onboarding → Cast Store → Menu Management → Cart & Checkout → Order Handling | loopers with sheets, auto vs manual branches, an outside service failing, a provided admin Store, a resubmit as its own state, exact money, versions per source state, the block layout |
| Courier App | Courier Onboarding → Dispatch → Location Consent → Delivery | web + phone in one flow, a courier Store, scoped offers proven on both sides, an in-app consent dialog, offline-first pickup, a draft waiting for review |

Some cards carry REVIEW flags, so you can see the review loop. `npm run validate -- --data examples/food-delivery/data`
checks every rule.

## The example tests: `e2e/`

| File | Pattern |
| --- | --- |
| [`specs/web/accounts/01-customer-sign-up-v1.spec.ts`](e2e/specs/web/accounts/01-customer-sign-up-v1.spec.ts) | A **looper**: one test per row of the flow's own CSV sheet; refused in place, nothing lost; the email checked in the demo inbox; the admin's view of the same account |
| [`specs/web/accounts/04-admin-review-v1.spec.ts`](e2e/specs/web/accounts/04-admin-review-v1.spec.ts) | A **provided** login (the admin, from an env variable); the approval that **saves** the restaurant for every flow below; every party, including the one that must see nothing |
| [`specs/web/accounts/03-restaurant-apply-v1.spec.ts`](e2e/specs/web/accounts/03-restaurant-apply-v1.spec.ts) | A data sheet that **splits into three** outcomes of an outside check: one goes on with the sheet's normal row, the others make their own |
| [`specs/web/menu/10-add-dish-v1.spec.ts`](e2e/specs/web/menu/10-add-dish-v1.spec.ts) | A looper with a file row (`@file:12MB`); refused rows use the saved restaurant, the accepted row makes its own ("dirties it → mint on the spot") |
| [`specs/web/checkout/21-checkout-v1.spec.ts`](e2e/specs/web/checkout/21-checkout-v1.spec.ts) | Exact money, a card in a payment frame, a declined card, a **load-anchored absence check** for the restaurant that must not see the order |
| [`specs/web/order-handling/30-accept-order-v1.spec.ts`](e2e/specs/web/order-handling/30-accept-order-v1.spec.ts) | Two people in two browsers; a consumable order minted fresh by a **reacher** |
| [`specs/_store/`](e2e/specs/_store/) | The **saved accounts**, each saved by the test that proved it, and the provided admin login |
| [`helpers/relay.ts`](e2e/helpers/relay.ts) · [`helpers/start.ts`](e2e/helpers/start.ts) | **Going on with the result above**: one test passes its account, cart or order to the next, and every test can still make its own |
| `specs/web/**/*.golden.ts` | **Goldens**: the only copy of each happy path, always through the UI |
| [`accounts.reach.ts`](e2e/specs/web/accounts/accounts.reach.ts) · [`menu.reach.ts`](e2e/specs/web/menu/menu.reach.ts) · [`checkout.reach.ts`](e2e/specs/web/checkout/checkout.reach.ts) | **Reachers.** Both **setup modes** behind one name: the site's own API (default) or the screens (`E2E_SETUP=ui`). Each names the UI tests that prove its shortcuts: the **parity rule** |
| [`api/`](e2e/api/) | **API objects**: one class per area, calling only the endpoint the site's own pages call |
| [`pages/`](e2e/pages/) · [`helpers/`](e2e/helpers/) · [`fixtures/`](e2e/fixtures/index.ts) | Page objects found by role and label; the sheet loader, the hostile-strings list, the absence check; `test`/`expect` and the `actor` fixture |
| [`specs/mobile/dispatch/`](e2e/specs/mobile/dispatch/) + [`mobile/…/accept-delivery-v1.mobile.dart`](mobile/integration_test/mobile/dispatch/accept-delivery-v1.mobile.dart) | A **cross-device trio** (read-only sample): web half, recipe, phone half, coordinated by the baton |

To run them, install the website once (`npm install` in `app/`), then the tests (`npm install` and
`npx playwright install chromium` in `e2e/`), and run `npx playwright test` there. The config starts the site for you. For the window with buttons (`npx playwright test --ui`) see
[the tutorial](../../docs/tutorial.md). With the setting `E2E_SETUP=ui` every starting point is built through the screens
instead of the API (bash: `E2E_SETUP=ui npx playwright test`; PowerShell: `$env:E2E_SETUP='ui'; npx playwright test`). `npm run parallel` runs many tests at once, in the order of the lines
on the canvas: it shows which test unlocks which, asks, then runs (`npm run size-workers` first measures how many this machine can
take). Every flow
on the web canvas has its tests. On the courier canvas only *Accept delivery* has one, a web + phone sample; the other flows are
marked `refined`: designed, but no test written. With the canvas open, you see the tests run on the map.

## Config

[`cuespec.config.mjs`](cuespec.config.mjs) shows the tool settings for this layout.
