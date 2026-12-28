# The CueSpec guide: the whole system, start to finish

This is the long read. It walks through everything in CueSpec in plain words, in the order it was built, with
the reason behind every part. You don't need a testing background. Each chapter ends with where to look next.

It comes from six months of QA on a real marketplace: a web app, a server and a phone app, used by several kinds
of people at once. The client is not named here. When the guide says "the real project", that is the one.

---

## Chapter 1. The problem

**End-to-end tests** use an app the way a person does: open the site, click, type, read the screen. They are the
only tests that prove the whole thing works together. They are also slow to write, which is why most teams have
too few of them.

AI coding agents can write them fast. Left alone, though, they make the same four mistakes every time:

1. **They copy the bugs.** An agent decides what is "correct" by reading the code. If the code is wrong, the
   test now says the wrong thing is right, and it goes green.
2. **They take shortcuts.** To get to "an order waiting in the kitchen", an agent writes it straight into the
   database. Real users can't do that. The test passes even when the real path to that state is broken.
3. **Nobody can check them.** A thousand lines of test code can't be reviewed for "is this what the product
   should do?"
4. **They forget.** Every new conversation starts from zero and repeats last week's mistakes.

On a project with several parties (a customer, a business, a courier, an admin), there is a fifth: **they only
check the person who clicked.** The customer sees "Order placed". Nobody checks whether the restaurant got it,
or whether a different restaurant wrongly got it too.

CueSpec is the set of habits, files and tools that fixed these, one incident at a time.

---

## Chapter 2. The idea in one line

> **Draw the flow. Approve it. Prove it.**

1. **Draw:** before any test exists, the agent writes down what the product should do, as plain sentences on a
   visual canvas: "The customer pays. The customer sees Total $36.49. The restaurant sees the order
   under Incoming. The other restaurant sees nothing."
2. **Approve:** a person reads the flows and corrects them. This is the review. Sentences are easy to check; code
   isn't.
3. **Prove:** only now does the agent write tests, one per approved sentence, driving the real app.

When a test fails, there are only two possibilities: the app doesn't do what the approved flow says (a real
bug, keep the test red), or the test is wrong (fix the test). Never "change the test until it's green".

The full loop: [01 — The method](01-method.md).

---

## Chapter 3. The canvas: the product at a glance

The canvas is a small web app that draws your flows. Each **section** is one feature (Accounts, Menu,
Checkout…). Inside a section, each **workflow** is one journey, drawn as boxes and arrows:

- a **start** box says what must already be true ("a customer with a filled cart");
- **action** boxes say what someone does, and **what every party should see** after it;
- an **end** box says what is now true ("a placed order"). That end is the next workflow's start.

That last point is the backbone. Ends and starts carry names, called **handles** (`filled-cart`,
`placed-order`). They chain the whole product into one tree, from sign-up at the top to delivery at the bottom.

A few more pieces you'll see on the canvas:

- **Versions.** One workflow can end in different ways. Same start, different ends become 1.1, 1.2 (card
  accepted, card declined). A different start becomes version 2 (cancel from "placed" vs cancel from
  "preparing").
- **Loopers and sheets.** A form with many ways to be wrong is one looper box with a spreadsheet next to it.
  Each row is one test case.
- **Stores.** Expensive starting points (approved accounts) that are built once and reused. More in Chapter 6.
- **Review flags.** When something changes, the agent flags the box with a note. A person clears it.

Everything is plain JSON files in your repo, so changes show up in git like any code.

![The Forkful example on the canvas](images/canvas-inspector.png)

More: [The canvas](canvas.md) · [04 — Flow authoring](04-flow-authoring.md).

---

## Chapter 4. Where "correct" comes from

The most important rule, because every other rule depends on it:

> **The truth is what the people who own the product decide.**

In order:

1. **A person's decision**: the product owner, the client, the lead. Written down, with a date.
2. **Business documents**: the contract (SOW), requirements, the client's notification table.
3. **The code**, last. It says **how** to drive the app (which button, which label), never **what is right**.

When these disagree, the agent doesn't pick one. It writes the question down and asks. An assumption that nobody
checked is not a fact. It's a question that hasn't been asked yet.

A real example: the code sent a notice to one group of users. The client's table said a different group. The
code was wrong, and a test built from the code would have locked the bug in.

More: [02 — Source of truth](02-source-of-truth.md).

---

## Chapter 5. Giving agents memory

An agent knows only what it reads at the start of a conversation. So everything it must know lives in files it
always reads:

| Layer | What it holds |
| --- | --- |
| **Global** instructions | how you like to work, on every project ("tell me the plan first", "never publish without asking") |
| **Project** instructions | the product, its parts, its hard rules |
| **E2E** instructions | the testing contract: the method, the hard rules, where things live |
| **Constraint files** | known limits: things the product can't do yet, and things the test setup can't do yet. Each feature has its own file; what affects several features is in two project-wide ones |
| **Decisions** | what a person decided, with the date: per feature, or project-wide |
| **PROGRESS.md** | where the work stands right now: what ran, what's next. Survives a shutdown |

Three habits keep these files true:

- **Every rule carries its story.** "Never check absence on a loading list. *Why: a leaked order went unnoticed
  because the check ran before the list loaded.*" A rule with its reason gets followed. A bare rule gets argued
  with.
- **Docs change with the code**, in the same step. After any change, ask: "what did I just make untrue?"
- **Check a claim before using it.** An audit found 19 of 34 known-limit entries out of date. One stale entry
  was blamed for seven failing tests, and produced a wrong bug report.

Ready-to-adapt copies are in [`templates/`](../templates). More: [03 — Context for agents](03-context-for-agents.md).

---

## Chapter 6. Writing tests

### Never seed, and pick a setup mode

No test writes into the database. On the real project, tests built on database shortcuts were green while real
users couldn't reach those states at all: a row written straight into the database skips everything the real
path does on the way (notifications, history, linked records).

Every test checks **its own feature** through the screens. To get to its **starting point** (an order waiting in
the kitchen), there are two ways, chosen once per project:

- **Full-UI mode** (what the real project did): the test creates a restaurant through the sign-up form, adds
  dishes through the menu page, and has a customer order through checkout, every time. The strictest proof, and
  slow: a test deep in the product re-walks everything above it.
- **API-setup mode** (recommended): the same steps through the app's own API, the endpoints its screens call. It
  should take seconds instead of minutes (expected, not measured on the real project). It never touches the database, and every shortcut must be matched by a UI
  test proving that state can really be reached through the screens.

Honestly, most bugs on the real project were found in the part each test was about, not in its setup. That's
why API-setup is the recommendation, with a full-UI run nightly or before a release. Only one kind of helper (the
reacher, below) changes between the modes; everything else in this chapter is the same.

To keep it bearable either way, state comes in four kinds:

| Kind | What it is | Example |
| --- | --- | --- |
| **Golden** | the one copy of a happy path. Everyone reuses it, nobody copies it | `payForCart()` |
| **Reacher** | rebuilds a state fresh, every time, through the screens or the API (the setup mode) | `buildPlacedOrder()` |
| **Store** | an account saved by the test that proved it, reused below | the customer who verified their email, the restaurant the admin approved |
| **Relay** | a passed test hands its result to the next one | the filled cart goes from "fill the cart" to "checkout" |

The rule for choosing: if using something doesn't change it (a login), it can be a Store. If using it uses it up
(an order gets accepted, then delivered), one test goes on with it and the others build a fresh one.

### What a test checks

- **What should happen, not what happens now.** The flow is the answer key.
- **Every party.** The actor, the other side, and the one who must see **nothing** (the other restaurant, the
  bidder who lost).
- **Exact values.** "$36.49", never "a price is shown".
- **Bad input is refused properly:** refused, right next to the field, with the app's exact words, no raw error
  codes, and nothing the person typed is lost.
- **Absence, carefully.** "Not in the list" passes instantly on a list that is still loading. First wait for
  something that proves the list loaded, then check.
- **Reach things like a user.** Menu → list → search → click. Jumping straight to a page's address skips the
  navigation, and broken navigation stays hidden.

### How a test reads

Each test is split into named steps, so a failure says at a glance where it broke:

```
SETUP    — a fresh placed order                       (folded away in UI mode)
SUBJECT  — the restaurant accepts it with 20 minutes
SUBJECT  — restaurant: in Preparing, gone from Incoming
AFFECTED — customer: "Preparing — ready in about 20 min" and the notice
```

The test's id (`E2E-30-001`) is also written on the canvas box it proves, so you can go from canvas to test and
back.

### Many tests at the same time

Running hundreds of tests one after another takes hours. Running everything at once goes wrong in another way: if
"place an order" is broken, forty tests that need an order all turn red, and someone has to find out it was one bug.

So CueSpec does what a careful person would: **prove the parent once, then run its children together.** When "place an
order" passes, everything that starts from a placed order may start at the same moment. One test goes on with that very
order; the others make their own. If it fails, those tests don't run at all, and the report says "blocked by E2E-21-006". The canvas already knows who
needs what, so that is where the order comes from. You see the plan before anything runs, and while it runs an open canvas
shows it: a card gets its colours when its test runs, a check mark when it passed, a red line when it failed, and it stays
grey when it was blocked.

![Tests running on the canvas](images/canvas-live.png)

Inside a flow it is the same: "verify the email" waits for "sign up", and goes on with that very person.

It only works if tests don't get in each other's way, so that is a rule from the first flow on: every test looks only at
its own data, and can make its own start when you run it alone. How many can run at once depends on the computer; a small command measures it.

### A second pair of eyes

A different agent reviews every new test before it counts, against the rules and the flow. It isn't told the
author's reasoning, so it can't just agree. Then the test runs against the real app.

Hands-on: [the Playwright tutorial](tutorial.md). The rules: [05 — Writing web tests](05-writing-web-tests.md).

---

## Chapter 7. Web and phone in one test

Some journeys cross devices. The restaurant marks an order ready **on the web**, the courier accepts it **on a
phone**, the customer watches **on the web**. Testing each half alone misses the part that breaks most: the
hand-off.

So one journey becomes **three files**: the web half (Playwright), the phone half (Flutter), and a short recipe
that names both. A tiny local server, the **baton**, takes turns between them:

1. The web side does its part, writes down the order number, and passes the baton.
2. The phone side picks up the number, does its part, and passes back.
3. The web side checks what everyone else now sees.

If either side fails, it says so at once, and the other side stops waiting. The rule is **messages, not
timers**: a slow but correct phone run must never be mistaken for a crash.

Phones bring their own traps. Each one cost real hours and is now handled for you:
- system permission pop-ups covering the app
- the app's own consent dialogs
- the keyboard swallowing taps
- build caches filling the disk
- test accounts left stuck halfway through a job

More: [06 — Mobile and cross-device](06-mobile-and-cross-device.md).

---

## Chapter 8. After a run

### Keep the facts

Screenshots, videos and traces get deleted to save space. If the record of what ran lives only there, it
disappears with them. So every run also appends one small line to a **run ledger**:
- what ran
- pass or fail, and why
- **which version of the app it ran against**

It's a few kilobytes per run, and it's committed to git.

A pass means something only next to the code it passed on. Seven runs were once written down for the wrong
code, because an old server from another folder was still holding the ports. The ledger now notices that.

### Sort red tests by how they died

Some tests are **meant** to be red: they prove a known bug. That is a problem in itself, because broken tests
hide among them. On the real project, four tests crashed inside a helper and sat among the "expected reds" for a
day, labelled as known bugs.

So reds are sorted by **how** they failed, never by their name:

- **VERDICT:** it reached its check, and the app disagreed. A real finding (or a known bug).
- **BROKEN:** it died before its check (a missing button, a timeout, a crash in a helper). The test needs
  fixing.

More: [08 — Run ledger and triage](08-run-ledger-and-triage.md).

---

## Chapter 9. When the product changes

Developers change the product almost every day. Re-running every test is slow; reading every change by hand
doesn't scale. The question is: **which flows did these changes break?**

The obvious answer, matching changed files to the flows that mention them, was tried on real history first. It
caught 2 of 9 broken steps, or flagged 307 false alarms to catch all 9. Real changes ripple across features: a
wording change in one place breaks a journey in another.

What worked:

1. A script turns each product commit into a **change card**: what changed on screen, what wording appeared or
   disappeared, which other features share the changed code.
2. A separate agent reads **only** the cards and the canvas, and writes down which flows it thinks broke,
   **before any test runs**, so it can't adjust its answer afterwards.
3. Only the related tests run, against the new code.
4. The prediction is scored against what really broke.

Across two proof rounds it found **all 27** truly affected flows in 10 real changes. In the second round the
answer key was sealed before the agent ran, and it found 16 of 16.

More: [07 — Change tracking](07-change-tracking.md).

---

## Chapter 10. Running it automatically (CI/CD)

Everything here was used on a laptop against a running copy of the app and a real Android phone. It can run in a
pipeline, but be honest about the cost. The real project ran full-UI mode, which is slow **on purpose**.

From 280 recorded runs on the real project (full-UI mode):

| What | Time |
| --- | --- |
| One web test file | about 20 seconds typical, up to 3.6 minutes |
| One web + phone journey | about 4 minutes typical |
| 21 phone journeys back to back | about 2.5 hours |
| Building the saved accounts once | about 10 minutes |

Disk is the other cost: Flutter's build cache alone grew to 31 GB before it was trimmed automatically.

A plan that fits:
- **Every change:** check the flows, predict what broke, run only those tests.
- **Every night:** the whole web suite, split across machines.
- **Weekly:** the phone suite on a machine with a phone attached.

How many tests run at once is measured on each machine, not guessed: on a 16 GB laptop, four at a time was about
twice as fast as one, and eight was barely faster than four.

And never "retry until green": a test that sometimes fails is a broken test.

More: [09 — CI/CD and resources](09-ci-cd-and-resources.md).

---

## Chapter 11. The lessons

Every rule in this repo was paid for by something going wrong. A few that changed the most:

| What went wrong | The rule it created |
| --- | --- |
| Tests were green on a missing permission check, because they were written from what the screen did | Check what **should** happen, never what happens now |
| A form's sheet had 10 bad-input rows; the code enforced about 20 rules | Coverage = what a tester imagines **plus** every rule the code enforces |
| Tests jumped straight to the page under test; a broken menu link stayed green | Reach every page the way a user does |
| An agent couldn't do a step through the screen and quietly called the server directly | **Stop and ask**, never improvise around a problem |
| A decision was added under a heading that still said the opposite; three docs disagreed for nine days | A decision **replaces** what it overturns, everywhere, at once |
| Long runs were lost to laptop shutdowns | Progress lives in a file, not in the chat |

The full list, with the story behind each: [10 — Lessons](10-lessons.md).

---

## Where to start

- **Look:** open the Forkful example on the canvas (`npm install`, then `npm run dev`, from the repo root).
- **Try:** run the Forkful tests in UI mode with [the tutorial](tutorial.md).
- **Use it on your project:** give your AI agent the two lines from the [README](../README.md#quick-start). It shows you each step
  and waits for your OK.
