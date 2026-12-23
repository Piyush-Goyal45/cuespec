import type { GraphNode } from '@cuespec/schema';
import type { NodeTypeMetaMap } from './types';

export const NODE_TYPE_META: NodeTypeMetaMap = {
  'workflow-start': { label: 'start', accent: '#1971c2' },
  'workflow-end': { label: 'end', accent: '#1864ab' },
  action: { label: 'action', accent: '#495057' },
  looper: { label: 'looper', accent: '#f08c00' },
  reference: { label: 'reference', accent: '#9c36b5' },
  comment: { label: 'comment', accent: '#2f9e44' },
  precondition: { label: 'precondition', accent: '#0c8599' },
  credential: { label: 'credential', accent: '#c2255c' },
};

/** One-line summary of a node for the list view, by type. */
export function nodeHeadline(node: GraphNode): string {
  switch (node.type) {
    case 'workflow-start':
    case 'workflow-end':
      // version is shown as its own tag in the node header, so keep the body to just the title.
      return node.workflowTitle;
    case 'action':
    case 'looper':
      return node.action;
    case 'reference':
      return `${node.label ? `${node.label} ` : ''}→ ${node.target.section}#${node.target.nodeId}`;
    case 'comment':
      return node.text;
    case 'precondition':
      return node.describes;
    case 'credential':
      return node.label ?? node.describes ?? node.key;
  }
}
