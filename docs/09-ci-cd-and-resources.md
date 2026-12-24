# 9. CI/CD: what it costs and how to fit it in

The system was used for local testing against a running dev stack and a real Android phone. It can go into a
pipeline. The original project ran **full-UI mode** ([05](05-writing-web-tests.md#two-setup-modes)), which is
**slow and resource-heavy by design**: every precondition is built through the real UI, and nothing is seeded.
Here are the real numbers, then what API-setup mode changes, then a plan that fits.

## Measured on the original project (280 logged runs; estimates are marked)

| What | Measured |
| --- | --- |
| Web spec file (Playwright, one file, serial) | median **0.3 min**, 90th percentile 1.1 min, max 3.6 min |
| Web batches of 20–32 tests | **2–12.5 min** per batch |
| Cross-device flow (web + phone, one recipe, real handset) | median **4.0 min**, 90th percentile 7.4 min, max 23.3 min (245 runs) |
| One looper slice on the phone (6 full form fills) | ~13 min |
| A phone batch of 21 flows, run back to back | ~**2.5 hours** including builds |
| Time-based features (reminders, "late" alerts) | real waits of **5–20 min** per test, unless the product offers a test clock |
| Building the shared cast (Store) once through the UI | ~10 min |

Rough full-suite figures for a suite of this size (300+ tests, 180 web spec files, ~50 cross-device recipes):

- **Web:** about 1–2 hours serially, more with the time-based tests. This is an estimate from the per-file
  numbers.
- **Phone:** about 3–4 hours.

## Disk

| Item | Size | Note |
| --- | --- | --- |
| Flutter build cache | ~110 MB **per test entry point**, never pruned by Flutter | grew to **31 GB** and filled the disk; the engine now keeps the newest 3 |
| Gradle cache | ~7 GB | put it on a big disk (`GRADLE_USER_HOME`) |
| npm cache | ~5 GB | `npm config set cache <big disk>` |
| Playwright artifacts | trace + video + screenshot **on every test** (a deliberate choice: debuggability over cost) | set retention; the ledger keeps the facts |
| Cross-device screenshots | one PNG per step, both sides | the run viewer loads one at a time |
| Android SDK + emulator image | ~9 GB | |

Run out of disk and the failures are late, random-looking and silent. If a batch starts failing strangely, check
free space before reading anything else.

## What the pipeline needs

- **The full stack**, running on the commit under test: database, server, web app.
- **Real or stub third parties.** Use a mail catcher (e.g. Mailpit) for email links, object storage (e.g. MinIO)
  for uploads, and **stubs at the environment boundary** for outside verification services. Fake them at the URL
  the app calls, never inside the app.
- **Several tests at once**, as many as the machine takes (next section). When one machine isn't enough, split the
  suite **by section** over machines, each with its own stack and its own fresh identities.
- **A phone:**
  - an Android emulator on a runner with hardware acceleration (KVM); or
  - a self-hosted runner with a USB phone (the closest to real users: camera, GPS, OEM permission quirks); or
  - a device farm (budget for build upload time and flaky network tunnels).
- **Generous timeouts.** The co-run deadline is 30 min, because a six-row phone looper takes 13 min.

## How many tests at once

Every worker is another browser, so memory runs out first, then the processor, and the app's server gets slower for
everyone. Don't guess a number: measure it, once per machine.

```bash
# with the app running (its address in e2e/.env, or run.server in cuespec.config.mjs)
node e2e/cuespec.cjs size-workers                   # 1, 2 and 4 workers; about three minutes with short tests
node e2e/cuespec.cjs size-workers --counts 1,2,4,8  # a bigger machine
```

It runs the same small sample with each count and stops adding workers when a test fails that passed before, when
memory runs into the reserve (1 GB by default), or when the run gets less than 15% faster. At the end it repeats the
first measurement: if the two are more than 25% apart, the machine wasn't steady and nothing is saved. The answer is saved for that
machine only (`.cuespec-cache/`, not committed), and `run.workers: 'auto'` uses it. A machine that was never
measured gets 1.

**A real example** (the Forkful example's tests on a laptop with 12 processor threads and 16 GB, about 5 GB of it free;
the site ran on the same laptop; 12 short tests):

| Workers | Time | Memory the run used | Processor threads busy |
| --- | --- | --- | --- |
| 1 | 38 s | 0.8 GB | 2 |
| 2 | 24 s | 1.1 GB | 3 |
| **4** (recommended) | **18 s** | 2.1 GB | 5 |
| 8 | 16 s | 3.3 GB | 7 |

Four workers were about twice as fast as one. Eight cost 1.2 GB more and saved two seconds. The whole example
suite (29 tests, in the canvas's order) took 75 s with one worker and about 35 s with four.

### One timing proves little

We ran that same suite with four workers nine times in one evening, on that laptop, plugged in, with nothing changed.
Seven runs took 33 to 37 s. Two took 76 and 87 s. All 29 tests passed every time.

The tests were not the reason: the laptop was. In the slow runs its processor ran about a quarter slower, less than half
of it was busy, and about 30 tasks stood waiting. Many laptop chips mix fast cores with slow, power-saving ones, and the
system may move work to the slow ones. When we forced the tests onto the slow cores on purpose, we got the same picture
and 101 s. The likely trigger: on Windows, tests can be moved there when you work in another window. The parallel runner
now prevents that; [11 — Slow runs](11-slow-runs.md) has the measurements.

What follows from that:

- **Never judge a change by one run.** Run old and new in turns, a few times each, and compare the usual times.
- **The runner tells you.** It keeps each passed test's time in the run ledger. After three passes on the same machine,
  with the same workers, setup mode and target, it knows what is usual. If many tests are slower it says so and points to
  the computer or the server; if only a few are, it names them, because the product may have become slower there.
- **A slow run is not a red run.** But a machine this busy can push a test over its timeout, so look at the pace before
  you read a timeout as a bug.
- **Two things that weren't worth it here:** splitting files into smaller pieces to fill idle workers (about 1 s, eaten
  up by starting Playwright more often), and switching traces off (about 3 s, and you lose the replay). Six workers
  saved about 5 s, but used the whole processor and made each test about 20% slower.

**Sizing a pipeline machine.** From the same measurement, and counting 2 GB for the operating system, on top of whatever
your app, database and other services need:

| Workers | Memory | Processor threads |
| --- | --- | --- |
| 2 | about 3 GB | 4 |
| 4 | about 4 GB | 5 |
| 8 | about 5.5 GB | 7 |

These numbers come from **one laptop, one small site and short tests**. A heavy web app uses more memory per browser.
Use the tables to pick a first machine, then run `size-workers.mjs` **on that machine**, with the app running where it
really runs, and set the result with `E2E_WORKERS` in the pipeline.

**In a pipeline** nobody is there to approve the plan, so a person approves the command once, when the job is set up:

```bash
git clone --depth 1 https://github.com/Piyush-Goyal45/cuespec ../cuespec      # the pipeline has no Claude Code plugin
CUESPEC_DIR=../cuespec E2E_BASE_URL=<app> E2E_WORKERS=4 node e2e/cuespec.cjs run --yes
```

Test logins come from the pipeline's secret settings, as variables with the names in `e2e/.env.example`.

It ends with an error code when anything failed **or was blocked**.

Phones are different: **one phone runs one test at a time.** We never ran two phones side by side, so treat that as
untested.

## What API-setup mode changes

Most of the time above is setup: each downstream test re-walks sign-up, onboarding and creation through the
screens before it reaches its own subject. In API-setup mode that setup becomes a handful of API calls, and only
the subject and the checks go through the browser. It was **not measured** on the original project (it ran
full-UI), so treat this as an expectation, not a figure: setup drops from minutes to seconds per test, while the
subject's own time stays the same. Phone flows gain the most, because their web-side setup no longer runs through
a browser before the phone's turn. Measure your own suite with the run ledger, which records the mode of every run.

## A plan that fits

| Trigger | Run | Time |
| --- | --- | --- |
| Every pull request | `npm run validate` on the flows; build the **tracking pack** for the PR's commits; the agent's prediction → `related-specs` → run **only the related web spec files** | minutes |
| Merge to main | related web specs + a random sample from areas the prediction didn't flag | 10–30 min |
| Nightly | the full web suite with the parallel runner, split by section if needed, **in full-UI mode** (`E2E_SETUP=ui`): it catches drift between what the API accepts and what the screens can reach | 1–2 h one at a time; less in parallel (not measured on the original project) |
| Nightly or weekly, self-hosted with a phone | the phone batch, state-sensitive flows first | 3–4 h |
| On demand | the time-based tests | per test |

Always:

- **Commit the ledger.** It is the record of what passed on which commit.
- **Stamp every run with the app commit** (`E2E_PRODUCT_SHA` on a deployed target).
- **Treat correct reds as expected, but only when they die at their own assertion** (the triage reporter).
- **Never "retry until green".** A flaky test is a broken test: fix it or mark it.

## Running inside an agent session

Agent shells usually cap a single command at about 10 minutes. Split web runs with `--shard` or `--grep`, run
long phone batches in the background with a small batch script that writes a summary file, and keep a
`PROGRESS.md` (see [03](03-context-for-agents.md)) so a shutdown loses nothing.
