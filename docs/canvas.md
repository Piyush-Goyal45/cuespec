# CueSpec Canvas

A local web app that renders your flow files as a map you can read, review and edit. It is the review surface of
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

The canvas listens on `localhost` only; it can write your files. Set `CUESPEC_LAN=1` to share it on your
network for a review session.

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
- **Notes** (the button on the map, closed until you click it) hold comments (`!!` global, `!` feature, personal) and the input state
  each workflow inherits. They stay off the canvas so it remains readable.

## The inspector

![The inspector: what every party should see after the customer pays](images/canvas-inspector.png)

Click any card to see and edit it: action, status, kind, negative, spec ref (the test ids), notes, and **Expected
by role**, the outcome for every party. Here, paying shows what the customer, the restaurant, the *other*
restaurant and the courier should each see. **Notes** are read, added and edited in their own box: the **Notes** button on the map.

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

![Show detail reveals hidden detail branches such as an outside service being down](images/canvas-show-detail.png)

Every card is shown by default. When a map gets too crowded, ask your agent to hide some of it: *"hide the archive flows on
the lanes map"*. It marks exactly those cards `hidden`; it never hides anything by itself. The **Show detail** button then
appears with the number of hidden cards and brings them back. Hiding changes the view only: the file, the tests and a save
keep everything.

## The whole map

| Web App | Courier App |
| --- | --- |
| ![All web sections](images/map-web.png) | ![All courier app sections](images/map-courier.png) |

**All sections** merges every section of a canvas into one map in spine order (the order in `manifest.json`).
Each section is a box, its feature boxes nest inside, and the red dotted lines show which section hands state to
which. Only direct dependencies are drawn; inherited ones are hidden until you select a node. Stores (red
CREDENTIAL cards) show where reused state is built once.

## Editing

You can edit in one section and on the whole map (**All sections**) alike. **Double-click** a card to glide to it.

- **Add** (top bar) offers every kind of card, a **Group** and a **Section**. The menu says where the new card goes: into the
  section or group you have selected, or into the open section. On the whole map with nothing selected, it belongs to no
  section: a sketch, without a box, that never becomes a test.
- **Connect** by dragging from a dot on one card to another card. Inside a section the line is a step of the flow. Between two
  sections it is dotted and only for reading the map.
- **Move** a card by dragging; it stays where you put it. Dropped on another section or group, it belongs to that one; dropped
  beside all boxes, to none. The canvas tells you when that happens. You can also choose section and group in the inspector.
- **Click a box's name** to rename or delete a section or a group, **a line** to give it a label. A deleted section leaves the
  canvas; its file stays on disk.
- **Undo** (Ctrl+Z) and **Redo** (Ctrl+Y) cover all of this, also after a save.
- **Auto-layout** arranges everything again and forgets the places you chose.
- **Moon / sun** (top right) switches between light and dark, and the browser remembers it. Until you choose, the canvas
  follows your computer.
- **?** (top right) opens a short explanation of all of this. It also opens on your first visit.
- Versioning problems (a duplicate version, a missing version) show in a banner as soon as they appear. They don't stop you
  from saving; the flow checker asks for them to be fixed before tests are written.

## Compare

**Compare** (top bar) shows what is different between two versions of your flows: a branch, a commit, the saved files, or what
is on the canvas now with your unsaved edits. It starts with the last commit and now.

- **On the map** everything that is the same is dimmed. A different card keeps its colours and gets a tag: **NEW** (green),
  **CHANGED** (blue) or **REMOVED** (red). Lines are coloured the same way.
- **The list on the left** has the sections with changes and how many. Click one: its changes open, and the map shows only
  that section. Click a change to go to its card. The **+** beside a section (or Ctrl+click) shows it together with what is
  already there. Tick **Show all sections** in the top bar for the whole map, with only the changes standing out; a click on a
  section then glides to it.
- **On the right** you see each difference before and after, with the words that differ marked: the step's text, what each
  party sees, status, tests, and the rows of its data sheet.
- A card that only moved to another section is one change (*Section: before → after*), not a lost and a new one. Where a card
  is on the map, and the order in a file, are not differences.
- It only looks. No branch is switched and no file is written, and your editing goes on where it was (Esc brings you back).

On the hosted canvas there is no Git. There you press **Keep this version**, give it a name, and compare with it later. The example
can also be compared with how it came, and with a version that has gift cards.

## The hosted canvas

[cuespec.vercel.app](https://cuespec.vercel.app) is the same canvas without a server. `npm run build:demo` builds it as a plain
static site in `packages/web/dist-demo` (`-- --data <dir>` puts your own flows in as the example).

- **The first visit starts a tutorial** on the Forkful example. It can be skipped at any step and started again from the menu at
  the top left. It uses its own copy, so it changes nothing.
- **The example and your own flows are kept apart.** "Make my own" starts a set of your own; you can have several. Your edits of the
  example stay until you put it back as it was.
- **Everything saves by itself in your browser** (IndexedDB), a moment after each change, and is sent nowhere. If you leave in that
  moment, or if the browser keeps nothing (a private window), it asks before the page closes. With the same flows open in two
  tabs, the second save asks instead of overwriting.
- **Download** gives you one `.cuespec.json` file with the flows, places and versions, and "Open a downloaded file" reads it again.
  A browser may tidy up what a site stored, so keep a file of what matters. A small yellow square on the button means: there
  are changes that are in no file yet.
- **"Map my app with my AI"** gives you a message for any AI chat. Its answer is a short outline (sections, flows, steps, who sees
  what, open questions) that becomes cards. The format is in [`outline.ts`](../packages/schema/src/outline.ts).

## The story page

[`learn.html`](../packages/web/public/learn.html) explains roles, sections, groups, flows, versions and steps with one small story
and pictures. The local canvas has it too: **?**, then "The whole idea as a story".

## Files it reads

```
<data>/manifest.json                                   project, canvases, sections (spine order, optional layout)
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
- **Green/red from test results is not drawn yet.** The data for it is there (`specRef` + the run ledger).
