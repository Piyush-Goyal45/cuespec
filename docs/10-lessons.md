# 10. Lessons: problems we hit and how they were solved

Every rule in this repo was paid for. This page collects the incidents behind them, so you can skip paying again.

## Method

| Problem | What happened | Fix |
| --- | --- | --- |
| Seeded state hid real bugs | Tests stood on rows written straight into the database. Those rows skipped side effects a real user triggers, so tests passed while no user could get there. | **Never seed.** The state above a test is itself a tested workflow, built through the screens or the app's own API (the setup mode). Slow to build? A Store, never a seed. |
| Tests encoded bugs as correct | Specs were written from what the screen currently did; three visibility tests (who may see a new listing) went green on a missing permission check. | **Assert intended, not observed.** The DOM decides *how to drive*, never *what is right*. |
| Code read as intent | A notification recipient was taken from the code that sends it; the client's matrix said otherwise. | **Source-of-truth order:** human decisions > business documents > code. Cite the source on the node. |
| Coding before review wasted work | Scripts written from an unreviewed draft had to be redone. | **Flow first, human review on the canvas, then code.** |
| Half the validated fields untested | A form's negative sheet had 10 rows; the validation schema enforced ~20 rules. | **Coverage = business list ∪ code list**, diffed both ways. |
| Deferring for convenience | A required billing address block was skipped, then nearly deferred again because it "needed new page-object work". | "More work" and "same message as a sibling" are never reasons to defer. Twins are separate units. |
| One branch of an outside check never built | Only the manual-review path existed; the auto-approve path was a comment. | **Build both branches.** A comment naming the other branch is a to-do. |
| Shared component used as an excuse | A second feature was marked "covered" because it reused the first feature's component (same panel, different wiring). | **Shared component ≠ shared coverage.** Each feature's wiring gets its own journey test. |
| Only the actor was checked | Tests asserted the clicker's toast; the counterparty and the losing party (e.g. the offers that were not accepted) were never checked. | **Every party, named, including the loser,** plus the tab moves on every side. |
| Absence checks passed while loading | "Not shown" passed while the list still said "Loading…"; a leaked row went unnoticed. | **Anchor every absence check on something the viewer must see.** |
| "An error appeared" hid raw leaks | A looper passed while the app showed the user a raw exception and stack text. | **Refused + in place + clean message, read from the component's own property.** |
| Navigation was never tested | Tests deep-linked to the page under test; a broken menu link stayed green. | **Reach like a user**: nav → list → search → row. The "New X" button is part of "create X". |

## Agents and instructions

| Problem | What happened | Fix |
| --- | --- | --- |
| Stale constraints | 19 of 34 known-limit entries described code that had since changed; one produced a wrong bug report that had to be withdrawn. | **Re-verify a constraint against the code before citing it.** Each has a retirement trigger. |
| Colliding numbers | Two constraint files both used C-1…; eleven numbers collided. | **Different prefixes per file.** Always cite the file. |
| Decisions appended, not reconciled | A new decision was added under a heading that still said the opposite; three docs disagreed for nine days. | **A decision replaces what it overturns**, everywhere, in the same turn. |
| Docs drifting from code | Spec headers claimed "no test" for tests that existed; a doc pointed at a file that never existed. | **Docs ship with the change.** Ask "what did I just make untrue?" |
| Ticket paraphrases | A closed, narrowly scoped bug was cited for months as an open, general one. | **Ticket refs carry exact title, scope and dated state, or are fetched live.** |
| Silent improvisation | An agent couldn't drive a step of the test's subject through the UI and quietly called the API instead. | **Escalate, don't improvise.** Stop, show the options, ask. |
| Mobile rules drifting | A shared rule changed in the web contract but not its Flutter mirror. | **Sync rule:** a rule that lives in two files changes in both, same pass. |
| Acting on a stale mental model | 20 minutes after the human scoped a change, an agent rewrote tests the human had said to hold. | **Re-read the governing files and recent decisions before every edit**, not once per session. |
| Fan-outs burning budget | Multi-agent runs used far more tokens than expected. | **Ask before fan-outs.** State the count, the model and why. Use a smaller model for mechanical work and reviews. |
| Context lost on shutdown | Long batches were interrupted by laptop shutdowns and conversation summaries. | **PROGRESS.md** outside the chat, plus a memory pointer to it. |

## Harness and environment

| Problem | What happened | Fix |
| --- | --- | --- |
| Reds sorted by name | Four tests crashed in a helper and hid among expected reds for a day. | **Triage by how the test died** (assertion vs anything else). |
| Results wiped, record lost | Clearing `results/` erased all evidence of what had run. | **An append-only ledger** of facts, committed. |
| Wrong code tested | A stale server from another checkout held the ports; seven runs were recorded against the wrong commit. | **Ledger records where the servers were launched from** and flags a mismatch. |
| Grep runs failing | Running one test by id skipped the earlier test in the file that built its state. | **Run whole files.** |
| Disk full, batches voided | Flutter's build cache grew to 31 GB; failures looked random. | **The engine prunes the cache**; caches moved to a big disk; check free space first. |
| Android permission dialog covering the app | A fresh install mid-run wiped permission grants; taps landed on the system dialog. | **The engine re-grants for the whole run**; OEM "permission monitoring" switched off. |
| In-app consent dialog | A new "share location?" dialog covered every screen; a stray tap on its background recorded "no", and one test passed for the wrong reason. | **A shared helper answers it through the UI before every tap**, and fails loudly on an unexpected follow-up. |
| Phone keyboard | Taps landed on the keyboard; the failure surfaced three steps later. | **Dismiss the keyboard before any tap below a field**; tap a field before typing into it. |
| Fakes installed too early | A "location off" fake broke the reach steps; it looked like a broken submit. | **Install a fake right before the one case that needs it.** |
| "Partner crashed" was a stopwatch | A correct 13-minute phone run hit an 8-minute deadline. | **Messages, not timeouts.** The deadline is only a crash backstop (30 min). |
| Re-running to find drift | After a product redesign, mismatches were found one failed run at a time (six runs). | **Read the code first**: list every label the test drives, fix all mismatches, then run once. |
| Layout bugs mixed with functional ones | An overflow failed a test about phone-number validation. | **Two verdicts from one walkthrough:** layout findings go to their own lane. |
