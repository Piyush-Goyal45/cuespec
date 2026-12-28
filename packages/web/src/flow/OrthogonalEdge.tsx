import { BaseEdge, EdgeLabelRenderer, Position, getSmoothStepPath, useInternalNode, useStoreApi, type EdgeProps, type InternalNode, type Node } from '@xyflow/react';
import { useMemo, type CSSProperties } from 'react';
import type { PmEdge, XY } from './types';
import { labelSpot, orthogonalRoute, routeAroundNodes, toSvgPath, type Axis, type Rect, type Side } from './edgePath';

const axisOf = (p: Position): Axis => (p === Position.Left || p === Position.Right ? 'h' : 'v');
const sideOf = (p: Position): Side =>
  p === Position.Top ? 'top' : p === Position.Bottom ? 'bottom' : p === Position.Left ? 'left' : 'right';

/** Absolute rect of a node, once React Flow has measured it. */
function rectOf(node: InternalNode<Node> | undefined): Rect | null {
  if (!node) return null;
  const w = node.measured?.width ?? node.width ?? 0;
  const h = node.measured?.height ?? node.height ?? 0;
  if (!w || !h) return null;
  const { x, y } = node.internals.positionAbsolute;
  return { left: x, top: y, right: x + w, bottom: y + h };
}

/** One and the same list every time: a new `[]` would make every line work out its path again on every update. */
const NO_BENDS: XY[] = [];

/** Strict orthogonal edge: anchored to the real node handles, threading elk's interior bends. */
export function FlowEdge({
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
  style,
  label,
  data,
  selected,
}: EdgeProps<PmEdge>) {
  const sRect = rectOf(useInternalNode(source));
  const tRect = rectOf(useInternalNode(target));
  const sAxis = axisOf(sourcePosition);
  const tAxis = axisOf(targetPosition);
  // Shift each endpoint along the node edge by its lane offset (perpendicular to the exit axis)
  // so edges sharing a handle leave/enter at distinct points and never stack into one line.
  const sLane = data?.sourceLane ?? 0;
  const tLane = data?.targetLane ?? 0;
  const sx = sourceX + (sAxis === 'v' ? sLane : 0);
  const sy = sourceY + (sAxis === 'h' ? sLane : 0);
  const tx = targetX + (tAxis === 'v' ? tLane : 0);
  const aimed = targetY + (tAxis === 'h' ? tLane : 0);
  // cards differ in height, so on a map that runs to the right neighbours are a few pixels off: a straight line reads better than a tiny step
  const ty = sAxis === 'h' && tAxis === 'h' && !data?.bends?.length && Math.abs(aimed - sy) <= 18 ? sy : aimed;

  // Pull the arrow TIP a few flow-units OUTSIDE the target border so the arrowhead lands in the gap
  // before the node instead of under the handle dot — the handle paints above the edge layer and
  // otherwise hides the marker (worst when zoomed out). The offset is along the entry axis, so the
  // final segment stays orthogonal; being in flow-units it scales with zoom and clears the
  // (also-scaling) handle at any zoom.
  const TARGET_GAP = 9;
  const tSide = sideOf(targetPosition);
  const gtx = tSide === 'left' ? tx - TARGET_GAP : tSide === 'right' ? tx + TARGET_GAP : tx;
  const gty = tSide === 'top' ? ty - TARGET_GAP : tSide === 'bottom' ? ty + TARGET_GAP : ty;

  const bends = data?.bends ?? NO_BENDS;
  // Recompute the geometry only when the endpoints, sides, bends or node rects actually change
  // (not on every unrelated store tick) — the around-router evaluates ~180 candidates.
  const text = typeof label === 'string' ? label : '';
  const store = useStoreApi();
  const { path, mid } = useMemo(() => {
    const cards = text ? [...store.getState().nodeLookup.values()].filter((n) => n.type === 'pm').map(rectOf).filter((r): r is Rect => r !== null) : [];
    const drawn = (points: XY[]) => {
      const usual = points[Math.floor(points.length / 2)] ?? { x: (sx + gtx) / 2, y: (sy + gty) / 2 };
      return { path: toSvgPath(points), mid: text ? labelSpot(points, usual, text, cards, tLane ? 'target' : 'source') : usual };
    };
    if (bends.length > 0) {
      // elk-routed edge: thread its interior bend points, squared off at the handles.
      return drawn(orthogonalRoute(sx, sy, bends, gtx, gty, sAxis, tAxis));
    }
    if (sRect && tRect) {
      // No elk bends (manual / dragged edge): route AROUND both node bodies so the line never
      // slices through a card, whichever sides the handles are on.
      return drawn(routeAroundNodes({ x: sx, y: sy }, sideOf(sourcePosition), sRect, { x: gtx, y: gty }, sideOf(targetPosition), tRect));
    }
    // Fallback before nodes are measured: React Flow's step path (sharp corners).
    const [d, labelX, labelY] = getSmoothStepPath({ sourceX: sx, sourceY: sy, sourcePosition, targetX: gtx, targetY: gty, targetPosition, borderRadius: 0 });
    return { path: d, mid: { x: labelX, y: labelY } as XY };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    sx, sy, gtx, gty, sAxis, tAxis, sourcePosition, targetPosition, bends, text,
    sRect?.left, sRect?.top, sRect?.right, sRect?.bottom,
    tRect?.left, tRect?.top, tRect?.right, tRect?.bottom,
  ]);

  // selected edges pop in blue + thicker so a line can be traced through the tangle. The
  // marching-ants dash (pm-edge-selected) lets the sibling underneath show through the gaps,
  // so two edges sharing a handle stop reading as one, and the motion traces the picked path.
  const resolved: CSSProperties = selected
    ? { ...style, stroke: 'var(--line-selected)', strokeWidth: 2.75 }
    : { strokeWidth: 1.5, ...style };

  return (
    <>
      <BaseEdge
        path={path}
        markerEnd={markerEnd}
        style={resolved}
        interactionWidth={26}
        className={selected ? 'pm-edge-selected' : undefined}
      />
      {label && (
        <EdgeLabelRenderer>
          <div
            className={`nodrag nopan absolute border bg-surface px-1 text-[10px] ${selected ? 'border-[var(--line-selected)] text-[var(--line-selected)]' : 'border-border text-muted-foreground'}`}
            style={{ transform: `translate(-50%, -50%) translate(${mid.x}px, ${mid.y}px)`, opacity: style?.opacity }}
          >
            {label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
