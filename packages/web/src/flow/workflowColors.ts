import type { Graph } from '@cuespec/schema';
import type { NodeColors } from './types';

/** Marker colours for the literal START / END label chips (not the node bodies). */
export const START_GREEN = '#16a34a';
export const END_RED = '#dc2626';
const NEUTRAL = '#64748b'; // a boundary node belonging to no workflow (shouldn't happen)

// Allowed hue bands — deliberately skip red (~0°) and green (~130°) so generated workflow
// colours never collide with the green-start / red-end markers. Total = 90 + 195 = 285°.
const BAND_A: [number, number] = [20, 110]; // orange → yellow
const BAND_B: [number, number] = [150, 345]; // cyan → blue → purple → magenta
const BAND_A_SPAN = BAND_A[1] - BAND_A[0]; // 90
const ALLOWED_SPAN = BAND_A_SPAN + (BAND_B[1] - BAND_B[0]); // 285

/**
 * Distinct hue per workflow: walk the allowed bands with a golden-ratio step so consecutive
 * workflows land far apart and the sequence never repeats or yields a near-shade — while
 * staying clear of the red/green marker hues.
 */
export function workflowColor(index: number): string {
  const pos = (index * ALLOWED_SPAN * 0.618034) % ALLOWED_SPAN;
  const hue = pos < BAND_A_SPAN ? BAND_A[0] + pos : BAND_B[0] + (pos - BAND_A_SPAN);
  return `hsl(${Math.round(hue)}, 62%, 45%)`;
}

/**
 * Colour only the workflow boundary nodes (start + end) with a distinct hue, so workflows are
 * tellable apart. The hue is keyed by workflow TITLE: every start/end sharing a `workflowTitle`
 * gets the same colour — always — so any two versions of a workflow match, regardless of which
 * nodes they run through. Distinct titles get distinct, non-clashing hues (golden-ratio walk,
 * in first-appearance order). Step nodes (action/looper/…) are left uncoloured and fall back to
 * their neutral type colour (action = black). The green/red START/END chips are drawn in the
 * node component.
 */
export function computeNodeColors(graph: Graph): Record<string, NodeColors> {
  const colorByTitle: Record<string, string> = {};
  let index = 0;
  for (const node of graph.nodes) {
    if (node.type !== 'workflow-start' && node.type !== 'workflow-end') continue;
    if (!(node.workflowTitle in colorByTitle)) colorByTitle[node.workflowTitle] = workflowColor(index++);
  }

  const result: Record<string, NodeColors> = {};
  for (const node of graph.nodes) {
    if (node.type !== 'workflow-start' && node.type !== 'workflow-end') continue;
    const wfColor = colorByTitle[node.workflowTitle] ?? NEUTRAL;
    result[node.id] = { header: wfColor, accent: wfColor };
  }
  return result;
}
