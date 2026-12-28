import { z } from 'zod';

/**
 * manifest.json — the top-level index of a project's `data/` dir.
 * The AI's table of contents: every section, where its graph.json lives, and a
 * one-line summary. Mirrors the role `e2e:index` plays for code, but for flows.
 * Generation from the graphs is deferred (Phase 1); the type is defined now.
 */

/** Keeps fields it doesn't know, like the flow files do (see graph.ts). */
const open = <T extends z.ZodRawShape>(shape: T) => z.object(shape).loose() as unknown as z.ZodObject<T>;

/**
 * A canvas — a named group of sections (e.g. `web` vs `mobile`). The data for each canvas
 * lives under `data/canvas/<id>/sections/…`, and every section names its `canvas`. Optional:
 * a manifest with no `canvases` behaves as a single implicit canvas (backward-compatible).
 */
export const manifestCanvasSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
});

export const manifestSectionSchema = open({
  id: z.string().min(1),
  title: z.string().min(1),
  /** Which canvas this section belongs to (matches a `canvases[].id`). Omit for single-canvas. */
  canvas: z.string().min(1).optional(),
  /** Path to the section's graph.json, relative to the data dir. */
  graph: z.string().min(1),
  summary: z.string().optional(),
  /** Inner layout for this section. `blocks` lays each workflow out top-down on its own, then arranges the
   *  blocks by their state hand-offs — use it for tangled, loop-heavy sections. Default: `flat`. */
  layout: z.enum(['flat', 'blocks']).optional(),
  nodeCount: z.number().int().nonnegative().optional(),
  /** How many nodes in this section carry a `review` flag — computed by the server on read, never stored. */
  reviewCount: z.number().int().nonnegative().optional(),
  /** Why this section's file can't be shown (broken JSON, a missing file) — computed on read, never stored. */
  problem: z.string().optional(),
});

export const manifestSchema = open({
  project: z.string().min(1),
  version: z.number().int().positive().default(1),
  /** Which way the maps run: steps and sections downwards (`vertical`, the default) or to the right (`horizontal`). */
  direction: z.enum(['vertical', 'horizontal']).optional(),
  /** Named canvases in display order. Absent ⇒ a single implicit canvas holding every section. */
  canvases: z.array(manifestCanvasSchema).optional(),
  sections: z.array(manifestSectionSchema),
});

export function parseManifest(raw: unknown) {
  return manifestSchema.parse(raw);
}

export function safeParseManifest(raw: unknown) {
  return manifestSchema.safeParse(raw);
}
