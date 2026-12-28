import { Handle, Position, type NodeProps } from '@xyflow/react';
import type { GraphNode } from '@cuespec/schema';
import { NODE_TYPE_META, nodeHeadline } from '../lib/nodeMeta';
import { START_GREEN, END_RED } from './workflowColors';
import { cn } from '../utilities/cn';
import type { PmNode } from './types';
import { LiveCard, useLiveFade, useLiveWord, useTesting } from '../live/LiveLayer';

export const DIFF_MARK = {
  new: { word: 'New', colour: 'var(--mark-new)' },
  changed: { word: 'Changed', colour: 'var(--mark-changed)' },
  removed: { word: 'Removed', colour: 'var(--mark-removed)' },
} as const;

function metaBadges(node: GraphNode): string[] {
  if (node.review) return ['review', ...baseBadges(node)];
  return baseBadges(node);
}

function baseBadges(node: GraphNode): string[] {
  if (node.type === 'action' || node.type === 'looper') {
    const bits: string[] = [node.status];
    if (node.kind) bits.push(node.kind);
    if (node.negative) bits.push('negative');
    return bits;
  }
  if (node.type === 'comment') return [node.flavor];
  if (node.type === 'credential') return [node.key];
  return [];
}

export function FlowNode({ id, data, selected }: NodeProps<PmNode>) {
  const node = data.node;
  const meta = NODE_TYPE_META[node.type];
  const header = data.colors?.header ?? meta.accent;
  const accent = data.colors?.accent ?? meta.accent;
  const isStart = node.type === 'workflow-start';
  const isEnd = node.type === 'workflow-end';
  const version = node.type === 'workflow-start' || node.type === 'workflow-end' ? node.version : null;
  const dashed = node.type === 'comment' || node.type === 'precondition' || node.type === 'credential';
  const diff = data.diff;
  const fade = useLiveFade(id);
  const testing = useTesting();
  const word = useLiveWord(id);
  const mark = diff && diff !== 'same' ? DIFF_MARK[diff] : null;
  // while comparing, the only thing to look for is what is different
  const review = diff || testing ? undefined : node.review;

  return (
    <div
      className={cn('pm-card transition-[opacity,filter] duration-500 relative w-[260px] border bg-surface text-foreground', dashed && 'border-dashed', diff === 'same' && 'opacity-30 grayscale', diff === 'removed' && 'opacity-80', !diff && fade)}
      style={{
        borderColor: accent,
        borderLeftWidth: 4,
        // every outline is 3px, whatever its colour says; the card someone clicked gets 4.5px
        boxShadow: mark
          ? `0 0 0 ${selected ? 4.5 : 3}px ${mark.colour}`
          : selected
          ? `0 0 0 4.5px ${accent}, 0 4px 12px rgba(15, 23, 42, 0.10)`
          : review
            ? '0 0 0 3px #f59e0b, 0 3px 8px rgba(15, 23, 42, 0.05)'
            : '0 1px 2px rgba(15, 23, 42, 0.06), 0 3px 8px rgba(15, 23, 42, 0.05)',
      }}
      title={review ? `REVIEW — ${review}` : undefined}
    >
      {/* Every handle is type="source". React Flow resolves an edge's SOURCE endpoint only among
          source-type handles, while (in loose connection mode) the TARGET endpoint resolves among
          source+target. Making all four source lets any handle be either end of an edge — so you
          can connect any handle to any handle, in either direction, and the edge always renders. */}
      {!diff && <LiveCard id={id} />}
      {mark && (
        <span className="absolute -top-3 right-2 z-10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-on-mark" style={{ backgroundColor: mark.colour }}>
          {mark.word}
        </span>
      )}
      <Handle id="top" type="source" position={Position.Top} className="pm-handle" style={{ background: accent }} />
      <Handle id="left" type="source" position={Position.Left} className="pm-handle" style={{ background: accent }} />

      <div
        className="pm-card-header flex items-center gap-1 px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-white"
        style={{ backgroundColor: header }}
      >
        {isStart || isEnd ? (
          <>
            <span className="px-1 py-0.5 text-white" style={{ backgroundColor: isStart ? START_GREEN : END_RED }}>
              {isStart ? 'START ▶' : 'END'}
            </span>
            {version && <span className="border border-black/10 bg-white px-1 py-0.5 text-[10px] font-semibold normal-case text-black">v{version}</span>}
          </>
        ) : (
          <span>{meta.label}</span>
        )}
        {word && !diff ? (
          <span data-live-word className="ml-auto mr-1.5 text-[10px] font-semibold normal-case tabular-nums tracking-normal">{word}</span>
        ) : (
          <span className={cn('ml-auto font-mono text-[10px] font-normal lowercase opacity-80', testing && !diff && 'mr-1.5')}>{node.id.split('::').pop()}</span>
        )}
      </div>

      <div className={cn('px-2 py-1.5 text-xs leading-snug', diff === 'removed' && 'line-through')}>{nodeHeadline(node)}</div>

      {metaBadges(node).length > 0 && (
        <div className="flex flex-wrap gap-1 px-2 pb-1.5">
          {metaBadges(node).map((bit) => (
            <span
              key={bit}
              className={cn(
                'border px-1 text-[10px] uppercase',
                bit === 'review' ? 'border-amber-500 bg-amber-400 font-semibold text-black' : 'border-border text-muted-foreground'
              )}
            >
              {bit}
            </span>
          ))}
        </div>
      )}

      <Handle id="right" type="source" position={Position.Right} className="pm-handle" style={{ background: accent }} />
      <Handle id="bottom" type="source" position={Position.Bottom} className="pm-handle" style={{ background: accent }} />
    </div>
  );
}
