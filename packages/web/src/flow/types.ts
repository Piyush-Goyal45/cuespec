import type { Node, Edge } from '@xyflow/react';
import type { GraphNode, EdgeKind } from '@cuespec/schema';

export type XY = { x: number; y: number };

export interface NodeColors {
  /** header bar background. */
  header: string;
  /** left accent border + handles + selection ring. */
  accent: string;
}

export interface PmNodeData {
  node: GraphNode;
  colors?: NodeColors;
  /** Compare view: how this card differs. Absent = normal editing. */
  diff?: 'new' | 'changed' | 'removed' | 'same';
  [key: string]: unknown;
}
export type PmNode = Node<PmNodeData, 'pm'>;

export interface PmGroupNodeData {
  label: string;
  [key: string]: unknown;
}
export type PmGroupNode = Node<PmGroupNodeData, 'pmGroup'>;

/** The canvas holds both editable flow nodes and non-interactive group backgrounds. */
export type CanvasNode = PmNode | PmGroupNode;

export interface PmEdgeData {
  kind: EdgeKind;
  /** elk interior bend points (absolute flow coords); endpoints come from the live handles. */
  bends?: XY[];
  /** lateral lane offset at the source/target handle so edges sharing a handle don't overlap.
   *  Perpendicular to the handle's exit axis (x-shift for top/bottom, y-shift for left/right). */
  sourceLane?: number;
  targetLane?: number;
  /** producer→consumer state-dependency line (all-sections view): 'default' shown always,
   *  'alt' shown only while its consumer/producer node is selected. */
  dependency?: 'default' | 'alt';
  [key: string]: unknown;
}
export type PmEdge = Edge<PmEdgeData>;

export interface GroupBox {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** merged view only: a feature sub-box nests inside its section box (`group__<section>`). Its
   *  x/y are relative to that parent. Absent for a top-level section box. */
  parentId?: string;
}

/** Placement of a main-flow node: position is relative to parentId when set, else absolute. */
export interface PlacedNode {
  x: number;
  y: number;
  parentId?: string;
}

export function isPmNode(node: CanvasNode): node is PmNode {
  return node.type === 'pm';
}
