/**
 * OTHER VERSIONS of the flows: a branch, a commit, or the files as they are now. Read straight out of Git's own storage
 * (`git cat-file`), so nothing is checked out and nobody's branch or files change.
 */
import { execFile, spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join, posix, resolve, sep } from 'node:path';
import { describeProblems, graphSchema, linksSchema, manifestSchema, parseJsonFile } from '@cuespec/schema';
import type { Graph, Link } from '@cuespec/schema';
import { DataError } from './repository';

export interface VersionList {
  /** False = the flows are not in a Git repository; then only the files and unsaved edits can be compared. */
  git: boolean;
  /** The branch that is checked out, if any. */
  current: string | null;
  branches: string[];
  /** Newest first, only commits that touched the flows. */
  commits: { ref: string; subject: string; date: string }[];
}

export interface FlowVersion {
  sections: { canvas: string | null; id: string; title: string }[];
  /** By "<canvas>/<section>". */
  graphs: Record<string, Graph>;
  /** Data sheets (CSV text) by "<canvas>/<section>", then by the name the card uses. */
  sheets: Record<string, Record<string, string>>;
  links: Link[];
  /** Files that could not be read in this version, in plain words. */
  problems: string[];
}

const git = (dataDir: string, args: string[]): Promise<string | null> =>
  new Promise((done) => execFile('git', ['-C', dataDir, ...args], { maxBuffer: 256 << 20, windowsHide: true }, (error, out) => done(error ? null : out)));

export async function listVersions(dataDir: string): Promise<VersionList> {
  if ((await git(dataDir, ['rev-parse', '--git-dir'])) === null) return { git: false, current: null, branches: [], commits: [] };
  const [refs, current, log] = await Promise.all([
    git(dataDir, ['for-each-ref', '--sort=-committerdate', '--format=%(refname)', 'refs/heads', 'refs/remotes']),
    git(dataDir, ['branch', '--show-current']),
    git(dataDir, ['log', '-n', '25', '--format=%H%x09%cs%x09%s', '--', '.']),
  ]);
  const branches = (refs ?? '')
    .split('\n')
    .filter((r) => r && !r.endsWith('/HEAD'))
    .map((r) => r.replace(/^refs\/(heads|remotes)\//, ''));
  const commits = (log ?? '')
    .split('\n')
    .filter(Boolean)
    .map((l) => l.split('\t'))
    .map(([ref = '', date = '', ...subject]) => ({ ref, date, subject: subject.join(' ') }));
  return { git: true, current: current?.trim() || null, branches, commits };
}

/**
 * One `git cat-file --batch` for a whole reading: starting Git costs far more than the reading itself, above all on Windows.
 * Ask with `get`, as often as needed; an object Git doesn't have is null.
 */
function objectReader(dataDir: string): { get: (names: string[]) => Promise<(string | null)[]>; end: () => void } {
  const child = spawn('git', ['-C', dataDir, 'cat-file', '--batch'], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
  let buffer = Buffer.alloc(0);
  let parts: Buffer[] = [];
  let size = 0;
  let needed = 0; // don't look before this much has come in
  const waiting: ((text: string | null) => void)[] = [];
  const look = () => {
    if (size < needed) return;
    buffer = Buffer.concat([buffer, ...parts]);
    parts = [];
    while (waiting.length) {
      const end = buffer.indexOf(10);
      if (end < 0) break;
      const length = /^[0-9a-f]+ \w+ (\d+)$/.exec(buffer.subarray(0, end).toString('utf8'))?.[1];
      const total = length === undefined ? end + 1 : end + 1 + Number(length) + 1;
      if (buffer.length < total) {
        needed = total;
        size = buffer.length;
        return;
      }
      waiting.shift()!(length === undefined ? null : buffer.subarray(end + 1, total - 1).toString('utf8'));
      buffer = buffer.subarray(total);
    }
    size = buffer.length;
    needed = 0;
  };
  child.stdout.on('data', (d: Buffer) => {
    parts.push(d);
    size += d.length;
    look();
  });
  const over = () => waiting.splice(0).forEach((done) => done(null));
  child.once('error', over);
  child.once('close', over);
  child.stdin.on('error', over);
  return {
    get: (names) => {
      const answers = names.map((name) => (/[\r\n]/.test(name) ? Promise.resolve(null) : new Promise<string | null>((done) => waiting.push(done))));
      const asked = names.filter((name) => !/[\r\n]/.test(name));
      if (asked.length) child.stdin.write(asked.map((name) => `${name}\n`).join(''));
      return Promise.all(answers);
    },
    end: () => child.stdin.end(),
  };
}

/** The flow folder's path inside its repository ("e2e/data/"). It doesn't change while the canvas runs. */
const prefixes = new Map<string, Promise<string>>();
const prefixOf = (dataDir: string): Promise<string> => {
  const known = prefixes.get(dataDir) ?? git(dataDir, ['rev-parse', '--show-prefix']).then((p) => (p ?? '').trim());
  prefixes.set(dataDir, known);
  return known;
};

/** `ref` null = the files on disk. */
export async function readVersion(dataDir: string, ref: string | null): Promise<FlowVersion> {
  if (ref === null) {
    const root = resolve(dataDir) + sep;
    return flowsFrom((files) => Promise.all(files.map((f) => (resolve(dataDir, f).startsWith(root) ? readFile(join(dataDir, f), 'utf8').catch(() => null) : null))));
  }
  const [prefix, objects] = [await prefixOf(dataDir), objectReader(dataDir)];
  try {
    // names go in as text, never as arguments, so a "branch" called --something is only an unknown name
    if ((await objects.get([`${ref}^{commit}`]))[0] === null) throw new DataError(`Git doesn't know "${ref}"`, 404);
    return await flowsFrom((files) => objects.get(files.map((f) => `${ref}:${posix.normalize(prefix + f.replace(/\\/g, '/'))}`)));
  } finally {
    objects.end();
  }
}

async function flowsFrom(read: (files: string[]) => Promise<(string | null)[]>): Promise<FlowVersion> {
  const [manifestText = null, linksText = null] = await read(['manifest.json', 'links.json']);
  if (manifestText === null) throw new DataError('There are no flows in this version yet', 404);
  let manifestRaw: unknown;
  try {
    manifestRaw = parseJsonFile(manifestText, 'manifest.json');
  } catch (error: unknown) {
    throw new DataError((error as Error).message, 422);
  }
  const manifest = manifestSchema.safeParse(manifestRaw);
  if (!manifest.success) throw new DataError(`manifest.json: ${describeProblems(manifest.error, manifestRaw)}`, 422);

  const out: FlowVersion = { sections: [], graphs: {}, sheets: {}, links: [], problems: [] };
  const list = manifest.data.sections;
  const texts = await read(list.map((s) => s.graph));
  const wanted: { key: string; name: string; file: string }[] = [];
  list.forEach((s, i) => {
    const key = `${s.canvas ?? ''}/${s.id}`;
    out.sections.push({ canvas: s.canvas ?? null, id: s.id, title: s.title });
    const text = texts[i] ?? null;
    if (text === null) return void out.problems.push(`${s.title}: ${s.graph} doesn't exist in this version`);
    try {
      const raw = parseJsonFile(text, s.graph);
      const graph = graphSchema.safeParse(raw);
      if (!graph.success) throw new Error(`${s.graph}: ${describeProblems(graph.error, raw)}`);
      out.graphs[key] = graph.data as Graph;
      for (const n of graph.data.nodes) if (n.type === 'looper' && n.sheetRef) wanted.push({ key, name: n.sheetRef, file: posix.join(posix.dirname(s.graph.replace(/\\/g, '/')), n.sheetRef) });
    } catch (error: unknown) {
      out.problems.push(`${s.title}: ${(error as Error).message}`);
    }
  });
  const sheets = await read(wanted.map((w) => w.file));
  wanted.forEach((w, i) => {
    const text = sheets[i] ?? null;
    if (text !== null) (out.sheets[w.key] ??= {})[w.name] = text;
  });
  if (linksText !== null) {
    try {
      out.links = linksSchema.parse(parseJsonFile(linksText, 'links.json')).links as Link[];
    } catch {
      out.problems.push('links.json (lines between sections) could not be read');
    }
  }
  return out;
}
