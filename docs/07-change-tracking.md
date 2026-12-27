# 7. Change tracking: which flows did this product change break?

The product changes almost every day. Re-running everything is slow; reading every diff by hand doesn't scale.
CueSpec answers, for any range of product commits: **which flow steps may now be wrong, and which tests to run
to find out**. It then measures how good that answer was.

## Why not match file names?

The obvious design is to give every flow step "fingerprints" (the code it cites, the words it shows) and flag a
step when its fingerprints change. It was simulated on real history **before** anything was built:

| Approach (5 real past changes, 9 truly broken steps) | Caught | False alarms |
| --- | --- | --- |
| Fingerprints on cited code (whole file) | 2 | 14 |
| Fingerprints on cited code (line ranges) | 2 | 10 |
| Every step in the app areas the commit touched | 9 | **307** |
| **A fresh agent reading a machine-made change card + the canvas** | **9** | **7** |

Most broken steps cited no code yet (they were drafts), and real changes ripple **across** features: a contract
rule broke the screens of a different feature; a wording change broke flows in another area. Fingerprints can't see that. An
agent reasoning over the real user journeys can.

## The loop

```
 product commits ──▶ change cards ──▶ sealed agent predicts
                                              │
                                              ▼
                                   prediction.json (written BEFORE any test runs)
                                              │
                                              ▼
                       related tests (whole files) run against the NEW code ──▶ score
```

```bash
# 1. pack: one change card per product commit + the canvas as it stands + the agent guide
node tools/tracking/pack.mjs --from <last verified sha> --to origin/main

# 2. one agent works ONLY from the pack folder and writes prediction.json
#    (its instructions: agents/impact-predictor.md)

# 3. prediction -> the tests to run
node tools/tracking/related-specs.mjs --pack <pack dir> [--min medium]

# 4. run them against a stack on the NEW code and report what broke. Nothing is edited yet.
# 5. after a person says which failures are bugs and which are intended: update flows and tests, score the prediction
```

### The change card

[`tools/tracking/change-card.mjs`](../tools/tracking/change-card.mjs) makes one Markdown card per commit with:

- the developer's message and files (tests excluded)
- the app areas touched
- **shared code:** which other features import a changed component
- **wording added and removed**, each marked by where it shows: screen, maybe screen, server message, or code
- routes, endpoints and query params added and removed
- validation and server-rule lines
- status → on-screen label lines
- a whitespace-only flag
- the full screen diff and the server diff

History rewrites are handled: a commit already present under another sha is skipped.

Every item on the card is there because an agent asked for it during the proof rounds: untrimmed step text,
on-screen wording from JSX, shared-component maps, old → new routes, which removed strings are visible.

### The sealed agent

The agent gets **only the pack folder**: the cards, `canvas.txt` (every step, untrimmed) and
[`AGENT_GUIDE.md`](../tools/tracking/AGENT_GUIDE.md). It may not read the repo. That is what makes the result
scoreable. For each commit it lists the steps that would have to be **rewritten**, each with a confidence and a
one-line reason, plus the new behaviour no step covers yet (`uncovered`).

### The runs are the detector

The prediction only decides what to run first. `related-specs.mjs` maps each named step's `specRef` to its
**whole** test file. A test can rely on state an earlier test in the same file built, so a grep-only run of a
single test once went red for that reason alone. Cross-device ids map to their `.orch.mjs` recipe. Steps with no
test are listed for a human check. Every run is stamped with the app commit it ran against (see
[08](08-run-ledger-and-triage.md)).

### New failures stay new

The person decides whether a new failure is a bug or an intended change. Until then the test keeps its title, so the triage
summary lists it as `[NEW]`. *Why: in a trial the agent asked "is this a bug?" and had already labelled the five failing tests as a
known bug, so the next run would have hidden them.*

## Results (honest)

| Round | Setup | Result |
| --- | --- | --- |
| Proof 1 | 5 past changes, a large model, canvas as it was | 9 of 9 broken steps found, 7 false alarms (5 of 7 high-confidence picks right) |
| Proof 2, **blind** | 5 different changes, answer key written and sealed **before** the agent ran | 16 of 16 found (+2 real ones the key had missed); every high-confidence pick right; all wrong picks were low confidence |
| **Both proofs** | 10 real changes | **27 of 27 truly affected steps found** (9 + 16 + 2 the sealed key had missed); 11 wrong picks out of 38, nearly all medium/low confidence. Only proof 2 was fully blind. |
| Live catch-up 1 | 11 new commits; a large and a mid-size model both predicted; the key was locked by hash before either ran | Most impacts caught, but both models **missed** steps broken by a new phone dialog that covered the screen. A tap on its dimmed background even made one phone test pass for the wrong reason. Found by reading the phone logs. |
| Live catch-up 2 | 6 new commits; a large model predicted, a mid-size one reviewed | 2 of 2 broken steps found, 0 false alarms; the reviewer's one extra pick was a false alarm |

Lessons from the live rounds:

- **The runs, not the prediction, are the safety net.** Run a random sample of tests from areas the agent did
  *not* flag.
- **Read phone logs for "passed for the wrong reason".** A dialog dismissed by a stray tap is invisible in a
  green result.
- **Run tests as whole files.**
- **Record which code the servers actually run.** A stale server from another checkout held the ports and seven
  runs were first recorded against the wrong code. The ledger now records where the servers were launched from,
  and flags a mismatch.

## Self-test

`node tools/tracking/selftest.mjs` builds a throwaway repo and checks the cards on trick commits: label rename,
removed page, new endpoint, whitespace-only, shared component, server rule, phone-only wording, history rewrite.
Run it after changing the card logic.

## Adapting it to your stack

The detectors understand React/TypeScript screens, a Node server and Flutter. Folder names come from
`cuespec.config.mjs` → `product`. On another stack keep the card's **sections**, because they are what the
judging agent needs, and adapt the matching in `wordingOf`, `routesOf` and `rulesOf`. The selftest shows what
each detector must catch.
