import ELK from 'elkjs/lib/elk.bundled.js';
import type { ElkNode } from 'elkjs/lib/elk.bundled.js';
import type { Edge, Graph, GraphNode } from '@cuespec/schema';
import type { XY, GroupBox, PlacedNode } from './types';
import { deriveGroups } from './grouping';
import { reducedSectionEdges } from './spine';
import { orthogonalRoute, pathHitsRects, type Rect } from './edgePath';

const elk = new ELK();

export const NODE_WIDTH = 260;

function nodeHeight(node: GraphNode): number {
  if (node.type === 'action' || node.type === 'looper') return 104;
  // A credential renders its full describes text in the body — estimate the wrapped height so ELK
  // reserves enough room and does not pack neighbours on top of it (~34 chars/line at 260px width).
  if (node.type === 'credential') {
    const text = node.label ?? node.describes ?? node.key;
    return 64 + Math.max(1, Math.ceil(text.length / 34)) * 17;
  }
  return 60;
}

function isNote(node: GraphNode): boolean {
  return node.type === 'comment' || node.type === 'precondition';
}

/** Section id → box label (kebab → SPACED CAPS), shared by the all-sections and single views. */
const prettifySection = (sec: string): string => sec.replace(/-/g, ' ').toUpperCase();

export interface LayoutResult {
  /** placement per main-flow node — relative to its group (parentId set) or absolute. */
  placements: Record<string, PlacedNode>;
  /** edge id -> elk interior bend points (absolute); endpoints come from the live handles. */
  routes: Record<string, XY[]>;
  groups: GroupBox[];
}

const GROUP_OPTIONS: Record<string, string> = {
  'elk.padding': '[top=48,left=26,bottom=26,right=26]',
  'elk.spacing.nodeNode': '80',
  'elk.layered.spacing.nodeNodeBetweenLayers': '110',
};

// --- all-sections two-level layout --------------------------------------------------------------
// The merged view is laid out in two independent passes so one giant section (e.g. a 47-node checkout section)
// can't distort where the other boxes sit:
//   1. INNER — each section's own flow is laid out alone (identical to its single-section view),
//      yielding a self-contained box (size + interior node/edge coords).
//   2. OUTER — those boxes are treated as single nodes and arranged as a producer→consumer tree by
//      the default dependency + reference edges (CREATION on top, its consumers fanning out below).

/** Inner pass: same padding/spacing a section gets in its own single-section view. */
const SECTION_INNER_OPTIONS: Record<string, string> = {
  'elk.algorithm': 'layered',
  'elk.direction': 'DOWN',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.padding': '[top=48,left=26,bottom=26,right=26]',
  'elk.spacing.nodeNode': '80',
  'elk.layered.spacing.nodeNodeBetweenLayers': '110',
  'elk.spacing.edgeNode': '30',
  'elk.spacing.edgeEdge': '22',
  'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
  'elk.layered.nodePlacement.bk.fixedAlignment': 'BALANCED',
  'elk.layered.mergeEdges': 'false',
};

/** Outer pass: arrange the section boxes as a tree; boxes are packed close, lines routed between. */
const OUTER_OPTIONS: Record<string, string> = {
  'elk.algorithm': 'layered',
  'elk.direction': 'DOWN',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.spacing.nodeNode': '90',
  'elk.layered.spacing.nodeNodeBetweenLayers': '120',
  'elk.spacing.edgeNode': '34',
  'elk.spacing.edgeEdge': '26',
  'elk.layered.spacing.edgeNodeBetweenLayers': '34',
  'elk.layered.spacing.edgeEdgeBetweenLayers': '22',
  'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
  'elk.layered.nodePlacement.bk.fixedAlignment': 'BALANCED',
  'elk.layered.mergeEdges': 'false',
  'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
  'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
};

interface FlatBox {
  x: number;
  y: number;
  width: number;
  height: number;
}
interface FlatLayout {
  boxes: Record<string, FlatBox>;
  routes: Record<string, XY[]>;
  width: number;
  height: number;
}

/** Lay out a flat node/edge set (no nesting); return absolute box rects + edge bend routes. */
async function elkLayered(
  nodes: Array<{ id: string; width: number; height: number }>,
  edges: Array<{ id: string; source: string; target: string }>,
  options: Record<string, string>,
): Promise<FlatLayout> {
  const graph: ElkNode = {
    id: 'root',
    layoutOptions: options,
    children: nodes.map((n) => ({ id: n.id, width: n.width, height: n.height })),
    edges: edges.map((e) => ({ id: e.id, sources: [e.source], targets: [e.target] })),
  };
  const res = await elk.layout(graph);
  const boxes: Record<string, FlatBox> = {};
  for (const c of res.children ?? []) {
    boxes[c.id] = { x: c.x ?? 0, y: c.y ?? 0, width: c.width ?? NODE_WIDTH, height: c.height ?? 60 };
  }
  const routes: Record<string, XY[]> = {};
  for (const e of res.edges ?? []) {
    const section = e.sections?.[0];
    if (section) routes[e.id] = (section.bendPoints ?? []).map((p) => ({ x: p.x, y: p.y }));
  }
  return { boxes, routes, width: res.width ?? 0, height: res.height ?? 0 };
}

/** Inner nested pass: SECTION_INNER + hierarchy on, so a section's feature sub-boxes lay out together. */
const SECTION_INNER_NESTED_OPTIONS: Record<string, string> = {
  ...SECTION_INNER_OPTIONS,
  'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
};

/** Sections that get the WORKFLOW-BLOCK inner layout: each workflow laid out top-down in isolation,
 *  then the blocks arranged by their state hand-offs. Opt-in per section (`"layout": "blocks"` in
 *  manifest.json) — only tangled, loop-heavy sections need it (a start otherwise gets dragged below its
 *  own end); the rest read fine with the flat/nested inner layout. Filled from the manifest on load. */
const WORKFLOW_BLOCK_SECTIONS = new Set<string>();

/** Called by the store whenever the manifest loads: which sections use the workflow-block layout. */
export function setBlockLayoutSections(ids: Iterable<string>): void {
  WORKFLOW_BLOCK_SECTIONS.clear();
  for (const id of ids) WORKFLOW_BLOCK_SECTIONS.add(id);
}

/** Per-workflow block: tight top-down, flow edges only, no padding (the block is an invisible unit). */
const WORKFLOW_BLOCK_INNER_OPTIONS: Record<string, string> = {
  'elk.algorithm': 'layered',
  'elk.direction': 'DOWN',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.spacing.nodeNode': '60',
  'elk.layered.spacing.nodeNodeBetweenLayers': '80',
  'elk.spacing.edgeNode': '28',
  'elk.spacing.edgeEdge': '20',
  'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
  'elk.layered.nodePlacement.bk.fixedAlignment': 'BALANCED',
  'elk.layered.mergeEdges': 'false',
};

/** Block-arrangement pass: same tree options as the section outer, plus the section-header top padding
 *  (so the workflow blocks don't tuck under the box title). */
const WORKFLOW_BLOCK_OUTER_OPTIONS: Record<string, string> = {
  ...OUTER_OPTIONS,
  'elk.padding': '[top=48,left=26,bottom=26,right=26]',
};

interface SectionInner {
  width: number;
  height: number;
  /** feature sub-boxes, positioned relative to the section box origin. Empty for a single-feature
   *  section (its nodes sit directly in the section box — no inner box). */
  featureBoxes: Array<{ feature: string; x: number; y: number; width: number; height: number }>;
  /** member placement: x/y relative to its feature box (feature set) or the section box (feature null). */
  placements: Record<string, { x: number; y: number; feature: string | null }>;
  /** intra-section edge bends, folded to be relative to the SECTION box origin. */
  routes: Record<string, XY[]>;
}

/**
 * Lay out ONE section's own flow, boxing its nodes by feature into NESTED sub-boxes when the section
 * has ≥2 features (else one flat box). Mirrors the single-section view's feature grouping, but emits
 * everything relative to the section origin so layoutAllSections can nest it under a section box.
 */
async function layoutSectionInner(
  members: GraphNode[],
  edges: Edge[],
  groupOf: Record<string, string>,
): Promise<SectionInner> {
  const byFeature = new Map<string, GraphNode[]>();
  const ungrouped: GraphNode[] = [];
  for (const m of members) {
    const f = groupOf[m.id];
    if (f) {
      const list = byFeature.get(f) ?? [];
      list.push(m);
      byFeature.set(f, list);
    } else {
      ungrouped.push(m);
    }
  }
  // Nest only when the section genuinely has ≥2 features; a single-feature section (e.g. a store)
  // stays one flat box so we don't draw a redundant sub-box identical to the section.
  const nested = byFeature.size >= 2;
  const toElk = (n: GraphNode): ElkNode => ({ id: n.id, width: NODE_WIDTH, height: nodeHeight(n) });
  const toElkEdge = (e: Edge) => ({ id: e.id, sources: [e.source], targets: [e.target] });
  // With nesting, an edge whose ends share a feature is declared INSIDE that feature container; all
  // others (and every edge when NOT nested) sit at the section root.
  const containerOf = (e: Edge): string => {
    if (!nested) return 'root';
    const gs = groupOf[e.source];
    const gt = groupOf[e.target];
    return gs && gs === gt ? gs : 'root';
  };

  const children: ElkNode[] = nested
    ? [
        ...[...byFeature.entries()].map(([feature, mem]) => ({
          id: `feat::${feature}`,
          layoutOptions: GROUP_OPTIONS,
          children: mem.map(toElk),
          edges: edges.filter((e) => containerOf(e) === feature).map(toElkEdge),
        })),
        ...ungrouped.map(toElk),
      ]
    : members.map(toElk);

  const graph: ElkNode = {
    id: 'root',
    layoutOptions: nested ? SECTION_INNER_NESTED_OPTIONS : SECTION_INNER_OPTIONS,
    children,
    edges: edges.filter((e) => containerOf(e) === 'root').map(toElkEdge),
  };
  const res = await elk.layout(graph);

  const featureBoxes: SectionInner['featureBoxes'] = [];
  const placements: SectionInner['placements'] = {};
  const routes: Record<string, XY[]> = {};
  const bendsOf = (e: NonNullable<ElkNode['edges']>[number]): XY[] =>
    (e.sections?.[0]?.bendPoints ?? []).map((p) => ({ x: p.x, y: p.y }));

  // section-root edges: already relative to the section origin.
  for (const e of res.edges ?? []) routes[e.id] = bendsOf(e);

  for (const c of res.children ?? []) {
    if (c.id.startsWith('feat::') && c.children) {
      const feature = c.id.slice('feat::'.length);
      const fx = c.x ?? 0;
      const fy = c.y ?? 0;
      featureBoxes.push({ feature, x: fx, y: fy, width: c.width ?? NODE_WIDTH, height: c.height ?? 60 });
      for (const m of c.children) placements[m.id] = { x: m.x ?? 0, y: m.y ?? 0, feature };
      // feature-interior edges: fold the feature box offset in → section-relative.
      for (const e of c.edges ?? []) routes[e.id] = bendsOf(e).map((p) => ({ x: p.x + fx, y: p.y + fy }));
    } else {
      placements[c.id] = { x: c.x ?? 0, y: c.y ?? 0, feature: null };
    }
  }

  // Reroute any edge crossing a non-endpoint card (short hop). Section-relative rects, folding the
  // feature-box offset in for nested members. Clean lines are left untouched.
  const siHeight = new Map(members.map((m) => [m.id, nodeHeight(m)]));
  const fbPos = new Map(featureBoxes.map((fb) => [fb.feature, { x: fb.x, y: fb.y }]));
  const siRects = new Map<string, Rect>();
  for (const m of members) {
    const p = placements[m.id];
    if (!p) continue;
    const base = p.feature ? fbPos.get(p.feature) ?? { x: 0, y: 0 } : { x: 0, y: 0 };
    const x = base.x + p.x;
    const y = base.y + p.y;
    siRects.set(m.id, { left: x, top: y, right: x + NODE_WIDTH, bottom: y + (siHeight.get(m.id) ?? 60) });
  }
  shortHopCrossings(siRects, edges, routes);

  return { width: res.width ?? 0, height: res.height ?? 0, featureBoxes, placements, routes };
}

/**
 * Reroute any laid-out edge whose RENDERED path crosses a card that is NOT its own endpoint: step out
 * just past the blocking cards on the more-open side, run alongside, and back in. Edges already clear
 * are left exactly as elk routed them. Operates in section-relative coordinates and mutates `routes`.
 * (Cross-section spine lines are handled separately by the compose margin pass.)
 */
function shortHopCrossings(rects: Map<string, Rect>, edges: Edge[], routes: Record<string, XY[]>): void {
  const GAP = 18;
  const all = [...rects.values()];
  for (const e of edges) {
    const sr = rects.get(e.source);
    const tr = rects.get(e.target);
    if (!sr || !tr) continue;
    const bends = routes[e.id] ?? [];
    const sH = { x: (sr.left + sr.right) / 2, y: sr.bottom };
    const tH = { x: (tr.left + tr.right) / 2, y: tr.top };
    const obstacles = all.filter((r) => r !== sr && r !== tr);
    const drawn = orthogonalRoute(sH.x, sH.y, bends, tH.x, tH.y, 'v', 'v');
    const hit = obstacles.filter((r) => pathHitsRects(drawn, [r]));
    if (!hit.length) continue;
    const obsLeft = Math.min(...hit.map((r) => r.left));
    const obsRight = Math.max(...hit.map((r) => r.right));
    const leftLaneX = obsLeft - GAP;
    const rightLaneX = obsRight + GAP;
    const hMin = Math.min(sH.x, tH.x);
    const hMax = Math.max(sH.x, tH.x);
    const laneX = hMax - leftLaneX <= rightLaneX - hMin ? leftLaneX : rightLaneX;
    routes[e.id] = [
      { x: sH.x, y: sH.y + 14 },
      { x: laneX, y: sH.y + 14 },
      { x: laneX, y: tH.y - 14 },
      { x: tH.x, y: tH.y - 14 },
    ];
  }
}

/**
 * Workflow-block inner layout — keep every workflow readable top-down (opt-in, tangled sections only).
 *
 * A tangled section's mess comes from state-handle + loop-back lines dragging a workflow's START below
 * its own END (RESPOND's start ends up at the bottom because a later RE-REQUEST also feeds it). Fix:
 * lay out each WORKFLOW (a flow-connected component: start → actions → ends) alone with **only its flow
 * edges** — always start-on-top — then arrange those invisible blocks by the inter-workflow lines
 * (state hand-offs + loop-backs). Same inner/outer trick as sections, one level deeper. Emits a
 * `SectionInner` (no feature sub-boxes) so it drops straight into the `inners` map beside the flat one.
 */
async function layoutWorkflowBlocksInner(members: GraphNode[], edges: Edge[]): Promise<SectionInner> {
  const memberIds = new Set(members.map((m) => m.id));
  const flowEdges = edges.filter((e) => e.kind === 'flow' && memberIds.has(e.source) && memberIds.has(e.target));

  // 1) Flow-connected components = workflows (a lone credential is its own singleton). Union-find.
  const parent = new Map<string, string>(members.map((m) => [m.id, m.id]));
  const find = (x: string): string => {
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r) as string;
    let c = x;
    while (parent.get(c) !== r) {
      const next = parent.get(c) as string;
      parent.set(c, r);
      c = next;
    }
    return r;
  };
  for (const e of flowEdges) parent.set(find(e.source), find(e.target));

  const compOf = new Map<string, string>();
  const compMembers = new Map<string, GraphNode[]>();
  for (const m of members) {
    const root = find(m.id);
    compOf.set(m.id, root);
    const list = compMembers.get(root) ?? [];
    list.push(m);
    compMembers.set(root, list);
  }

  // 2) Inner-layout each workflow block with only its flow edges → guaranteed top-down.
  const blockInner = new Map<string, FlatLayout>();
  await Promise.all(
    [...compMembers].map(async ([root, comp]) => {
      const ids = new Set(comp.map((m) => m.id));
      const fe = flowEdges.filter((e) => ids.has(e.source) && ids.has(e.target));
      blockInner.set(
        root,
        await elkLayered(
          comp.map((m) => ({ id: m.id, width: NODE_WIDTH, height: nodeHeight(m) })),
          fe.map((e) => ({ id: e.id, source: e.source, target: e.target })),
          WORKFLOW_BLOCK_INNER_OPTIONS,
        ),
      );
    }),
  );

  // 3) Arrange the blocks by the inter-workflow (cross-component) edges; each keeps its own id so elk
  //    routes it individually. Cycles (a loop-back) are auto-broken by elk's layered algorithm.
  const blockNodes = [...compMembers.keys()].map((root) => ({
    id: `blk::${root}`,
    width: blockInner.get(root)?.width ?? NODE_WIDTH,
    height: blockInner.get(root)?.height ?? 60,
  }));
  const blockEdges: Array<{ id: string; source: string; target: string }> = [];
  for (const e of edges) {
    if (!memberIds.has(e.source) || !memberIds.has(e.target)) continue;
    const cs = compOf.get(e.source) as string;
    const ct = compOf.get(e.target) as string;
    if (cs === ct) continue; // intra-block (a flow step) — routed inside its block
    blockEdges.push({ id: e.id, source: `blk::${cs}`, target: `blk::${ct}` });
  }
  const outer = await elkLayered(blockNodes, blockEdges, WORKFLOW_BLOCK_OUTER_OPTIONS);

  // 4) Compose to a SectionInner (section-relative): node = block origin + inner coord (feature null);
  //    flow routes offset into the block; inter-block routes taken from the outer pass.
  const placements: SectionInner['placements'] = {};
  const routes: Record<string, XY[]> = {};
  for (const [root, layout] of blockInner) {
    const bp = outer.boxes[`blk::${root}`] ?? { x: 0, y: 0, width: 0, height: 0 };
    for (const [nodeId, b] of Object.entries(layout.boxes)) {
      placements[nodeId] = { x: bp.x + b.x, y: bp.y + b.y, feature: null };
    }
    for (const [edgeId, r] of Object.entries(layout.routes)) {
      routes[edgeId] = r.map((p) => ({ x: p.x + bp.x, y: p.y + bp.y }));
    }
  }
  for (const [edgeId, r] of Object.entries(outer.routes)) routes[edgeId] = r;

  // Reroute any edge crossing a non-endpoint card (short hop). Placements here are section-relative.
  const wfHeight = new Map(members.map((m) => [m.id, nodeHeight(m)]));
  const wfRects = new Map<string, Rect>();
  for (const m of members) {
    const p = placements[m.id];
    if (p) wfRects.set(m.id, { left: p.x, top: p.y, right: p.x + NODE_WIDTH, bottom: p.y + (wfHeight.get(m.id) ?? 60) });
  }
  shortHopCrossings(wfRects, edges, routes);

  return { width: outer.width, height: outer.height, featureBoxes: [], placements, routes };
}

async function layoutAllSections(graph: Graph): Promise<LayoutResult> {
  const { groupOf, labels } = deriveGroups(graph);
  const mainNodes = graph.nodes.filter((n) => !isNote(n));
  const mainIds = new Set(mainNodes.map((n) => n.id));
  // 'alt' dependency lines are shown only on node-select; they must not drag the tree apart.
  const mainEdges = graph.edges.filter(
    (e) => mainIds.has(e.source) && mainIds.has(e.target) && !e.id.startsWith('xdep-alt'),
  );

  const sectionOfId = (id: string): string => id.split('::')[0];

  // Spine position of each section = the order it first appears in the merged nodes (mergeSections
  // emits sections in manifest order). Drives the nearest-upstream rule so the outer tree places a
  // section under the CLOSEST store it hangs off — matching the visible solid lines.
  const sectionOrder = new Map<string, number>();
  for (const n of mainNodes) {
    const sec = sectionOfId(n.id);
    if (!sectionOrder.has(sec)) sectionOrder.set(sec, sectionOrder.size);
  }
  const orderOf = (sec: string): number => sectionOrder.get(sec) ?? Number.MAX_SAFE_INTEGER;

  // A boxed node groups into its SECTION box (identified by the id prefix); an unboxed node
  // (reference) sits at root as its own outer identity.
  const outerIdOf = (nodeId: string): string => (groupOf[nodeId] ? `sec::${sectionOfId(nodeId)}` : nodeId);

  const membersBySection = new Map<string, GraphNode[]>();
  const ungrouped: GraphNode[] = [];
  for (const node of mainNodes) {
    if (groupOf[node.id]) {
      const sec = sectionOfId(node.id);
      const list = membersBySection.get(sec) ?? [];
      list.push(node);
      membersBySection.set(sec, list);
    } else {
      ungrouped.push(node);
    }
  }

  // 1) INNER — lay out each section's own flow (feature sub-boxes nested when ≥2 features). Tangled,
  //    loop-heavy sections instead get the workflow-block layout (each workflow top-down, blocks
  //    arranged by their hand-offs); every other section keeps the flat/nested layout.
  const inners = new Map<string, SectionInner>();
  await Promise.all(
    [...membersBySection].map(async ([section, members]) => {
      const memberIds = new Set(members.map((m) => m.id));
      const intra = mainEdges.filter((e) => memberIds.has(e.source) && memberIds.has(e.target));
      inners.set(
        section,
        WORKFLOW_BLOCK_SECTIONS.has(section)
          ? await layoutWorkflowBlocksInner(members, intra)
          : await layoutSectionInner(members, intra, groupOf),
      );
    }),
  );

  // 2) OUTER — arrange the section boxes (+ any reference nodes) as a layered tree. Its edges are the
  //    section-level spine reduced to n→n+1 (spine.ts): a box lays out under the section(s) it depends
  //    on DIRECTLY, so a dependency an intervening section already carries never pulls a farther
  //    ancestor down beside it. This is the SAME reduction the visible solid lines use, so positions
  //    and lines agree; the reachability guard drops any back-edge (loop-back) that would close a cycle.
  const adj = new Map<string, Set<string>>();
  const link = (s: string, t: string) => {
    const set = adj.get(s) ?? new Set<string>();
    set.add(t);
    adj.set(s, set);
  };
  const canReach = (from: string, to: string): boolean => {
    const stack = [from];
    const seen = new Set<string>();
    while (stack.length) {
      const n = stack.pop() as string;
      if (n === to) return true;
      if (seen.has(n)) continue;
      seen.add(n);
      for (const m of adj.get(n) ?? []) stack.push(m);
    }
    return false;
  };

  const outerEdges = new Map<string, { id: string; source: string; target: string }>();
  const addOuter = (source: string, target: string) => {
    if (source === target) return;
    const key = `${source}->${target}`;
    if (outerEdges.has(key)) return;
    if (canReach(target, source)) return; // would close a cycle — leave it out of the tree
    outerEdges.set(key, { id: `oe::${key}`, source, target });
    link(source, target);
  };

  // The section-level spine, reduced to n→n+1 (self / pass-through / skip-level all handled inside).
  for (const key of reducedSectionEdges(mainNodes, sectionOfId, orderOf)) {
    const [u, v] = key.split('->');
    addOuter(`sec::${u}`, `sec::${v}`);
  }
  // Tie each reference node to its home section box so it sits beside it.
  const boxedSections = new Set(membersBySection.keys());
  for (const u of ungrouped) {
    const home = sectionOfId(u.id);
    if (boxedSections.has(home)) addOuter(`sec::${home}`, u.id);
  }
  // A pointer (reference) node is a section-level hand-off (onboarding "builds ->" bootstrap;
  // invitations -> connections): add it as an outer edge home-section -> target-section so the
  // pointed-at section lays out BELOW its source. Cycles are dropped by addOuter's reachability guard.
  for (const u of ungrouped) {
    if (u.type !== 'reference') continue;
    const from = sectionOfId(u.id);
    const to = u.target.section;
    if (boxedSections.has(from) && boxedSections.has(to)) addOuter(`sec::${from}`, `sec::${to}`);
  }

  // Edge-route reuse: map every rendered cross edge onto its section-pair outer edge, if one exists.
  const outerEdgeForCross: Record<string, string> = {};
  for (const e of mainEdges) {
    const os = outerIdOf(e.source);
    const ot = outerIdOf(e.target);
    if (os !== ot) outerEdgeForCross[e.id] = `oe::${os}->${ot}`;
  }

  const outerNodes = [
    ...[...membersBySection.keys()].map((section) => ({
      id: `sec::${section}`,
      width: inners.get(section)?.width ?? NODE_WIDTH,
      height: inners.get(section)?.height ?? 60,
    })),
    ...ungrouped.map((n) => ({ id: n.id, width: NODE_WIDTH, height: nodeHeight(n) })),
  ];

  const outer = await elkLayered(outerNodes, [...outerEdges.values()], OUTER_OPTIONS);

  // 3) COMPOSE into the shared LayoutResult shape.
  const placements: Record<string, PlacedNode> = {};
  const groups: GroupBox[] = [];
  const routes: Record<string, XY[]> = {};

  for (const [section, members] of membersBySection) {
    const inner = inners.get(section);
    const box = outer.boxes[`sec::${section}`] ?? { x: 0, y: 0, width: NODE_WIDTH, height: 60 };
    // section box (sized to its own inner content, positioned by the outer tree).
    groups.push({
      id: section,
      label: prettifySection(section),
      x: box.x,
      y: box.y,
      width: inner?.width ?? box.width,
      height: inner?.height ?? box.height,
    });
    // nested feature sub-boxes (relative to the section box).
    for (const fb of inner?.featureBoxes ?? []) {
      groups.push({
        id: fb.feature,
        label: labels[fb.feature] ?? fb.feature,
        x: fb.x,
        y: fb.y,
        width: fb.width,
        height: fb.height,
        parentId: `group__${section}`,
      });
    }
    // members: parented to their feature box, or the section box when featureless / single-feature.
    for (const m of members) {
      const p = inner?.placements[m.id] ?? { x: 0, y: 0, feature: null };
      placements[m.id] = { x: p.x, y: p.y, parentId: p.feature ? `group__${p.feature}` : `group__${section}` };
    }
  }
  for (const n of ungrouped) {
    const box = outer.boxes[n.id] ?? { x: 0, y: 0 };
    placements[n.id] = { x: box.x, y: box.y };
  }

  for (const e of mainEdges) {
    const os = outerIdOf(e.source);
    const ot = outerIdOf(e.target);
    if (os === ot) {
      // intra edge: its inner bends are SECTION-relative — shift by the section box origin.
      const section = sectionOfId(e.source);
      const box = outer.boxes[`sec::${section}`] ?? { x: 0, y: 0 };
      const inner = inners.get(section)?.routes[e.id];
      if (inner) routes[e.id] = inner.map((p) => ({ x: p.x + box.x, y: p.y + box.y }));
    } else {
      // cross edge: reuse the collapsed outer route (already in absolute/root coords).
      const oid = outerEdgeForCross[e.id];
      const r = oid ? outer.routes[oid] : undefined;
      if (r && r.length) routes[e.id] = r;
    }
  }

  return { placements, routes, groups };
}

async function layoutSingle(graph: Graph): Promise<LayoutResult> {
  const { groupOf, labels } = deriveGroups(graph);
  const mainNodes = graph.nodes.filter((n) => !isNote(n));
  const mainIds = new Set(mainNodes.map((n) => n.id));
  // 'alt' dependency lines are select-only (Canvas hides them until their node is picked); they must
  // not enter elk or the base layout spreads to reserve room for a line nobody sees, and on-select
  // the line would thread stale elk bends instead of routing cleanly around the card bodies. Excluded
  // here (mirrors layoutAllSections) → they render bend-less via routeAroundNodes. Layout-neutral.
  const mainEdges = graph.edges.filter(
    (e) => mainIds.has(e.source) && mainIds.has(e.target) && !e.id.startsWith('xdep-alt'),
  );

  // ONE section: lay its interior out with the SAME shared inner the all-sections view uses (flat /
  // nested, or workflow-blocks for the tangled sections), so a section reads IDENTICALLY whether it's
  // opened alone or in the big picture (all-sections is canonical). Unboxed reference nodes (mobile
  // cross-section pointers) are then arranged around the section box by a small outer pass.
  const section = graph.id;
  const members = mainNodes.filter((n) => groupOf[n.id]);
  const ungrouped = mainNodes.filter((n) => !groupOf[n.id]);
  const intra = mainEdges.filter((e) => groupOf[e.source] && groupOf[e.target]);

  const inner = WORKFLOW_BLOCK_SECTIONS.has(section)
    ? await layoutWorkflowBlocksInner(members, intra)
    : await layoutSectionInner(members, intra, groupOf);

  const placements: Record<string, PlacedNode> = {};
  const groups: GroupBox[] = [];
  const routes: Record<string, XY[]> = {};

  // Section-box origin: (0,0) normally; positioned by an outer pass when reference nodes sit around it.
  let sx = 0;
  let sy = 0;
  if (ungrouped.length) {
    const outerNodes = [
      { id: `sec::${section}`, width: inner.width, height: inner.height },
      ...ungrouped.map((n) => ({ id: n.id, width: NODE_WIDTH, height: nodeHeight(n) })),
    ];
    const outerEdges = mainEdges
      .filter((e) => !groupOf[e.source] || !groupOf[e.target])
      .map((e) => ({
        id: e.id,
        source: groupOf[e.source] ? `sec::${section}` : e.source,
        target: groupOf[e.target] ? `sec::${section}` : e.target,
      }));
    const outer = await elkLayered(outerNodes, outerEdges, OUTER_OPTIONS);
    const box = outer.boxes[`sec::${section}`];
    if (box) {
      sx = box.x;
      sy = box.y;
    }
    for (const n of ungrouped) {
      const b = outer.boxes[n.id] ?? { x: 0, y: 0 };
      placements[n.id] = { x: b.x, y: b.y };
    }
    for (const [id, r] of Object.entries(outer.routes)) routes[id] = r;
  }

  // section box + nested feature sub-boxes + members (interior from the shared inner).
  groups.push({ id: section, label: prettifySection(section), x: sx, y: sy, width: inner.width, height: inner.height });
  for (const fb of inner.featureBoxes) {
    groups.push({
      id: fb.feature,
      label: labels[fb.feature] ?? fb.feature,
      x: fb.x,
      y: fb.y,
      width: fb.width,
      height: fb.height,
      parentId: `group__${section}`,
    });
  }
  for (const m of members) {
    const p = inner.placements[m.id] ?? { x: 0, y: 0, feature: null };
    placements[m.id] = { x: p.x, y: p.y, parentId: p.feature ? `group__${p.feature}` : `group__${section}` };
  }
  for (const e of intra) {
    const r = inner.routes[e.id];
    if (r) routes[e.id] = r.map((p) => ({ x: p.x + sx, y: p.y + sy }));
  }

  return { placements, routes, groups };
}

export async function layoutGraph(graph: Graph): Promise<LayoutResult> {
  return graph.id === '__all__' ? layoutAllSections(graph) : layoutSingle(graph);
}
