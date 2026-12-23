import { MarkerType } from '@xyflow/react';
import type { CSSProperties } from 'react';
import type { Edge, Graph, GraphNode, EdgeKind } from '@cuespec/schema';
import type { PmEdge, PmNode, PmGroupNode, CanvasNode, GroupBox, XY, PlacedNode, NodeColors } from './types';
import { isPmNode } from './types';
import { NODE_WIDTH } from './layout';
import { reducedSectionEdges } from './spine';

/** Gap between adjacent lanes when several edges share one handle. */
const LANE_SPACING = 16;

const EDGE_COLOR: Record<EdgeKind, string> = {
  flow: '#64748b',
  reference: '#9c36b5',
  comment: '#2f9e44',
};

/** Producer→consumer dependency lines: solid indigo default (within-section hand-off), RED DOTTED
 *  when the hand-off crosses sections (incl. feeding a credential), faint dashed alt (hidden). */
const DEP_DEFAULT_COLOR = '#4f46e5';
const DEP_ALT_COLOR = '#94a3b8';
const DEP_XSECTION_COLOR = '#e03131';

/** A hand-off crosses sections when both endpoints are section-namespaced (`sec::id`) and differ. */
function isCrossSection(source: string, target: string): boolean {
  const s = source.includes('::') ? source.slice(0, source.indexOf('::')) : null;
  const t = target.includes('::') ? target.slice(0, target.indexOf('::')) : null;
  return s !== null && t !== null && s !== t;
}

function edgeStyle(kind: EdgeKind): CSSProperties {
  const stroke = EDGE_COLOR[kind];
  if (kind === 'reference') return { stroke, strokeWidth: 1.5, strokeDasharray: '6 4' };
  return { stroke, strokeWidth: 1.5 };
}

/** 'default' | 'alt' | undefined, decoded from the synthetic producer-edge id prefix. */
function depOf(edgeId: string): 'default' | 'alt' | undefined {
  if (edgeId.startsWith('xdep-def')) return 'default';
  if (edgeId.startsWith('xdep-alt')) return 'alt';
  return undefined;
}

export function buildRfNodes(
  nodes: GraphNode[],
  placements: Record<string, PlacedNode>,
  colorOf: Record<string, NodeColors>,
): PmNode[] {
  return nodes.map((node) => {
    const placed = placements[node.id];
    const rfNode: PmNode = {
      id: node.id,
      type: 'pm',
      position: placed ? { x: placed.x, y: placed.y } : node.position ?? { x: 0, y: 0 },
      data: { node, colors: colorOf[node.id] },
      zIndex: 1,
    };
    if (placed?.parentId) {
      rfNode.parentId = placed.parentId;
      rfNode.extent = 'parent';
    }
    return rfNode;
  });
}

export function buildGroupNodes(groups: GroupBox[]): PmGroupNode[] {
  return groups.map((group) => {
    const nested = group.parentId !== undefined;
    return {
      id: `group__${group.id}`,
      type: 'pmGroup',
      className: 'pm-group-node',
      position: { x: group.x, y: group.y },
      data: { label: group.label, nested },
      // width/height as node dimensions (not style) so NodeResizer can stretch the box.
      width: group.width,
      height: group.height,
      // Both section boxes AND nested feature sub-boxes are first-class: draggable by their header
      // (see GroupNode), selectable (reveals the resize handles). A nested box is additionally pinned
      // to its section (`parentId` + `extent: parent`) so it stays inside and travels with a section
      // drag, but can still be moved/resized on its own within the section.
      draggable: true,
      dragHandle: '.pm-group-header',
      selectable: true,
      ...(nested ? { parentId: group.parentId, extent: 'parent' as const } : {}),
      connectable: false,
      deletable: false,
      zIndex: 0,
    };
  });
}

/**
 * Orient a freshly-drawn connection by drag direction: the node the drag STARTED on becomes the
 * source, so the arrow points at the node dropped on — regardless of which handle types were used
 * (React Flow otherwise forces the arrowhead onto the target-type handle).
 */
export function orientConnection(
  startNode: string | null,
  c: { source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null },
): { source: string; target: string; sourceHandle: string | null; targetHandle: string | null } {
  let source = c.source;
  let target = c.target;
  let sourceHandle = c.sourceHandle ?? null;
  let targetHandle = c.targetHandle ?? null;
  if (startNode && source !== startNode) {
    [source, target] = [target, source];
    [sourceHandle, targetHandle] = [targetHandle, sourceHandle];
  }
  return { source, target, sourceHandle, targetHandle };
}

export function rfEdgeFrom(edge: Edge, bends?: XY[]): PmEdge {
  const dep = depOf(edge.id);
  // A visible (default) hand-off that crosses sections is a cross-section line -> RED DOTTED.
  const xsection = dep === 'default' && isCrossSection(edge.source, edge.target);
  const color = xsection
    ? DEP_XSECTION_COLOR
    : dep === 'alt'
      ? DEP_ALT_COLOR
      : dep === 'default'
        ? DEP_DEFAULT_COLOR
        : EDGE_COLOR[edge.kind];
  const style: CSSProperties = xsection
    ? { stroke: color, strokeWidth: 1.75, strokeDasharray: '4 4' }
    : dep
      ? dep === 'alt'
        ? { stroke: color, strokeWidth: 1.25, strokeDasharray: '2 3' }
        : { stroke: color, strokeWidth: 1.75 }
      : edgeStyle(edge.kind);
  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    // Laid-out edges anchor bottom→top (elk's assumption); manual edges override these in
    // onConnect with whichever handles the user dragged from.
    sourceHandle: 'bottom',
    targetHandle: 'top',
    label: edge.label,
    type: 'pm',
    style,
    markerEnd: { type: MarkerType.ArrowClosed, color },
    data: { kind: edge.kind, bends, ...(dep ? { dependency: dep } : {}) },
  };
}

/** Absolute centre-x of each main node (group origin + relative placement), for lane ordering. */
export function nodeCenterX(placements: Record<string, PlacedNode>, groups: GroupBox[]): Record<string, number> {
  const groupX = new Map(groups.map((g) => [`group__${g.id}`, g.x]));
  const out: Record<string, number> = {};
  for (const [id, p] of Object.entries(placements)) {
    const base = p.parentId ? groupX.get(p.parentId) ?? 0 : 0;
    out[id] = base + p.x + NODE_WIDTH / 2;
  }
  return out;
}

/**
 * Assign each edge a lane offset at every handle it shares with other edges, so converging /
 * diverging edges run as parallel lines instead of stacking into one. Lanes within a group are
 * ordered by the opposite endpoint's x so the parallel lines don't cross. Single-edge handles
 * get offset 0 (untouched). Mutates nothing — returns edges with lanes written into data.
 */
export function applyLanes(edges: PmEdge[], centerX: Record<string, number>): PmEdge[] {
  const lane = new Map<string, { s: number; t: number }>(edges.map((e) => [e.id, { s: 0, t: 0 }]));
  const groups = new Map<string, { end: 's' | 't'; members: PmEdge[] }>();

  for (const e of edges) {
    for (const end of ['s', 't'] as const) {
      const node = end === 's' ? e.source : e.target;
      const handle = (end === 's' ? e.sourceHandle : e.targetHandle) ?? '';
      const key = `${end}|${node}|${handle}`;
      const g = groups.get(key) ?? { end, members: [] };
      g.members.push(e);
      groups.set(key, g);
    }
  }

  for (const { end, members } of groups.values()) {
    if (members.length < 2) continue;
    const ordered = [...members].sort((a, b) => {
      const ax = centerX[end === 's' ? a.target : a.source] ?? 0;
      const bx = centerX[end === 's' ? b.target : b.source] ?? 0;
      return ax - bx || a.id.localeCompare(b.id);
    });
    ordered.forEach((e, i) => {
      const offset = (i - (ordered.length - 1) / 2) * LANE_SPACING;
      const slot = lane.get(e.id);
      if (slot) slot[end] = offset;
    });
  }

  return edges.map((e) => {
    const l = lane.get(e.id) ?? { s: 0, t: 0 };
    return { ...e, data: { ...e.data, kind: e.data?.kind ?? 'flow', sourceLane: l.s, targetLane: l.t } };
  });
}

export function buildRfEdges(edges: Edge[], routes: Record<string, XY[]>, centerX: Record<string, number> = {}): PmEdge[] {
  return applyLanes(
    edges.map((edge) => rfEdgeFrom(edge, routes[edge.id])),
    centerX,
  );
}

/**
 * Producer→consumer state hand-off edges: match each workflow-start's `requires` handle to the
 * workflow-end(s) that `produce` it, drawn end→start (blue; the default producer solid, alternates
 * faint-dashed on select). A cross-workflow link IS a state hand-off, not a `flow` edge — so this is
 * how separate workflows connect on the canvas, in BOTH the single-section and all-sections views.
 * Deduped so it never doubles an existing line:
 *  - pair-level: skip when an explicit edge (a `flow` step or a pink loop-back `reference`) already
 *    connects that same end→start pair — the authored line stays the only one;
 *  - section-level (merged view): skip when a cross-section `reference` from the producer's section
 *    already feeds that start (refInto).
 */
export function dependencyEdges(
  nodes: GraphNode[],
  explicitEdges: Edge[],
  refInto?: Map<string, Set<string>>,
  sectionOf?: (id: string) => string,
  /** section id → spine position (its manifest index). Enables the nearest-upstream rule below;
   *  omitted in the single-section view (one section — nearest-upstream is moot there). */
  orderOf?: (section: string) => number,
): Edge[] {
  const producers = new Map<string, { endId: string; def: boolean }[]>();
  for (const node of nodes) {
    // A workflow-end produces state at its exit; a `credential` node produces a BOOTSTRAP state it
    // stands in for (the provided-identity exception) — both feed a downstream start's `requires`.
    if ((node.type !== 'workflow-end' && node.type !== 'credential') || !node.produces) continue;
    const defaults = new Set(node.type === 'workflow-end' ? node.producesDefault ?? [] : []);
    for (const handle of node.produces) {
      const list = producers.get(handle) ?? [];
      list.push({ endId: node.id, def: defaults.has(handle) });
      producers.set(handle, list);
    }
  }
  const explicitPairs = new Set(explicitEdges.map((e) => `${e.source}->${e.target}`));
  // Section-level spine, reduced to n→n+1 (merged view only). A cross-section forward hand-off NOT in
  // this set is inherited through an intervening section → hidden. See spine.ts.
  const kept = sectionOf && orderOf ? reducedSectionEdges(nodes, sectionOf, orderOf) : null;

  // Handle-aware skip-level test. The section-level reduction (`kept`) is topological — it hides a
  // producer→consumer pair whenever ANY path already connects the sections. But a section only carries
  // a handle downstream if it actually touches it: `courier-onboarding` carries `approved-restaurant`
  // (it requires it) but NOT `verified-customer` / `active-menu` (the courier detour never uses
  // them). So a cross-section line is inherited (hidden) only when the SPECIFIC handle flows through an
  // intervening kept-ancestor that carries it (requires or re-emits it); otherwise it's a genuine
  // direct dependency and must stay visible — even if the section pair was reduced away for OTHER handles.
  let carriesBySection: Map<string, Set<string>> | null = null;
  let keptParents: Map<string, string[]> | null = null;
  const ancestorCache = new Map<string, Set<string>>();
  if (kept && sectionOf) {
    const so = sectionOf;
    carriesBySection = new Map();
    const carry = (sec: string, h: string) => {
      let s = carriesBySection!.get(sec);
      if (!s) carriesBySection!.set(sec, (s = new Set()));
      s.add(h);
    };
    for (const n of nodes) {
      const sec = so(n.id);
      if ((n.type === 'workflow-start' || n.type === 'credential') && n.requires) for (const h of n.requires) carry(sec, h);
      if ((n.type === 'workflow-end' || n.type === 'credential') && n.produces) for (const h of n.produces) carry(sec, h);
    }
    keptParents = new Map();
    for (const e of kept) {
      const [u, v] = e.split('->');
      const p = keptParents.get(v) ?? [];
      p.push(u);
      keptParents.set(v, p);
    }
  }
  const keptAncestors = (sec: string): Set<string> => {
    const cached = ancestorCache.get(sec);
    if (cached) return cached;
    const seen = new Set<string>();
    const stack = [...(keptParents?.get(sec) ?? [])];
    while (stack.length) {
      const x = stack.pop() as string;
      if (seen.has(x)) continue;
      seen.add(x);
      for (const p of keptParents?.get(x) ?? []) stack.push(p);
    }
    ancestorCache.set(sec, seen);
    return seen;
  };
  /** handle h reaches cSec through the spine (so a direct pSec→cSec line is redundant) iff some
   *  intervening kept-ancestor X of cSec (strictly between pSec and cSec in order) carries h. */
  const inheritedThrough = (h: string, pSec: string, cSec: string): boolean => {
    if (!carriesBySection || !orderOf) return true;
    for (const x of keptAncestors(cSec)) {
      if (x === pSec) continue;
      if (orderOf(pSec) < orderOf(x) && orderOf(x) < orderOf(cSec) && carriesBySection.get(x)?.has(h)) return true;
    }
    return false;
  };

  const out: Edge[] = [];
  for (const node of nodes) {
    // A credential can also CONSUME (its `requires` is a narrative "built by" that draws the red
    // cross-section line into it; the DFS still stops at the credential — the provided-identity login).
    if ((node.type !== 'workflow-start' && node.type !== 'credential') || !node.requires) continue;
    const cSec = sectionOf ? sectionOf(node.id) : null;

    // Aggregate per PRODUCER across all of this consumer's requires-handles: exactly ONE line per
    // producer pair (a store feeding a start several handles is one line). The line is HIDDEN (alt) only
    // when it is redundant for EVERY handle it supplies; if the producer is a PRIMARY source for even one
    // handle, the line shows. Both alt reasons are decided PER HANDLE (a default-producer rivalry for one
    // handle must never mute an unrelated handle's line — that would hide active-courier just because
    // assigned-order had a designated default).
    const perProducer = new Map<string, { label: string; alt: boolean }>();

    for (const handle of node.requires) {
      // Never let a node satisfy its OWN `requires` (a store that produces AND requires a handle — the
      // pass-through cast re-emitting active-menu — must not self-loop).
      let list = (producers.get(handle) ?? []).filter((p) => p.endId !== node.id);
      // Prefer a SAME-SECTION producer (merged view, ids `sec::id`): a section satisfies its own
      // `requires` from its own end/credential, so a handle produced in several sections must not draw
      // from another section's producer. EXCEPTION: keep the forward spine parent alongside same-section
      // producers so an internal loop-back (order-placing's payment-declined → cart) doesn't hide the
      // PRIMARY upstream source (cart → order-placing still draws).
      if (sectionOf) {
        const so = sectionOf;
        const here = so(node.id);
        const same = list.filter((p) => so(p.endId) === here);
        if (same.length) {
          const spineParent =
            kept && orderOf
              ? list.filter((p) => {
                  const ps = so(p.endId);
                  return ps !== here && orderOf(ps) < orderOf(here) && kept.has(`${ps}->${here}`);
                })
              : [];
          list = [...same, ...spineParent];
        }
      }
      // Does this handle have a forward (earlier-section) producer? — makes a BACKWARD producer spurious.
      const handleHasForward =
        kept && sectionOf && orderOf && cSec !== null
          ? list.some((p) => {
              const ps = sectionOf(p.endId);
              return ps !== cSec && orderOf(ps) < orderOf(cSec);
            })
          : false;

      // Per-handle inherited flag per producer:
      //  - FORWARD skip-level: inherited only when NOT the direct spine edge AND the handle actually
      //    flows through an intervening kept-ancestor that carries it (handle-aware, see inheritedThrough).
      //  - BACKWARD: a re-emitted handle drawing UP to an earlier section is spurious when an upstream
      //    producer of the same handle exists (a genuine loop-back with none stays solid).
      const inheritedOf = new Map<string, boolean>();
      for (const p of list) {
        let inherited = false;
        if (kept && sectionOf && orderOf && cSec !== null) {
          const pSec = sectionOf(p.endId);
          if (pSec !== cSec) {
            if (orderOf(pSec) < orderOf(cSec)) {
              inherited = !kept.has(`${pSec}->${cSec}`) && inheritedThrough(handle, pSec, cSec);
            } else if (handleHasForward) {
              inherited = true;
            }
          }
        }
        inheritedOf.set(p.endId, inherited);
      }
      // A DESIGNATED default (`producesDefault`) that is itself shown makes THIS handle's other
      // producers faint; with none designated every hand-off for the handle shows.
      const anyDefaultShown = list.some((p) => p.def && !inheritedOf.get(p.endId));

      for (const p of list) {
        const altForHandle = inheritedOf.get(p.endId)! || (anyDefaultShown && !p.def);
        const rec = perProducer.get(p.endId) ?? { label: handle, alt: true };
        // first handle for which this producer is a PRIMARY source → the line shows, labelled by it.
        if (!altForHandle && rec.alt) rec.label = handle;
        rec.alt = rec.alt && altForHandle;
        perProducer.set(p.endId, rec);
      }
    }

    for (const [endId, rec] of perProducer) {
      if (explicitPairs.has(`${endId}->${node.id}`)) continue;
      if (refInto && sectionOf && refInto.get(node.id)?.has(sectionOf(endId))) continue;
      const prefix = rec.alt ? 'xdep-alt' : 'xdep-def';
      out.push({ id: `${prefix}::${endId}->${node.id}`, source: endId, target: node.id, kind: 'reference', label: rec.label });
    }
  }
  return out;
}

/**
 * Merge every section's graph into one canvas graph for the all-sections view.
 * Node/edge ids are namespaced by section (`<section>::<id>`) so ids never collide; each boxable
 * node keeps its own `feature`, namespaced `<section>::<feature>` (so features never collide across
 * sections) → the layout draws the feature sub-boxes NESTED inside the section box (a section with a
 * single feature stays one flat box). And every `reference` node whose target section is present gets
 * a cross-section edge drawn to the real target node (the reference node itself stays, as the visible
 * seam). References whose target section is absent keep dangling as stubs — sections show connected or not.
 */
export function mergeSections(sections: Array<{ id: string; graph: Graph }>): Graph {
  const nid = (section: string, id: string) => `${section}::${id}`;
  const sectionOf = (mergedId: string) => mergedId.split('::')[0];
  // Spine position of each section = its manifest order (sections arrive in manifest order). Drives
  // the nearest-upstream rule in dependencyEdges so lower sections inherit from the closest store.
  const orderMap = new Map(sections.map((s, i) => [s.id, i]));
  const orderOf = (section: string) => orderMap.get(section) ?? Number.MAX_SAFE_INTEGER;
  const present = new Set<string>();
  for (const { id: section, graph } of sections) {
    for (const node of graph.nodes) present.add(nid(section, node.id));
  }

  const nodes: GraphNode[] = [];
  const edges: Edge[] = [];
  // start-id -> sections that already point a resolved `reference` into it (producer-edge dedupe).
  const refInto = new Map<string, Set<string>>();

  for (const { id: section, graph } of sections) {
    for (const node of graph.nodes) {
      const boxed = node.type !== 'comment' && node.type !== 'precondition' && node.type !== 'reference';
      // Keep the node's own feature, namespaced by section so the merged view can nest feature
      // sub-boxes inside the section box. A boxed node with no feature falls back to the section id
      // (→ collapses into the single flat section box).
      const feature = boxed ? nid(section, node.feature ?? section) : undefined;
      nodes.push({ ...node, id: nid(section, node.id), ...(feature ? { feature } : {}) } as GraphNode);
    }
    for (const edge of graph.edges) {
      edges.push({ ...edge, id: nid(section, edge.id), source: nid(section, edge.source), target: nid(section, edge.target) });
    }
    for (const node of graph.nodes) {
      if (node.type !== 'reference') continue;
      const target = nid(node.target.section, node.target.nodeId);
      if (!present.has(target)) continue;
      edges.push({ id: `xref::${nid(section, node.id)}`, source: nid(section, node.id), target, kind: 'reference', label: node.label });
      const secs = refInto.get(target) ?? new Set<string>();
      secs.add(section);
      refInto.set(target, secs);
    }
  }

  // Producer→consumer state hand-off (blue) edges — shared with the single-section view via
  // dependencyEdges. refInto skips a hand-off already carried by a cross-section reference.
  edges.push(...dependencyEdges(nodes, edges, refInto, sectionOf, orderOf));

  return { id: '__all__', title: 'All sections', version: 1, nodes, edges };
}

export interface NotePartition {
  mainNodes: GraphNode[];
  mainEdges: Edge[];
  notes: GraphNode[];
  noteEdges: Edge[];
}

/**
 * Drop nodes flagged `hidden` (and every edge touching them) for the default "happy path + key
 * negatives" view. The full graph stays in the data + on disk; this only affects what the canvas
 * renders when "Show detail" is off. A workflow whose start is shared with a visible golden keeps
 * that start — only the hidden branch nodes disappear.
 */
export function stripHidden(graph: Graph): Graph {
  const hiddenIds = new Set(graph.nodes.filter((n) => n.hidden === true).map((n) => n.id));
  if (hiddenIds.size === 0) return graph;
  return {
    ...graph,
    nodes: graph.nodes.filter((n) => !hiddenIds.has(n.id)),
    edges: graph.edges.filter((e) => !hiddenIds.has(e.source) && !hiddenIds.has(e.target)),
  };
}

/** Split notes (comment/precondition) and any edge touching them off the canvas. */
export function partitionNotes(graph: Graph): NotePartition {
  const noteIds = new Set(graph.nodes.filter((n) => n.type === 'comment' || n.type === 'precondition').map((n) => n.id));
  return {
    mainNodes: graph.nodes.filter((n) => !noteIds.has(n.id)),
    mainEdges: graph.edges.filter((e) => !noteIds.has(e.source) && !noteIds.has(e.target)),
    notes: graph.nodes.filter((n) => noteIds.has(n.id)),
    noteEdges: graph.edges.filter((e) => noteIds.has(e.source) || noteIds.has(e.target)),
  };
}

/** Reassemble the full canonical Graph from the live canvas + the parked notes (for save). */
export function toGraph(
  id: string,
  title: string,
  version: number,
  canvasNodes: CanvasNode[],
  canvasEdges: PmEdge[],
  notes: GraphNode[],
  noteEdges: Edge[],
): Graph {
  // Positions are layout-derived (elk re-runs on load), so don't persist them into graph.json.
  const mainNodes: GraphNode[] = canvasNodes.filter(isPmNode).map((rn) => rn.data.node);
  const mainEdges: Edge[] = canvasEdges
    // Drop synthetic hand-off / cross-section edges the views inject (xdep-*, xref::) — never persisted.
    .filter((re) => !re.id.startsWith('xdep-') && !re.id.startsWith('xref::'))
    .map((re) => ({
      id: re.id,
      source: re.source,
      target: re.target,
      kind: re.data?.kind ?? 'flow',
      ...(typeof re.label === 'string' ? { label: re.label } : {}),
    }));
  return { id, title, version, nodes: [...mainNodes, ...notes], edges: [...mainEdges, ...noteEdges] };
}
