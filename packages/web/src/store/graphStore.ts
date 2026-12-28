import { create } from 'zustand';
import { applyNodeChanges, applyEdgeChanges } from '@xyflow/react';
import { LOOSE_SECTION } from '@cuespec/schema';
import type { GraphNode, NodeType } from '@cuespec/schema';
import { ConflictError, HOSTED, fetchAllLayout, fetchGraph, fetchLinks, fetchManifest, saveAllLayout, saveGraph, saveLinks, saveManifest } from '../lib/api';
import { applyLanes, asShown, orientConnection } from '../flow/graphMap';
import { across, placesPrefix, setDirection } from '../flow/direction';
import type { Direction } from '../flow/direction';
import { setBlockLayoutSections } from '../flow/layout';
import { computeNodeColors } from '../flow/workflowColors';
import { isPmNode } from '../flow/types';
import type { CanvasNode, XY } from '../flow/types';
import * as edits from './edits';
import { groupsOf, isDirty, isNote, joinId, kebab, newId, sameLinks, sameList, sectionKey, splitId } from './edits';
import { absolute, boxName, buildView, fitBoxes, isBox, placeKey, placesOf, sectionsOn, sizeOf } from './view';
import type { Content, Doc, GraphStore, Places, Step } from './types';

function makeDefaultNode(type: NodeType, id: string): GraphNode {
  switch (type) {
    case 'workflow-start':
      return { id, type, workflowTitle: 'NEW FLOW', version: '1' };
    case 'workflow-end':
      return { id, type, workflowTitle: 'NEW FLOW', version: '1' };
    case 'action':
      return { id, type, action: '', expectedByRole: {}, status: 'draft' };
    case 'looper':
      return { id, type, action: '', expectedByRole: {}, status: 'draft', sheetRef: '' };
    case 'reference':
      return { id, type, target: { section: '', nodeId: '' } };
    case 'comment':
      return { id, type, text: '', flavor: 'feature' };
    case 'precondition':
      return { id, type, describes: '' };
    case 'credential':
      return { id, type, key: '', produces: [], describes: '' };
  }
}

const HISTORY = 200;
/** Typing in one field is one step of Undo, as long as the person keeps typing. */
const TYPING_MS = 1500;
let typing: { id: string; at: number } | null = null;
/** Node a connection drag started on, so the arrow points at the card it is dropped on. */
let connectStartNode: string | null = null;
let dragFrom: Step | null = null;
/** Only the newest drawing of the screen counts. */
let drawing = 0;

/** On the website a visitor chooses which way the map runs; it is remembered. The tutorials choose for themselves (`led`). */
const CHOSEN = 'cuespec.direction';
let led: Direction | null = null;
function chosen(): Direction | null {
  if (!HOSTED) return null; // there the project has chosen: manifest.json
  try {
    const d = localStorage.getItem(CHOSEN);
    return led ?? (d === 'vertical' || d === 'horizontal' ? d : null);
  } catch {
    return led;
  }
}

const lookOf = ({ viewMode, activeId, activeCanvas }: GraphStore): Step['look'] => ({ viewMode, activeId, activeCanvas });
const stepOf = (s: GraphStore): Step => ({ content: s.content!, places: placesOf(s.nodes), look: lookOf(s) });
const noPlaces = (step: Step): Step => ({ ...step, places: {} });
const sectionShown = (s: GraphStore) => (s.viewMode === 'single' ? s.activeId : null);

export const useGraphStore = create<GraphStore>((set, get) => {
  /** Draw the screen from the flows. `stay`: everything keeps the place it has now, except what `stay` says. */
  async function draw(stay?: Places): Promise<void> {
    const s = get();
    if (!s.content) return;
    const ticket = (drawing += 1);
    set({ loading: true });
    try {
      const view = await buildView({
        content: s.content,
        canvas: s.activeCanvas,
        section: sectionShown(s),
        showDetail: s.showDetail,
        saved: s.places,
        ...(stay ? { stay, lines: s.edges } : {}),
      });
      if (ticket !== drawing) return;
      const selected = get().selectedId;
      const there = selected !== null && (view.nodes.some((n) => n.id === selected) || view.notes.some((n) => n.id === selected));
      set({ ...view, nodes: view.nodes.map((n) => (n.id === selected ? { ...n, selected: true } : n)), selectedId: there ? selected : null, loading: false });
    } catch (error: unknown) {
      if (ticket === drawing) set({ error: String(error), loading: false });
    }
  }

  /** Read what is on disk again, except where there are unsaved edits. Something new on disk ends the Undo history. */
  async function refresh(): Promise<void> {
    const s = get();
    const loaded = await fetchManifest();
    const mine = s.content && s.savedManifest && !sameList(s.content.manifest, s.savedManifest) ? s.content.manifest : null;
    const manifest = mine ?? loaded.manifest;
    const linksNow = s.content && !sameLinks(s.content.links, s.savedLinks) ? null : await fetchLinks();
    const docs: Record<string, Doc> = { ...(s.content?.docs ?? {}) };
    let news = false;
    await Promise.all(
      sectionsOn(manifest, s.activeCanvas)
        .filter((x) => !x.problem)
        .map(async (x) => {
          const key = sectionKey(s.activeCanvas, x.id);
          const old = docs[key];
          if (old && isDirty(old)) return;
          const now = await fetchGraph(s.activeCanvas, x.id).catch(() => null);
          if (!now || (old && (now.revision === null || now.revision === old.revision))) return;
          if (old) news = true;
          docs[key] = { canvas: s.activeCanvas, id: x.id, graph: now.graph, saved: now.graph, revision: now.revision };
        }),
    );
    setBlockLayoutSections(manifest.sections.filter((x) => x.layout === 'blocks').map((x) => x.id));
    const direction = chosen() ?? manifest.direction ?? 'vertical';
    setDirection(direction);
    const links = linksNow?.links ?? s.content?.links ?? [];
    set({
      content: { manifest, docs, links },
      ...(mine ? {} : { savedManifest: manifest, manifestRevision: loaded.revision }),
      ...(linksNow ? { savedLinks: links, linksRevision: linksNow.revision } : {}),
      ...(news ? { past: [], future: [] } : {}),
      // steps of Undo remember places; those of the other direction would make a mess here
      ...(direction === s.direction ? {} : { direction, past: s.past.map(noPlaces), future: s.future.map(noPlaces) }),
    });
  }

  async function go(where: Partial<Pick<GraphStore, 'activeCanvas' | 'activeId' | 'viewMode' | 'showDetail'>>): Promise<void> {
    typing = null;
    set({ ...where, selectedId: null, selectedLine: null, error: null, notice: null, loading: true });
    try {
      await refresh();
      await draw();
    } catch (error: unknown) {
      set({ error: error instanceof Error ? error.message : String(error), loading: false });
    }
  }

  /** Remember how it was, then take over the new flows. Returns false when nothing changed. */
  function change(content: Content, from: Step = stepOf(get())): boolean {
    if (content === from.content) return false;
    typing = null;
    set((s) => ({ content, past: [...s.past, from].slice(-HISTORY), future: [], notice: null }));
    return true;
  }

  const persist = (places: Places) => {
    if (JSON.stringify(places) === JSON.stringify(get().places)) return;
    set({ places });
    void saveAllLayout({ positions: places });
  };

  /** Keep where these things are now (and every box, because a box may have grown). */
  function keepPlaces(ids: string[]): void {
    const s = get();
    const now = placesOf(s.nodes);
    const alone = s.viewMode === 'single' ? `group__${s.activeId}` : null; // its place on the map isn't where it is drawn alone
    const mine = Object.entries(now).filter(([id]) => (isBox(id) || ids.includes(id)) && id !== alone);
    persist({ ...s.places, ...Object.fromEntries(mine.map(([id, p]) => [placeKey(s.activeCanvas, id), isBox(id) ? { x: p.x, y: p.y, width: p.width, height: p.height } : p])) });
  }

  async function travel(from: 'past' | 'future'): Promise<void> {
    const s = get();
    const step = s[from].at(-1);
    if (!step || !s.content) return;
    typing = null;
    const here = stepOf(s);
    // Take over the flows of that moment, but what the files hold is a fact of now.
    const docs = Object.fromEntries(
      Object.entries(step.content.docs).map(([key, d]) => {
        const now = s.content!.docs[key];
        return [key, now ? { ...now, graph: d.graph } : d];
      }),
    );
    const back = from === 'past' ? { past: s.past.slice(0, -1), future: [...s.future, here] } : { future: s.future.slice(0, -1), past: [...s.past, here] };
    const sameLook = JSON.stringify(step.look) === JSON.stringify(here.look);
    set({ ...back, ...step.look, content: { ...step.content, docs }, notice: null, selectedLine: null, ...(sameLook ? {} : { nodes: [], edges: [], selectedId: null }) });
    await draw(step.places);
    // only when something had moved: taking back a word must not touch the file with the places
    if (!sameLook || JSON.stringify(step.places) !== JSON.stringify(here.places)) keepPlaces(get().nodes.filter((n) => placeKey(get().activeCanvas, n.id) in get().places).map((n) => n.id));
  }

  /** Where a new card goes: next to the selected card, into the selected box, or into the open section. */
  function home(): { section: string | null; group: string | undefined; box: string | null } {
    const s = get();
    const id = s.selectedId;
    const open = sectionShown(s);
    if (id && isBox(id)) {
      const name = boxName(id);
      return name.includes('::') ? { section: splitId(name).section, group: splitId(name).id, box: id } : { section: name, group: undefined, box: id };
    }
    if (id) {
      const { section, id: card } = splitId(id);
      const node = s.content?.docs[sectionKey(s.activeCanvas, section)]?.graph.nodes.find((n) => n.id === card);
      if (section !== LOOSE_SECTION) return { section, group: node?.feature, box: s.nodes.find((n) => n.id === id)?.parentId ?? `group__${section}` };
    }
    return open ? { section: open, group: undefined, box: `group__${open}` } : { section: null, group: undefined, box: null };
  }

  /** A free spot in a box: after the card that is selected, else under everything. */
  function spotIn(box: string, size: { width: number; height: number }): XY {
    const { nodes, selectedId } = get();
    const kids = nodes.filter((n) => n.parentId === box);
    const at = absolute(nodes, box);
    const near = kids.find((k) => k.id === selectedId);
    if (near) {
      const spot = across() ? { x: near.position.x + sizeOf(near).width + 60, y: near.position.y } : { x: near.position.x, y: near.position.y + sizeOf(near).height + 50 };
      const free = !kids.some((k) => spot.x < k.position.x + sizeOf(k).width && spot.x + size.width > k.position.x && spot.y < k.position.y + sizeOf(k).height && spot.y + size.height > k.position.y);
      if (free) return { x: at.x + spot.x, y: at.y + spot.y };
    }
    const left = kids.length ? Math.min(...kids.map((k) => k.position.x)) : 30;
    return { x: at.x + left, y: at.y + (kids.length ? Math.max(...kids.map((k) => k.position.y + sizeOf(k).height)) + 50 : 50) };
  }

  /** The nearest place to the right of `at` where a card of no section covers nothing. */
  function spotOnMap(at: XY): XY {
    const { nodes } = get();
    const size = { width: 260, height: 104 };
    const roots = nodes.filter((n) => !n.parentId).map((n) => ({ ...n.position, ...sizeOf(n) }));
    let spot = at;
    for (let hit; (hit = roots.find((r) => spot.x < r.x + r.width && spot.x + size.width > r.x && spot.y < r.y + r.height && spot.y + size.height > r.y)); ) spot = { x: hit.x + hit.width + 60, y: spot.y };
    return spot;
  }

  return {
    content: null,
    savedManifest: null,
    manifestRevision: null,
    savedLinks: [],
    linksRevision: null,
    places: {},
    activeId: null,
    activeCanvas: null,
    viewMode: 'single',
    showDetail: false,
    direction: 'vertical',
    nodes: [],
    edges: [],
    notes: [],
    centerX: {},
    hiddenCount: 0,
    versionErrors: [],
    selectedId: null,
    selectedLine: null,
    focusId: null,
    past: [],
    future: [],
    loading: false,
    saving: false,
    error: null,
    notice: null,
    conflict: null,

    reset: () => {
      drawing += 1; // whatever is still being drawn is of the old flows
      typing = null;
      dragFrom = null;
      set(useGraphStore.getInitialState(), true);
    },
    init: async () => {
      try {
        const [{ manifest }, { positions }] = await Promise.all([fetchManifest(), fetchAllLayout()]);
        const activeCanvas = manifest.canvases?.[0]?.id ?? null;
        set({ places: positions, activeCanvas });
        const list = sectionsOn(manifest, activeCanvas).filter((s) => s.id !== LOOSE_SECTION);
        const first = list.find((s) => !s.problem) ?? list[0];
        await go(first ? { activeId: first.id, viewMode: 'single' } : { activeId: null, viewMode: 'all' });
      } catch (error: unknown) {
        set({ error: error instanceof Error ? error.message : String(error), loading: false });
      }
    },

    selectCanvas: async (id) => {
      const list = get().content ? sectionsOn(get().content!.manifest, id).filter((s) => s.id !== LOOSE_SECTION) : [];
      const first = list.find((s) => !s.problem) ?? list[0];
      const all = get().viewMode === 'all' || !first;
      await go({ activeCanvas: id, activeId: first?.id ?? null, viewMode: all ? 'all' : 'single' });
    },
    selectSection: (id) => go({ activeId: id, viewMode: 'single' }),
    setViewMode: async (mode) => {
      const s = get();
      if (mode === s.viewMode) return;
      const first = s.activeId ?? (s.content ? sectionsOn(s.content.manifest, s.activeCanvas).find((x) => x.id !== LOOSE_SECTION)?.id : undefined);
      if (mode === 'single' && !first) return;
      await go({ viewMode: mode, activeId: first ?? null });
    },
    setShowDetail: (v) => go({ showDetail: v }),
    setDirection: async (d, byTutorial = false) => {
      led = byTutorial ? d : null;
      if (d === null) return; // counts from the next flows that open
      if (!byTutorial)
        try {
          localStorage.setItem(CHOSEN, d);
        } catch {
          led = d; // not remembered, but it holds as long as the page is open
        }
      if ((chosen() ?? get().content?.manifest.direction ?? 'vertical') !== get().direction) await go({});
    },

    onNodesChange: (changes) => {
      const nodes = applyNodeChanges<CanvasNode>(changes, get().nodes);
      // When a card is dragged, drop the computed bends of the lines that touch it, so they follow it live.
      const moving = new Set(changes.flatMap((c) => (c.type === 'position' && c.position ? [c.id] : [])));
      const edges = moving.size === 0 ? get().edges : get().edges.map((e) => ((moving.has(e.source) || moving.has(e.target)) && e.data?.bends?.length ? { ...e, data: { ...e.data, bends: undefined } } : e));
      const clicked = changes.some((c) => c.type === 'select');
      const selected = nodes.find((n) => n.selected);
      set((s) => ({ nodes, edges, ...(clicked ? { selectedId: selected?.id ?? null, ...(selected ? { selectedLine: null } : {}) } : { selectedId: s.selectedId }) }));
      if (changes.some((c) => c.type === 'dimensions' && c.resizing === false)) keepPlaces([]);
    },

    onEdgesChange: (changes) => {
      const edges = applyEdgeChanges(changes, get().edges);
      const clicked = changes.some((c) => c.type === 'select');
      const line = edges.find((e) => e.selected);
      set({ edges, ...(clicked ? { selectedLine: line?.id ?? null } : {}) });
    },

    onConnectStart: (_event, params) => {
      connectStartNode = params.nodeId;
    },
    onConnect: (connection) => {
      const s = get();
      if (!connection.source || !connection.target || !s.content || isBox(connection.source) || isBox(connection.target)) return;
      const { source, target, sourceHandle, targetHandle } = orientConnection(connectStartNode, connection);
      connectStartNode = null;
      const { content, line } = edits.connect(s.content, s.activeCanvas, source, target);
      if (!line || !change(content)) return;
      const across = line.startsWith('link::');
      if (across) set({ notice: 'This line joins two sections. It is only for reading the map: tests are not affected.' });
      void draw(placesOf(s.nodes)).then(() =>
        // leave from the sides the person drew it from
        set((now) => ({ edges: applyLanes(now.edges.map((e) => (e.id === line ? { ...e, sourceHandle: sourceHandle ?? 'bottom', targetHandle: targetHandle ?? 'top' } : e)), now.centerX) })),
      );
    },

    dragStarted: () => {
      if (get().content) dragFrom = stepOf(get());
    },
    dropped: async (ids) => {
      const s = get();
      const from = dragFrom;
      dragFrom = null;
      if (!s.content || !from) return;
      const nodes = fitBoxes(s.nodes);
      // One card, on the whole map: it belongs to the box it was dropped on. In an open section only its groups count.
      const card = ids.length === 1 ? nodes.find((n) => n.id === ids[0] && isPmNode(n)) : undefined;
      if (card) {
        const at = absolute(s.nodes, card.id);
        const size = sizeOf(card);
        const mid = { x: at.x + size.width / 2, y: at.y + size.height / 2 };
        const over = s.nodes
          .filter((n) => !isPmNode(n) && n.id !== card.id)
          .filter((n) => ((a) => mid.x > a.x && mid.x < a.x + sizeOf(n).width && mid.y > a.y && mid.y < a.y + sizeOf(n).height)(absolute(s.nodes, n.id)))
          .map((n) => boxName(n.id));
        const group = over.find((b) => b.includes('::'));
        const section = group ? splitId(group).section : over.find((b) => !b.includes('::')) ?? null;
        const now = splitId(card.id).section === LOOSE_SECTION ? null : splitId(card.id).section;
        const raw = s.content.docs[sectionKey(s.activeCanvas, splitId(card.id).section)]?.graph.nodes.find((n) => n.id === splitId(card.id).id);
        const left = section !== now && (s.viewMode === 'all' || section !== null);
        // dropped on another group of its section, or beside the box of its own group
        const inGroup = card.parentId?.includes('::') ?? false;
        const regrouped = section !== null && section === now && raw?.type !== 'reference' && (group ? splitId(group).id !== raw?.feature : inGroup);
        if (left || regrouped) {
          const to = left ? section : now;
          const moved = edits.moveCard(s.content, s.activeCanvas, card.id, to, group ? splitId(group).id : undefined);
          if (change(moved.content, from)) {
            const title = to ? s.content.manifest.sections.find((x) => x.id === to)?.title : null;
            const { [card.id]: _old, ...others } = placesOf(s.nodes);
            set({ selectedId: moved.shown, notice: to ? `Moved to ${title ?? to}${group ? `, group ${splitId(group).id}` : ''}. Undo brings it back.` : 'Taken out of its section: it now belongs to none. Undo brings it back.' });
            await draw({ ...others, [moved.shown]: { ...at, absolute: true } });
            keepPlaces([moved.shown]);
            return;
          }
        }
      }
      typing = null;
      set({ nodes, past: [...s.past, from].slice(-HISTORY), future: [] });
      keepPlaces(ids);
    },

    select: (id) => {
      set((s) => ({ selectedId: id, selectedLine: null, nodes: s.nodes.map((n) => (n.selected === (n.id === id) ? n : { ...n, selected: n.id === id })), edges: s.edges.map((e) => (e.selected ? { ...e, selected: false } : e)) }));
    },

    updateNode: (id, updater) => {
      const s = get();
      if (!s.content) return;
      const { section, id: card } = splitId(id);
      const key = sectionKey(s.activeCanvas, section);
      const before = s.content.docs[key]?.graph.nodes.find((n) => n.id === card);
      const content = edits.updateCard(s.content, s.activeCanvas, id, updater);
      const after = content.docs[key]?.graph.nodes.find((n) => n.id === card);
      if (!before || !after) return;
      const sameField = typing?.id === id && Date.now() - typing.at < TYPING_MS;
      if (sameField) set({ content, future: [] });
      else change(content);
      typing = { id, at: Date.now() };
      if (before.feature !== after.feature || before.hidden !== after.hidden || JSON.stringify([(before as { requires?: string[] }).requires, (before as { produces?: string[] }).produces]) !== JSON.stringify([(after as { requires?: string[] }).requires, (after as { produces?: string[] }).produces])) {
        void draw(placesOf(s.nodes));
        return;
      }
      // only words changed: no need to draw everything again
      const shown = asShown(section, after);
      const retitled = 'workflowTitle' in before && 'workflowTitle' in after && before.workflowTitle !== after.workflowTitle;
      set((now) => {
        const nodes = now.nodes.map((n) => (n.id === id && isPmNode(n) ? { ...n, data: { ...n.data, node: shown } } : n));
        const colors = retitled ? computeNodeColors({ id: 'x', title: '', version: 1, nodes: nodes.filter(isPmNode).map((n) => n.data.node), edges: [] }) : null;
        return {
          nodes: colors ? nodes.map((n) => (isPmNode(n) ? { ...n, data: { ...n.data, colors: colors[n.id] } } : n)) : nodes,
          notes: now.notes.map((n) => (n.id === id ? shown : n)),
        };
      });
      if ('version' in after || retitled) void draw(placesOf(get().nodes));
    },

    labelLine: (id, label) => {
      const s = get();
      if (!s.content) return;
      const content = edits.labelLine(s.content, s.activeCanvas, id, label);
      if (typing?.id === id && Date.now() - typing.at < TYPING_MS) set({ content, future: [] });
      else change(content);
      typing = { id, at: Date.now() };
      set((now) => ({ edges: now.edges.map((e) => (e.id === id ? { ...e, label: label || undefined } : e)) }));
    },

    add: async (kind, at) => {
      const s = get();
      if (!s.content) return;
      const stay = placesOf(s.nodes);
      if (kind === 'section') {
        const { content, id } = edits.addSection(s.content, s.activeCanvas, 'New section');
        change(content);
        const box = `group__${id}`;
        set({ selectedId: box, focusId: box, ...(s.viewMode === 'single' ? { viewMode: 'all' as const } : {}) });
        // on the map: right of everything, so it covers nothing
        const right = s.viewMode === 'all' ? Math.max(0, ...s.nodes.filter((n) => !n.parentId).map((n) => n.position.x + sizeOf(n).width)) : null;
        await draw(right === null ? undefined : { ...stay, [box]: { x: right + 80, y: Math.min(0, ...s.nodes.filter((n) => !n.parentId).map((n) => n.position.y)), absolute: true } });
        if (s.viewMode === 'all') keepPlaces([]);
        return;
      }
      const { section, group, box } = home();
      if (kind === 'group') {
        if (!section) {
          set({ notice: 'A group is a part of a section. Select a section first (click its name), then add the group.' });
          return;
        }
        const taken = groupsOf(s.content.docs[sectionKey(s.activeCanvas, section)]?.graph);
        let name = 'new-group';
        for (let i = 2; taken.includes(name); i += 1) name = `new-group-${i}`;
        const card = { ...makeDefaultNode('action', newId('step')), feature: name } as GraphNode;
        const spot = spotIn(`group__${section}`, { width: 312, height: 200 });
        change(edits.addCard(s.content, s.activeCanvas, section, card));
        const shownBox = `group__${joinId(section, name)}`;
        set({ selectedId: shownBox, focusId: shownBox });
        await draw({ ...stay, [shownBox]: { ...spot, width: 312, height: 190, absolute: true }, [joinId(section, card.id)]: { x: spot.x + 26, y: spot.y + 48, absolute: true } });
        keepPlaces([]);
        return;
      }
      const node = makeDefaultNode(kind, newId(kind === 'action' || kind === 'looper' ? 'step' : kind.replace('workflow-', '')));
      if (group && !isNote(node) && node.type !== 'reference') node.feature = group;
      const shown = joinId(section ?? LOOSE_SECTION, node.id);
      change(edits.addCard(s.content, s.activeCanvas, section, node));
      const spot = box && node.type !== 'reference' ? spotIn(box, { width: 260, height: 104 }) : box ? spotIn(`group__${section}`, { width: 260, height: 104 }) : spotOnMap({ x: at.x - 130, y: at.y - 40 });
      set({ selectedId: shown, focusId: shown });
      await draw({ ...stay, ...(isNote(node) ? {} : { [shown]: { ...spot, absolute: true } }) });
      get().select(shown);
      if (!isNote(node)) keepPlaces([shown]);
    },

    addNote: async (kind, section) => {
      const s = get();
      if (!s.content) return null;
      const node = makeDefaultNode(kind, newId(kind));
      change(edits.addCard(s.content, s.activeCanvas, section, node));
      await draw(placesOf(s.nodes));
      return joinId(section ?? LOOSE_SECTION, node.id);
    },

    moveTo: async (id, section, group) => {
      const s = get();
      if (!s.content) return;
      const moved = edits.moveCard(s.content, s.activeCanvas, id, section, group);
      const { [id]: _old, ...others } = placesOf(s.nodes);
      if (!change(moved.content)) return;
      const box = section ? `group__${group ? joinId(section, group) : section}` : null;
      const there = box && s.nodes.some((n) => n.id === box) ? spotIn(box, { width: 260, height: 104 }) : section ? undefined : { ...absolute(s.nodes, id), x: Math.max(0, ...s.nodes.filter((n) => !n.parentId).map((n) => n.position.x + sizeOf(n).width)) + 60 };
      set({ selectedId: moved.shown, focusId: moved.shown });
      await draw({ ...others, ...(there ? { [moved.shown]: { ...there, absolute: true } } : {}) });
      keepPlaces([moved.shown]);
    },

    removeItems: async (cards, lines) => {
      const s = get();
      if (!s.content) return;
      const real = cards.filter((c) => !isBox(c));
      const own = lines.filter((l) => !l.startsWith('xdep-') && !l.startsWith('xref::'));
      if (!real.length && !own.length) {
        if (lines.length) set({ notice: 'This line comes from the states the flows pass on ("requires" and "produces"), so it can\'t be deleted by itself.' });
        return;
      }
      if (!change(edits.remove(s.content, s.activeCanvas, real, own))) return;
      set({ selectedId: null, selectedLine: null });
      await draw(placesOf(s.nodes));
    },
    deleteSelected: async () => {
      const { selectedId, selectedLine } = get();
      await get().removeItems(selectedId ? [selectedId] : [], selectedLine ? [selectedLine] : []);
    },

    renameSection: (id, title) => {
      const s = get();
      if (!s.content) return;
      const content = edits.renameSection(s.content, s.activeCanvas, id, title);
      const tag = `group__${id}`;
      if (typing?.id === tag && Date.now() - typing.at < TYPING_MS) set({ content, future: [] });
      else change(content);
      typing = { id: tag, at: Date.now() };
      set((now) => ({ nodes: now.nodes.map((n) => (n.id === tag && !isPmNode(n) ? { ...n, data: { ...n.data, label: title || id } } : n)) }));
    },
    deleteSection: async (id) => {
      const s = get();
      if (!s.content) return;
      if (!change(edits.deleteSection(s.content, s.activeCanvas, id))) return;
      const next = sectionsOn(get().content!.manifest, s.activeCanvas).find((x) => x.id !== LOOSE_SECTION)?.id ?? null;
      const alone = s.viewMode === 'single';
      set({ selectedId: null, notice: 'Section deleted. Undo brings it back.', ...(s.activeId === id ? { activeId: next } : {}), ...(alone && !next ? { viewMode: 'all' as const } : {}) });
      await draw(alone ? undefined : placesOf(s.nodes));
    },
    renameGroup: async (section, group, name) => {
      const s = get();
      if (!s.content) return;
      const now = name === null ? null : kebab(name);
      if (now === '' || now === group) return;
      if (!change(edits.renameGroup(s.content, s.activeCanvas, section, group, now))) return;
      const old = `group__${joinId(section, group)}`;
      const places = placesOf(s.nodes);
      const box = now ? `group__${joinId(section, now)}` : null;
      if (box && places[old] && !places[box]) {
        // the same box under its new name: it stays, and so does everything in it
        places[box] = places[old]!;
        for (const [id, p] of Object.entries(places)) if (p.parent === old) places[id] = { ...p, parent: box };
        delete places[old];
      }
      set({ selectedId: box });
      await draw(places);
      keepPlaces([]);
    },

    addFlows: async (flows, from) => {
      const s = get();
      if (!s.content) return;
      const { content, places, canvas, added } = edits.addFlows(s.content, s.activeCanvas, flows);
      if (!change(content)) return;
      setBlockLayoutSections(content.manifest.sections.filter((x) => x.layout === 'blocks').map((x) => x.id));
      set({ places: { ...s.places, ...places }, activeCanvas: canvas, viewMode: 'all', selectedId: null, selectedLine: null });
      await draw();
      set({ notice: `${added} ${added === 1 ? 'section' : 'sections'} added from ${from}. Not saved yet: look first, then press Save. Undo takes them out again.` });
    },
    relayout: async () => {
      const s = get();
      if (!s.content) return;
      const from = stepOf(s);
      const open = sectionShown(s);
      const prefix = placesPrefix(s.activeCanvas);
      // forget the places people chose here, and arrange everything again
      const mine = (key: string) => {
        if (!key.startsWith(prefix)) return !across() && !key.includes('/') && open === null;
        const name = key.slice(prefix.length).replace(/^card:/, '');
        return open === null || (name.startsWith(`${open}::`) && name !== open);
      };
      set({ places: Object.fromEntries(Object.entries(s.places).filter(([key]) => !mine(key))), selectedId: null, past: [...s.past, from].slice(-HISTORY), future: [] });
      await draw();
      keepPlaces([]);
    },

    undo: () => travel('past'),
    redo: () => travel('future'),

    save: async (overwrite = false, quiet = false) => {
      const start = get();
      if (!start.content || !start.savedManifest || !hasUnsaved(start)) return;
      set({ saving: true, error: null, conflict: null, ...(quiet ? {} : { notice: null }) });
      const problems: string[] = [];
      let conflict: GraphStore['conflict'] = null;
      const attempt = async (what: Omit<NonNullable<GraphStore['conflict']>, 'message'>, job: () => Promise<void>) => {
        try {
          await job();
        } catch (error: unknown) {
          const message = error instanceof Error ? error.message : String(error);
          if (error instanceof ConflictError && !/still there/.test(message)) conflict ??= { ...what, message };
          else problems.push(message);
        }
      };
      const { manifest, docs, links } = start.content;
      if (!sameList(manifest, start.savedManifest)) {
        // sections that never had a file get an empty one first; their flow follows below
        const created = manifest.sections.filter((x) => docs[sectionKey(x.canvas ?? null, x.id)]?.saved === null).map((x) => x.id);
        await attempt({ what: 'list', canvas: null, id: '' }, async () => {
          const revision = await saveManifest(manifest, created, overwrite ? null : start.manifestRevision);
          set({ savedManifest: manifest, manifestRevision: revision });
        });
      }
      const listed = sameList(get().savedManifest!, manifest);
      for (const [key, doc] of Object.entries(docs)) {
        if (!isDirty(doc) || (doc.saved === null && !listed)) continue;
        await attempt({ what: 'section', canvas: doc.canvas, id: doc.id }, async () => {
          const revision = await saveGraph(doc.canvas, doc.id, doc.graph, overwrite ? null : doc.revision);
          // compared with what was sent, so something typed meanwhile stays unsaved
          set((s) => (s.content?.docs[key] ? { content: { ...s.content, docs: { ...s.content.docs, [key]: { ...s.content.docs[key]!, saved: doc.graph, revision } } } } : {}));
        });
      }
      if (!sameLinks(links, start.savedLinks))
        await attempt({ what: 'links', canvas: null, id: '' }, async () => {
          const revision = await saveLinks(links, overwrite ? null : start.linksRevision);
          set({ savedLinks: links, linksRevision: revision });
        });
      set({ saving: false, conflict, error: problems.join(' ') || null });
    },

    takeTheirs: async () => {
      const s = get();
      if (!s.conflict || !s.content) return;
      const { what, canvas, id } = s.conflict;
      const docs = { ...s.content.docs };
      if (what === 'section') delete docs[sectionKey(canvas, id)];
      set({
        conflict: null,
        past: [],
        future: [],
        content: { manifest: what === 'list' ? s.savedManifest! : s.content.manifest, docs, links: what === 'links' ? s.savedLinks : s.content.links },
      });
      await go({});
    },
    dismissNotice: () => set({ notice: null }),
  };
});

/** Unsaved edits anywhere: leaving the page would lose them. */
export const hasUnsaved = (s: GraphStore): boolean =>
  s.content !== null && s.savedManifest !== null && (Object.values(s.content.docs).some(isDirty) || !sameList(s.content.manifest, s.savedManifest) || !sameLinks(s.content.links, s.savedLinks));
