import type { GraphNode } from '@cuespec/schema';
import type { NodeTypeMetaMap } from './types';

export const NODE_TYPE_META: NodeTypeMetaMap = {
  // `label` is what people read; the files keep the technical word (docs/04-flow-authoring.md lists both).
  'workflow-start': { label: 'Flow start', accent: 'var(--card-start)', about: 'Where a flow begins' },
  'workflow-end': { label: 'Flow end', accent: 'var(--card-end)', about: 'Where it ends, and what it leaves behind' },
  action: { label: 'Step', accent: 'var(--card-step)', about: 'One thing a person does, and what everyone then sees' },
  looper: { label: 'Step with data sheet', accent: 'var(--card-sheet)', about: 'The same step for every row of a table' },
  reference: { label: 'Link', accent: 'var(--card-link)', about: 'Points to a card in another section' },
  comment: { label: 'Note', accent: 'var(--card-note)', about: 'A rule, a reminder or an open question' },
  precondition: { label: 'Starting state', accent: 'var(--card-state)', about: 'What must already be true before a flow' },
  credential: { label: 'Saved account', accent: 'var(--card-account)', about: 'A login or state that tests reuse' },
};

/** One-line summary of a node for the list view, by type. */
export function nodeHeadline(node: GraphNode): string {
  switch (node.type) {
    case 'workflow-start':
    case 'workflow-end':
      // version is shown as its own tag in the node header, so keep the body to just the title.
      return node.workflowTitle || 'Name this flow…';
    case 'action':
    case 'looper':
      return node.action || 'Describe this step…';
    case 'reference':
      return node.target.section ? `${node.label ? `${node.label} ` : ''}→ ${node.target.section}${node.target.nodeId ? ` / ${node.target.nodeId}` : ''}` : 'Choose the card it points to…';
    case 'comment':
      return node.text || 'Write the note…';
    case 'precondition':
      return node.describes || 'Describe the starting state…';
    case 'credential':
      return node.label || node.describes || node.key || 'Describe this account…';
  }
}
