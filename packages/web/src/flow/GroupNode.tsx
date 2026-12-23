import { NodeResizer, type NodeProps } from '@xyflow/react';
import { GripHorizontal } from 'lucide-react';
import type { PmGroupNode } from './types';

/**
 * Section swimlane (and, in the merged view, its nested feature sub-boxes). Translucent body (routed
 * edges show through) is click-through so the canvas still pans over it; the header bar is the drag
 * handle — grab it to move the box (a section moves its children with it; a nested feature sub-box is
 * pinned inside its section but moves/resizes on its own). Select it (click the header) to reveal the
 * resize handles. A nested sub-box is rendered lighter/smaller to read as a child of its section.
 */
export function GroupNode({ data, selected }: NodeProps<PmGroupNode>) {
  const nested = data.nested === true;
  return (
    <>
      <NodeResizer minWidth={nested ? 180 : 240} minHeight={nested ? 100 : 140} isVisible={selected} />
      <div
        className="pointer-events-none h-full w-full border border-dashed border-border"
        style={{ backgroundColor: nested ? 'rgba(226, 232, 240, 0.5)' : 'rgba(241, 245, 249, 0.4)' }}
      >
        <div
          className={`pm-group-header pointer-events-auto flex cursor-move items-center gap-1 border-b border-border bg-white font-semibold uppercase tracking-wide text-muted-foreground ${
            nested ? 'px-2 py-0.5 text-[10px]' : 'px-2 py-1 text-[11px]'
          }`}
        >
          <GripHorizontal size={nested ? 11 : 13} />
          {data.label}
        </div>
      </div>
    </>
  );
}
