import type { NodeType } from '@cuespec/schema';

export interface NodeTypeMeta {
  label: string;
  /** Accent colour for the type badge (the tool's domain palette, mirrors the hand-drawn flow). */
  accent: string;
  /** One line for the Add menu. */
  about: string;
}

export type NodeTypeMetaMap = Record<NodeType, NodeTypeMeta>;
