/**
 * LIVE TESTS: while tests run on this computer, the map shows it. The canvas only watches; it never starts or stops a
 * test. The server reads what the runner writes (tools/run/live-file.mjs).
 */
import { create } from 'zustand';
import type { LiveRun } from '../../../../tools/run/live-file.mjs';
import { HOSTED } from '../lib/api';
import { useGraphStore } from '../store/graphStore';
import { sectionKey } from '../store/edits';
import { sectionsOn } from '../store/view';
import type { Content } from '../store/types';
import { marksOf, readShape, sum } from './marks';
import type { Mark, Shape } from './marks';

const RECENT = 10 * 60_000; // a run that ended before that is only shown when somebody asks for it

interface LiveState {
  run: LiveRun | null;
  open: boolean;
  /** the map glides to the flow whose tests run */
  follow: boolean;
  shape: Shape | null;
  cards: Record<string, Mark>;
  flows: Record<string, Mark>;
  close: () => void;
  show: () => void;
  setFollow: (on: boolean) => void;
}

const FOLLOW = 'cuespec.follow';
const kept = () => {
  try {
    return localStorage.getItem(FOLLOW) === '1';
  } catch {
    return false;
  }
};

let closed: string | null = null; // the run somebody closed: it doesn't come back by itself

export const useLive = create<LiveState>((set, get) => ({
  run: null,
  open: false,
  follow: typeof window !== 'undefined' && kept(),
  shape: null,
  cards: {},
  flows: {},
  close: () => {
    closed = get().run?.id ?? null;
    set({ open: false });
  },
  show: () => {
    closed = null;
    set({ open: true });
    draw();
  },
  setFollow: (follow) => {
    set({ follow });
    try {
      localStorage.setItem(FOLLOW, follow ? '1' : '0');
    } catch {
      // then it is forgotten at the next visit
    }
    // what runs may be in another section
    if (follow && useGraphStore.getState().viewMode !== 'all') void useGraphStore.getState().setViewMode('all');
  },
}));

let shapeOf: { content: Content; canvas: string | null; shape: Shape } | null = null;
function shapeNow(): Shape | null {
  const { content, activeCanvas } = useGraphStore.getState();
  if (!content) return null;
  if (shapeOf?.content === content && shapeOf.canvas === activeCanvas) return shapeOf.shape;
  const sections = sectionsOn(content.manifest, activeCanvas).flatMap((s) => {
    const doc = content.docs[sectionKey(activeCanvas, s.id)];
    return doc ? [{ id: s.id, nodes: doc.graph.nodes, edges: doc.graph.edges }] : [];
  });
  const shape = readShape(sections);
  shapeOf = { content, canvas: activeCanvas, shape };
  return shape;
}

const same = (a: Mark | undefined, b: Mark) => a && a.s === b.s && a.done === b.done && a.failed === b.failed && a.total === b.total && a.now === b.now;
/** Marks that didn't change stay the same object, so that React draws only what did. */
const keep = (old: Record<string, Mark>, now: Record<string, Mark>) => {
  let changed = Object.keys(old).length !== Object.keys(now).length;
  for (const [id, m] of Object.entries(now)) {
    if (same(old[id], m)) now[id] = old[id]!;
    else changed = true;
  }
  return changed ? now : old;
};

function draw(): void {
  const { run, open, cards, flows } = useLive.getState();
  const shape = shapeNow();
  if (!run || !open || !shape) return;
  useLive.setState({ shape, cards: keep(cards, marksOf(run, shape)), flows: keep(flows, Object.fromEntries(shape.flows.map((f) => [f.id, sum(run, f.tests)]))) });
}

/** Ask the server, often while something runs and rarely when nothing does. Never on the website: no tests run there. */
export function watchTests(): () => void {
  if (HOSTED) return () => {};
  let seen = '';
  let timer = 0;
  let over = false;
  const ask = async () => {
    try {
      const res = document.hidden ? null : await fetch(`/api/live?seen=${encodeURIComponent(seen)}`);
      if (res?.status === 200) {
        const news = (await res.json()) as { stamp: string; run: LiveRun | null };
        if (over) return;
        seen = news.stamp;
        const run = news.run;
        const fresh = run !== null && run.id !== closed && (run.endedAt === null || Date.now() - run.endedAt < RECENT);
        const before = useLive.getState();
        useLive.setState({ run, open: run !== null && (fresh || (before.open && before.run?.id === run.id)) });
        draw();
      }
    } catch {
      // the server is restarting, or an older one that doesn't know this question: just ask again later
    }
    const { run } = useLive.getState();
    if (!over) timer = window.setTimeout(() => void ask(), run && run.endedAt === null ? 600 : 2500);
  };
  void ask();
  const stop = useGraphStore.subscribe((s, p) => (s.content !== p.content || s.activeCanvas !== p.activeCanvas) && draw());
  const back = () => {
    if (document.hidden) return;
    window.clearTimeout(timer);
    void ask();
  };
  document.addEventListener('visibilitychange', back);
  return () => {
    over = true;
    window.clearTimeout(timer);
    stop();
    document.removeEventListener('visibilitychange', back);
  };
}
