import type { NodeType } from '@cuespec/schema';

export interface NodeTypeMeta {
  label: string;
  /** Accent colour for the type badge (the tool's domain palette, mirrors the hand-drawn flow). */
  accent: string;
}

export type NodeTypeMetaMap = Record<NodeType, NodeTypeMeta>;
