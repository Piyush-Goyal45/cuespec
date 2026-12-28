import { create } from 'zustand';
import { HOSTED, fetchFlows, fetchVersions } from '../lib/api';
import type { VersionList } from '../lib/api';
import type { CanvasNode, PmEdge } from '../flow/types';
import { isPmNode } from '../flow/types';
import { DIFF_MARK } from '../flow/FlowNode';
import { compare, isDifferent } from './compare';
import type { Comparison, FlowVersion } from './compare';
import { sectionKey, splitId } from './edits';
import { useGraphStore } from './graphStore';
import { buildView } from './view';
import type { Content } from './types';

/** A version by name: 'now' (with unsaved edits), 'saved' (the files), 'git:<branch or commit>'; on the website: 'kept:<id>'. */
export type VersionId = string;

export type Shown = string[] | 'map';

export interface CompareStore {
  open: boolean;
  versions: VersionList | null;
  from: VersionId;
  to: VersionId;
  canvas: string | null;
  /** Changes per canvas, for the tabs. */
  results: Record<string, Comparison>;
  /** The sections on the map. 'map' = all of them, with what is the same dimmed. */
  shown: Shown;
  /** The section whose changes are open in the list while the whole map is shown. */
  opened: string | null;
  /** Sections on the map whose list of changes the person closed. */
  folded: string[];
  nodes: CanvasNode[];
  edges: PmEdge[];
  selectedId: string | null;
  focusId: string | null;
  loading: boolean;
  error: string | null;
  problems: string[];

  start: () => Promise<void>;
  close: () => void;
  choose: (side: 'from' | 'to', version: VersionId) => Promise<void>;
  chooseBoth: (from: VersionId, to: VersionId) => Promise<void>;
  swap: () => Promise<void>;
  setCanvas: (id: string | null) => Promise<void>;
  /** Look at one section (or, with `also`, at one more next to what is there; again = without it). */
  show: (section: string, also?: boolean) => Promise<void>;
  /** Close the list of a section that is on the map, or open it again. The map stays as it is. */
  fold: (section: string) => void;
  /** The whole map, or back to one section. */
  showAll: (on: boolean) => Promise<void>;
  /** `go`: also open its section and bring it into view. */
  select: (id: string | null, go?: boolean) => Promise<void>;
  /** The cards were measured by the browser; remembered, so that a section is complete at once the next time. */
  measured: (sizes: Map<string, { width: number; height: number }>) => void;
}

/** What is on the canvas right now. Canvases that were not opened yet are as in the files. */
export async function rightNow(): Promise<FlowVersion> {
  const { content } = useGraphStore.getState();
  const files = await fetchFlows(null);
  if (!content) return files;
  const sections = content.manifest.sections.map((s) => ({ canvas: s.canvas ?? null, id: s.id, title: s.title }));
  const graphs = Object.fromEntries(
    sections.flatMap((s) => {
      const key = sectionKey(s.canvas, s.id);
      const graph = content.docs[key]?.graph ?? files.graphs[key];
      return graph ? [[key, graph]] : [];
    }),
  );
  return { ...files, sections, graphs, links: content.links };
}

/** Versions from Git, and versions kept by name, as long as Compare is open: they are read once. Files and edits can change, so those are read again. */
const read = new Map<VersionId, Promise<FlowVersion>>();
function load(v: VersionId): Promise<FlowVersion> {
  if (v === 'now') return rightNow();
  if (v === 'saved') return fetchFlows(null);
  const known = read.get(v) ?? fetchFlows(v.slice(v.indexOf(':') + 1));
  read.set(v, known);
  known.catch(() => read.delete(v));
  return known;
}

interface Drawing {
  nodes: CanvasNode[];
  edges: PmEdge[];
}
/** Sections that were drawn already, by canvas and section ids. */
let drawings = new Map<string, Drawing>();
export const canvasKey = (c: string | null) => c ?? '';

/** The newest comparison and the newest drawing. Two counters: drawing the map again must not stop a comparison that is still running. */
let comparison = 0;
let turn = 0;

export const useCompareStore = create<CompareStore>((set, get) => {
  const idsOf = (result: Comparison, shown: Shown) => result.sections.filter((s) => shown === 'map' || shown.includes(s.id)).map((s) => s.id);
  const nameOf = (canvas: string | null, ids: string[]) => `${canvasKey(canvas)}|${ids.join()}`;

  async function drawing(canvas: string | null, result: Comparison, ids: string[]): Promise<Drawing> {
    const name = nameOf(canvas, ids);
    const known = drawings.get(name);
    if (known) return known;
    const mine = drawings;
    const list = result.sections.filter((s) => ids.includes(s.id));
    const content: Content = {
      manifest: { project: '', version: 1, sections: list.map((s) => ({ id: s.id, title: s.title, ...(canvas === null ? {} : { canvas }), graph: '' })) },
      docs: Object.fromEntries(list.map((s) => [sectionKey(canvas, s.id), { canvas, id: s.id, graph: result.union.graphs[sectionKey(canvas, s.id)]!, saved: null, revision: null }])),
      links: result.union.links,
    };
    // Arranged fresh, not by hand: cards that are gone need a place too, and nothing may cover anything.
    const view = await buildView({ content, canvas, section: null, showDetail: true, saved: {} });
    const done: Drawing = {
      nodes: view.nodes.map((n) => (isPmNode(n) ? { ...n, draggable: false, data: { ...n.data, diff: result.cards[n.id] ?? 'same' } } : { ...n, draggable: false, selectable: false })),
      edges: view.edges
        .filter((e) => e.data?.dependency !== 'alt')
        .map((e) => {
          const status = result.lines[e.id] ?? 'same';
          if (status === 'same') return { ...e, selectable: false, style: { ...e.style, opacity: 0.2 }, markerEnd: undefined };
          const colour = DIFF_MARK[status].colour;
          return { ...e, selectable: false, style: { stroke: colour, strokeWidth: 2.5 }, ...(typeof e.markerEnd === 'object' ? { markerEnd: { ...e.markerEnd, color: colour } } : {}) };
        }),
    };
    mine.set(name, done);
    return done;
  }

  async function draw(): Promise<void> {
    const { results, canvas, shown } = get();
    const result = results[canvasKey(canvas)];
    if (!result) return set({ nodes: [], edges: [] });
    const ticket = (turn += 1);
    const { nodes, edges } = await drawing(canvas, result, idsOf(result, shown));
    if (ticket !== turn) return;
    const selected = get().selectedId;
    set({ nodes: nodes.map((n) => (n.id === selected ? { ...n, selected: true } : n)), edges });
  }

  /** While the person looks at one section, get the others ready, one by one, so that a click shows them at once. */
  async function prepare(): Promise<void> {
    const { results } = get();
    const mine = drawings;
    for (const [key, result] of Object.entries(results))
      for (const s of result.sections.filter((x) => x.status !== 'same')) {
        await new Promise((go) => setTimeout(go, 15)); // the screen comes first
        if (mine !== drawings || !get().open) return;
        await drawing(key === '' ? null : key, result, [s.id]);
      }
    for (const [key, result] of Object.entries(results)) {
      await new Promise((go) => setTimeout(go, 15));
      if (mine !== drawings || !get().open) return;
      await drawing(key === '' ? null : key, result, idsOf(result, 'map'));
    }
  }

  /** Where to start: the first section with a change. The whole map stays the whole map. */
  const startAt = (result: Comparison | undefined): Pick<CompareStore, 'shown' | 'opened' | 'folded'> => {
    const first = result?.sections.find((s) => s.status !== 'same')?.id ?? null;
    return { opened: first, folded: [], shown: get().shown === 'map' ? 'map' : first ? [first] : [] };
  };

  async function run(): Promise<void> {
    const ticket = (comparison += 1);
    set({ loading: true, error: null, problems: [], selectedId: null });
    try {
      const { from, to } = get();
      const [a, b] = await Promise.all([load(from), load(to)]);
      if (ticket !== comparison) return;
      const canvases = new Set([...a.sections, ...b.sections].map((s) => s.canvas));
      const results = Object.fromEntries([...canvases].map((c) => [canvasKey(c), compare(a, b, c)]));
      // start where there is something to see
      const now = get().canvas;
      const here = results[canvasKey(now)];
      const other = [...canvases].find((c) => isDifferent(results[canvasKey(c)]!));
      const canvas = here && (isDifferent(here) || other === undefined) ? now : (other ?? now);
      drawings = new Map();
      set({ results, canvas, ...startAt(results[canvasKey(canvas)]), problems: [...new Set([...a.problems, ...b.problems])] });
      await draw();
      if (ticket !== comparison) return;
      set({ loading: false });
      void prepare();
    } catch (error: unknown) {
      if (ticket === comparison) set({ loading: false, results: {}, nodes: [], edges: [], error: error instanceof Error ? error.message : String(error) });
    }
  }

  return {
    open: false,
    versions: null,
    from: 'saved',
    to: 'now',
    canvas: null,
    results: {},
    shown: [],
    opened: null,
    nodes: [],
    edges: [],
    folded: [],
    selectedId: null,
    focusId: null,
    loading: false,
    error: null,
    problems: [],

    start: async () => {
      read.clear();
      // The usual question first. The list of branches comes in beside it; in a big repository it takes a moment.
      set({ open: true, loading: true, canvas: useGraphStore.getState().activeCanvas, results: {}, nodes: [], edges: [], error: null, versions: null, from: HOSTED ? 'now' : 'git:HEAD', to: 'now' });
      const list: Promise<VersionList> = fetchVersions().catch(() => ({ git: false, current: null, branches: [], commits: [] }));
      void list.then((versions) => set({ versions }));
      if (HOSTED) {
        // always something to look at: the example has a second version, an upload can be compared with one's own changes
        const other = (await list).kept?.find((v) => v.id !== 'original');
        set({ from: 'kept:original', to: other ? `kept:${other.id}` : 'now' });
        return run();
      }
      const first = run();
      const versions = await list;
      if (!(versions.git && versions.commits.length) && get().from === 'git:HEAD') {
        set({ from: 'saved' });
        return run();
      }
      return first;
    },
    close: () => {
      comparison += 1;
      turn += 1;
      set({ open: false, results: {}, nodes: [], edges: [], selectedId: null });
    },
    choose: async (side, version) => {
      set(side === 'from' ? { from: version } : { to: version });
      await run();
    },
    chooseBoth: async (from, to) => {
      set({ from, to });
      await run();
    },
    swap: async () => {
      set((s) => ({ from: s.to, to: s.from }));
      await run();
    },
    setCanvas: async (canvas) => {
      set((s) => ({ canvas, selectedId: null, ...startAt(s.results[canvasKey(canvas)]) }));
      await draw();
    },
    show: async (section, also = false) => {
      const { shown, opened, folded, results, canvas } = get();
      if (shown === 'map') {
        // the map stays; its list opens and the view glides to it
        set({ opened: opened === section ? null : section, selectedId: null, ...(opened === section ? {} : { focusId: `group__${section}` }) });
        return;
      }
      const now = idsOf(results[canvasKey(canvas)]!, shown);
      const next = !also ? [section] : now.includes(section) ? now.filter((x) => x !== section) : [...now, section];
      set({ shown: next.length ? next : [section], folded: folded.filter((x) => x !== section && next.includes(x)), selectedId: null });
      await draw();
    },
    fold: (section) => set(({ folded }) => ({ folded: folded.includes(section) ? folded.filter((x) => x !== section) : [...folded, section] })),
    showAll: async (on) => {
      const { shown, opened, results, canvas } = get();
      if (on) set({ shown: 'map', opened: (Array.isArray(shown) && shown[0]) || opened, selectedId: null });
      else {
        const one = opened ?? results[canvasKey(canvas)]?.sections.find((s) => s.status !== 'same')?.id;
        set({ shown: one ? [one] : [], folded: [], selectedId: null });
      }
      await draw();
    },
    select: async (id, go = false) => {
      const { shown, results, canvas } = get();
      const section = id ? splitId(id).section : null;
      const elsewhere = go && section && !idsOf(results[canvasKey(canvas)]!, shown).includes(section);
      set((s) => ({ selectedId: id, ...(elsewhere ? { shown: [section] } : {}), ...(section ? { opened: section, folded: s.folded.filter((x) => x !== section) } : {}), nodes: s.nodes.map((n) => (isPmNode(n) && Boolean(n.selected) !== (n.id === id) ? { ...n, selected: n.id === id } : n)) }));
      if (elsewhere) await draw();
      if (go && id && get().nodes.some((n) => n.id === id)) set({ focusId: id });
    },
    measured: (sizes) => {
      const put = (n: CanvasNode): CanvasNode => (sizes.has(n.id) ? ({ ...n, measured: sizes.get(n.id)! } as CanvasNode) : n);
      const { results, canvas, shown } = get();
      const result = results[canvasKey(canvas)];
      const known = result && drawings.get(nameOf(canvas, idsOf(result, shown)));
      if (known) known.nodes = known.nodes.map(put);
      set((s) => ({ nodes: s.nodes.map(put) }));
    },
  };
});

/** The changes of a card, by its name on the canvas. */
export function changeOf(result: Comparison | undefined, id: string | null) {
  if (!result || !id) return undefined;
  return result.sections.find((s) => s.id === splitId(id).section)?.cards.find((c) => c.id === id);
}

/** How a version is called on the screen. */
export function versionName(v: VersionId, versions: VersionList | null): string {
  if (v === 'now') return HOSTED ? 'With my changes' : 'Now, with my unsaved changes';
  if (v === 'saved') return 'Saved files';
  const ref = v.slice(v.indexOf(':') + 1);
  if (v.startsWith('kept:')) return versions?.kept?.find((k) => k.id === ref)?.name ?? '…';
  if (ref === 'HEAD') return `Last commit${versions?.current ? ` on ${versions.current}` : ''}`;
  const commit = versions?.commits.find((c) => c.ref === ref);
  return commit ? `${commit.date} ${commit.subject}` : ref;
}
