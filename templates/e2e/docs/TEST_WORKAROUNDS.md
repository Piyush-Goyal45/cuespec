# Test harness workarounds: for review and sign-off

Every place the harness replaces something it cannot drive, for a human to review and sign off. They all follow
one principle:

> **Replace only the external service, the broken widget or the unavailable sensor, at its boundary, and keep the
> entire user-facing flow and the real server logic above it.** None writes application state directly: the user
> still drives the real UI, and the real server logic runs.

A workaround that is not listed here is a hidden one. Add the entry in the same change that adds the workaround,
and retire it (mark it RESOLVED with the date) the day the real thing becomes drivable.

| # | What | Why it can't be driven | What is faked | What stays real | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | <e.g. business-registry lookup> | <needs a VPN; real ids get used up> | <the registry server: a local stub keyed by id prefix> | <the id entry and submit UI; uniqueness and approval logic> | in use / RESOLVED <date> |
| 2 | <e.g. camera on a test phone> | <no camera on a headless emulator> | <the image source: a placeholder image> | <the real upload endpoint; the capture UI flow> | |
| 3 | <e.g. GPS> | <no movement on an emulator> | <the location fixes: known coordinates> | <the real location-report endpoint; server-side geofencing> | |
| 4 | <e.g. a broken upload widget> | <product bug P-n> | <nothing: the widget step is still driven and asserted (correct red); later steps upload directly> | <the server's save logic> | |

## Detail per item

### 1. <name>

- **Problem:** <why the real thing can't be driven in a test run>
- **What the workaround does:** <exactly what is replaced, and where the code lives>
- **What stays real:** <the UI the user drives; the server logic that runs>
- **What this costs:** <what is no longer proven because of it>
- **How to tell it is in use:** <env var, log line, config>
- **Retire when:** <what would let the test use the real thing>
- **Signed off by:** <name, date>
