import { z } from 'zod';

/**
 * graph.json — the canonical, schema-validated representation of one *section's* flow.
 *
 * A section (e.g. "order-placing") is a node/edge graph. Nodes are steps; a path
 * through nodes is a test case. The format is the single source of truth for intent
 * and is designed to be **AI-navigable**: an AI given only a project's `data/` dir
 * can locate a section, read it, add/modify valid nodes, and regenerate scripts.
 *
 * Four CORE node types — `workflow-start | workflow-end | action | looper`
 * Three AUX node types — `reference | comment | precondition`
 */

/**
 * An object that keeps fields it doesn't know. A person or an agent may add their own (`"owner": "Asha"`); reading and
 * saving a flow must never drop them. The TypeScript type stays the known fields.
 */
const open = <T extends z.ZodRawShape>(shape: T) => z.object(shape).loose() as unknown as z.ZodObject<T>;

/** Stable, AI-friendly identifier: lowercase kebab-case. */
const idSchema = z
  .string()
  .min(1)
  .regex(/^[a-z0-9][a-z0-9-]*$/, 'id must be lowercase kebab-case (a-z, 0-9, "-")');

/**
 * A card may be saved half-finished: texts can be empty, because a person drawing a flow must never lose work to a rule.
 * What tests need (a text, a version, a sheet) is asked for by the flow checker, `tools/canvas/validate.ts`.
 */

/** Optional canvas coordinate. When absent, the tool auto-lays-out via elkjs (Phase 1). */
const positionSchema = z.object({ x: z.number(), y: z.number() });

/** Authoring lifecycle: a human sketches `draft` nodes → AI refines → AI codes the spec. */
export const nodeStatusSchema = z.enum(['draft', 'refined', 'coded']);

/** QA-v2 registry distinction: the happy path vs a single-fault deviation from it. */
export const nodeKindSchema = z.enum(['golden', 'variant']);

/** Comment scope: `!!` worldwide (≈ CURRENT_CONSTRAINTS.md) · `!` feature-wide · plain personal. */
export const commentFlavorSchema = z.enum(['global', 'feature', 'personal']);

/** Edge semantics: a real flow step, a cross-section jump, or a comment attachment. */
export const edgeKindSchema = z.enum(['flow', 'reference', 'comment']);

/** Fields shared by every node, regardless of type. */
const baseNodeShape = {
  id: idSchema,
  position: positionSchema.optional(),
  /** Optional short canvas label; falls back to a type-appropriate field when absent. */
  label: z.string().optional(),
  /** Functionality area (e.g. "checkout", "cart"). Drives the canvas feature boxes. */
  feature: z.string().optional(),
  /** Canvas-only visibility: when true, this node (and every edge touching it) is tucked away and
   *  shown only when the "Show detail" toggle is on. Full coverage stays in the data; the default
   *  view shows the happy path + key negatives. Never affects spec generation. */
  hidden: z.boolean().optional(),
  /** Human-review flag: WHY this node needs the reviewer's eyes (e.g. "NEW step" / "CHANGED: …").
   *  The canvas paints it as a yellow REVIEW badge; the reviewer clears it ("Mark reviewed") once the
   *  node is approved. Canvas-only — never affects spec generation. */
  review: z.string().optional(),
};

/**
 * The state-contract + coverage fields shared by `action` and `looper` nodes.
 * `expectedByRole` IS the rule-20c "outcomes by actor" matrix, made visual.
 */
const executableShape = {
  /** What the actor does at this step (the test-case step text). */
  action: z.string(),
  /** role → expected outcome for that role. The assertion matrix. */
  expectedByRole: z.record(z.string(), z.string()).default({}),
  notes: z.string().optional(),
  /** Playwright file/step this node maps to, e.g. "specs/web/cart/01-fill-cart-v1.spec.ts" or "E2E-01-001,E2E-01-002". */
  specRef: z.string().optional(),
  status: nodeStatusSchema.default('draft'),
  kind: nodeKindSchema.optional(),
  /** For a variant: the id of the golden node it deviates from. */
  variantOf: idSchema.optional(),
  /** State handles this step consumes (produced by an upstream node). */
  requires: z.array(z.string()).optional(),
  /** State handles this step produces for downstream nodes. */
  produces: z.array(z.string()).optional(),
  /** True when this is a negative/blocked-path assertion (e.g. "can't order below the minimum"). */
  negative: z.boolean().optional(),
};

export const workflowStartNodeSchema = open({
  ...baseNodeShape,
  type: z.literal('workflow-start'),
  workflowTitle: z.string(),
  /** Version per the locked rules: same-start/diff-ends → "1"+"1.1"/"1.2"; diff start+end → "1"/"2". */
  version: z.string(),
  /** Input state handles this workflow needs (all of them). Each is produced by a workflow-end or a
   *  Store elsewhere; the DFS re-runs that producer (or stops at the Store) to build the precondition.
   *  Empty/absent = runnable from nothing (the top of the tree). */
  requires: z.array(z.string()).optional(),
});

export const workflowEndNodeSchema = open({
  ...baseNodeShape,
  type: z.literal('workflow-end'),
  workflowTitle: z.string(),
  version: z.string(),
  /** Output state handle(s) this workflow leaves the entity in — the producer side of `requires`. */
  produces: z.array(z.string()).optional(),
  /** Subset of `produces` for which THIS end is the canonical/default producer of that state.
   *  Its dependency lines are drawn by default; other producers of the same state are "alternate"
   *  (shown only when their consumer is selected). Lets one state be reached many ways, checked once. */
  producesDefault: z.array(z.string()).optional(),
});

/** a1 — Action with no value set. */
export const actionNodeSchema = open({
  ...baseNodeShape,
  type: z.literal('action'),
  ...executableShape,
});

/** a2 — Action bound to a single-fault data sheet; expands to a per-row Playwright loop at runtime. */
export const looperNodeSchema = open({
  ...baseNodeShape,
  type: z.literal('looper'),
  ...executableShape,
  /** Relative path to the CSV of value-sets, e.g. "sheets/checkout-address.csv". */
  sheetRef: z.string(),
});

/** AUX — jump pointer to a specific node in another section (how sections link). */
export const referenceNodeSchema = open({
  ...baseNodeShape,
  type: z.literal('reference'),
  target: z.object({ section: z.string(), nodeId: z.string() }),
});

/** AUX — a comment. May reference not-yet-built behaviour; never becomes an executable step. */
export const commentNodeSchema = open({
  ...baseNodeShape,
  type: z.literal('comment'),
  text: z.string(),
  flavor: commentFlavorSchema,
});

/** AUX — informational input-state declaration for the next flow. NOT a seeder. */
export const preconditionNodeSchema = open({
  ...baseNodeShape,
  type: z.literal('precondition'),
  describes: z.string(),
});

/**
 * AUX — a PROVIDED bootstrap identity (a login the flow does NOT build — e.g. an approved
 * restaurant owner). It PRODUCES bootstrap state handle(s) so a workflow-start's `requires` resolves to it and
 * the DFS stops here (no onboarding rebuild — the bootstrap exception). `key` maps to
 * `data/credentials.json` + the generated `credentials` import; the actual secrets live in env,
 * NEVER in the graph. Shared — any section/canvas may drop one and reference the same key.
 */
export const credentialNodeSchema = open({
  ...baseNodeShape,
  type: z.literal('credential'),
  /** Registry key in data/credentials.json; the generated `credentials` import exposes the login by this key. */
  key: z.string(),
  /** Bootstrap state handle(s) this identity satisfies — matched to a workflow-start's `requires`. */
  produces: z.array(z.string()).optional(),
  /** Narrative "built by" handle(s): the upstream state that BUILDS this identity (e.g. onboarding's
   *  approval). Draws the cross-section line INTO the credential; the DFS does NOT follow it — the
   *  credential is a provided login and the reuse stop-point. */
  requires: z.array(z.string()).optional(),
  /** Optional human description of who this identity is. */
  describes: z.string().optional(),
});

export const nodeSchema = z.discriminatedUnion('type', [
  workflowStartNodeSchema,
  workflowEndNodeSchema,
  actionNodeSchema,
  looperNodeSchema,
  referenceNodeSchema,
  commentNodeSchema,
  preconditionNodeSchema,
  credentialNodeSchema,
]);

export const edgeSchema = open({
  id: idSchema,
  source: z.string().min(1),
  target: z.string().min(1),
  kind: edgeKindSchema.default('flow'),
  /** Optional label — e.g. the value that triggers this branch ("open", "direct"). */
  label: z.string().optional(),
});

export const graphSchema = open({
    /** Section id; must match the manifest entry and the containing folder. */
    id: idSchema,
    title: z.string().min(1),
    /** Data version of this graph file (bumped on breaking edits), not the workflow version. */
    version: z.number().int().positive().default(1),
    nodes: z.array(nodeSchema),
    edges: z.array(edgeSchema),
  })
  .superRefine((graph, ctx) => {
    const ids = new Set<string>();
    for (const node of graph.nodes) {
      if (ids.has(node.id)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `duplicate node id "${node.id}"`, path: ['nodes'] });
      }
      ids.add(node.id);
    }
    for (const edge of graph.edges) {
      if (!ids.has(edge.source)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `edge "${edge.id}" source "${edge.source}" is not a node`, path: ['edges'] });
      }
      if (!ids.has(edge.target)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `edge "${edge.id}" target "${edge.target}" is not a node`, path: ['edges'] });
      }
    }
  });

/** Parse + validate raw JSON into a typed Graph (throws ZodError on invalid data). */
export function parseGraph(raw: unknown) {
  return graphSchema.parse(raw);
}

/** Safe variant — returns the discriminated result instead of throwing. */
export function safeParseGraph(raw: unknown) {
  return graphSchema.safeParse(raw);
}
