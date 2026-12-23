import type { Graph } from '@cuespec/schema';

export interface Grouping {
  /** main-flow node id -> feature id. */
  groupOf: Record<string, string>;
  /** feature id -> display label. */
  labels: Record<string, string>;
}

function prettify(feature: string): string {
  // In the merged view features are namespaced `section::feature`; label by the feature part only.
  return feature.split('::').pop()!.replace(/-/g, ' ').toUpperCase();
}

/**
 * Group nodes by **feature** (functionality area) — the `feature` tag on each node.
 * Notes (comment/precondition) and reference nodes are never boxed; references
 * point out to other sections/features, so they sit at the root.
 */
export function deriveGroups(graph: Graph): Grouping {
  const groupOf: Record<string, string> = {};
  const labels: Record<string, string> = {};

  for (const node of graph.nodes) {
    if (node.type === 'comment' || node.type === 'precondition' || node.type === 'reference') continue;
    const feature = node.feature;
    if (!feature) continue;
    groupOf[node.id] = feature;
    labels[feature] = prettify(feature);
  }

  return { groupOf, labels };
}
