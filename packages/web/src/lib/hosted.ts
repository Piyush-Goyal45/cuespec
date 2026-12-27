/**
 * HOSTED — the canvas without a server, as on cuespec.vercel.app. Flows are kept in the visitor's own browser (IndexedDB) and
 * are sent nowhere. There are separate sets, which never touch each other:
 *
 *   'tour'      the example for the tutorial. In memory only, so the tutorial always finds the cards it talks about.
 *   'example'   the example to play with. Its files come with the site; a visitor's edits are kept beside them.
 *   'my-…'      a visitor's own flows, as many as they like.
 *
 * Saving works as with the server: every part has a fingerprint, and a save based on an older one is refused. That is what
 * protects someone who has the same flows open in two tabs.
 */
import { describeProblems, fromOutline, graphSchema, linksSchema, manifestSchema } from '@cuespec/schema';
import type { Graph, Link, Manifest } from '@cuespec/schema';
import type { FlowVersion } from '../store/compare';
import { sectionKey } from '../store/edits';
import { ConflictError } from './api';
import type { AllLayout, LoadedGraph, VersionList } from './api';

const EXAMPLE_FILES = `${(import.meta.env as Partial<ImportMetaEnv> | undefined)?.BASE_URL ?? '/'}demo-data/`;

export interface Flows {
  manifest: Manifest;
  /** By `sectionKey`. A deleted section's cards stay here, so that Undo can bring them back; a download leaves them out. */
  graphs: Record<string, Graph>;
  links: Link[];
}
export interface NamedVersion extends Flows {
  id: string;
  name: string;
  at: string;
}
export interface FlowSetRecord extends Flows {
  id: string;
  places: AllLayout['positions'];
  versions: NamedVersion[];
  /** Counts up with every change. */
  changes: number;
  changedAt: string;
  /** `changes` at the last download; null = never. */
  downloaded: number | null;
}

// ---------------------------------------------------------------- where it is kept
const memory = new Map<string, FlowSetRecord>();
let database: Promise<IDBDatabase | null> | null = null;

function openDatabase(): Promise<IDBDatabase | null> {
  database ??= new Promise((done) => {
    try {
      const ask = indexedDB.open('cuespec', 1);
      ask.onupgradeneeded = () => ask.result.createObjectStore('flows', { keyPath: 'id' });
      ask.onsuccess = () => done(ask.result);
      ask.onerror = () => done(null);
      ask.onblocked = () => done(null);
    } catch {
      done(null); // a private window, or a browser that stores nothing
    }
  });
  return database;
}

/** False = this browser keeps nothing: everything is gone when the page closes. */
export const isKept = async (): Promise<boolean> => (await openDatabase()) !== null;

const result = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((done, fail) => {
    request.onsuccess = () => done(request.result);
    request.onerror = () => fail(request.error);
  });

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`The example could not be loaded (${res.status}). Check your connection and reload.`);
  return (await res.json()) as T;
}
/** A file that may not be there: some hosts answer with a page instead of "not found". */
const optional = <T>(url: string, otherwise: T): Promise<T> => getJson<T>(url).catch(() => otherwise);

let example: Promise<FlowSetRecord> | null = null;
function theExample(): Promise<FlowSetRecord> {
  example ??= (async () => {
    const manifest = await getJson<Manifest>(`${EXAMPLE_FILES}manifest.json`);
    const [graphs, { links }, { positions }, versions] = await Promise.all([
      Promise.all(manifest.sections.map(async (s) => [sectionKey(s.canvas ?? null, s.id), await getJson<Graph>(`${EXAMPLE_FILES}${s.graph}`)] as const)),
      optional<{ links: Link[] }>(`${EXAMPLE_FILES}links.json`, { links: [] }),
      optional<AllLayout>(`${EXAMPLE_FILES}all-layout.json`, { positions: {} }),
      optional<NamedVersion[]>(`${EXAMPLE_FILES}versions.json`, []),
    ]);
    return { id: 'example', manifest, graphs: Object.fromEntries(graphs), links, places: positions, versions, changes: 0, changedAt: '', downloaded: null };
  })();
  example.catch(() => (example = null)); // try again next time
  return example;
}
const isExample = (id: string) => id === 'example' || id === 'tour';

async function read(id: string): Promise<FlowSetRecord> {
  const db = id === 'tour' ? null : await openDatabase();
  const kept = db ? await result<FlowSetRecord | undefined>(db.transaction('flows').objectStore('flows').get(id)) : memory.get(id);
  if (kept) return structuredClone(kept);
  if (isExample(id)) return { ...structuredClone(await theExample()), id };
  throw new Error('These flows are not in this browser any more. They may have been deleted in another tab.');
}

/** Change what is kept, in one go: nothing another tab writes can come in between. `edit` may refuse by throwing. */
async function write(id: string, edit: (now: FlowSetRecord) => void, counts = true): Promise<FlowSetRecord> {
  const base = isExample(id) ? { ...structuredClone(await theExample()), id } : null;
  const apply = (now: FlowSetRecord | undefined): FlowSetRecord => {
    const next = now ?? base;
    if (!next) throw new Error('These flows are not in this browser any more. They may have been deleted in another tab.');
    edit(next);
    if (counts) Object.assign(next, { changes: next.changes + 1, changedAt: new Date().toISOString() });
    return next;
  };
  const db = id === 'tour' ? null : await openDatabase();
  if (!db) {
    const next = apply(structuredClone(memory.get(id)));
    memory.set(id, structuredClone(next));
    return next;
  }
  return new Promise((done, fail) => {
    const job = db.transaction('flows', 'readwrite');
    const store = job.objectStore('flows');
    let next: FlowSetRecord;
    let refused: unknown = null;
    const ask = store.get(id);
    ask.onsuccess = () => {
      try {
        next = apply(ask.result as FlowSetRecord | undefined);
        store.put(next);
      } catch (error: unknown) {
        refused = error;
        job.abort();
      }
    };
    job.oncomplete = () => done(next);
    job.onabort = () => fail(refused ?? new Error(job.error?.name === 'QuotaExceededError' ? 'Not saved: this browser has no room left. Download your flows to keep them.' : `Not saved: the browser refused (${job.error?.message ?? 'no reason given'}). Download your flows to keep them.`));
  });
}

async function put(record: FlowSetRecord): Promise<void> {
  const db = await openDatabase();
  if (!db) return void memory.set(record.id, structuredClone(record));
  await result(db.transaction('flows', 'readwrite').objectStore('flows').put(record));
}

// ---------------------------------------------------------------- sets of flows
export interface MySet {
  id: string;
  name: string;
  changedAt: string;
}
export async function listMine(): Promise<MySet[]> {
  const db = await openDatabase();
  const all = db ? await result<FlowSetRecord[]>(db.transaction('flows').objectStore('flows').getAll()) : [...memory.values()];
  return all
    .filter((r) => !isExample(r.id))
    .map((r) => ({ id: r.id, name: r.manifest.project, changedAt: r.changedAt }))
    .sort((a, b) => b.changedAt.localeCompare(a.changedAt));
}

export type NewFlows = Flows & Partial<Pick<FlowSetRecord, 'places' | 'versions'>>;
/** `fromFile`: it is on the person's disk already, so there is nothing to remind them of. */
export async function createMine(flows: NewFlows, fromFile = false): Promise<string> {
  const id = `my-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  await put({ id, manifest: flows.manifest, graphs: flows.graphs, links: flows.links, places: flows.places ?? {}, versions: flows.versions ?? [], changes: 1, changedAt: new Date().toISOString(), downloaded: fromFile ? 1 : null });
  return id;
}
/** For the example this means: as it was. */
export async function removeSet(id: string): Promise<void> {
  memory.delete(id);
  const db = await openDatabase();
  if (db) await result(db.transaction('flows', 'readwrite').objectStore('flows').delete(id));
}
export const renameSet = (id: string, name: string) => write(id, (r) => void (r.manifest.project = name));

/** Is there anything in this set that is on nobody's disk? */
export async function needsDownload(id: string): Promise<boolean> {
  if (isExample(id)) return false;
  const r = await read(id);
  return r.downloaded !== r.changes;
}

// ---------------------------------------------------------------- what the canvas asks for (same answers as the server)
let current = 'example';
export const openSet = (id: string): void => {
  current = id;
  if (id === 'tour') memory.delete('tour'); // always from the beginning
};

/** A short fingerprint: only to see that something is not what it was. */
export function fingerprint(value: unknown): string {
  const text = JSON.stringify(value);
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}-${text.length}`;
}
const bare = (m: Manifest): Manifest => ({ ...m, sections: m.sections.map(({ nodeCount: _n, reviewCount: _r, problem: _p, ...s }) => s) });
const same = (now: unknown, basedOn: string | null, what: string) => {
  if (basedOn !== null && fingerprint(now) !== basedOn) throw new ConflictError(`${what} was changed in another tab since you opened it here`);
};

export async function manifest(): Promise<{ manifest: Manifest; revision: string | null }> {
  const r = await read(current);
  const sections = r.manifest.sections.map((s) => {
    const nodes = r.graphs[sectionKey(s.canvas ?? null, s.id)]?.nodes ?? [];
    return { ...s, nodeCount: nodes.length, reviewCount: nodes.filter((n) => n.review).length };
  });
  return { manifest: { ...r.manifest, sections }, revision: fingerprint(r.manifest) };
}
export async function saveManifest(next: Manifest, created: string[], basedOn: string | null): Promise<string> {
  const r = await write(current, (now) => {
    same(now.manifest, basedOn, 'The list of sections');
    now.manifest = bare(next);
    for (const s of next.sections) if (created.includes(s.id)) now.graphs[sectionKey(s.canvas ?? null, s.id)] ??= { id: s.id, title: s.title, version: 1, nodes: [], edges: [] };
  });
  return fingerprint(r.manifest);
}
export async function links(): Promise<{ links: Link[]; revision: string | null }> {
  const r = await read(current);
  return { links: r.links, revision: fingerprint(r.links) };
}
export async function saveLinks(next: Link[], basedOn: string | null): Promise<string> {
  const r = await write(current, (now) => {
    same(now.links, basedOn, 'A line between sections');
    now.links = next;
  });
  return fingerprint(r.links);
}
export async function graph(canvas: string | null, id: string): Promise<LoadedGraph> {
  const found = (await read(current)).graphs[sectionKey(canvas, id)];
  if (!found) throw new Error(`"${id}" could not be loaded`);
  return { graph: found, revision: fingerprint(found) };
}
export async function saveGraph(canvas: string | null, id: string, next: Graph, basedOn: string | null): Promise<string> {
  // the same check the server makes
  const parsed = graphSchema.safeParse(next);
  if (!parsed.success) throw new Error(`Not saved. ${describeProblems(parsed.error, next)}`);
  const key = sectionKey(canvas, id);
  const r = await write(current, (now) => {
    if (now.graphs[key]) same(now.graphs[key], basedOn, `"${now.graphs[key].title}"`);
    now.graphs[key] = next;
  });
  return fingerprint(r.graphs[key]);
}
export const layout = async (): Promise<AllLayout> => ({ positions: (await read(current)).places });
export const saveLayout = (next: AllLayout) => write(current, (now) => void (now.places = next.positions));

// ---------------------------------------------------------------- versions, for Compare
const asVersion = (f: Flows): FlowVersion => ({
  sections: f.manifest.sections.map((s) => ({ canvas: s.canvas ?? null, id: s.id, title: s.title })),
  graphs: Object.fromEntries(f.manifest.sections.flatMap((s) => ((key) => (f.graphs[key] ? [[key, f.graphs[key]]] : []))(sectionKey(s.canvas ?? null, s.id)))),
  sheets: {},
  links: f.links,
  problems: [],
});
export async function versions(): Promise<VersionList> {
  const r = await read(current);
  return { git: false, current: null, branches: [], commits: [], original: isExample(current), named: r.versions.map(({ id, name, at }) => ({ id, name, at })) };
}
/** null = what is kept now; 'original' = the example as it came; else a version's id. */
export async function flows(version: string | null): Promise<FlowVersion> {
  if (version === 'original') return asVersion(structuredClone(await theExample()));
  const r = await read(current);
  if (version === null) return asVersion(r);
  const found = r.versions.find((v) => v.id === version);
  if (!found) throw new Error('This version is not there any more.');
  return asVersion(found);
}
/** Remember how the flows are now, under a name. */
export async function keepVersion(name: string): Promise<string> {
  const id = `v-${Date.now().toString(36)}`;
  await write(current, (now) => {
    const { manifest: m, graphs, links: l } = structuredClone(now);
    now.versions.unshift({ id, name, at: new Date().toISOString(), manifest: m, graphs, links: l });
  });
  return id;
}
export const dropVersion = (id: string) => write(current, (now) => void (now.versions = now.versions.filter((v) => v.id !== id)));

// ---------------------------------------------------------------- files
const listed = <T extends Flows>(f: T): T => ({ ...f, graphs: asVersion(f).graphs });

/** The open set as one file. `toDisk`: remember that the person has it now. */
export async function toFile(): Promise<{ name: string; text: string }> {
  const r = await read(current);
  const { manifest: m, graphs, links: l } = listed(r);
  const text = JSON.stringify({ cuespec: 'flows', format: 1, manifest: m, graphs, links: l, places: r.places, versions: r.versions.map(listed) }, null, 2);
  const base = m.project.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'my-flows';
  if (!isExample(current)) await write(current, (now) => void (now.downloaded = now.changes), false);
  return { name: `${base}.cuespec.json`, text };
}

/** Take the JSON out of an AI's answer: it often stands between other words, or in a code block. */
function findJson(text: string): unknown {
  const block = /```(?:json)?\s*\n([\s\S]*?)```/i.exec(text)?.[1];
  const from = text.indexOf('{');
  const to = text.lastIndexOf('}');
  let problem = '';
  for (const candidate of [text, block, from >= 0 && to > from ? text.slice(from, to + 1) : undefined]) {
    if (!candidate?.trim()) continue;
    try {
      return JSON.parse(candidate.replace(/^\uFEFF/, ''));
    } catch (error: unknown) {
      problem = error instanceof Error ? error.message : '';
    }
  }
  throw new Error(from < 0 ? 'There are no flows in this text. It should contain a block that starts with {' : `The text is cut off or has a mistake in it, so it can't be read (${problem})`);
}

function flowsFrom(raw: Record<string, unknown>, what: string): Flows {
  const m = manifestSchema.safeParse(raw.manifest);
  if (!m.success) throw new Error(`${what}: ${describeProblems(m.error, raw.manifest)}`);
  const kept = (raw.graphs ?? {}) as Record<string, unknown>;
  const graphs = Object.fromEntries(
    m.data.sections.map((s) => {
      const key = sectionKey(s.canvas ?? null, s.id);
      const g = graphSchema.safeParse(kept[key]);
      if (!g.success) throw new Error(`${what}, section "${s.title}": ${kept[key] ? describeProblems(g.error, kept[key]) : 'its cards are missing'}`);
      return [key, g.data as Graph];
    }),
  );
  const l = linksSchema.safeParse({ links: raw.links ?? [] });
  return { manifest: bare(m.data as Manifest), graphs, links: l.success ? (l.data.links as Link[]) : [] };
}

/** A downloaded file, or an AI's answer to the prompt. Throws an explanation in plain words. */
export function parseFlows(text: string): NewFlows {
  const raw = findJson(text) as Record<string, unknown>;
  if (raw?.cuespec === 'flows') {
    if (typeof raw.format === 'number' && raw.format > 1) throw new Error('This file was made by a newer CueSpec. Reload the page to get the newest one.');
    const places = Object.fromEntries(Object.entries((raw.places ?? {}) as AllLayout['positions']).filter(([, p]) => Number.isFinite(p?.x) && Number.isFinite(p?.y)));
    const versions = ((raw.versions ?? []) as Record<string, unknown>[]).map((v, i) => ({ ...flowsFrom(v, `Version ${i + 1}`), id: String(v.id ?? `v-${i}`), name: String(v.name ?? `Version ${i + 1}`), at: String(v.at ?? '') }));
    return { ...flowsFrom(raw, 'The file'), places, versions };
  }
  if (!Array.isArray(raw?.sections)) throw new Error('This is not a CueSpec file, and not an answer to the CueSpec prompt either');
  try {
    return { ...fromOutline(raw), links: [] };
  } catch (error: unknown) {
    const issues = (error as { issues?: { path: PropertyKey[]; message: string; code?: string }[] }).issues;
    if (!issues) throw error;
    // "sections 2, flows 1, steps 3, does: is missing"
    const where = (path: PropertyKey[]) => path.map((p, i) => (typeof p === 'number' ? '' : typeof path[i + 1] === 'number' ? `${String(p)} number ${Number(path[i + 1]) + 1}` : `"${String(p)}"`)).filter(Boolean).join(', ');
    throw new Error(issues.slice(0, 5).map((i) => `${where(i.path) || 'the answer'} ${/received undefined/.test(i.message) ? 'is missing' : i.code === 'too_small' ? "can't be empty" : `is not right (${i.message})`}`).join('; '));
  }
}

/** Something to look at from the first second: one section with one tiny flow. */
export function starter(project: string): NewFlows {
  return {
    ...fromOutline({
      app: project,
      sections: [{ title: 'My first feature', flows: [{ title: 'My first flow', steps: [{ does: 'Someone opens the app. (Click me and write what happens first!)', sees: { user: 'Write what this person should see.' } }] }] }],
    }),
    links: [],
  };
}
