# 2. Source of truth: what the product should do

An end-to-end suite is only as good as its idea of "correct". An agent that cannot tell **what the product
should do** from **what the product currently does** will write tests that pass on bugs.

## The order of authority

| Rank | Source | Use it for |
| --- | --- | --- |
| 1 | **The human's decisions**: product owner, client, QA lead, recorded in writing | Anything they have ruled on. A decision beats every document. |
| 2 | **Business documents**: SOW, requirement specs, user stories, acceptance criteria, design files, the client's own matrices (e.g. "who is notified of what") | The intended rule for everything not yet decided by a person |
| 3 | **The code** | **How** to drive the app (exact labels, routes, which control), and **finding extra cases** the documents never named |
| — | **The agent's own reasoning** | Never a source. An assumption becomes a **question** to the human, not a flow step. |

Code is read constantly, but it is **not the truth about intent**. It shows what the app does today, bugs
included. If the tests are taken from the code, every existing bug gets written into them as correct behaviour.

## Rules that follow

1. **Every intended outcome has a named source.** A flow step's expected result comes from a decision or a
   document, and the step's notes cite it. A recipient list for a notification copied from the code that sends
   it is "observed behaviour dressed up as intent": cite the document, or don't assert it.
2. **When the source and the app disagree, the test asserts the source and goes red.** That red is a caught bug
   (a *correct red*), recorded with the source it was checked against.
3. **When sources disagree with each other, stop and ask.** Don't pick one. Record the question and the answer.
4. **Assumptions are questions.** If the agent has to guess (*"should a cancelled order refund the delivery
   fee?"*), it asks. Until the answer arrives the step is a draft with a review flag or a personal comment, and it
   is not asserted.
5. **Decisions are written down the same day, in the feature's file (`e2e/docs/features/`) or, when they affect several
   features, in `DECISIONS.md`, and they replace what
   they overturn.** A decision appended under an old, contradicting statement is worse than none: now both are
   quotable. (A real case: a decision recorded under a heading that still said the opposite was half-followed for
   nine days.)
6. **Some outcomes are only visible from the code. Use them.** Read the code to find cases nobody listed: a
   validation rule the requirements never mentioned, a server check, a state a button is hidden in. Coverage is
   the union of what a QA would imagine from the business side and everything the code enforces. The business
   side decides what *should* happen; the code adds *more things to check*.

## Giving agents the business context

- **Put the documents where the agent can read them**, as text, not as a link it cannot open. Convert PDFs and
  exports into the repo (or a docs folder the instructions point to), and name the authoritative one for each
  topic in the instruction file: *"Notifications: `docs/notification-matrix.pdf` section 5 is the truth for
  recipients."*
- **Write a short product brief** (one page) for the instruction file: who the users are, what each app is for,
  the main journeys, the words the business uses. The change-tracking agent gets the same brief.
- **Keep a decisions log**: date, question, answer, who decided. Point the instructions at it.
- **If there are no documents**, the agent can draft flows from the code, but every such node is marked as
  *observed, needs confirmation* with a review flag, and the human confirms intent on the canvas before any of it
  is coded. Observed behaviour never silently becomes intended behaviour.

## Reading code the right way

Before writing a flow step or a test about a feature, the agent traces the real path end to end: the button the
user presses → the UI module → the server handler → its guards and validation → what is saved. It writes only
what that trace proves. This catches:

- **Endpoints that exist but cannot be reached.** A handler guarded on a status that no real flow ever produces is
  dead code, not a feature.
- **Values computed in two places.** A "preview" computed on the screen and a result computed on the server are
  different code. Don't assert that one equals the other unless they share an implementation.
- **The real mechanics of an intended rule.** Which party is notified, the exact status label, what unlocks a
  gate: the *intent* comes from the documents, the *exact words and conditions* are read from the code.
