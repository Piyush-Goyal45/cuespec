# Change-impact judgement — agent guide

You are given a **pack** (one folder made by `tools/tracking/pack.mjs`). Work ONLY from the files in the pack. Do not read
the repo, git, or any other folder: the pack is the whole input, so the result can be scored honestly.

## What the pack holds

- `cards/NNN-<sha>.md` — one machine-made **change card** per real product commit: the developer's message, files,
  app areas, other features that import a changed component, wording added/removed (marked `screen`, `screen?`,
  `server message` or `code`), routes / endpoints / query params, validation and server-rule lines, status → label
  lines, the complete screen-code diff and the server diff.
- `cards/INDEX.md` — the list of commits, oldest first.
- `canvas.txt` — every case node as it stands now, untrimmed. One block per node:
  `## <canvas>/<section>/<node-id> | type[/kind] | status | tests: <ids>` then the workflow(s) it belongs to, the
  action, the expected result per role, and notes. `status` is the node's authoring status (draft / refined /
  coded), not an app status. `tests` are the E2E test ids built from the node.

Background: {{BACKGROUND}}
A case node describes one user action and what each role should see; coded nodes have automated tests.

## The task

For each change card, decide which case nodes would have to be **rewritten** because of that change: after the
change, the node's steps or expected result would be wrong, or a test that follows it would break.

- Think through the real user journeys. A change in one area can break flows in OTHER areas that pass through it
  (a shared component, a server rule behind a screen, a renamed status shown in many lists, a route that moved).
- Do NOT list nodes that are merely related but still accurate.
- Do NOT list places where the change only adds something new that no node covers — put those under `uncovered`.
- An empty list is a valid answer when nothing breaks.
- Judge each commit on its own, but later commits in the same pack may undo or build on earlier ones; when they do,
  say so in `why`.

Confidence:
- `high` — the node states something the diff makes false (a removed / renamed string it asserts, a step that can
  no longer be done, an outcome that now differs).
- `medium` — very likely broken, but depends on something the card does not fully show.
- `low` — possibly affected; worth a look, not a confident call.

## Output

Write ONE JSON file into the pack: `prediction.json`

```json
{
  "pack": "<pack folder name>",
  "commits": {
    "<short sha>": {
      "affected": [
        { "node": "<canvas>/<section>/<node-id>", "confidence": "high|medium|low", "why": "one sentence" }
      ],
      "uncovered": ["one line per new behaviour no node covers"]
    }
  }
}
```

`node` must be copied exactly from the `## ` line of `canvas.txt` (the part before the first ` | `).

In your final reply give, per commit: how many nodes you named and one or two sentences on how you decided; then
anything missing from the cards that would have helped.
