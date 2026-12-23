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
npm run build && npm run serve -- --data /path/to/your/repo/e2e/data   # your own flows → http://localhost:7790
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
- **Cards** show the type (ACTION, LOOPER, START, END, CREDENTIAL), the node id, the step in plain language, and
  tags: status (`DRAFT` / `REFINED` / `CODED`), `GOLDEN` / `VARIANT`, `NEGATIVE`.
- **Branch labels** on edges say which way a step goes (*card ok* / *card declined*).
- **Notes & preconditions** (left panel) hold comments (`!!` global, `!` feature, personal) and the input state
  each workflow inherits. They stay off the canvas so it remains readable.

## The inspector

![The inspector: what every party should see after the customer pays](images/canvas-inspector.png)

Click any card to see and edit it: action, status, kind, negative, spec ref (the test ids), notes, and **Expected
by role**, the outcome for every party. Here, paying shows what the customer, the restaurant, the *other*
restaurant and the courier should each see. Edits mark the section dirty; **Save** writes the file (rejected if
it would break the schema).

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

Nodes marked `hidden` (extra negatives, edge branches) are left out of the default view, so the map shows the
happy path and the key negatives. **Show detail** brings everything back. It changes the view only; the data
and the tests are unaffected.

## The whole map

| Web App | Courier App |
| --- | --- |
| ![All web sections](images/map-web.png) | ![All courier app sections](images/map-courier.png) |

**All sections** merges every section of a canvas into one map in spine order (the order in `manifest.json`).
Each section is a box, its feature boxes nest inside, and the red dotted lines show which section hands state to
which. Only direct dependencies are drawn; inherited ones are hidden until you select a node. Stores (red
CREDENTIAL cards) show where reused state is built once.

## Editing

- **Add** a node of any type (top bar), drag to connect handles, delete with the inspector's **Delete**.
- **Auto-layout** re-runs ELK. Dragged section boxes in the merged view are remembered in `all-layout.json`.
- Versioning errors (a duplicate version, a missing version) show in a banner as soon as they appear.

## Playground mode

`npm run build:demo` builds the canvas with no server: the flow files ship as static files and every edit stays
in the visitor's browser tab (a banner says so; **Save** keeps it for that tab; a reload starts fresh). Saves are
checked against the same schema the server uses. It is how the public demo runs, and you can host one for your
own flows (`-- --data <dir>`).

## Files it reads

```
<data>/manifest.json                                   project, canvases, sections (spine order, optional layout)
<data>/canvas/<canvas>/sections/<id>/graph.json        one section
<data>/canvas/<canvas>/sections/<id>/sheets/*.csv      looper sheets
<data>/all-layout.json                                 optional: saved positions for the merged view
```

Schema reference: [`packages/schema/src/graph.ts`](../packages/schema/src/graph.ts) and
[`manifest.ts`](../packages/schema/src/manifest.ts). Run `npm run validate -- --data <dir>` to check the
authoring rules, not just the schema.

## Known limits

- **Cross-section lines can clip a card.** Rerouting them was tried three ways and reverted. See
  [EDGE_ROUTING.md](EDGE_ROUTING.md).
- **`specRef` is a comma-separated string**, not a list (the inspector edits one text field).
- **Green/red from test results is not drawn yet.** The data for it is there (`specRef` + the run ledger).
