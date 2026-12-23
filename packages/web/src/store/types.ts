import type { OnNodesChange, OnEdgesChange, OnConnect, OnConnectStart } from '@xyflow/react';
import type { Edge, GraphNode, Manifest, NodeType } from '@cuespec/schema';
import type { CanvasNode, PmEdge } from '../flow/types';

export interface GraphStore {
  manifest: Manifest | null;
  activeId: string | null;
  /** The active canvas id (from `manifest.canvases`); null for a single-canvas manifest. */
  activeCanvas: string | null;
  /** 'single' = one section (left-rail pick); 'all' = every section on the active canvas, merged. */
  viewMode: 'single' | 'all';
  /** false (default) = hide `hidden` detail nodes → happy path + key negatives only; true = show all. */
  showDetail: boolean;
  title: string;
  version: number;
  nodes: CanvasNode[];
  edges: PmEdge[];
  /** comment + precondition nodes, parked off-canvas in the side panel. */
  notes: GraphNode[];
  /** edges touching a note node, preserved across save. */
  noteEdges: Edge[];
  /** absolute centre-x per node, used to order edge lanes without crossings. */
  centerX: Record<string, number>;
  selectedId: string | null;
  dirty: boolean;
  loading: boolean;
  saving: boolean;
  error: string | null;
  versionErrors: string[];

  init: () => Promise<void>;
  selectSection: (id: string) => Promise<void>;
  selectCanvas: (id: string) => Promise<void>;
  setViewMode: (mode: 'single' | 'all') => Promise<void>;
  setShowDetail: (v: boolean) => Promise<void>;
  onNodesChange: OnNodesChange<CanvasNode>;
  onEdgesChange: OnEdgesChange<PmEdge>;
  onConnectStart: OnConnectStart;
  onConnect: OnConnect;
  select: (id: string | null) => void;
  updateNode: (id: string, updater: (node: GraphNode) => GraphNode) => void;
  addNode: (type: NodeType) => void;
  deleteSelected: () => void;
  relayout: () => Promise<void>;
  save: () => Promise<void>;
}
