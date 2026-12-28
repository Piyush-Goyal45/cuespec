import type { XY } from './types';

const EPS = 1;

/** Which axis a handle exits along: 'v' = top/bottom (vertical), 'h' = left/right (horizontal). */
export type Axis = 'h' | 'v';

/**
 * Interior elbow points for a no-elk route, honouring which side each handle exits so the
 * line leaves/enters perpendicular to the node edge (top/bottom → vertical, left/right →
 * horizontal). Collapses to a straight line when the handles already align on the shared axis.
 */
function elbow(sx: number, sy: number, sDir: Axis, tx: number, ty: number, tDir: Axis): XY[] {
  if (sDir === 'v' && tDir === 'v') {
    if (Math.abs(sx - tx) <= EPS) return [];
    const midY = (sy + ty) / 2;
    return [{ x: sx, y: midY }, { x: tx, y: midY }];
  }
  if (sDir === 'h' && tDir === 'h') {
    if (Math.abs(sy - ty) <= EPS) return [];
    const midX = (sx + tx) / 2;
    return [{ x: midX, y: sy }, { x: midX, y: ty }];
  }
  if (sDir === 'h') {
    // horizontal out, vertical in → single corner in the target's column
    return Math.abs(sy - ty) <= EPS ? [] : [{ x: tx, y: sy }];
  }
  // vertical out, horizontal in → single corner in the source's column
  return Math.abs(sx - tx) <= EPS ? [] : [{ x: sx, y: ty }];
}

/**
 * Build a strictly orthogonal point list that starts exactly at the source handle and ends
 * exactly at the target handle (so the line touches both nodes), threading elk's interior
 * bend points in between. Diagonal joints between a handle and the first/last bend are
 * squared off with an inserted corner — square-off direction follows the handle exit axis —
 * so every resulting segment is horizontal or vertical.
 */
export function orthogonalRoute(
  sx: number,
  sy: number,
  bends: XY[],
  tx: number,
  ty: number,
  sDir: Axis = 'v',
  tDir: Axis = 'v',
): XY[] {
  const points: XY[] = [{ x: sx, y: sy }];

  if (bends.length === 0) {
    points.push(...elbow(sx, sy, sDir, tx, ty, tDir));
  } else {
    const first = bends[0];
    if (Math.abs(sx - first.x) > EPS && Math.abs(sy - first.y) > EPS) {
      // square off the source→first-bend joint along the exit axis
      points.push(sDir === 'v' ? { x: sx, y: first.y } : { x: first.x, y: sy });
    }
    for (const bend of bends) points.push(bend);
    const last = bends[bends.length - 1];
    if (Math.abs(tx - last.x) > EPS && Math.abs(ty - last.y) > EPS) {
      // square off the last-bend→target joint along the entry axis
      points.push(tDir === 'v' ? { x: tx, y: last.y } : { x: last.x, y: ty });
    }
  }

  points.push({ x: tx, y: ty });
  return points;
}

export function toSvgPath(points: XY[]): string {
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${Math.round(p.x)},${Math.round(p.y)}`).join(' ');
}

/** About how wide a label is on the map (10px letters and its frame). */
export const wordWidth = (text: string): number => text.length * 5.6 + 12;

/**
 * Where a line's label goes: on the line, and not over a card. `at` is the usual place; when a card is in the way (a map that
 * runs to the right has narrow gaps) the middle of another part of the line is used, the one that hits least. Lines share the
 * part near a card with the others that meet there, so the search begins at the other end: `meet` says where they meet.
 */
export function labelSpot(points: XY[], at: XY, text: string, cards: Rect[], meet: 'source' | 'target' = 'source'): XY {
  const [w, h] = [wordWidth(text), 18];
  const covered = (p: XY) =>
    cards.reduce((sum, c) => {
      const x = Math.min(p.x + w / 2, c.right) - Math.max(p.x - w / 2, c.left);
      const y = Math.min(p.y + h / 2, c.bottom) - Math.max(p.y - h / 2, c.top);
      return sum + (x > 0 && y > 0 ? x * y : 0);
    }, 0);
  let [best, least] = [at, covered(at)];
  const parts = points.slice(1).map((b, i) => [points[i]!, b] as const);
  for (const [a, b] of meet === 'source' ? parts.reverse() : parts) {
    if (least === 0) break;
    const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const hit = covered(middle);
    if (hit < least) [best, least] = [middle, hit];
  }
  return best;
}

// ---------------------------------------------------------------------------
// Node-aware orthogonal routing (for manual / dragged edges with no elk bends)
// ---------------------------------------------------------------------------

export type Side = 'top' | 'bottom' | 'left' | 'right';
export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** How far outside a node the edge travels before it may turn. */
const PORT = 22;
/** Clearance kept between the edge and a node body. */
const GAP = 8;

/** A point just outside the node edge, along the handle's facing side. */
function portPoint(p: XY, side: Side, r: Rect): XY {
  switch (side) {
    case 'top':
      return { x: p.x, y: r.top - PORT };
    case 'bottom':
      return { x: p.x, y: r.bottom + PORT };
    case 'left':
      return { x: r.left - PORT, y: p.y };
    case 'right':
      return { x: r.right + PORT, y: p.y };
  }
}

/** Does an axis-aligned segment pass through a rect? (touching an edge doesn't count.) */
function segmentHitsRect(a: XY, b: XY, r: Rect): boolean {
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);
  return !(maxX <= r.left || minX >= r.right || maxY <= r.top || minY >= r.bottom);
}

export function pathHitsRects(pts: XY[], rects: Rect[]): boolean {
  for (let i = 1; i < pts.length; i++) {
    for (const r of rects) {
      if (segmentHitsRect(pts[i - 1], pts[i], r)) return true;
    }
  }
  return false;
}

function expand(r: Rect, g: number): Rect {
  return { left: r.left - g, top: r.top - g, right: r.right + g, bottom: r.bottom + g };
}

/** Merge duplicate + collinear points so the path is minimal. */
function simplify(pts: XY[]): XY[] {
  const res: XY[] = [];
  for (const p of pts) {
    const last = res[res.length - 1];
    if (last && Math.abs(last.x - p.x) < 0.5 && Math.abs(last.y - p.y) < 0.5) continue;
    if (res.length >= 2) {
      const a = res[res.length - 2];
      const b = last;
      const straightX = Math.abs(a.x - b.x) < 0.5 && Math.abs(b.x - p.x) < 0.5;
      const straightY = Math.abs(a.y - b.y) < 0.5 && Math.abs(b.y - p.y) < 0.5;
      if (straightX || straightY) {
        res[res.length - 1] = p; // b was a redundant collinear midpoint
        continue;
      }
    }
    res.push(p);
  }
  return res;
}

const pathLength = (pts: XY[]): number => {
  let d = 0;
  for (let i = 1; i < pts.length; i++) d += Math.abs(pts[i].x - pts[i - 1].x) + Math.abs(pts[i].y - pts[i - 1].y);
  return d;
};

/** Total length of the path that runs inside any of the given rects (0 = fully clear). */
function intrusion(pts: XY[], rects: Rect[]): number {
  let d = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    for (const r of rects) {
      if (Math.abs(a.y - b.y) < 0.5) {
        if (a.y > r.top && a.y < r.bottom) {
          const ov = Math.min(Math.max(a.x, b.x), r.right) - Math.max(Math.min(a.x, b.x), r.left);
          if (ov > 0) d += ov;
        }
      } else if (a.x > r.left && a.x < r.right) {
        const ov = Math.min(Math.max(a.y, b.y), r.bottom) - Math.max(Math.min(a.y, b.y), r.top);
        if (ov > 0) d += ov;
      }
    }
  }
  return d;
}

const uniq = (ns: number[]): number[] => [...new Set(ns.map((n) => Math.round(n)))];

/** Count the bends (direction changes) in an already-orthogonal point list. */
function bendCount(pts: XY[]): number {
  let bends = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const inV = Math.abs(pts[i].x - pts[i - 1].x) < 0.5;
    const outV = Math.abs(pts[i + 1].x - pts[i].x) < 0.5;
    if (inV !== outV) bends++;
  }
  return bends;
}

/**
 * Route a strictly-orthogonal edge from one handle to another that never crosses either node
 * body — for ANY pair of handle sides and ANY relative node placement. Each endpoint first
 * steps PORT px straight out along its handle side (perpendicular exit, outside the node); the
 * two ports are then joined by the best collision-free connector.
 *
 * Candidates are generated from the gridlines formed by both nodes' edges (expanded by the
 * clearance gap) plus the ports and their midlines — as 1-bend (L), 2-bend (Z) and 3-bend
 * (staircase) orthogonal paths. Every segment is checked against both (gap-expanded) node
 * rects; the fewest-bend, then shortest, collision-free path wins. With gridlines that lie
 * outside both nodes, a clear route always exists for disjoint nodes. Endpoints stay exactly
 * on the handles so the line still touches both nodes.
 */
export function routeAroundNodes(source: XY, sSide: Side, sRect: Rect, target: XY, tSide: Side, tRect: Rect): XY[] {
  const a = portPoint(source, sSide, sRect);
  const b = portPoint(target, tSide, tRect);

  // candidate turning lines: ports, their midlines, each node edge (± clearance), and lines
  // just outside the union of both nodes (guaranteed-clear channels to route fully around).
  const xs = uniq([
    a.x,
    b.x,
    (a.x + b.x) / 2,
    sRect.left - GAP,
    sRect.right + GAP,
    tRect.left - GAP,
    tRect.right + GAP,
    Math.min(sRect.left, tRect.left) - PORT,
    Math.max(sRect.right, tRect.right) + PORT,
  ]);
  const ys = uniq([
    a.y,
    b.y,
    (a.y + b.y) / 2,
    sRect.top - GAP,
    sRect.bottom + GAP,
    tRect.top - GAP,
    tRect.bottom + GAP,
    Math.min(sRect.top, tRect.top) - PORT,
    Math.max(sRect.bottom, tRect.bottom) + PORT,
  ]);

  const candidates: XY[][] = [
    [a, { x: b.x, y: a.y }, b], // L: H then V
    [a, { x: a.x, y: b.y }, b], // L: V then H
  ];
  // Z: single channel line
  for (const vx of xs) candidates.push([a, { x: vx, y: a.y }, { x: vx, y: b.y }, b]);
  for (const hy of ys) candidates.push([a, { x: a.x, y: hy }, { x: b.x, y: hy }, b]);
  // staircase: out along one axis to a clear line, across, then in to the target port
  for (const vx of xs) {
    for (const hy of ys) {
      candidates.push([a, { x: vx, y: a.y }, { x: vx, y: hy }, { x: b.x, y: hy }, b]); // H,V,H,V
      candidates.push([a, { x: a.x, y: hy }, { x: vx, y: hy }, { x: vx, y: b.y }, b]); // V,H,V,H
    }
  }

  const obstacles = [expand(sRect, GAP), expand(tRect, GAP)];
  const clean = candidates.filter((c) => !pathHitsRects(c, obstacles));
  if (clean.length > 0) {
    // clear routes exist: prefer the simplest, then the shortest.
    clean.sort((c1, c2) => bendCount(c1) - bendCount(c2) || pathLength(c1) - pathLength(c2));
    return simplify([source, ...clean[0], target]);
  }
  // Degenerate (touching / overlapping nodes, or a handle buried against a flush neighbour):
  // a fully clear route is geometrically impossible — pick the path that intrudes into the node
  // bodies the least, so the overlap is as small as it can be.
  const bodies = [sRect, tRect];
  candidates.sort(
    (c1, c2) => intrusion(c1, bodies) - intrusion(c2, bodies) || bendCount(c1) - bendCount(c2) || pathLength(c1) - pathLength(c2),
  );
  return simplify([source, ...candidates[0], target]);
}

