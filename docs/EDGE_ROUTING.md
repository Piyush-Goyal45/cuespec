# Edge routing — decisions and history

> Decision log for how edges are routed on the canvas so they don't slice through node **cards**.
> Parked for later. Captures what was tried, what's live, and what NOT to re-do without asking.

## The problem

ELK lays out nodes and gives each edge a set of bend points. Those bends are computed treating a
workflow **block** / **section box** as a rectangle — ELK does **not** know about the individual cards
inside. So an edge threaded through its raw ELK bends (or a straight line with no bends) can cut
**straight across node cards** that sit in its path. This reads as a "dirty" canvas.

## Current live state (what's in the code now)

- **Within-section (intra) crossings → rerouted.** `shortHopCrossings` (in
  `packages/web/src/flow/layout.ts`) runs inside **both** inner-layout passes (`layoutSectionInner` and
  `layoutWorkflowBlocksInner`). For any intra line — back-edge **or** forward — whose drawn path clips a
  non-endpoint card, it replaces the route with a **short local hop**: step out just past the crossed
  cards on the nearer-open side, run alongside, come back in. Clean lines are left as ELK routed them.
- **Cross-section (red-dotted spine) lines → NOT rerouted.** They use their plain outer-ELK routes and
  **may clip a card** (typically near a mid-section producer's exit or a consumer's entry). This is a
  deliberate, reviewer-accepted state — see history.

## Code map

| Piece | Where |
| --- | --- |
| intra reroute (short hop) | `layout.ts` → `shortHopCrossings(rects, edges, routes)`; called by `layoutSectionInner` + `layoutWorkflowBlocksInner` |
| orthogonal path + card-hit detection | `edgePath.ts` → `orthogonalRoute`, `pathHitsRects`, `segmentHitsRect` |
| 2-rect obstacle router (manual/dragged edges) | `edgePath.ts` → `routeAroundNodes` (avoids only the two endpoint cards) |
| edge render (threads bends, or `routeAroundNodes` when bend-less) | `OrthogonalEdge.tsx` → `FlowEdge` |

## History (chronological) — what was tried and the verdict

1. **Back-edges (loop-backs), full-gutter margin** — routed a back-edge out to a section-wide gutter,
   up, and back. **Rejected:** "too big a route."
2. **Back-edges, short LOCAL hop** — step just past the crossed cards on the open side. **Kept** — reviewer:
   "it looks good now."
3. **Front lines (#3), universal intra reroute** — generalised the hop to *any* within-section line
   (forward + back) that actually clips a card, in every section. **Kept + approved** — reviewer: "it's
   good, let's keep it." **← this is the current baseline ("till front lines").**
4. **Cross-section reroute, attempt 1** — extended the hop to cross-section edges; added a tightening
   (route around only the cards actually crossed, not everything in the vertical band) and bend-less
   (straight-line) handling. **Reverted.**
5. **Cross-section reroute, attempt 2 — margin routing** — a cross-section line exiting mid-section is
   sent down the source section's nearer **side margin**, out the bottom, then across to the target.
   Only handled the **source-exit** crossing, not target-entry / pink loop-backs. **Reverted.**
6. **Universal N-obstacle router** — a real orthogonal router (`routeAvoidingAll` + `rerouteAllCrossings`)
   that routes *every* crossing edge (any kind, any direction, both views) around all cards in its
   corridor. Passed a standalone geometry test (5/5 tricky shapes, 2–4 bends). **Reverted** — the reviewer found
   its actual routes on the canvas **worse than a few crossings**.

At the reviewer's request the thread was rolled back **to the end of step 3** ("the change till front lines"):
steps 4–6 removed; step 3 (intra hop) kept.

## Lessons

- The **short local hop works well for intra crossings** (loop-backs and forward lines) — the crossed
  cards are a tight, local cluster, so a small side-step is clean.
- **Cross-section lines are the hard case.** They are long, span multiple sections, and can clip cards at
  the **source exit** (mid-section producer) *and/or* the **target entry** (consumer not at the box top),
  plus pink reference/loop-backs. No single heuristic covered all of them:
  - margin routing = source-exit only;
  - the full router covered everything geometrically but produced routes the reviewer disliked visually
    (detours / shape), so "a few honest crossings" was preferred over the router.

## Open items / decisions pending (for later)

- **Cross-section routing is unsolved and parked.** Do **NOT** re-add a cross-section reroute (margin or
  router) without asking — it was explicitly reverted.
- **One un-reverted tweak inside the kept intra hop:** it routes around only the cards *actually* crossed
  (from step 4), rather than the original step-3 "everything in the vertical band." Same behavior,
  tighter lane. Flip back to the band version if pixel-identical-to-front-lines is ever wanted.
- If cross-section is revisited: the likely better direction is **positioning** (make a producer end sit
  at its section's bottom / a consumer start at the top, so the line exits/enters cleanly) rather than
  post-hoc rerouting — or accept the crossings.
