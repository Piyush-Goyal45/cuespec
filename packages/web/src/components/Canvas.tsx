import { ReactFlow, Background, Controls, MiniMap, Panel, ConnectionMode } from '@xyflow/react';
import { useMemo } from 'react';
import { useGraphStore } from '../store/graphStore';
import { FlowNode } from '../flow/FlowNode';
import { GroupNode } from '../flow/GroupNode';
import { FlowEdge } from '../flow/OrthogonalEdge';
import { NODE_TYPE_META } from '../lib/nodeMeta';
import type { PmNode } from '../flow/types';

const nodeTypes = { pm: FlowNode, pmGroup: GroupNode };
const edgeTypes = { pm: FlowEdge };

export function Canvas() {
  const nodes = useGraphStore((s) => s.nodes);
  const allEdges = useGraphStore((s) => s.edges);
  const selectedId = useGraphStore((s) => s.selectedId);
  // 'alt' dependency lines (the re-tested producer paths) show only while their consumer/producer
  // node is selected — keeps the all-sections canvas clean; default + every other edge always show.
  const edges = useMemo(
    () => allEdges.filter((e) => e.data?.dependency !== 'alt' || e.source === selectedId || e.target === selectedId),
    [allEdges, selectedId],
  );
  const onNodesChange = useGraphStore((s) => s.onNodesChange);
  const onEdgesChange = useGraphStore((s) => s.onEdgesChange);
  const onConnectStart = useGraphStore((s) => s.onConnectStart);
  const onConnect = useGraphStore((s) => s.onConnect);
  const relayout = useGraphStore((s) => s.relayout);
  const loading = useGraphStore((s) => s.loading);
  const showDetail = useGraphStore((s) => s.showDetail);
  const setShowDetail = useGraphStore((s) => s.setShowDetail);

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onConnectStart={onConnectStart}
      onConnect={onConnect}
      defaultEdgeOptions={{ type: 'pm' }}
      // Loose: every handle acts as both source and target, so a manual edge can be
      // started by dragging from either end of any node. connectionRadius widens the
      // drop target so you don't have to land precisely on the handle dot.
      connectionMode={ConnectionMode.Loose}
      connectionRadius={36}
      elevateEdgesOnSelect
      fitView
      minZoom={0.1}
      proOptions={{ hideAttribution: true }}
    >
      <Background color="#e5e7eb" gap={20} />
      <Controls />
      <MiniMap
        pannable
        zoomable
        nodeColor={(n) => {
          if (n.type === 'pmGroup') return '#e2e8f0';
          const d = n.data as PmNode['data'];
          return d.colors?.accent ?? NODE_TYPE_META[d.node.type].accent;
        }}
      />
      <Panel position="top-right">
        <div className="flex gap-1">
          <button
            onClick={() => void setShowDetail(!showDetail)}
            title={showDetail ? 'Hide detail nodes (variants, canaries, correct-reds)' : 'Show all hidden detail nodes'}
            className={`border border-border px-2 py-1 text-xs hover:bg-muted ${showDetail ? 'bg-primary text-primary-foreground' : 'bg-white'}`}
          >
            {showDetail ? 'Hide detail' : 'Show detail'}
          </button>
          <button
            onClick={() => void relayout()}
            className="border border-border bg-white px-2 py-1 text-xs hover:bg-muted"
          >
            Auto-layout
          </button>
        </div>
      </Panel>
      {loading && (
        <Panel position="top-center">
          <span className="bg-white px-2 py-1 text-xs text-muted-foreground">loading…</span>
        </Panel>
      )}
    </ReactFlow>
  );
}
