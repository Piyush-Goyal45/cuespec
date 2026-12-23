import type { Graph } from './types';

/**
 * Workflow versioning enforcement (locked rules).
 * Phase 1 enforces the invariants that are decidable from the node set alone:
 *  - every workflow-start / workflow-end node carries a non-empty version, and
 *  - within one workflowTitle, no two starts (or two ends) share a version.
 * (The structural "different starts -> same end is FORBIDDEN" rule is graph-path
 *  shaped and is checked at edit time in the canvas, not here.)
 * Returns a list of human-readable violations; empty = valid.
 */
export function validateWorkflowVersioning(graph: Graph): string[] {
  const errors: string[] = [];
  const seen = new Map<string, Set<string>>();

  for (const node of graph.nodes) {
    if (node.type !== 'workflow-start' && node.type !== 'workflow-end') continue;
    if (!node.version.trim()) {
      errors.push(`${node.id}: ${node.type} "${node.workflowTitle}" is missing a version`);
      continue;
    }
    const key = `${node.workflowTitle}|${node.type}`;
    const versions = seen.get(key) ?? new Set<string>();
    if (versions.has(node.version)) {
      errors.push(`duplicate ${node.type} version "${node.version}" for workflow "${node.workflowTitle}" (node ${node.id})`);
    }
    versions.add(node.version);
    seen.set(key, versions);
  }

  return errors;
}
