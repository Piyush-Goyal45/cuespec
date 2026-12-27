# Forkful: a small food delivery site to practise end-to-end testing on

Forkful is made up. It exists so the CueSpec example flows (`../data/`) and tests (`../e2e/`) have a real site to
run against, and so you can learn Playwright on something that behaves like a real product: several people,
statuses that move, emails, a card form inside a frame, lists that load a little slowly.

## Run it

```bash
npm install
npm run dev          # http://localhost:5300  (site + local API on one port)
```

Sign in as the admin with `admin@forkful.test` / `forkful-admin-1` (set `FORKFUL_ADMIN_PASSWORD` to change it).
Everyone else signs up through the site, like a real user: customers via **Sign up**, restaurants via **Partner
with us**, couriers through an invite the admin sends from **Couriers**.

- **Emails** don't leave your machine: open **Demo inbox** (footer) to read them and click their links.
- **Data** is kept in `.data/forkful.json`, so it survives restarts. `npm run reset` (with the server stopped)
  clears it. There is deliberately no "wipe" button or endpoint: tests never clear shared data.
- **Lists answer after ~300 ms**, like a real server (`FORKFUL_LIST_DELAY_MS`). That makes "Loading…" real, so
  an absence check without a load anchor fails the way it would in production.

## Who can do what

| Person | Can |
| --- | --- |
| Customer | sign up (verify by email), search restaurants, fill a cart (minimum $15), check out with an address and a card, follow and cancel orders |
| Restaurant | apply in five steps, wait for approval, add dishes, publish the menu, mark dishes sold out, accept / reject / mark orders ready |
| Admin | review restaurant applications, see customers, invite couriers |
| Courier | join from an invite, go online, accept or decline offers (60 s each), pick up, deliver with the customer's 4-digit code |

The courier works in the browser here for convenience. In the CueSpec example the courier is a **phone** app (the
*Courier App* canvas), so the phone-only flows (the 5-step courier application, location consent, a no-show at the
door) exist on the canvas but not on this site.

## Test values

| What | Value | Result |
| --- | --- | --- |
| Card | `4242 4242 4242 4242` | accepted |
| Card | `4000 0000 0000 0002` | always declined |
| Food licence | `FL-1…` | valid: the restaurant is approved straight away |
| Food licence | `FL-9…` | expired: held for the admin's review |
| Food licence | any other number | not found: held for review |
| Food licence | `FL-0…` | the licence registry is "down": the application is refused, nothing lost |
| Delivery area | ZIP codes in Illinois (600–629) and New York (100–149) | everything else: "Sorry, we don't deliver to this address yet" |

The licence registry is a **stand-in at the boundary** (`src/domain/rules.ts`, `askLicenceRegistry`): the
application form, the submit and the approval logic are all real. That is the CueSpec rule for workarounds.

## Where the rules live

- `src/domain/rules.ts`: every validation rule and every message a user can read. When a looper sheet and this
  file disagree, one of them is missing a case (CueSpec: *coverage = what a QA imagines ∪ what the code
  enforces*).
- `src/domain/actions.ts`: every change and read the site can make.
- `src/pages/*`: the screens. Every control has a real label or role, so tests can find it the recommended way.

## The hosted site

```bash
npm run build:playground    # → dist/, a static site
```

The same code with the data kept in the visitor's browser, a ready-made world (Thai Basil, Bella Pizza, a
customer, two couriers) and an **Act as** switcher to play every part in one tab. **Start over** takes everything
back. A five-step tour starts on the first visit; **Show me around** starts it again. To host it on Vercel, import the repository and set the project's **Root Directory** to
`examples/food-delivery/app`; the `vercel.json` here does the rest.
