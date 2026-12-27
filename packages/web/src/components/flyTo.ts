import type { ReactFlowInstance } from '@xyflow/react';
import { absolute, sizeOf } from '../store/view';
import type { CanvasNode } from '../flow/types';

/** Glide to a whole box, so that all of it can be seen. */
export function flyToBox(flow: Pick<ReactFlowInstance, 'fitBounds'>, nodes: CanvasNode[], id: string): void {
  const box = nodes.find((n) => n.id === id);
  if (box) void flow.fitBounds({ ...absolute(nodes, id), ...sizeOf(box) }, { padding: 0.12, duration: 350 });
}

/** Glide to a card and put it in the middle, close enough to read. `least` = the smallest zoom to end with. */
export function flyTo(flow: Pick<ReactFlowInstance, 'setCenter' | 'getZoom'>, nodes: CanvasNode[], id: string, least = 0.8): void {
  const node = nodes.find((n) => n.id === id);
  if (!node) return;
  const at = absolute(nodes, id);
  const size = sizeOf(node);
  void flow.setCenter(at.x + size.width / 2, at.y + size.height / 2, { zoom: Math.min(1.2, Math.max(least, flow.getZoom())), duration: 250 });
}
