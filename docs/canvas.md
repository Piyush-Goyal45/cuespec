# CueSpec Canvas

A local web app that draws your flow files, so that you can read, review and edit them. It is the review surface of
the method: a human approves intent here, in plain sentences, before any test code exists.

- **Local-first.** Flows are JSON files in your repo, versioned with git. There is no database. The agent and the
  canvas edit the same files.
- **Schema-checked.** Every graph is validated when it loads and when it saves (Zod schema in
  [`packages/schema`](../packages/schema)).
- **Stack:** Fastify server + Vite/React UI with React Flow and the ELK layout engine.

```bash
npm install
npm run dev                                # the Forkful example → http://localhost:5290
npm run build
npm run serve -- --data /path/to/your/repo/e2e/data   # your own flows → http://localhost:7790
```

The canvas listens on `localhost` only; it can write your files. With `npm run dev`, set `CUESPEC_LAN=1`
to share it on your network for a review session.

## A section

![A section: two feature boxes, workflows with versions, golden and variant steps](images/canvas-section.png)

- **Sections** (left) are your features, listed per canvas (**Web App** / **Courier App** tabs), each with its
  node count and how many nodes are waiting for review.
- **Feature boxes** (*CART*, *PAYMENT*) group a section's workflows by the `feature` tag.
- **Workflows** are coloured by title. Start and end cards carry their **version** (`v1`, `v1.1`, `v1.2`). Two
  versions of the same workflow share a colour.
- **Cards** show the type (STEP, STEP WITH DATA SHEET, START, END, SAVED ACCOUNT), the node id, the step in plain language, and
  tags: status (`DRAFT` / `REFINED` / `CODED`), `GOLDEN` / `VARIANT`, `NEGATIVE`. The screen uses plain names; the files keep technical ones
  ([both, side by side](04-flow-authoring.md#node-types)).
- **Branch labels** on edges say which way a step goes (*card ok* / *card declined*).
- **Notes** (the button on the canvas, closed until you click it) hold comments (`!!` global, `!` feature, personal) and the input state
  each workflow inherits. They stay off the canvas so it remains readable.

## The inspector

![The inspector: what every party should see after the customer pays](images/canvas-inspector.png)

Click any card to see and edit it: what happens, and **Who sees what**, the outcome for every party. **More details** at the end
holds what one needs now and then: section, group, status, kind, negative, spec ref (the test ids) and notes. It is closed until
you open it, and then stays open for the next card. During a test run, the results of the card's tests are on top. Here, paying shows what the customer, the restaurant, the *other*
restaurant and the courier should each see. **Notes** are read, added and edited in their own box: the **Notes** button on the canvas.

## Saving

- **Save** writes every section with unsaved edits. The section list marks them **unsaved**. Switching section, *All
  sections* or *Show detail* keeps your edits; only reloading or closing the page would lose them, so that asks first.
- **Nothing newer is overwritten.** If an agent, Git or another tab changed the file after you opened it, the canvas says
  so and lets you choose: show the new version, or save yours over it.
- **Only your edit changes in the file.** Order, hidden cards and fields the canvas doesn't know (your own
  `"owner": "Asha"`) stay as they were.
- **A file that can't be read** (a missing comma, for example) is named in the section list with the line to look at. The
  other sections still open.

## Hand-offs between workflows

![Order handling: one workflow's end feeds the next workflow's start](images/canvas-handoffs.png)

A workflow's end `produces` a state handle; another start `requires` it. The canvas draws the hand-off line
(indigo inside a section, red dotted across sections) and labels it with the handle. Loop-heavy sections can use
the **block layout** (`"layout": "blocks"` in `manifest.json`): each workflow is laid out on its own, then the
blocks are arranged by their hand-offs.

## Review flags

![A flagged node: why it needs review, and the Mark reviewed button](images/canvas-review-flag.png)

When an agent adds or changes a node it sets `review` to the reason. The card gets a yellow **REVIEW** tag and
outline, the section list shows **"1 to review"**, and the inspector explains why. The human clicks **Mark
reviewed** and saves. A flagged node is not approved: it is not coded until the flag is cleared.

## Show detail

Every card is shown by default. When a canvas gets too crowded, ask your agent to hide some of it: *"hide the archive flows on
the lanes canvas"*. It marks exactly those cards `hidden`; it never hides anything by itself. The **Show detail** button then
appears with the number of hidden cards and brings them back. Hiding changes the view only: the file, the tests and a save
keep everything.

## All sections together

| Web App | Courier App |
| --- | --- |
| ![All web sections](images/map-web.png) | ![All courier app sections](images/map-courier.png) |

**Vertical or horizontal.** The flows run down, or to the right: steps and sections follow the same direction. Your agent asks
at setup and writes `"direction": "vertical"` or `"horizontal"` in `manifest.json`; change it there at any time, and reload.
Places you dragged things to are kept for each direction. The example runs down, but that is only an example: arrange yours any
way you like.

| Vertical | Horizontal |
| --- | --- |
| ![A section that runs down](images/direction-vertical.png) | ![The same section, to the right](images/direction-horizontal.png) |

**All sections** merges every section of a canvas into one view in spine order (the order in `manifest.json`).
Each section is a box, its feature boxes nest inside, and the red dotted lines show which section hands state to
which. Only direct dependencies are drawn; inherited ones are hidden until you select a node. The red **SAVED ACCOUNT** cards
show which accounts are saved and reused, and which flow each one comes from.

## Editing

You can edit in one section and on all of them (**All sections**) alike. **Double-click** a card to glide to it.

- **Add** (top bar) offers every kind of card, a **Group** and a **Section**. The menu says where the new card goes: into the
  section or group you have selected, or into the open section. In **All sections** with nothing selected, it belongs to no
  section: a sketch, without a box, that never becomes a test.
- **Connect** by dragging from a dot on one card to another card. Inside a section the line is a step of the flow. Between two
  sections it is dotted and only for reading.
- **Move** a card by dragging; it stays where you put it. Dropped on another section or group, it belongs to that one; dropped
  beside all boxes, to none. The canvas tells you when that happens. You can also choose section and group in the inspector.
- **Click a box's name** to rename or delete a section, or to rename or dissolve a group (its cards stay), **a line** to give it a label. A deleted section leaves the
  canvas; its file stays on disk.
- **Undo** (Ctrl+Z) and **Redo** (Ctrl+Y) cover all of this, also after a save.
- **Auto-layout** arranges everything again and forgets the places you chose.
- **Moon / sun** (top right) switches between light and dark, and the browser remembers it. Until you choose, the canvas
  follows your computer.
- **?** (top right) has quick tips with all of this.
- Versioning problems (a duplicate version, a missing version) show in a banner as soon as they appear. They don't stop you
  from saving; the flow checker asks for them to be fixed before tests are written.

## Compare

**Compare** (top bar) shows what is different between two versions of your flows: a branch, a commit, the saved files, or what
is on the canvas now with your unsaved edits. It starts with the last commit and now.

- **On the canvas** everything that is the same is dimmed. A different card keeps its colours and gets a tag: **NEW** (green),
  **CHANGED** (blue) or **REMOVED** (red). Lines are coloured the same way.
- **The list on the left** has the sections with changes and how many. Click one: its changes open, and the canvas shows only
  that section. Click a change to go to its card. The **+** beside a section (or Ctrl+click) shows it together with what is
  already there. Tick **Show all sections** in the top bar for everything, with only the changes standing out; a click on a
  section then glides to it.
- **On the right** a new card shows everything it says, and a removed one everything it said. For a changed card you see each
  difference before and after, with the words that differ marked: the step's text, what each
  party sees, status, tests, and the rows of its data sheet.
- A card that only moved to another section is one change (*Section: before → after*), not a lost and a new one. Where a card
  is on the canvas, and the order in a file, are not differences.
- It only looks. No branch is switched and no file is written, and your editing goes on where it was (Esc brings you back).

On the website there is no Git. There, the example comes with a second version, with gift cards.

## Watching tests run

While tests run on this computer, an open canvas shows it. There is nothing to switch on: it works with the parallel runner,
with a plain `npx playwright test`, and with Playwright's own window (`--ui`). The canvas only watches. The tests, their
results, reports and history are exactly the same without it.

### While they run

![Two steps of the checkout are being tested; everything above them has passed](images/canvas-live.png)

- **The canvas starts grey.** A card gets its own colours back when its test runs, so you see how far the run has come.
- **A thin moving light** goes round the card and the flow whose test is running. A small check mark means passed. A data-sheet
  card counts its rows in its header ("3 of 7"). A saved account says **saved** when the test that proves it has passed.
- **A step without a test of its own**, like "open the sign-up page", gets its check mark from the tests that go through it.
- **Grey cards** wait, or aren't part of this run. **no test yet** marks a step that is designed, but has no test.
- **The bar** has the numbers. **Follow** lets the view glide along with the results: from a flow to the flow it feeds. It stops
  when you move the canvas yourself.
- **✕** closes the view; the tests go on.

### All passed

![The last flows pass one after the other, the check marks fade, and everything looks as usual again](images/film-passed.webp)

There is nothing left to do, so the marks get out of your way: every card has its colours back, and the check marks fade after a few
seconds. The result stays in the bar. **Show on canvas** brings them back, **Hide** takes them away.

### Something failed

![Approving a restaurant fails: its card gets a red line, everything below stays grey, and a click shows the reason](images/film-failed.webp)

- **A red line and a cross:** it failed. Click the card: its tests are on the right, with the error.
- **Grey with a small stop sign:** it was **blocked**. It didn't run, because a test above it failed. Here one broken approval blocks 25 tests, and you
  see one problem, not 26. Tests that don't need the failed one go on as usual.
- This stays on the canvas until you press **Hide** or **✕**. It needs somebody to look.

### Later

An old result never comes up by itself. When you open or reload the canvas you get the ordinary view, and
**⋯ → Last test run** shows the last run again.

| | On the canvas | In the bar |
| --- | --- | --- |
| Running | colours come back, a moving light, check marks | numbers, **Follow** |
| All passed | all colours, check marks that fade | "51 passed", **Show on canvas** |
| Something failed | a red line, and grey below it, until you hide it | "1 failed, 25 blocked", **Hide** |
| Stopped by hand | like all passed, or like failed if something was red | "The tests were stopped" |

The films show real runs of the example's 51 web tests, played faster ([how they are made](../tools/demo/films.mjs)). Web + phone
tests, which run through the engine, aren't shown yet.

## Download and upload

The **⋯** menu (top right) has both. **Download** puts all sections of all canvases into one `.cuespec.json` file, also what is not
saved yet, but without the data sheets (CSV). **Upload a file** adds its sections beside yours: a name that is taken gets a number,
nothing of yours is replaced, nothing is saved before you press **Save**, and **Undo** takes everything out again.

## Learning

**?** (top right) has quick tips, and leads to the two tutorials and the docs of the website. On your own computer nothing opens by
itself: the canvas starts with your flows.

## The website

[cuespec.vercel.app](https://cuespec.vercel.app) is the same canvas without a server, to show what it is. `npm run build:demo`
builds it as a plain static site in `packages/web/dist-demo` (`-- --data <dir>` puts other flows in as the example).

- **Tutorials:** the short one (6 steps) starts on the first visit, the full one only when somebody picks it. Their texts are in
  [`tourSteps.ts`](../packages/web/src/components/tourSteps.ts). They run on a copy of the example, so they change nothing.
- **What visitors change** is kept in their own browser (IndexedDB) and sent nowhere. If the browser can't keep it, it asks before
  the page closes. "Upload a file" there opens a file to look at it.
- **Docs:** one short page per file in [`site/pages`](../packages/web/site/pages). [`build-docs.mjs`](../tools/demo/build-docs.mjs)
  puts them together and stops when a link, a picture or a quoted line of test code is no longer right. The pictures come from the
  real canvas: [`docs-shots.mjs`](../tools/demo/docs-shots.mjs) and [`repo-shots.mjs`](../tools/demo/repo-shots.mjs) take them again.
- **"Use it on my own app"** gives the message for an AI coding agent, the same one as in the README.

## Files it reads

```
<data>/manifest.json                                   project, canvases, direction, sections (spine order, optional layout)
<data>/canvas/<canvas>/sections/<id>/graph.json        one section
<data>/canvas/<canvas>/sections/<id>/sheets/*.csv      looper sheets
<data>/all-layout.json                                 optional: where people put cards and boxes
<data>/links.json                                      optional: lines between cards of different sections
```

Schema reference: [`packages/schema/src/graph.ts`](../packages/schema/src/graph.ts) and
[`manifest.ts`](../packages/schema/src/manifest.ts). Run `npm run validate -- --data <dir>` to check the
authoring rules, not just the schema.

## Known limits

- **Cross-section lines can clip a card.** Rerouting them was tried three ways and reverted. See
  [EDGE_ROUTING.md](EDGE_ROUTING.md).
- **`specRef` is a comma-separated string**, not a list (the inspector edits one text field).
- **The live view shows the last run on this computer only.** What passed on another computer, or last week, is in the run
  ledger ([08](08-run-ledger-and-triage.md)), not on the canvas. Web + phone tests aren't shown yet.
