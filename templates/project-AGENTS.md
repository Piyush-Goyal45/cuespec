# <Project> — agent instructions

> Template for `<repo>/AGENTS.md`, the file AI agents read first. Keep it short; it routes to the detailed contracts.

## What this product is
<One paragraph: the users, the apps (web / phone / server), the main journeys, the words the business uses.>

## Where the truth lives
- Business documents: `<docs/requirements/…>`, `<SOW>`, `<design files>` — the intended behaviour.
- Decisions: `e2e/docs/DECISIONS.md` (whole project) and `e2e/docs/features/<section>.md` (one feature) — they beat every document.
- Code shows what the app does today, not what it should do.

## Per-package contracts (read the one for the files you touch)
| Package | Contract | Hard rules to remember |
| --- | --- | --- |
| `backend/` | `backend/AGENTS.md` | <e.g. schema library is the only validation source; no `any`> |
| `frontend/` | `frontend/AGENTS.md` | <e.g. design tokens only; no inline types> |
| `mobile/` | `mobile/AGENTS.md` | <e.g. one HTTP client; router-only navigation> |
| `e2e/` | `e2e/AGENTS.md` | QA contract: flow first, never seed (setup through the UI or the app's own API), assert intended |

## Tests and flows
Anything about tests or flows, and when the person says *"next section"*, *"continue"* or *"what did this change break?"*:
**read `e2e/AGENTS.md` first.**

## QA agents never edit product code
Work under `e2e/` (and the phone test folders) only. If a test needs a product change, report it.
