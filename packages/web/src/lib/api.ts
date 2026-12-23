import { graphSchema } from '@cuespec/schema';
import type { Graph, Manifest } from '@cuespec/schema';

/**
 * Two modes.
 * - Normal (default): talks to the CueSpec server, which reads and WRITES your flow JSON on disk.
 * - Demo (`vite build --mode demo`, see .env.demo): no server. The example's flow files are served as static
 *   files under `demo-data/`, and every edit lives only in this browser tab's memory. Nothing is sent
 *   anywhere and a reload starts fresh. This is what the public hosted playground runs.
 */
export const DEMO = import.meta.env.VITE_CUESPEC_DEMO === '1';
const DEMO_DATA = `${import.meta.env.BASE_URL}demo-data/`;

// Demo-mode memory: the edited copies of graphs and the all-sections layout. Lost on reload, by design.
const demoGraphs = new Map<string, Graph>();
let demoLayout: AllLayout | null = null;
let demoManifest: Manifest | null = null;

async function getJson<T>(url: string, what: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load ${what} (${res.status})`);
  return (await res.json()) as T;
}

async function demoRawManifest(): Promise<Manifest> {
  demoManifest ??= await getJson<Manifest>(`${DEMO_DATA}manifest.json`, 'sections');
  return demoManifest;
}

export async function fetchManifest(): Promise<Manifest> {
  if (!DEMO) return getJson<Manifest>('/api/sections', 'sections');
  // Same shape the server returns: node and review counts computed live from each (possibly edited) graph.
  const manifest = await demoRawManifest();
  const sections = await Promise.all(
    manifest.sections.map(async (section) => {
      const graph = await fetchGraph(section.id).catch(() => null);
      return {
        ...section,
        nodeCount: graph ? graph.nodes.length : 0,
        reviewCount: graph ? graph.nodes.filter((n) => n.review).length : 0,
      };
    })
  );
  return { ...manifest, sections };
}

export async function fetchGraph(sectionId: string): Promise<Graph> {
  if (!DEMO) return getJson<Graph>(`/api/sections/${sectionId}/graph`, `graph "${sectionId}"`);
  const edited = demoGraphs.get(sectionId);
  if (edited) return structuredClone(edited);
  const section = (await demoRawManifest()).sections.find((s) => s.id === sectionId);
  if (!section) throw new Error(`Failed to load graph "${sectionId}" (404)`);
  return getJson<Graph>(`${DEMO_DATA}${section.graph}`, `graph "${sectionId}"`);
}

export async function saveGraph(sectionId: string, graph: Graph): Promise<Graph> {
  if (DEMO) {
    // Same checks the server makes, so the playground refuses exactly what a real save would refuse.
    const parsed = graphSchema.safeParse(graph);
    if (!parsed.success) throw new Error(`Save failed (400): ${parsed.error.message}`);
    if (parsed.data.id !== sectionId) throw new Error('Save failed (400): graph.id must match the section id');
    demoGraphs.set(sectionId, structuredClone(parsed.data));
    return parsed.data;
  }
  const res = await fetch(`/api/sections/${sectionId}/graph`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(graph),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Save failed (${res.status}): ${body}`);
  }
  return (await res.json()) as Graph;
}

/** Hand-curated box position/size in the all-sections view. */
export interface BoxPos {
  x: number;
  y: number;
  width?: number;
  height?: number;
}
export interface AllLayout {
  /** section id (box) or reference-node id -> its curated rect. */
  positions: Record<string, BoxPos>;
}

export async function fetchAllLayout(): Promise<AllLayout> {
  if (DEMO) {
    if (demoLayout) return structuredClone(demoLayout);
    // Optional file: a missing one may come back as a 404 or as the site's index.html, so parse defensively.
    try {
      const res = await fetch(`${DEMO_DATA}all-layout.json`);
      return res.ok ? ((await res.json()) as AllLayout) : { positions: {} };
    } catch {
      return { positions: {} };
    }
  }
  const res = await fetch('/api/all-layout');
  if (!res.ok) return { positions: {} };
  return (await res.json()) as AllLayout;
}

export async function saveAllLayout(layout: AllLayout): Promise<void> {
  if (DEMO) {
    demoLayout = structuredClone(layout);
    return;
  }
  await fetch('/api/all-layout', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(layout),
  });
}
