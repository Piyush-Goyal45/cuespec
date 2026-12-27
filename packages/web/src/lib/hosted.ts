/**
 * HOSTED — the canvas on the website, without a server. It shows what CueSpec is; real work happens on people's own computers.
 * What a visitor tries is kept in their own browser (IndexedDB) and sent nowhere. There are three sets, which never touch each
 * other:
 *
 *   'tour'      the example for the tutorials. In memory only, so a tutorial always finds the cards it talks about.
 *   'example'   the example to try things on.
 *   'upload'    a file somebody opened here to look at it.
 *
 * Saving works as with the server: every part has a fingerprint, and a save based on an older one is refused. That is what
 * protects someone who has the same flows open in two tabs.
 */
import { describeProblems, graphSchema } from '@cuespec/schema';
import type { Graph, Link, Manifest } from '@cuespec/schema';
import type { FlowVersion } from '../store/compare';
import { sectionKey } from '../store/edits';
import { ConflictError } from './api';
import type { AllLayout, LoadedGraph, VersionList } from './api';
import { bare } from './flowsFile';
import type { Flows } from './flowsFile';

const EXAMPLE_FILES = `${(import.meta.env as Partial<ImportMetaEnv> | undefined)?.BASE_URL ?? '/'}demo-data/`;

export type SetId = 'tour' | 'example' | 'upload';
interface NamedVersion extends Omit<Flows, 'places'> {
  id: string;
  name: string;
}
interface FlowSetRecord extends Flows {
  id: SetId;
  /** Other versions that come with it, to compare with. */
  versions: NamedVersion[];
  /** As it was uploaded. */
  original?: Omit<Flows, 'places'>;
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
    return { id: 'example', manifest, graphs: Object.fromEntries(graphs), links, places: positions, versions };
  })();
  example.catch(() => (example = null)); // try again next time
  return example;
}
const isExample = (id: SetId) => id !== 'upload';

const GONE = 'The uploaded flows are not in this browser any more.';
async function read(id: SetId): Promise<FlowSetRecord> {
  const db = id === 'tour' ? null : await openDatabase();
  const kept = db ? await result<FlowSetRecord | undefined>(db.transaction('flows').objectStore('flows').get(id)) : memory.get(id);
  if (kept) return structuredClone(kept);
  if (isExample(id)) return { ...structuredClone(await theExample()), id };
  throw new Error(GONE);
}

/** Change what is kept, in one go: nothing another tab writes can come in between. `edit` may refuse by throwing. */
async function write(id: SetId, edit: (now: FlowSetRecord) => void): Promise<FlowSetRecord> {
  const base = isExample(id) ? { ...structuredClone(await theExample()), id } : null;
  const apply = (now: FlowSetRecord | undefined): FlowSetRecord => {
    const next = now ?? base;
    if (!next) throw new Error(GONE);
    edit(next);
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
    job.onabort = () => fail(refused ?? new Error(job.error?.name === 'QuotaExceededError' ? 'Not saved: this browser has no room left. Use Download to keep a copy.' : `Not saved: the browser refused (${job.error?.message ?? 'no reason given'}). Use Download to keep a copy.`));
  });
}

/** Open somebody's file. It takes the place of an earlier upload. */
export async function putUpload({ manifest, graphs, links, places }: Flows): Promise<void> {
  const record: FlowSetRecord = { id: 'upload', manifest, graphs, links, places, versions: [], original: structuredClone({ manifest, graphs, links }) };
  const db = await openDatabase();
  if (!db) return void memory.set('upload', structuredClone(record));
  await result(db.transaction('flows', 'readwrite').objectStore('flows').put(record));
}
/** The example becomes as it came; an upload is gone. */
export async function removeSet(id: SetId): Promise<void> {
  memory.delete(id);
  const db = await openDatabase();
  if (db) await result(db.transaction('flows', 'readwrite').objectStore('flows').delete(id));
}
/** Did the visitor change the example? */
export async function isChanged(): Promise<boolean> {
  const [now, came] = await Promise.all([read('example'), theExample()]);
  return fingerprint([now.manifest, now.graphs, now.links]) !== fingerprint([came.manifest, came.graphs, came.links]);
}
export const hasUpload = (): Promise<boolean> => read('upload').then(() => true, () => false);

// ---------------------------------------------------------------- what the canvas asks for (same answers as the server)
let current: SetId = 'example';
export const openSet = (id: SetId): void => {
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
const asVersion = (f: Omit<Flows, 'places'>): FlowVersion => ({
  sections: f.manifest.sections.map((s) => ({ canvas: s.canvas ?? null, id: s.id, title: s.title })),
  graphs: Object.fromEntries(f.manifest.sections.flatMap((s) => ((key) => (f.graphs[key] ? [[key, f.graphs[key]]] : []))(sectionKey(s.canvas ?? null, s.id)))),
  sheets: {},
  links: f.links,
  problems: [],
});
export async function versions(): Promise<VersionList> {
  const r = await read(current);
  return { git: false, current: null, branches: [], commits: [], kept: [{ id: 'original', name: isExample(current) ? 'The example' : 'As uploaded' }, ...r.versions.map(({ id, name }) => ({ id, name }))] };
}
/** null = what is kept now; 'original' = as it came; else a version's id. */
export async function flows(version: string | null): Promise<FlowVersion> {
  const r = await read(current);
  if (version === null) return asVersion(r);
  if (version === 'original') return asVersion(isExample(current) ? structuredClone(await theExample()) : (r.original ?? r));
  const found = r.versions.find((v) => v.id === version);
  if (!found) throw new Error('This version is not there any more.');
  return asVersion(found);
}
