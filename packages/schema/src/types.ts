import type { z } from 'zod';
import type {
  nodeSchema,
  edgeSchema,
  graphSchema,
  workflowStartNodeSchema,
  workflowEndNodeSchema,
  actionNodeSchema,
  looperNodeSchema,
  referenceNodeSchema,
  commentNodeSchema,
  preconditionNodeSchema,
  credentialNodeSchema,
  nodeStatusSchema,
  nodeKindSchema,
  commentFlavorSchema,
  edgeKindSchema,
} from './graph';
import type { manifestSchema, manifestSectionSchema, manifestCanvasSchema } from './manifest';

export type Graph = z.infer<typeof graphSchema>;
export type GraphNode = z.infer<typeof nodeSchema>;
export type Edge = z.infer<typeof edgeSchema>;
export type NodeType = GraphNode['type'];

export type WorkflowStartNode = z.infer<typeof workflowStartNodeSchema>;
export type WorkflowEndNode = z.infer<typeof workflowEndNodeSchema>;
export type ActionNode = z.infer<typeof actionNodeSchema>;
export type LooperNode = z.infer<typeof looperNodeSchema>;
export type ReferenceNode = z.infer<typeof referenceNodeSchema>;
export type CommentNode = z.infer<typeof commentNodeSchema>;
export type PreconditionNode = z.infer<typeof preconditionNodeSchema>;
export type CredentialNode = z.infer<typeof credentialNodeSchema>;

export type NodeStatus = z.infer<typeof nodeStatusSchema>;
export type NodeKind = z.infer<typeof nodeKindSchema>;
export type CommentFlavor = z.infer<typeof commentFlavorSchema>;
export type EdgeKind = z.infer<typeof edgeKindSchema>;

export type Manifest = z.infer<typeof manifestSchema>;
export type ManifestSection = z.infer<typeof manifestSectionSchema>;
export type ManifestCanvas = z.infer<typeof manifestCanvasSchema>;

/** The two node types that carry executable coverage (action + looper). */
export type ExecutableNode = ActionNode | LooperNode;

/** Narrowing helper used across server + web. */
export function isExecutableNode(node: GraphNode): node is ExecutableNode {
  return node.type === 'action' || node.type === 'looper';
}
