/**
 * EDITS — what a person does on the canvas, as changes to the flows themselves. The screen is drawn FROM the flows
 * (view.ts), never the other way round: so hidden cards, unknown fields and the order in the file can't get lost, and Undo
 * is simply the flows as they were.
 *
 * On the canvas a card is called "<section>::<card id>" in every view; in its file only "<card id>".
 */
import { LOOSE_SECTION } from '@cuespec/schema';
import type { Edge, Graph, GraphNode, Link, Manifest, ManifestSection } from '@cuespec/schema';
import type { Flows } from '../lib/flowsFile';
import type { Content, Doc } from './types';

export const joinId = (section: string, id: string) => `${section}::${id}`;
export const splitId = (shown: string): { section: string; id: string } => {
  const at = shown.indexOf('::');
  return { section: shown.slice(0, at), id: shown.slice(at + 2) };
};
export const sectionKey = (canvas: string | null, id: string) => `${canvas ?? ''}/${id}`;
const linkEnd = (shown: string) => shown.replace('::', '/');
export const shownEnd = (end: string) => end.replace('/', '::');

export const isNote = (n: GraphNode) => n.type === 'comment' || n.type === 'precondition';

let last = 0;
/** Unique also when several things are made in one moment. */
export function newId(prefix: string): string {
  last = Math.max(last + 1, Date.now());
  return `${prefix}-${last.toString(36)}`;
}

export function kebab(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const unique = (wanted: string, taken: (id: string) => boolean) => {
  const base = wanted || 'section';
  let id = base;
  for (let i = 2; taken(id); i += 1) id = `${base}-${i}`;
  return id;
};

function withGraph(c: Content, key: string, change: (g: Graph) => Graph): Content {
  const doc = c.docs[key];
  if (!doc) return c;
  const graph = change(doc.graph);
  return graph === doc.graph ? c : { ...c, docs: { ...c.docs, [key]: { ...doc, graph } } };
}

/** The section (a loose card's too) exists as a document, so that something can be put into it. */
function ensureSection(c: Content, canvas: string | null, id: string, title: string): Content {
  const key = sectionKey(canvas, id);
  if (c.docs[key]) return c;
  const entry: ManifestSection = { id, title, ...(canvas ? { canvas } : {}), graph: `${canvas ? `canvas/${canvas}/` : ''}sections/${id}/graph.json` };
  const doc: Doc = { canvas, id, graph: { id, title, version: 1, nodes: [], edges: [] }, saved: null, revision: null };
  return { ...c, manifest: { ...c.manifest, sections: [...c.manifest.sections, entry] }, docs: { ...c.docs, [key]: doc } };
}
const looseHome = (c: Content, canvas: string | null) => ensureSection(c, canvas, LOOSE_SECTION, 'Loose cards');

export function addCard(c: Content, canvas: string | null, section: string | null, node: GraphNode): Content {
  const home = section ?? LOOSE_SECTION;
  const ready = section ? c : looseHome(c, canvas);
  return withGraph(ready, sectionKey(canvas, home), (g) => ({ ...g, nodes: [...g.nodes, node] }));
}

export function updateCard(c: Content, canvas: string | null, shown: string, change: (n: GraphNode) => GraphNode): Content {
  const { section, id } = splitId(shown);
  return withGraph(c, sectionKey(canvas, section), (g) => ({ ...g, nodes: g.nodes.map((n) => (n.id === id ? change(n) : n)) }));
}

/** Delete cards with every line that touches them, and lines. Drawn-in lines (state hand-offs) are not there to delete. */
export function remove(c: Content, canvas: string | null, cards: string[], lines: string[]): Content {
  const gone = new Set(cards);
  let out = c;
  for (const section of new Set([...cards, ...lines.filter((l) => !l.startsWith('link::'))].map((x) => splitId(x).section)))
    out = withGraph(out, sectionKey(canvas, section), (g) => ({
      ...g,
      nodes: g.nodes.filter((n) => !gone.has(joinId(section, n.id))),
      edges: g.edges.filter((e) => !gone.has(joinId(section, e.source)) && !gone.has(joinId(section, e.target)) && !lines.includes(joinId(section, e.id))),
    }));
  const links = out.links.filter((l) => !sameCanvas(l, canvas) || !(gone.has(shownEnd(l.source)) || gone.has(shownEnd(l.target)) || lines.includes(`link::${l.id}`)));
  return links.length === out.links.length ? out : { ...out, links };
}

const sameCanvas = (l: Link, canvas: string | null) => (l.canvas ?? null) === canvas;

/** Draw a line. Inside one section it is a step of the flow; between sections it is only for reading the map. */
export function connect(c: Content, canvas: string | null, from: string, to: string): { content: Content; line: string | null } {
  const a = splitId(from);
  const b = splitId(to);
  if (from === to) return { content: c, line: null };
  if (a.section === b.section) {
    const key = sectionKey(canvas, a.section);
    if (c.docs[key]?.graph.edges.some((e) => e.source === a.id && e.target === b.id)) return { content: c, line: null };
    const edge: Edge = { id: newId('e'), source: a.id, target: b.id, kind: 'flow' };
    return { content: withGraph(c, key, (g) => ({ ...g, edges: [...g.edges, edge] })), line: joinId(a.section, edge.id) };
  }
  if (c.links.some((l) => sameCanvas(l, canvas) && l.source === linkEnd(from) && l.target === linkEnd(to))) return { content: c, line: null };
  const link: Link = { id: newId('l'), ...(canvas ? { canvas } : {}), source: linkEnd(from), target: linkEnd(to) };
  return { content: { ...c, links: [...c.links, link] }, line: `link::${link.id}` };
}

export function labelLine(c: Content, canvas: string | null, line: string, label: string): Content {
  const set = <T extends { label?: string }>(x: T): T => {
    const { label: _old, ...rest } = x;
    return (label ? { ...rest, label } : rest) as T;
  };
  if (line.startsWith('link::')) return { ...c, links: c.links.map((l) => (`link::${l.id}` === line ? set(l) : l)) };
  const { section, id } = splitId(line);
  return withGraph(c, sectionKey(canvas, section), (g) => ({ ...g, edges: g.edges.map((e) => (e.id === id ? set(e) : e)) }));
}

/**
 * Put a card into another section (null = into none) and group. Its lines go with it: inside the new section they are steps
 * again, across sections they become reading lines. Returns the card's new name on the canvas.
 */
export function moveCard(c: Content, canvas: string | null, shown: string, section: string | null, feature: string | undefined): { content: Content; shown: string } {
  const from = splitId(shown);
  const to = section ?? LOOSE_SECTION;
  const regroup = (n: GraphNode): GraphNode => {
    const { feature: _old, ...rest } = n;
    return (feature ? { ...rest, feature } : rest) as GraphNode;
  };
  if (to === from.section) return { content: updateCard(c, canvas, shown, regroup), shown };
  let out = section ? c : looseHome(c, canvas);
  const source = out.docs[sectionKey(canvas, from.section)]?.graph;
  const target = out.docs[sectionKey(canvas, to)]?.graph;
  const card = source?.nodes.find((n) => n.id === from.id);
  if (!source || !target || !card) return { content: c, shown };
  const id = unique(card.id, (x) => target.nodes.some((n) => n.id === x));
  const now = joinId(to, id);
  const lines = [
    ...source.edges.filter((e) => e.source === from.id || e.target === from.id).map((e) => ({ s: joinId(from.section, e.source), t: joinId(from.section, e.target), label: e.label })),
    ...out.links.filter((l) => sameCanvas(l, canvas) && (shownEnd(l.source) === shown || shownEnd(l.target) === shown)).map((l) => ({ s: shownEnd(l.source), t: shownEnd(l.target), label: l.label })),
  ];
  out = remove(out, canvas, [shown], []);
  out = addCard(out, canvas, section, regroup({ ...card, id }));
  for (const l of lines) {
    const drawn = connect(out, canvas, l.s === shown ? now : l.s, l.t === shown ? now : l.t);
    out = drawn.line && l.label ? labelLine(drawn.content, canvas, drawn.line, l.label) : drawn.content;
  }
  return { content: out, shown: now };
}

export function addSection(c: Content, canvas: string | null, title: string): { content: Content; id: string } {
  const id = unique(kebab(title), (x) => x === LOOSE_SECTION || c.manifest.sections.some((s) => s.id === x && (s.canvas ?? null) === canvas));
  return { content: ensureSection(c, canvas, id, title), id };
}

/**
 * Put uploaded flows beside what is there. Nothing that exists is touched: a section whose name is taken gets a number.
 * `places` are the places from the file, under the new names.
 */
export function addFlows(c: Content, active: string | null, file: Flows): { content: Content; places: Flows['places']; canvas: string | null; added: number } {
  const empty = c.manifest.sections.every((s) => s.id === LOOSE_SECTION);
  const mine = c.manifest.canvases ?? [];
  const theirs = file.manifest.canvases ?? [];
  // a project with several maps keeps them; one with a single map gets everything there, unless it is still empty
  const several = mine.length > 0 || (empty && theirs.length > 0);
  const mapOf = (canvas: string | undefined): string | null => (!several ? null : (canvas ?? active ?? mine[0]?.id ?? null));
  const canvases = several ? [...mine, ...theirs.filter((t) => !mine.some((m) => m.id === t.id))] : mine;
  let out: Content = { ...c, manifest: { ...c.manifest, ...(canvases.length ? { canvases } : {}) } };
  const names = new Map<string, { canvas: string | null; id: string }>();
  for (const s of file.manifest.sections) {
    const canvas = mapOf(s.canvas);
    const free = s.id === LOOSE_SECTION && !out.manifest.sections.some((x) => x.id === s.id && (x.canvas ?? null) === canvas);
    const id = free ? s.id : unique(s.id === LOOSE_SECTION ? 'uploaded-cards' : s.id, (x) => x === LOOSE_SECTION || out.manifest.sections.some((y) => y.id === x && (y.canvas ?? null) === canvas));
    const title = id === s.id ? s.title : `${s.title} (${/\d+$/.exec(id)?.[0] ?? 2})`;
    names.set(sectionKey(s.canvas ?? null, s.id), { canvas, id });
    out = ensureSection(out, canvas, id, title);
    const { graph: _path, canvas: _canvas, ...about } = s;
    out = { ...out, manifest: mapSection(out.manifest, canvas, id, (x) => ({ ...about, ...x })) };
    out = withGraph(out, sectionKey(canvas, id), () => ({ ...file.graphs[sectionKey(s.canvas ?? null, s.id)]!, id, title }));
  }
  const links = file.links.flatMap((l) => {
    const end = (e: string) => {
      const at = e.indexOf('/');
      const to = names.get(sectionKey(l.canvas ?? null, e.slice(0, at)));
      return to ? { canvas: to.canvas, end: `${to.id}/${e.slice(at + 1)}` } : null;
    };
    const [a, b] = [end(l.source), end(l.target)];
    if (!a || !b) return [];
    const { canvas: _old, ...rest } = l;
    return [{ ...rest, id: newId('l'), ...(a.canvas ? { canvas: a.canvas } : {}), source: a.end, target: b.end }];
  });
  out = { ...out, links: [...out.links, ...links] };
  // "web/checkout", "web/checkout::payment", "web/card:checkout::pay". Beside other sections, old places would be on top of them.
  const places = !empty ? {} : Object.fromEntries(
    Object.entries(file.places).flatMap(([key, place]) => {
      const found = /^((?:across:)?)(.*?)\/(card:)?(.*?)(::.*)?$/.exec(key);
      const to = found && names.get(sectionKey(found[2] || null, found[4]!));
      return found && to && to.id === found[4] ? [[`${found[1]}${to.canvas ?? ''}/${found[3] ?? ''}${to.id}${found[5] ?? ''}`, place]] : [];
    }),
  );
  return { content: out, places, canvas: names.values().next().value?.canvas ?? active, added: file.manifest.sections.length };
}

const mapSection = (m: Manifest, canvas: string | null, id: string, change: (s: ManifestSection) => ManifestSection | null): Manifest => ({
  ...m,
  sections: m.sections.flatMap((s) => (s.id === id && (s.canvas ?? null) === canvas ? (change(s) ?? []) : s)),
});

/** The title people read. The id stays, because tests, notes and other sections use it. */
export function renameSection(c: Content, canvas: string | null, id: string, title: string): Content {
  const named = withGraph(c, sectionKey(canvas, id), (g) => ({ ...g, title: title || id }));
  return { ...named, manifest: mapSection(c.manifest, canvas, id, (s) => ({ ...s, title: title || id })) };
}

export function deleteSection(c: Content, canvas: string | null, id: string): Content {
  const { [sectionKey(canvas, id)]: _gone, ...docs } = c.docs;
  const inside = (end: string) => end.startsWith(`${id}/`);
  return { manifest: mapSection(c.manifest, canvas, id, () => null), docs, links: c.links.filter((l) => !sameCanvas(l, canvas) || !(inside(l.source) || inside(l.target))) };
}

/** A group is the word its cards share, so renaming or dissolving it changes that word on each of them. */
export function renameGroup(c: Content, canvas: string | null, section: string, group: string, name: string | null): Content {
  return withGraph(c, sectionKey(canvas, section), (g) => ({
    ...g,
    nodes: g.nodes.map((n) => {
      if (n.feature !== group) return n;
      const { feature: _old, ...rest } = n;
      return (name ? { ...rest, feature: name } : rest) as GraphNode;
    }),
  }));
}
export const groupsOf = (g: Graph | undefined) => [...new Set((g?.nodes ?? []).map((n) => n.feature).filter((f): f is string => Boolean(f)))];

// ---- what is unsaved ----
const stored = (m: Manifest) => JSON.stringify({ ...m, sections: m.sections.map(({ nodeCount: _n, reviewCount: _r, problem: _p, ...s }) => s) });
export const sameList = (a: Manifest, b: Manifest) => a === b || stored(a) === stored(b);
export const sameLinks = (a: Link[], b: Link[]) => a === b || JSON.stringify(a) === JSON.stringify(b);
export const isDirty = (d: Doc) => d.graph !== d.saved;
