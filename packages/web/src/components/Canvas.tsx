import { ReactFlow, Background, Controls, MiniMap, Panel, ConnectionMode, useReactFlow } from '@xyflow/react';
import { useEffect, useMemo, useRef } from 'react';
import { ArrowDown, ArrowRight } from 'lucide-react';
import { HOSTED } from '../lib/api';
import { useGraphStore } from '../store/graphStore';
import { useTheme } from '../store/theme';
import { flyTo, theMap } from './flyTo';
import { FlowNode } from '../flow/FlowNode';
import { GroupNode } from '../flow/GroupNode';
import { FlowEdge } from '../flow/OrthogonalEdge';
import { NODE_TYPE_META } from '../lib/nodeMeta';
import type { PmNode } from '../flow/types';
import { NotesOnMap } from './NotesPanel';
import { LiveFlows } from '../live/LiveLayer';
import { useLive } from '../live/live';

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
  const theme = useTheme((s) => s.theme);
  const testing = useLive((s) => s.colours && !s.fading);
  const loading = useGraphStore((s) => s.loading);
  const ready = useGraphStore((s) => s.content !== null);
  const showDetail = useGraphStore((s) => s.showDetail);
  // Nothing is hidden unless someone asked for it, so the button is only there when there is something to show.
  const hiddenCount = useGraphStore((s) => s.hiddenCount);
  const direction = useGraphStore((s) => s.direction);
  const look = useGraphStore((s) => `${s.direction}/${s.viewMode}/${s.activeCanvas}/${s.viewMode === 'single' ? s.activeId : ''}`);
  const focusId = useGraphStore((s) => s.focusId);
  const { onNodesChange, onEdgesChange, onConnectStart, onConnect, dragStarted, dropped, removeItems, setShowDetail, setDirection, relayout } = useGraphStore.getState();
  const flow = useReactFlow();
  useEffect(() => void (theMap.flow = flow), [flow]);

  // Another section or view: show all of it, once it is drawn.
  // Never after an edit: the map must not move under the person's hands.
  const fitted = useRef('');
  const drawn = nodes.length > 0 && !loading;
  useEffect(() => {
    if (!drawn || fitted.current === look) return;
    fitted.current = look;
    if (!useGraphStore.getState().focusId) requestAnimationFrame(() => void flow.fitView({ padding: 0.1 }));
  }, [look, drawn, flow]);

  // A new card comes into view, without changing how far the person has zoomed in (unless nothing could be read).
  useEffect(() => {
    if (!focusId || loading) return;
    useGraphStore.setState({ focusId: null });
    flyTo(flow, useGraphStore.getState().nodes, focusId, 0.6);
  }, [focusId, loading, flow]);

  return (
    <ReactFlow
      className={testing ? 'live-stage' : undefined}
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onConnectStart={onConnectStart}
      onConnect={onConnect}
      // one click is for editing and dragging, so the map must not move then; two bring the card close
      onNodeDoubleClick={(_event, n) => n.type === 'pm' && flyTo(flow, useGraphStore.getState().nodes, n.id)}
      onNodeDragStart={dragStarted}
      onNodeDragStop={(_event, _node, moved) => void dropped(moved.map((n) => n.id))}
      onSelectionDragStart={dragStarted}
      onSelectionDragStop={(_event, moved) => void dropped(moved.map((n) => n.id))}
      // deleting goes through the flows (with Undo), not through what is on the screen
      deleteKeyCode={['Backspace', 'Delete']}
      onBeforeDelete={async (gone) => {
        void removeItems(gone.nodes.map((n) => n.id), gone.edges.filter((e) => e.selected).map((e) => e.id));
        return false;
      }}
      defaultEdgeOptions={{ type: 'pm' }}
      // Loose: every handle acts as both source and target, so a manual edge can be
      // started by dragging from either end of any node. connectionRadius widens the
      // drop target so you don't have to land precisely on the handle dot.
      connectionMode={ConnectionMode.Loose}
      connectionRadius={36}
      elevateEdgesOnSelect
      fitView
      minZoom={0.02}
      colorMode={theme}
      proOptions={{ hideAttribution: true }}
    >
      <Background color="var(--map-dots)" gap={20} />
      <Controls />
      <LiveFlows />
      <MiniMap
        pannable
        zoomable
        nodeColor={(n) => {
          if (n.type === 'pmGroup') return 'var(--map-overview)';
          const d = n.data as PmNode['data'];
          return d.colors?.accent ?? NODE_TYPE_META[d.node.type].accent;
        }}
      />
      <Panel position="top-right">
        <div className="flex gap-1">
          {hiddenCount > 0 && (
            <button
              onClick={() => void setShowDetail(!showDetail)}
              title={showDetail ? 'Hide the cards marked as hidden again' : 'Show the cards that were hidden on request'}
              className={`border border-border px-2 py-1 text-xs hover:bg-muted ${showDetail ? 'bg-primary text-primary-foreground' : 'bg-surface'}`}
            >
              {showDetail ? 'Hide detail' : 'Show detail'} ({hiddenCount} hidden)
            </button>
          )}
          {/* on the website people can look at both; a project of one's own has chosen (manifest.json, "direction") */}
          {HOSTED && (
            <div data-tour="direction" role="group" aria-label="Which way the map runs" className="flex border border-border bg-surface text-xs">
              {(['vertical', 'horizontal'] as const).map((d) => (
                <button key={d} onClick={() => void setDirection(d)} aria-pressed={direction === d} className={`flex items-center gap-1 px-2 py-1 ${direction === d ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`}>
                  {d === 'vertical' ? <ArrowDown size={12} /> : <ArrowRight size={12} />} {d === 'vertical' ? 'Vertical' : 'Horizontal'}
                </button>
              ))}
            </div>
          )}
          <button onClick={() => void relayout()} title="Arrange everything again" className="border border-border bg-surface px-2 py-1 text-xs hover:bg-muted">
            Auto-layout
          </button>
          <NotesOnMap />
        </div>
      </Panel>
      {loading && (
        <Panel position="top-center">
          <span className="bg-surface px-2 py-1 text-xs text-muted-foreground">loading…</span>
        </Panel>
      )}
      {ready && !loading && nodes.length === 0 && (
        <Panel position="top-center">
          <span className="border border-border bg-surface px-3 py-2 text-xs text-muted-foreground">Nothing here yet. Click &quot;Add&quot; at the top to start: a section, or just a card.</span>
        </Panel>
      )}
    </ReactFlow>
  );
}
