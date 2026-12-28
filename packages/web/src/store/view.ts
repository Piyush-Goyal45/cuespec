/**
 * THE VIEW — the cards, boxes and lines on the screen, drawn from the flows. One section is the whole map with only that
 * section on it, so a card has the same name, place and rules in both views.
 */
import { LOOSE_SECTION, validateWorkflowVersioning } from '@cuespec/schema';
import type { Edge, Graph, GraphNode, Link, Manifest } from '@cuespec/schema';
import { buildGroupNodes, buildRfEdges, buildRfNodes, mergeSections, nodeCenterX, partitionNotes, stripHidden } from '../flow/graphMap';
import { NODE_WIDTH, boxOfCards, layoutGraph, nodeHeight } from '../flow/layout';
import type { LayoutResult } from '../flow/layout';
import { across, placesPrefix } from '../flow/direction';
import { computeNodeColors } from '../flow/workflowColors';
import { isPmNode } from '../flow/types';
import type { CanvasNode, PmEdge, PmGroupNode, XY } from '../flow/types';
import { sectionKey, shownEnd, splitId } from './edits';
import type { Content, Place, Places } from './types';

export interface View {
  nodes: CanvasNode[];
  edges: PmEdge[];
  notes: GraphNode[];
  centerX: Record<string, number>;
  hiddenCount: number;
  versionErrors: string[];
}

export interface ViewRequest {
  content: Content;
  canvas: string | null;
  /** null = the whole map */
  section: string | null;
  showDetail: boolean;
  /** Places a person chose, from all-layout.json. */
  saved: Places;
  /** Places of what is on the screen now: after an edit everything stays where it is. By the names on the canvas. */
  stay?: Places;
  /** The lines on the screen now, so that untouched ones keep their course. */
  lines?: PmEdge[];
}

export const sectionsOn = (m: Manifest, canvas: string | null) => (canvas === null ? m.sections : m.sections.filter((s) => s.canvas === canvas));

const boxId = (id: string) => `group__${id}`;
export const isBox = (id: string) => id.startsWith('group__');
export const boxName = (id: string) => id.slice('group__'.length);

/** How all-layout.json names a place. Boxes: "web/checkout", "web/checkout::payment". Cards: "web/card:checkout::pay". */
export const placeKey = (canvas: string | null, shown: string) => `${placesPrefix(canvas)}${isBox(shown) ? boxName(shown) : `card:${shown}`}`;

export function sizeOf(n: CanvasNode): { width: number; height: number } {
  return {
    width: n.width ?? n.measured?.width ?? NODE_WIDTH,
    height: n.height ?? n.measured?.height ?? (isPmNode(n) ? nodeHeight(n.data.node) : 60),
  };
}

/** Where everything on the screen is, by its name on the canvas. */
export function placesOf(nodes: CanvasNode[]): Places {
  return Object.fromEntries(
    nodes.map((n) => [n.id, { x: n.position.x, y: n.position.y, ...(isPmNode(n) ? {} : sizeOf(n)), ...(n.parentId ? { parent: n.parentId } : {}) }]),
  );
}

export function absolute(nodes: CanvasNode[], id: string): XY {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  let at = { x: 0, y: 0 };
  for (let n = byId.get(id); n; n = n.parentId ? byId.get(n.parentId) : undefined) at = { x: at.x + n.position.x, y: at.y + n.position.y };
  return at;
}

const SIDE = 14;
const TOP = 34;

/** Boxes grow so that everything in them fits; nothing on the screen jumps when one does. */
export function fitBoxes(nodes: CanvasNode[]): CanvasNode[] {
  const all = new Map(nodes.map((n) => [n.id, n]));
  const inside = (id: string) => [...all.values()].filter((n) => n.parentId === id);
  const boxes = nodes.filter((n) => !isPmNode(n)).sort((a, b) => Number(Boolean(b.parentId)) - Number(Boolean(a.parentId))); // inner boxes first
  for (const { id } of boxes) {
    const box = all.get(id)!;
    const kids = inside(id);
    if (!kids.length) continue;
    const dx = Math.min(0, ...kids.map((k) => k.position.x - SIDE));
    const dy = Math.min(0, ...kids.map((k) => k.position.y - TOP));
    if (dx || dy) for (const k of kids) all.set(k.id, { ...k, position: { x: k.position.x - dx, y: k.position.y - dy } });
    const now = inside(id).map((k) => ({ ...k.position, ...sizeOf(k) }));
    const size = sizeOf(box);
    const width = Math.max(size.width - dx, ...now.map((k) => k.x + k.width + SIDE));
    const height = Math.max(size.height - dy, ...now.map((k) => k.y + k.height + SIDE));
    if (dx || dy || width !== size.width || height !== size.height) all.set(id, { ...box, position: { x: box.position.x + dx, y: box.position.y + dy }, width, height } as CanvasNode);
  }
  return nodes.map((n) => all.get(n.id)!);
}

function applyPlaces(nodes: CanvasNode[], canvas: string | null, section: string | null, saved: Places, stay: Places | undefined): { nodes: CanvasNode[]; moved: boolean } {
  let moved = false;
  const put = (n: CanvasNode, p: Place | undefined): CanvasNode => {
    if (!p || (p.parent !== undefined && !p.absolute && p.parent !== n.parentId)) return n; // it is in another box now
    const size = !isPmNode(n) && p.width && p.height ? { width: p.width, height: p.height } : {};
    if (p.x === n.position.x && p.y === n.position.y && (!('width' in size) || (size.width === n.width && size.height === n.height))) return n;
    moved = true;
    return { ...n, position: { x: p.x, y: p.y }, ...size } as CanvasNode;
  };
  const placed = nodes.map((n) => {
    if (stay && n.id in stay) return put(n, stay[n.id]?.absolute ? undefined : stay[n.id]);
    // one section alone starts at the top left, wherever its box is on the map
    if (section !== null && n.id === boxId(section)) return n;
    // the names older files use; they are all from the vertical map
    return put(n, saved[placeKey(canvas, n.id)] ?? (across() ? undefined : isPmNode(n) && !n.parentId ? saved[sectionKey(canvas, n.id)] ?? saved[n.id] : isPmNode(n) ? undefined : saved[boxName(n.id)]));
  });
  // new or moved cards are given a place on the map; now that their box is known, make it relative to that
  const out = placed.map((n) => {
    const p = stay?.[n.id];
    if (!p?.absolute) return n;
    moved = true;
    const box = n.parentId ? absolute(placed, n.parentId) : { x: 0, y: 0 };
    return { ...n, position: { x: p.x - box.x, y: p.y - box.y }, ...(p.width && p.height ? { width: p.width, height: p.height } : {}) } as CanvasNode;
  });
  return { nodes: out, moved };
}

/** The arrangement that is on the screen, if it still fits: same boxes, and a place for every card. Else null. */
function arrangedAlready(shown: Graph, keep: ReadonlySet<string>, stay: Places | undefined): LayoutResult | null {
  if (!stay) return null;
  const boxes = boxOfCards(shown, keep);
  const placements: LayoutResult['placements'] = {};
  for (const n of shown.nodes) {
    if (n.type === 'comment' || n.type === 'precondition') continue;
    const p = stay[n.id];
    const parentId = boxes[n.id] === undefined ? undefined : boxId(boxes[n.id]!);
    if (!p || (!p.absolute && p.parent !== parentId)) return null;
    placements[n.id] = { x: p.x, y: p.y, ...(parentId ? { parentId } : {}) };
  }
  const groups: LayoutResult['groups'] = [];
  for (const name of new Set(Object.values(boxes).flatMap((b) => [splitId(`${b}::`).section, b]))) {
    const p = stay[boxId(name)];
    if (!p?.width || !p.height) return null;
    groups.push({ id: name, label: name.split('::').pop()!.replace(/-/g, ' ').toUpperCase(), x: p.x, y: p.y, width: p.width, height: p.height, ...(name.includes('::') ? { parentId: boxId(splitId(name).section) } : {}) });
  }
  return { placements, routes: {}, groups };
}

export async function buildView(q: ViewRequest): Promise<View> {
  const { content, canvas, section } = q;
  const list = sectionsOn(content.manifest, canvas);
  const loaded = list.flatMap((s) => {
    const doc = content.docs[sectionKey(canvas, s.id)];
    return doc ? [{ id: s.id, graph: doc.graph }] : [];
  });
  const merged = mergeSections(loaded);
  const known = new Set(merged.nodes.map((n) => n.id));
  const links: Edge[] = content.links
    .filter((l: Link) => (l.canvas ?? null) === canvas && known.has(shownEnd(l.source)) && known.has(shownEnd(l.target)))
    .map((l) => ({ id: `link::${l.id}`, source: shownEnd(l.source), target: shownEnd(l.target), kind: 'flow', ...(l.label ? { label: l.label } : {}) }));
  const here = (id: string) => section === null || splitId(id).section === section;
  const full: Graph = { ...merged, nodes: merged.nodes.filter((n) => here(n.id)), edges: [...merged.edges, ...links].filter((e) => here(e.source) && here(e.target)) };
  const shown = q.showDetail ? full : stripHidden(full);

  const { mainNodes, mainEdges, notes } = partitionNotes(shown);
  const keep = new Set([...Object.keys(q.stay ?? {}).filter(isBox).map(boxName), ...Object.keys(q.saved).filter((k) => k.startsWith(placesPrefix(canvas)) && !k.includes('/card:')).map((k) => k.slice(k.indexOf('/') + 1))].filter((b) => b.includes('::')));
  // After an edit everything has its place already; arranging a map of a thousand cards again would take seconds.
  const { placements, routes, groups } = arrangedAlready(shown, keep, q.stay) ?? (await layoutGraph(shown, keep));

  const titles = new Map(list.map((s) => [s.id, s.title]));
  const boxes = buildGroupNodes(groups.map((g) => (g.parentId ? g : { ...g, label: titles.get(g.id) || g.label })));
  // a section without cards still has a box: somewhere to put the first one
  const right = Math.max(0, ...groups.filter((g) => !g.parentId).map((g) => g.x + g.width));
  const empty = list.filter((s) => s.id !== LOOSE_SECTION && content.docs[sectionKey(canvas, s.id)] && here(`${s.id}::`) && !groups.some((g) => g.id === s.id));
  const emptyBoxes: PmGroupNode[] = buildGroupNodes(empty.map((s, i) => ({ id: s.id, label: s.title, x: (right ? right + 80 : 0) + (across() ? i * 380 : 0), y: across() ? 0 : i * 220, width: 320, height: 160 })));

  const colorOf = computeNodeColors(shown);
  const all: CanvasNode[] = [...boxes.filter((b) => !b.parentId), ...emptyBoxes, ...boxes.filter((b) => b.parentId), ...buildRfNodes(mainNodes, placements, colorOf)];
  const { nodes, moved } = applyPlaces(all, canvas, section, q.saved, q.stay);
  const centerX = nodeCenterX(placements, groups);
  // hand-placed cards make the computed bends wrong; lines that were already on the screen keep their course
  const before = new Map((q.lines ?? []).map((e) => [e.id, e]));
  const edges = buildRfEdges(mainEdges, moved ? {} : routes, centerX).map((e) => {
    const old = before.get(e.id);
    return old && old.source === e.source && old.target === e.target ? { ...e, sourceHandle: old.sourceHandle, targetHandle: old.targetHandle, data: { ...e.data!, bends: old.data?.bends } } : e;
  });

  return {
    nodes: fitBoxes(nodes),
    edges,
    notes,
    centerX,
    hiddenCount: full.nodes.filter((n) => n.hidden === true).length,
    versionErrors: loaded.filter((s) => (section === null ? content.docs[sectionKey(canvas, s.id)]?.graph !== content.docs[sectionKey(canvas, s.id)]?.saved : s.id === section)).flatMap((s) => validateWorkflowVersioning(s.graph)),
  };
}
