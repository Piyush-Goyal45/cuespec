import type { GraphNode } from '@cuespec/schema';

/**
 * The section-level spine, reduced to n→n+1 only.
 *
 * Sections form a state-dependency DAG: section A → section B when A `produces` a handle B `requires`.
 * A section inherits ALL upstream state through its parents, so it should draw a solid hand-off line
 * only to the section(s) it depends on DIRECTLY — never to a farther ancestor whose state an
 * intervening section already carries down. That "draw only the direct edge" is exactly the
 * transitive reduction of the DAG: keep A→C only when there is no longer path A→…→C.
 *
 * Examples this collapses:
 *  - accounts→menu-management   (inherited via accounts→restaurant-onboarding→menu-management)
 *  - accounts→order-placing     (inherited via accounts→cart→order-placing — the cart carries the customer)
 *  - cast-store→delivery        (inherited via cast-store→courier-dispatch→delivery — one courier column)
 *
 * Only FORWARD edges (producer section earlier in the spine than the consumer) participate; back-edges
 * are loop-backs (a cancelled order handed back to the cart) and are left for the caller to draw as-is.
 *
 * @returns the set of surviving forward section pairs, as `"<producerSection>-><consumerSection>"`.
 */
export function reducedSectionEdges(
  nodes: GraphNode[],
  sectionOf: (id: string) => string,
  orderOf: (section: string) => number,
): Set<string> {
  // handle -> sections that produce it (any producer node counts — a section carries a handle
  // downstream regardless of which of its ends/credentials emits it).
  const producerSecs = new Map<string, Set<string>>();
  for (const n of nodes) {
    if ((n.type !== 'workflow-end' && n.type !== 'credential') || !n.produces) continue;
    const sec = sectionOf(n.id);
    for (const h of n.produces) {
      const set = producerSecs.get(h) ?? new Set<string>();
      set.add(sec);
      producerSecs.set(h, set);
    }
  }

  // Raw FORWARD section edges: producer strictly upstream of consumer. Self/pass-through excluded
  // (a section never parents itself — e.g. the connected store re-emitting active-connection).
  const raw = new Set<string>();
  const adj = new Map<string, Set<string>>();
  const addRaw = (u: string, v: string) => {
    if (u === v) return;
    raw.add(`${u}->${v}`);
    let set = adj.get(u);
    if (!set) adj.set(u, (set = new Set<string>()));
    set.add(v);
  };
  for (const n of nodes) {
    if ((n.type !== 'workflow-start' && n.type !== 'credential') || !n.requires) continue;
    const cSec = sectionOf(n.id);
    for (const h of n.requires) {
      for (const pSec of producerSecs.get(h) ?? []) {
        if (pSec !== cSec && orderOf(pSec) < orderOf(cSec)) addRaw(pSec, cSec);
      }
    }
  }

  // Forward reachability (memoised per source).
  const reachCache = new Map<string, Set<string>>();
  const reachable = (start: string): Set<string> => {
    const cached = reachCache.get(start);
    if (cached) return cached;
    const seen = new Set<string>();
    const stack = [...(adj.get(start) ?? [])];
    while (stack.length) {
      const x = stack.pop() as string;
      if (seen.has(x)) continue;
      seen.add(x);
      for (const y of adj.get(x) ?? []) stack.push(y);
    }
    reachCache.set(start, seen);
    return seen;
  };

  // Transitive reduction: drop u→v when another out-neighbour w of u already reaches v.
  const kept = new Set<string>();
  for (const edge of raw) {
    const [u, v] = edge.split('->');
    let redundant = false;
    for (const w of adj.get(u) ?? []) {
      if (w !== v && reachable(w).has(v)) {
        redundant = true;
        break;
      }
    }
    if (!redundant) kept.add(edge);
  }
  return kept;
}
