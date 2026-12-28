import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { describeProblems, graphSchema, linksSchema, manifestSchema, parseJsonFile } from '@cuespec/schema';
import type { Graph, Link, Manifest, ManifestSection } from '@cuespec/schema';

/** A problem the person at the canvas can fix. Its message is shown to them as it is. */
export class DataError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
  ) {
    super(message);
  }
}

/** A section's flow, plus a fingerprint of the file it was read from (see `writeGraph`). */
export interface StoredGraph {
  graph: Graph;
  revision: string;
}

const revisionOf = (text: string) => createHash('sha1').update(text).digest('hex');

async function readText(dataDir: string, file: string): Promise<string> {
  try {
    return await readFile(join(dataDir, file), 'utf8');
  } catch (error: unknown) {
    const code = (error as NodeJS.ErrnoException).code;
    throw new DataError(code === 'ENOENT' ? `${file} doesn't exist` : `${file} can't be read (${code ?? 'unknown error'})`, code === 'ENOENT' ? 404 : 500);
  }
}

function parsed(text: string, file: string): unknown {
  try {
    return parseJsonFile(text, file);
  } catch (error: unknown) {
    throw new DataError((error as Error).message, 422);
  }
}

/** Reads + validates the data dir's manifest.json. */
export async function readManifest(dataDir: string): Promise<Manifest> {
  const raw = parsed(await readText(dataDir, 'manifest.json'), 'manifest.json');
  const result = manifestSchema.safeParse(raw);
  if (!result.success) throw new DataError(`manifest.json: ${describeProblems(result.error, raw)}`, 422);
  return result.data;
}

export interface StoredManifest {
  manifest: Manifest;
  revision: string;
}

export async function readStoredManifest(dataDir: string): Promise<StoredManifest> {
  return { manifest: await readManifest(dataDir), revision: revisionOf(await readText(dataDir, 'manifest.json')) };
}

const CHANGED = 'by someone else (an agent, Git or another tab) after you opened it. Nothing was overwritten, and your edits are still here';

/** Writes text, turning the usual disk problems into a sentence. */
async function writeText(dataDir: string, file: string, text: string): Promise<void> {
  try {
    await mkdir(dirname(join(dataDir, file)), { recursive: true });
    await writeFile(join(dataDir, file), text, 'utf8');
  } catch (error: unknown) {
    const code = (error as NodeJS.ErrnoException).code;
    throw new DataError(
      code === 'EPERM' || code === 'EACCES' || code === 'EROFS'
        ? `Not saved. ${file} is read-only or open in another program. Your edits are still here`
        : `Not saved. ${file} can't be written (${code ?? 'unknown error'}). Your edits are still here`,
      500,
    );
  }
}

const asJson = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/**
 * Writes the list of sections (added, renamed, removed, reordered). `created` = ids of brand-new sections: they get an empty
 * flow file. A removed section only leaves the list; its file stays on disk.
 */
export async function writeManifest(dataDir: string, body: unknown, created: string[], basedOn?: string): Promise<StoredManifest> {
  const result = manifestSchema.safeParse(body);
  if (!result.success) throw new DataError(`Not saved. The section list: ${describeProblems(result.error, body)}`, 400);
  const before = await readText(dataDir, 'manifest.json');
  if (basedOn && revisionOf(before) !== basedOn) throw new DataError(`The list of sections was changed ${CHANGED}`, 409);
  const root = resolve(dataDir) + sep;
  for (const s of result.data.sections)
    if (!resolve(dataDir, s.graph).startsWith(root)) throw new DataError(`Not saved. "${s.graph}" is outside the flow folder`, 400);
  const fresh = result.data.sections.filter((s) => created.includes(s.id));
  for (const s of fresh)
    if ((await readText(dataDir, s.graph).catch(() => null)) !== null)
      throw new DataError(`Not saved. There was a section "${s.id}" before, and its file is still there (${s.graph}). Give the new one another name, or delete that file`, 409);
  for (const s of fresh) await writeText(dataDir, s.graph, asJson({ id: s.id, title: s.title, version: 1, nodes: [], edges: [] }));
  // counts and problems are worked out on every read, never stored
  const sections = result.data.sections.map(({ nodeCount: _n, reviewCount: _r, problem: _p, ...s }) => s);
  const text = asJson(inFileOrder({ ...result.data, sections }, body));
  await writeText(dataDir, 'manifest.json', text);
  return { manifest: { ...result.data, sections }, revision: revisionOf(text) };
}

/** Lines between sections. No file yet = none. */
export async function readLinks(dataDir: string): Promise<{ links: Link[]; revision: string | null }> {
  const text = await readText(dataDir, 'links.json').catch((error: unknown) => {
    if (error instanceof DataError && error.statusCode === 404) return null;
    throw error;
  });
  if (text === null) return { links: [], revision: null };
  const raw = parsed(text, 'links.json');
  const result = linksSchema.safeParse(raw);
  if (!result.success) throw new DataError(`links.json: ${describeProblems(result.error, raw)}`, 422);
  return { links: result.data.links as Link[], revision: revisionOf(text) };
}

export async function writeLinks(dataDir: string, body: unknown, basedOn?: string): Promise<{ links: Link[]; revision: string }> {
  const result = linksSchema.safeParse(body);
  if (!result.success) throw new DataError(`Not saved. The lines between sections: ${describeProblems(result.error, body)}`, 400);
  if (basedOn && (await readLinks(dataDir)).revision !== basedOn) throw new DataError(`The lines between sections were changed ${CHANGED}`, 409);
  const text = asJson(result.data);
  await writeText(dataDir, 'links.json', text);
  return { links: result.data.links as Link[], revision: revisionOf(text) };
}

/** Two canvases may each have a section with the same id, so the canvas is part of the question. */
function findSection(manifest: Manifest, id: string, canvas?: string): ManifestSection {
  const section = manifest.sections.find((s) => s.id === id && (canvas === undefined || (s.canvas ?? '') === canvas));
  if (!section) throw new DataError(`Unknown section "${id}"${canvas ? ` on the canvas "${canvas}"` : ''}`, 404);
  return section;
}

/** The known values in the order the file has them, so that saving one change doesn't reshuffle the rest of the file. */
function inFileOrder(value: unknown, raw: unknown): unknown {
  if (Array.isArray(value)) return value.map((v, i) => inFileOrder(v, Array.isArray(raw) ? raw[i] : undefined));
  if (!value || typeof value !== 'object' || !raw || typeof raw !== 'object') return value;
  const from = value as Record<string, unknown>;
  const keys = [...Object.keys(raw).filter((k) => k in from), ...Object.keys(from).filter((k) => !(k in raw))];
  return Object.fromEntries(keys.map((k) => [k, inFileOrder(from[k], (raw as Record<string, unknown>)[k])]));
}

/** Reads + validates one section's graph.json. */
export async function readGraph(dataDir: string, section: ManifestSection): Promise<StoredGraph> {
  const text = await readText(dataDir, section.graph);
  const raw = parsed(text, section.graph);
  const result = graphSchema.safeParse(raw);
  if (!result.success) throw new DataError(`${section.graph}: ${describeProblems(result.error, raw)}`, 422);
  return { graph: inFileOrder(result.data, raw) as Graph, revision: revisionOf(text) };
}

export async function readSection(dataDir: string, sectionId: string, canvas?: string): Promise<StoredGraph> {
  return readGraph(dataDir, findSection(await readManifest(dataDir), sectionId, canvas));
}

/**
 * Validates + writes a section's graph.json back to the working tree (pretty-printed). `basedOn` = the revision the
 * editor opened: if the file changed since (an agent, a git pull, another tab), nothing is written.
 */
export async function writeGraph(dataDir: string, sectionId: string, canvas: string | undefined, body: unknown, basedOn?: string): Promise<StoredGraph> {
  const section = findSection(await readManifest(dataDir), sectionId, canvas);
  const result = graphSchema.safeParse(body);
  if (!result.success) throw new DataError(`Not saved. ${describeProblems(result.error, body)}`, 400);
  if (result.data.id !== sectionId) throw new DataError(`Not saved. The flow says it is "${result.data.id}", but this section is "${sectionId}"`, 400);
  if (basedOn) {
    const now = await readText(dataDir, section.graph).catch(() => null);
    if (now !== null && revisionOf(now) !== basedOn)
      throw new DataError(`"${section.title}" was changed ${CHANGED}`, 409);
  }
  const graph = inFileOrder(result.data, body) as Graph;
  const text = asJson(graph);
  await writeText(dataDir, section.graph, text);
  return { graph, revision: revisionOf(text) };
}

/** Hand-curated positions/sizes for the all-sections view (section id / node id -> box rect). */
export interface AllLayout {
  /** `parent` = the box a card was placed in; the position counts only while it is still in there. */
  positions: Record<string, { x: number; y: number; width?: number; height?: number; parent?: string }>;
}

/** Places are saved in the background, and two saves can come right after each other. One at a time: written together they
 *  would mix, and a mixed file means that every place somebody chose is gone. */
let turn: Promise<unknown> = Promise.resolve();
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const mine = turn.then(job);
  turn = mine.catch(() => undefined);
  return mine;
}

/** Reads the all-sections custom layout; missing/invalid file is treated as "no overrides". */
export async function readAllLayout(dataDir: string): Promise<AllLayout> {
  try {
    const raw = await inTurn(() => readFile(join(dataDir, 'all-layout.json'), 'utf8'));
    const layout = JSON.parse(raw) as { positions?: AllLayout['positions'] };
    return { positions: layout?.positions ?? {} };
  } catch {
    return { positions: {} };
  }
}

/** Writes the all-sections custom layout to the data dir (pretty-printed). */
export async function writeAllLayout(dataDir: string, layout: AllLayout): Promise<void> {
  const file = join(dataDir, 'all-layout.json');
  await inTurn(async () => {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, `${JSON.stringify(layout, null, 2)}\n`, 'utf8');
  });
}
