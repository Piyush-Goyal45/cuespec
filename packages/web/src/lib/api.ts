import type { Graph, Link, Manifest } from '@cuespec/schema';
import type { FlowVersion } from '../store/compare';
import * as hosted from './hosted';

/**
 * Two modes.
 * - Normal (default): talks to the CueSpec server, which reads and WRITES your flow files on disk.
 * - Hosted (`vite build --mode demo`, see .env.demo): no server. Flows are kept in the visitor's own browser: see hosted.ts.
 */
// (outside a browser, in tools/canvas/selftest.ts, there is no import.meta.env)
const ENV: Partial<ImportMetaEnv> = import.meta.env ?? {};
export const HOSTED = ENV.VITE_CUESPEC_DEMO === '1';
/** The website shows and explains; the canvas on somebody's own computer is for work and points there. */
export const WEBSITE = HOSTED ? (ENV.BASE_URL ?? '/') : 'https://cuespec.vercel.app/';
export const DOCS = `${WEBSITE}docs.html`;
export const GITHUB = 'https://github.com/Piyush-Goyal45/cuespec';
/**
 * For links to GitHub. Browsers hand an ordinary link to GitHub over to its installed app, if somebody has that. A window that
 * keeps its connection to this page (`rel="opener"`) stays in the browser. Only for a site we trust.
 */
export const IN_BROWSER = { target: '_blank', rel: 'opener' } as const;
export const FORKFUL = 'https://cuespec-forkful.vercel.app/';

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

const REVISION = 'x-cuespec-revision';

export async function fetchManifest(): Promise<{ manifest: Manifest; revision: string | null }> {
  if (HOSTED) return hosted.manifest();
  const res = await fetch('/api/sections');
  if (!res.ok) throw new Error(await failure(res, 'Failed to load the sections'));
  return { manifest: (await res.json()) as Manifest, revision: res.headers.get(REVISION) };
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
  return HOSTED ? hosted.saveManifest(manifest, created, basedOn) : put('/api/sections', { manifest, created }, basedOn);
}

/** Lines between sections (links.json, which a project may not have). */
export async function fetchLinks(): Promise<{ links: Link[]; revision: string | null }> {
  if (HOSTED) return hosted.links();
  const res = await fetch('/api/links');
  if (!res.ok) throw new Error(await failure(res, 'Failed to load the lines between sections'));
  return { links: ((await res.json()) as { links: Link[] }).links, revision: res.headers.get(REVISION) };
}
export async function saveLinks(links: Link[], basedOn: string | null): Promise<string | null> {
  return HOSTED ? hosted.saveLinks(links, basedOn) : put('/api/links', { links }, basedOn);
}

export async function fetchGraph(canvas: string | null, sectionId: string): Promise<LoadedGraph> {
  if (HOSTED) return hosted.graph(canvas, sectionId);
  const res = await fetch(graphUrl(canvas, sectionId));
  if (!res.ok) throw new Error(await failure(res, `Failed to load "${sectionId}"`));
  return { graph: (await res.json()) as Graph, revision: res.headers.get(REVISION) };
}

/** `basedOn` null = write it whatever the file says now (the person chose to). Returns the new fingerprint. */
export async function saveGraph(canvas: string | null, sectionId: string, graph: Graph, basedOn: string | null): Promise<string | null> {
  return HOSTED ? hosted.saveGraph(canvas, sectionId, graph, basedOn) : put(graphUrl(canvas, sectionId), graph, basedOn);
}

/** What can be compared: branches and commits; on the website, where there is no Git, the versions that come with the flows. */
export interface VersionList {
  git: boolean;
  current: string | null;
  branches: string[];
  commits: { ref: string; subject: string; date: string }[];
  kept?: { id: string; name: string }[];
}
export async function fetchVersions(): Promise<VersionList> {
  return HOSTED ? hosted.versions() : getJson<VersionList>('/api/versions', 'the versions');
}

/** All flows of one version. `ref` null = as saved. On the website, `ref` is the id of a version. */
export async function fetchFlows(ref: string | null): Promise<FlowVersion> {
  return HOSTED ? hosted.flows(ref) : getJson<FlowVersion>(`/api/versions/flows${ref === null ? '' : `?ref=${encodeURIComponent(ref)}`}`, 'that version');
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
  if (HOSTED) return hosted.layout();
  const res = await fetch('/api/all-layout');
  if (!res.ok) return { positions: {} };
  return (await res.json()) as AllLayout;
}

export async function saveAllLayout(layout: AllLayout): Promise<void> {
  if (HOSTED) return void (await hosted.saveLayout(layout));
  await fetch('/api/all-layout', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(layout),
  });
}
