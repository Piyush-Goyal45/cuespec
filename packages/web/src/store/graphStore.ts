import { create } from 'zustand';
import { applyNodeChanges, applyEdgeChanges } from '@xyflow/react';
import { validateWorkflowVersioning } from '@cuespec/schema';
import type { Edge, Graph, GraphNode, Manifest, NodeType } from '@cuespec/schema';
import { fetchManifest, fetchGraph, saveGraph, fetchAllLayout, saveAllLayout } from '../lib/api';
import { buildRfNodes, buildGroupNodes, buildRfEdges, applyLanes, nodeCenterX, rfEdgeFrom, orientConnection, partitionNotes, stripHidden, mergeSections, toGraph, dependencyEdges } from '../flow/graphMap';
import { layoutGraph, setBlockLayoutSections } from '../flow/layout';
import { computeNodeColors } from '../flow/workflowColors';
import { isPmNode } from '../flow/types';
import type { CanvasNode, PmNode } from '../flow/types';
import type { GraphStore } from './types';

function makeDefaultNode(type: NodeType, id: string): GraphNode {
  switch (type) {
    case 'workflow-start':
      return { id, type, workflowTitle: 'NEW WORKFLOW', version: '1' };
    case 'workflow-end':
      return { id, type, workflowTitle: 'NEW WORKFLOW', version: '1' };
    case 'action':
      return { id, type, action: 'New action', expectedByRole: {}, status: 'draft' };
    case 'looper':
      return { id, type, action: 'New looper', expectedByRole: {}, status: 'draft', sheetRef: 'sheets/TODO.csv' };
    case 'reference':
      return { id, type, target: { section: 'todo', nodeId: 'todo' } };
    case 'comment':
      return { id, type, text: 'New comment', flavor: 'personal' };
    case 'precondition':
      return { id, type, describes: 'New precondition' };
    case 'credential':
      return { id, type, key: 'mainUser', produces: ['approved-account'], describes: 'Provided identity' };
  }
}

interface BuiltGraph {
  nodes: CanvasNode[];
  edges: ReturnType<typeof buildRfEdges>;
  centerX: Record<string, number>;
  notes: GraphNode[];
  noteEdges: Edge[];
  title: string;
  version: number;
  versionErrors: string[];
}

async function buildFromGraph(
  graph: Graph,
  opts: { validateVersions?: boolean; withDeps?: boolean; hideDetail?: boolean } = {},
): Promise<BuiltGraph> {
  const { validateVersions = true, withDeps = false, hideDetail = false } = opts;
  // Default view hides `hidden` detail nodes (+ their edges) so the canvas shows the happy path +
  // key negatives; "Show detail" passes hideDetail=false to reveal the full graph.
  const base = hideDetail ? stripHidden(graph) : graph;
  // Single-section view: inject the producer→consumer state hand-off (blue) edges so separate
  // workflows read as connected. The merged view already embeds them (mergeSections), so it opts out.
  const g = withDeps
    ? { ...base, edges: [...base.edges, ...dependencyEdges(base.nodes, base.edges)] }
    : base;
  const { mainNodes, mainEdges, notes, noteEdges } = partitionNotes(g);
  const { placements, routes, groups } = await layoutGraph(g);
  const colorOf = computeNodeColors(base);
  const centerX = nodeCenterX(placements, groups);
  return {
    nodes: [...buildGroupNodes(groups), ...buildRfNodes(mainNodes, placements, colorOf)],
    edges: buildRfEdges(mainEdges, routes, centerX),
    centerX,
    notes,
    noteEdges,
    title: graph.title,
    version: graph.version,
    // Version invariants are per-section; the merged all-sections graph deliberately re-uses
    // titles across sections (same title = same colour), so skip the check there.
    versionErrors: validateVersions ? validateWorkflowVersioning(graph) : [],
  };
}

/** Current on-canvas positions/sizes of every section box + free reference node (for persistence). */
function extractAllPositions(nodes: CanvasNode[]): Record<string, { x: number; y: number; width?: number; height?: number }> {
  const out: Record<string, { x: number; y: number; width?: number; height?: number }> = {};
  for (const n of nodes) {
    // Section boxes AND nested feature sub-boxes are hand-arrangeable + persisted. A nested box's
    // position is RELATIVE to its section (React Flow child coords), so it round-trips as-is: moving a
    // section leaves its children's relative offsets unchanged; moving a child updates just its offset.
    if (n.type === 'pmGroup') {
      out[n.id.replace('group__', '')] = {
        x: n.position.x,
        y: n.position.y,
        ...(typeof n.width === 'number' ? { width: n.width } : {}),
        ...(typeof n.height === 'number' ? { height: n.height } : {}),
      };
    } else if (isPmNode(n) && !n.parentId) {
      out[n.id] = { x: n.position.x, y: n.position.y };
    }
  }
  return out;
}

/** Sections on the active canvas (or every section when no canvas is active — single-canvas manifests). */
function sectionsForCanvas(manifest: Manifest, activeCanvas: string | null) {
  return activeCanvas ? manifest.sections.filter((s) => s.canvas === activeCanvas) : manifest.sections;
}

/**
 * Dependency (state hand-off) edges for ONE section, classified in the FULL MERGED context — so the
 * per-section view lays out identically to the all-sections view. In isolation a section can't see a
 * cross-section producer (e.g. cart makes `filled-cart`), so it wrongly treats its own
 * internal loop-back (a declined payment bounced back to the cart) as the solid producer and the layout drifts.
 * Merging every section gives the correct default/alt split; we then de-namespace the intra edges back
 * to this section's raw node ids. View-only — `toGraph` strips xdep-* on save.
 */
async function sectionContextDeps(manifest: Manifest, activeCanvas: string | null, sectionId: string): Promise<Edge[]> {
  const sections = await Promise.all(
    sectionsForCanvas(manifest, activeCanvas).map(async (s) => ({ id: s.id, graph: await fetchGraph(s.id) })),
  );
  const merged = mergeSections(sections);
  const prefix = `${sectionId}::`;
  const strip = (nid: string) => (nid.startsWith(prefix) ? nid.slice(prefix.length) : nid);
  return merged.edges
    .filter((e) => e.id.startsWith('xdep-') && e.source.startsWith(prefix) && e.target.startsWith(prefix))
    .map((e) => {
      const dep = e.id.startsWith('xdep-alt') ? 'xdep-alt' : 'xdep-def';
      const source = strip(e.source);
      const target = strip(e.target);
      return { ...e, id: `${dep}::${source}->${target}`, source, target };
    });
}

/**
 * Fetch every section, merge into one graph, and build it (all-sections view). Auto-layout is only
 * the starting point: when `applySaved`, hand-curated positions/sizes from all-layout.json are
 * overlaid on top (and the elk bends are dropped so every edge routes live from the moved handles).
 */
async function buildAllSections(manifest: Manifest, activeCanvas: string | null, applySaved = true, hideDetail = false): Promise<BuiltGraph> {
  const sections = await Promise.all(
    sectionsForCanvas(manifest, activeCanvas).map(async (s) => ({ id: s.id, graph: await fetchGraph(s.id) })),
  );
  const built = await buildFromGraph(mergeSections(sections), { validateVersions: false, hideDetail });
  if (!applySaved) return built;

  const { positions } = await fetchAllLayout();
  if (Object.keys(positions).length === 0) return built;

  const nodes = built.nodes.map((n) => {
    if (n.type === 'pmGroup') {
      const p = positions[n.id.replace('group__', '')];
      if (!p) return n;
      return {
        ...n,
        position: { x: p.x, y: p.y },
        ...(typeof p.width === 'number' ? { width: p.width } : {}),
        ...(typeof p.height === 'number' ? { height: p.height } : {}),
      };
    }
    if (isPmNode(n) && !n.parentId) {
      const p = positions[n.id];
      return p ? { ...n, position: { x: p.x, y: p.y } } : n;
    }
    return n;
  });
  // A hand-placed box invalidates the elk-computed bends — let edges route live from the handles.
  const edges = built.edges.map((e) => (e.data?.bends?.length ? { ...e, data: { ...e.data, bends: undefined } } : e));
  return { ...built, nodes, edges };
}

/** Node a manual connection drag started on, so onConnect can orient the edge by drag direction. */
let connectStartNode: string | null = null;

function currentGraph(state: GraphStore): Graph {
  return toGraph(state.activeId ?? 'section', state.title, state.version, state.nodes, state.edges, state.notes, state.noteEdges);
}

export const useGraphStore = create<GraphStore>((set, get) => ({
  manifest: null,
  activeId: null,
  activeCanvas: null,
  viewMode: 'single',
  showDetail: false,
  title: '',
  version: 1,
  nodes: [],
  edges: [],
  notes: [],
  noteEdges: [],
  centerX: {},
  selectedId: null,
  dirty: false,
  loading: false,
  saving: false,
  error: null,
  versionErrors: [],

  init: async () => {
    try {
      const manifest = await fetchManifest();
      setBlockLayoutSections(manifest.sections.filter((s) => s.layout === 'blocks').map((s) => s.id));
      const activeCanvas = manifest.canvases?.[0]?.id ?? null;
      set({ manifest, activeCanvas });
      const first = sectionsForCanvas(manifest, activeCanvas)[0];
      if (first) await get().selectSection(first.id);
    } catch (error: unknown) {
      set({ error: String(error) });
    }
  },

  selectCanvas: async (id) => {
    const manifest = get().manifest;
    set({ activeCanvas: id });
    if (!manifest) return;
    // In the merged view, rebuild it for the new canvas; otherwise open the canvas's first section.
    if (get().viewMode === 'all') {
      set({ loading: true, error: null, selectedId: null });
      try {
        const built = await buildAllSections(manifest, id, true, !get().showDetail);
        set({ ...built, dirty: false, loading: false });
      } catch (error: unknown) {
        set({ error: String(error), loading: false });
      }
      return;
    }
    const first = sectionsForCanvas(manifest, id)[0];
    if (first) {
      await get().selectSection(first.id);
    } else {
      // an empty canvas (e.g. mobile before any flow is authored) — show a blank section view.
      set({ activeId: null, title: '', nodes: [], edges: [], notes: [], noteEdges: [], centerX: {}, selectedId: null, dirty: false, versionErrors: [] });
    }
  },

  selectSection: async (id) => {
    set({ loading: true, error: null, selectedId: null });
    try {
      const graph = await fetchGraph(id);
      const manifest = get().manifest;
      // Classify this section's dependency lines in the FULL merged context (not in isolation) so the
      // per-section layout is identical to the all-sections view. Falls back to isolated deps if the
      // manifest isn't loaded yet.
      const deps = manifest
        ? await sectionContextDeps(manifest, get().activeCanvas, id)
        : dependencyEdges(graph.nodes, graph.edges);
      const g: Graph = { ...graph, edges: [...graph.edges, ...deps] };
      const built = await buildFromGraph(g, { withDeps: false, hideDetail: !get().showDetail });
      set({ activeId: id, viewMode: 'single', ...built, dirty: false, loading: false });
    } catch (error: unknown) {
      set({ error: String(error), loading: false });
    }
  },

  setViewMode: async (mode) => {
    if (mode === get().viewMode) return;
    if (mode === 'single') {
      set({ viewMode: 'single' });
      const manifest = get().manifest;
      const id = get().activeId ?? (manifest ? sectionsForCanvas(manifest, get().activeCanvas)[0]?.id : undefined);
      if (id) await get().selectSection(id);
      return;
    }
    // 'all' — merge the active canvas's sections onto one canvas (view-only; edits happen per-section).
    set({ viewMode: 'all', loading: true, error: null, selectedId: null });
    try {
      const manifest = get().manifest ?? (await fetchManifest());
      const built = await buildAllSections(manifest, get().activeCanvas, true, !get().showDetail);
      set({ manifest, ...built, dirty: false, loading: false });
    } catch (error: unknown) {
      set({ error: String(error), loading: false });
    }
  },

  setShowDetail: async (v) => {
    if (v === get().showDetail) return;
    set({ showDetail: v });
    // Re-run the current view so the hidden filter applies (layout re-flows over the visible set).
    if (get().viewMode === 'all') {
      const manifest = get().manifest;
      if (!manifest) return;
      set({ loading: true, error: null, selectedId: null });
      try {
        const built = await buildAllSections(manifest, get().activeCanvas, true, !v);
        set({ ...built, dirty: false, loading: false });
      } catch (error: unknown) {
        set({ error: String(error), loading: false });
      }
    } else {
      const id = get().activeId;
      if (id) await get().selectSection(id);
    }
  },

  onNodesChange: (changes) => {
    const nodes = applyNodeChanges<CanvasNode>(changes, get().nodes);
    // positions are layout-derived and not persisted, so moving nodes doesn't dirty the graph.
    const becameDirty = changes.some((c) => c.type === 'remove');

    // When a node is dragged, drop the frozen elk bends on every edge touching it so the edge
    // re-routes live from the current handle positions (the elbow follows the node horizontally)
    // instead of threading a now-stale fixed bend point. Bends aren't persisted, so this is
    // purely visual and doesn't dirty the graph; Auto-layout recomputes them.
    const movedIds = new Set(changes.flatMap((c) => (c.type === 'position' && c.position ? [c.id] : [])));
    const edges =
      movedIds.size === 0
        ? get().edges
        : get().edges.map((e) =>
            (movedIds.has(e.source) || movedIds.has(e.target)) && e.data?.bends?.length
              ? { ...e, data: { ...e.data, bends: undefined } }
              : e,
          );

    const selected = nodes.find((n) => n.selected && isPmNode(n));
    set((state) => ({ nodes, edges, selectedId: selected?.id ?? null, dirty: state.dirty || becameDirty }));

    // All-sections view: once a drag or resize settles, persist the curated positions/sizes so the
    // hand arrangement survives reloads (auto-layout is only ever the starting point).
    if (get().viewMode === 'all') {
      const settled = changes.some(
        (c) => (c.type === 'position' && c.dragging === false) || (c.type === 'dimensions' && c.resizing === false),
      );
      if (settled) void saveAllLayout({ positions: extractAllPositions(nodes) });
    }
  },

  onEdgesChange: (changes) => {
    const applied = applyEdgeChanges(changes, get().edges);
    const removed = changes.some((c) => c.type === 'remove');
    // a removal can leave a once-shared handle with a single edge — re-lane so it recentres.
    const edges = removed ? applyLanes(applied, get().centerX) : applied;
    set((state) => ({ edges, dirty: state.dirty || removed }));
  },

  onConnectStart: (_event, params) => {
    connectStartNode = params.nodeId;
  },

  onConnect: (connection) => {
    if (!connection.source || !connection.target) return;
    // Orient by drag direction so the arrow points at the node dropped on (see orientConnection).
    const { source, target, sourceHandle, targetHandle } = orientConnection(connectStartNode, {
      source: connection.source,
      target: connection.target,
      sourceHandle: connection.sourceHandle,
      targetHandle: connection.targetHandle,
    });
    connectStartNode = null;
    const edge = rfEdgeFrom({ id: `e-${Date.now()}`, source, target, kind: 'flow' });
    // anchor the manual edge to whichever handles were dragged (top/bottom/left/right),
    // so a side-handle branch or loop-back routes from the side it was drawn from.
    edge.sourceHandle = sourceHandle ?? 'bottom';
    edge.targetHandle = targetHandle ?? 'top';
    // re-lane so the new edge and any it now shares a handle with stay spread apart.
    set((state) => ({ edges: applyLanes([...state.edges, edge], state.centerX), dirty: true }));
  },

  select: (id) => {
    set((state) => ({
      selectedId: id,
      nodes: state.nodes.map((n) => (isPmNode(n) ? { ...n, selected: n.id === id } : n)),
    }));
  },

  updateNode: (id, updater) => {
    set((state) => {
      const nodes = state.nodes.map((n) =>
        isPmNode(n) && n.id === id ? { ...n, data: { ...n.data, node: updater(n.data.node) } } : n,
      );
      const next = { ...state, nodes };
      return { nodes, dirty: true, versionErrors: validateWorkflowVersioning(currentGraph(next)) };
    });
  },

  addNode: (type) => {
    const id = `node-${Date.now()}`;
    const rfNode: PmNode = {
      id,
      type: 'pm',
      position: { x: 40, y: 40 },
      selected: true,
      zIndex: 1,
      data: { node: makeDefaultNode(type, id) },
    };
    set((state) => ({
      nodes: [...state.nodes.map((n) => (isPmNode(n) ? { ...n, selected: false } : n)), rfNode],
      selectedId: id,
      dirty: true,
    }));
  },

  deleteSelected: () => {
    const { selectedId } = get();
    if (!selectedId) return;
    set((state) => ({
      nodes: state.nodes.filter((n) => n.id !== selectedId),
      edges: applyLanes(
        state.edges.filter((e) => e.source !== selectedId && e.target !== selectedId),
        state.centerX,
      ),
      noteEdges: state.noteEdges.filter((e) => e.source !== selectedId && e.target !== selectedId),
      selectedId: null,
      dirty: true,
    }));
  },

  relayout: async () => {
    const state = get();
    if (state.viewMode === 'all') {
      if (!state.manifest) return;
      // Auto-layout = a fresh tidy: rebuild from elk (ignoring saved positions) and make that the
      // new saved baseline, so the tidy sticks until the boxes are hand-moved again.
      const built = await buildAllSections(state.manifest, state.activeCanvas, false, !state.showDetail);
      set({ ...built, selectedId: null });
      void saveAllLayout({ positions: extractAllPositions(built.nodes) });
      return;
    }
    if (!state.activeId) return;
    const built = await buildFromGraph(currentGraph(state), { withDeps: true, hideDetail: !state.showDetail });
    set({ ...built, dirty: true, selectedId: null });
  },

  save: async () => {
    const state = get();
    // the all-sections view is a read-only merge (namespaced ids, cross-section refs) — never save it.
    if (state.viewMode === 'all' || !state.activeId) return;
    const graph = currentGraph(state);
    const versionErrors = validateWorkflowVersioning(graph);
    if (versionErrors.length > 0) {
      set({ versionErrors, error: 'Fix workflow versioning before saving' });
      return;
    }
    set({ saving: true, error: null });
    try {
      await saveGraph(state.activeId, graph);
      set({ saving: false, dirty: false });
    } catch (error: unknown) {
      set({ saving: false, error: String(error) });
    }
  },
}));
