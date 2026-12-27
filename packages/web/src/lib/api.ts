import { describeProblems, graphSchema } from '@cuespec/schema';
import type { Graph, Link, Manifest } from '@cuespec/schema';
import type { FlowVersion } from '../store/compare';
import { sectionKey } from '../store/edits';

/**
 * Two modes.
 * - Normal (default): talks to the CueSpec server, which reads and WRITES your flow JSON on disk.
 * - Demo (`vite build --mode demo`, see .env.demo): no server. The example's flow files are served as static
 *   files under `demo-data/`, and every edit lives only in this browser tab's memory. Nothing is sent
 *   anywhere and a reload starts fresh. This is what the public hosted playground runs.
 */
// (outside a browser, in tools/canvas/selftest.ts, there is no import.meta.env)
const ENV: Partial<ImportMetaEnv> = import.meta.env ?? {};
export const DEMO = ENV.VITE_CUESPEC_DEMO === '1';
const DEMO_DATA = `${ENV.BASE_URL ?? '/'}demo-data/`;

// Demo-mode memory: the edited copies of graphs and the all-sections layout. Lost on reload, by design.
const demoGraphs = new Map<string, Graph>();
let demoLayout: AllLayout | null = null;
let demoManifest: Manifest | null = null;

/** A save that was refused because the file changed since it was opened. */
export class ConflictError extends Error {}

/** A flow and the fingerprint of the file it came from; a save sends it back so nothing newer is overwritten. */
export interface LoadedGraph {
  graph: Graph;
  revision: string | null;
}

/** The server explains problems in plain sentences; show those, not a status code. */
async function failure(res: Response, what: string): Promise<string> {
  const body = await res.text();
  try {
    return (JSON.parse(body) as { message: string }).message;
  } catch {
    return `${what} (${res.status})`;
  }
}

async function getJson<T>(url: string, what: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(await failure(res, `Failed to load ${what}`));
  return (await res.json()) as T;
}

/** Two canvases may both have a section "checkout", so a section is always named together with its canvas. */
const graphUrl = (canvas: string | null, id: string) =>
  `/api/sections/${encodeURIComponent(id)}/graph${canvas === null ? '' : `?canvas=${encodeURIComponent(canvas)}`}`;

async function demoRawManifest(): Promise<Manifest> {
  demoManifest ??= await getJson<Manifest>(`${DEMO_DATA}manifest.json`, 'sections');
  return demoManifest;
}

const REVISION = 'x-cuespec-revision';

export async function fetchManifest(): Promise<{ manifest: Manifest; revision: string | null }> {
  if (!DEMO) {
    const res = await fetch('/api/sections');
    if (!res.ok) throw new Error(await failure(res, 'Failed to load the sections'));
    return { manifest: (await res.json()) as Manifest, revision: res.headers.get(REVISION) };
  }
  // Same shape the server returns: node and review counts computed live from each (possibly edited) graph.
  const manifest = await demoRawManifest();
  const sections = await Promise.all(
    manifest.sections.map(async (section) => {
      const graph = await fetchGraph(section.canvas ?? null, section.id).then((l) => l.graph, () => null);
      return {
        ...section,
        nodeCount: graph ? graph.nodes.length : 0,
        reviewCount: graph ? graph.nodes.filter((n) => n.review).length : 0,
      };
    })
  );
  return { manifest: { ...manifest, sections }, revision: null };
}

/** One PUT with the fingerprint of what it is based on. Returns the new fingerprint. */
async function put(url: string, body: unknown, basedOn: string | null): Promise<string | null> {
  const res = await fetch(url, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', ...(basedOn ? { 'if-match': basedOn } : {}) },
    body: JSON.stringify(body),
  });
  if (res.status === 409) throw new ConflictError(await failure(res, 'Not saved'));
  if (!res.ok) throw new Error(await failure(res, 'Not saved'));
  return res.headers.get(REVISION);
}

/** The list of sections. `created` = brand-new ones, which get their file now. */
export async function saveManifest(manifest: Manifest, created: string[], basedOn: string | null): Promise<string | null> {
  if (!DEMO) return put('/api/sections', { manifest, created }, basedOn);
  for (const s of manifest.sections) if (created.includes(s.id)) demoGraphs.set(sectionKey(s.canvas ?? null, s.id), { id: s.id, title: s.title, version: 1, nodes: [], edges: [] });
  demoManifest = structuredClone(manifest);
  return null;
}

let demoLinks: Link[] | null = null;
/** Lines between sections (links.json, which a project may not have). */
export async function fetchLinks(): Promise<{ links: Link[]; revision: string | null }> {
  if (DEMO) {
    if (!demoLinks) {
      const res = await fetch(`${DEMO_DATA}links.json`).catch(() => null);
      demoLinks = res?.ok ? await res.json().then((x: { links?: Link[] }) => x.links ?? [], () => []) : [];
    }
    return { links: structuredClone(demoLinks!), revision: null };
  }
  const res = await fetch('/api/links');
  if (!res.ok) throw new Error(await failure(res, 'Failed to load the lines between sections'));
  return { links: ((await res.json()) as { links: Link[] }).links, revision: res.headers.get(REVISION) };
}
export async function saveLinks(links: Link[], basedOn: string | null): Promise<string | null> {
  if (!DEMO) return put('/api/links', { links }, basedOn);
  demoLinks = structuredClone(links);
  return null;
}

export async function fetchGraph(canvas: string | null, sectionId: string): Promise<LoadedGraph> {
  if (!DEMO) {
    const res = await fetch(graphUrl(canvas, sectionId));
    if (!res.ok) throw new Error(await failure(res, `Failed to load "${sectionId}"`));
    return { graph: (await res.json()) as Graph, revision: res.headers.get(REVISION) };
  }
  const edited = demoGraphs.get(sectionKey(canvas, sectionId));
  if (edited) return { graph: structuredClone(edited), revision: null };
  const section = (await demoRawManifest()).sections.find((s) => s.id === sectionId && (canvas === null || s.canvas === canvas));
  if (!section) throw new Error(`Failed to load "${sectionId}" (404)`);
  return { graph: await getJson<Graph>(`${DEMO_DATA}${section.graph}`, `"${sectionId}"`), revision: null };
}

/** `basedOn` null = write it whatever the file says now (the person chose to). Returns the new fingerprint. */
export async function saveGraph(canvas: string | null, sectionId: string, graph: Graph, basedOn: string | null): Promise<string | null> {
  if (DEMO) {
    // Same checks the server makes, so the playground refuses exactly what a real save would refuse.
    const parsed = graphSchema.safeParse(graph);
    if (!parsed.success) throw new Error(`Not saved. ${describeProblems(parsed.error, graph)}`);
    demoGraphs.set(sectionKey(canvas, sectionId), structuredClone(graph));
    return null;
  }
  return put(graphUrl(canvas, sectionId), graph, basedOn);
}

/** Branches and commits to compare with. The playground has none. */
export interface VersionList {
  git: boolean;
  current: string | null;
  branches: string[];
  commits: { ref: string; subject: string; date: string }[];
}
export async function fetchVersions(): Promise<VersionList> {
  return DEMO ? { git: false, current: null, branches: [], commits: [] } : getJson<VersionList>('/api/versions', 'the versions');
}

/** All flows of one version. `ref` null = the files on disk (in the playground: the original example). */
export async function fetchFlows(ref: string | null): Promise<FlowVersion> {
  if (!DEMO) return getJson<FlowVersion>(`/api/versions/flows${ref === null ? '' : `?ref=${encodeURIComponent(ref)}`}`, 'that version');
  const manifest = await getJson<Manifest>(`${DEMO_DATA}manifest.json`, 'sections');
  const graphs = await Promise.all(manifest.sections.map(async (s) => [sectionKey(s.canvas ?? null, s.id), await getJson<Graph>(`${DEMO_DATA}${s.graph}`, s.title)] as const));
  return { sections: manifest.sections.map((s) => ({ canvas: s.canvas ?? null, id: s.id, title: s.title })), graphs: Object.fromEntries(graphs), sheets: {}, links: [], problems: [] };
}

/** Hand-curated box position/size in the all-sections view. */
export interface BoxPos {
  x: number;
  y: number;
  width?: number;
  height?: number;
  parent?: string;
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
