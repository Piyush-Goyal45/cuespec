/** PROTOTYPE: what the three looks draw. See live.ts */
import { useEffect, useRef } from 'react';
import { ViewportPortal, useReactFlow, useStore } from '@xyflow/react';
import { Ban, Check, LocateFixed, Pause, Play, RotateCcw, X } from 'lucide-react';
import { useGraphStore } from '../store/graphStore';
import { absolute, sizeOf } from '../store/view';
import type { CanvasNode } from '../flow/types';
import { cn } from '../utilities/cn';
import { LENGTH, useLive } from './live';
import type { Look, Mark, State } from './live';

const COLOUR: Record<State, string> = { waiting: 'var(--line-alternative)', running: 'var(--mark-new)', passed: 'var(--mark-new)', failed: 'var(--mark-removed)', blocked: 'var(--field-border)' };
const WORD: Record<State, string> = { waiting: 'Waiting', running: 'Running', passed: 'Passed', failed: 'Failed', blocked: 'Blocked' };

/** Zoomed out, lines and labels get thicker, so that the whole map can be followed. In steps: not every zoom redraws. */
const useGrow = () => useStore((s) => Math.round(Math.min(3.5, Math.max(1, 0.8 / s.transform[2])) * 4) / 4);

/** So far out that no text can be read: only colours then. */
const FAR = 2.5;

/** A light that runs round a card or a flow. */
function Ring({ mark, radius, line }: { mark: Mark; radius: number; line: number }) {
  const running = mark.s === 'running';
  const out = line / 2 + 1;
  const box = { x: line / 2, y: line / 2, rx: radius + out, width: `calc(100% - ${line}px)`, height: `calc(100% - ${line}px)`, fill: 'none', pathLength: 100 };
  return (
    <svg className="pointer-events-none absolute" style={{ left: -line - 1, top: -line - 1, width: `calc(100% + ${2 * line + 2}px)`, height: `calc(100% + ${2 * line + 2}px)`, overflow: 'visible' }}>
      <rect {...box} stroke={COLOUR[mark.s]} strokeWidth={line} opacity={running ? 0.25 : 1} {...(mark.s === 'blocked' ? { strokeDasharray: '1.2 1.2' } : {})} />
      {mark.now && <rect {...box} className="live-run" stroke={COLOUR.running} strokeWidth={line * 1.25} strokeLinecap="round" />}
    </svg>
  );
}

/** "3 of 7", or for a red one how many failed. */
const told = (m: Mark) => (m.total < 2 || m.s === 'blocked' ? null : m.s === 'failed' ? `${m.failed} of ${m.total} failed` : `${m.done} of ${m.total}`);

function Tag({ mark, grow, className }: { mark: Mark; grow: number; className?: string }) {
  const Icon = mark.s === 'passed' ? Check : mark.s === 'failed' ? X : mark.s === 'blocked' ? Ban : null;
  return (
    <span
      className={cn('pointer-events-none absolute z-10 flex items-center gap-0.5 whitespace-nowrap px-1.5 py-0.5 text-[10px] font-bold', className)}
      style={{ color: 'var(--on-mark)', background: mark.s === 'blocked' ? 'var(--muted-foreground)' : COLOUR[mark.s], transform: `scale(${grow})` }}
    >
      {Icon && <Icon size={11} strokeWidth={3} />}
      {told(mark) ?? (mark.s === 'passed' ? null : WORD[mark.s])}
    </span>
  );
}

/** On a card. Which parts are drawn depends on the look. */
export function LiveCard({ id }: { id: string }) {
  const look = useLive((s) => s.look);
  const mark = useLive((s) => s.cards[id]);
  const grow = useGrow();
  if (!mark || mark.s === 'waiting') return null;
  const far = grow >= FAR;
  const tint = mark.s === 'blocked' ? null : <div className="live-tint pointer-events-none absolute inset-0" style={{ background: COLOUR[mark.s], opacity: far ? 0.45 : mark.s === 'running' ? 0.16 : 0.1, borderRadius: 12 }} />;
  if (look === 'flow')
    return (
      <>
        {tint}
        {!far && <Tag mark={mark} grow={Math.min(grow, 1.5)} className="-top-2.5 right-2 origin-top-right" />}
      </>
    );
  return (
    <>
      {tint}
      {(look === 'card' || mark.s !== 'running') && <Ring mark={mark} radius={12} line={3 * grow} />}
      {!far && <Tag mark={mark} grow={Math.min(grow, 1.5)} className="-top-2.5 right-2 origin-top-right" />}
    </>
  );
}

/** Cards fade while they wait or can't run, so that the eye goes to what happens now. */
export const useLiveFade = (id: string) =>
  useLive((s) => {
    const mark = s.cards[id] ?? s.passing[id];
    return !mark ? 'opacity-50' : mark.s === 'waiting' ? 'opacity-60' : mark.s === 'blocked' ? 'opacity-60 grayscale' : '';
  });

/** Look 3: the state of the card a line leads to is the state of the line. */
export const useLiveLine = (target: string) => useLive((s) => (s.look === 'line' ? (s.cards[target] ?? s.passing[target])?.s : undefined));
export const lineColour = (s: State) => COLOUR[s];

/** The smallest box round these cards. */
function around(nodes: CanvasNode[], cards: string[], space: number) {
  const at = nodes.filter((n) => cards.includes(n.id)).map((n) => ({ ...absolute(nodes, n.id), ...sizeOf(n) }));
  const x = Math.min(...at.map((c) => c.x)) - space;
  const y = Math.min(...at.map((c) => c.y)) - space;
  return { x, y, width: Math.max(...at.map((c) => c.x + c.width)) + space - x, height: Math.max(...at.map((c) => c.y + c.height)) + space - y };
}

/** Failures the view has been to in this replay. */
const seen = new Set<string>();

function FlowBoxes() {
  const nodes = useGraphStore((s) => s.nodes);
  const shape = useLive((s) => s.shape);
  const flows = useLive((s) => s.flows);
  const grow = useGrow();
  if (!shape) return null;
  return (
    <ViewportPortal>
      {shape.flows.map((f) => {
        const mark = flows[f.id];
        if (!mark || !f.cards.length) return null;
        const { x: left, y: top, width, height } = around(nodes, f.cards, 20);
        return (
          <div key={f.id} data-live-flow={mark.s} className="pointer-events-none absolute" style={{ transform: `translate(${left}px, ${top}px)`, width, height, zIndex: 5 }}>
            {mark.s !== 'waiting' && (
              <>
                <div className="absolute inset-0" style={{ background: COLOUR[mark.s], opacity: mark.s === 'running' ? 0.1 : 0.05 }} />
                <Ring mark={mark} radius={0} line={4 * grow} />
              </>
            )}
            {grow < FAR && <span
              className="absolute left-0 top-0 flex origin-bottom-left items-center gap-1 whitespace-nowrap px-2 py-0.5 text-[11px] font-bold"
              style={{ color: 'var(--on-mark)', background: mark.s === 'waiting' || mark.s === 'blocked' ? 'var(--muted-foreground)' : COLOUR[mark.s], transform: `translateY(-100%) scale(${grow})` }}
            >
              {f.title} · {mark.s === 'waiting' || mark.s === 'blocked' ? WORD[mark.s].toLowerCase() : (told(mark) ?? WORD[mark.s].toLowerCase())}
            </span>}
          </div>
        );
      })}
    </ViewportPortal>
  );
}

export function LiveOnMap() {
  const look = useLive((s) => s.look);
  return look === 'flow' ? <FlowBoxes /> : null;
}

const LOOKS: { id: Look; name: string }[] = [
  { id: 'card', name: '1. Round each card' },
  { id: 'flow', name: '2. Round the whole flow' },
  { id: 'line', name: '3. Along the lines' },
];

/** The view glides to a flow whose tests run, and stays there while they do. Moving the map by hand ends it. */
function useFollow() {
  const follow = useLive((s) => s.follow);
  const flows = useLive((s) => s.flows);
  const flow = useReactFlow();
  const there = useRef<string | null>(null);
  useEffect(() => {
    if (!follow) return void (there.current = null);
    const { shape, started } = useLive.getState();
    if (!started || !shape || (there.current && flows[there.current]?.s === 'running')) return;
    // a failure is worth a look first; then whatever runs, lowest on the map
    const red = shape.flows.find((f) => flows[f.id]?.s === 'failed' && !seen.has(f.id));
    const to = red ?? [...shape.flows].reverse().find((f) => flows[f.id]?.s === 'running');
    if (!to) return;
    if (red) seen.add(red.id);
    there.current = to.id;
    const nodes = useGraphStore.getState().nodes;
    void flow.fitBounds(around(nodes, to.cards, 40), { duration: 700 });
  }, [flows, follow, flow]);
  useEffect(() => {
    if (!follow) return;
    const byHand = (e: Event) => e.target instanceof Element && e.target.closest('.react-flow') && useLive.getState().set({ follow: false });
    window.addEventListener('pointerdown', byHand, true);
    window.addEventListener('wheel', byHand, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', byHand, true);
      window.removeEventListener('wheel', byHand, true);
    };
  }, [follow]);
}

export function LiveBar() {
  useFollow();
  const { look, broken, at, playing, follow, total, set } = useLive();
  const ready = useGraphStore((s) => s.content !== null);
  const nodes = useGraphStore((s) => s.nodes);
  const edges = useGraphStore((s) => s.edges);

  useEffect(() => {
    if (ready) void useGraphStore.getState().setViewMode('all');
  }, [ready]);
  // the replay starts when the whole map is on the screen
  const drawn = useGraphStore((s) => s.viewMode === 'all' && !s.loading && s.nodes.length > 0);
  const started = useLive((s) => s.started);
  useEffect(() => {
    if (!drawn || started) return;
    const timer = window.setTimeout(() => useLive.getState().set({ started: true, playing: true }), 900);
    return () => window.clearTimeout(timer);
  }, [drawn, started]);
  useEffect(() => {
    if (at === 0) seen.clear();
  }, [at]);
  useEffect(() => {
    if (nodes.length) useLive.getState().draw(nodes, edges);
  }, [nodes, edges, at, broken]);
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const next = useLive.getState().at + (now - last) / 1000;
      last = now;
      useLive.getState().set(next >= LENGTH ? { at: LENGTH, playing: false } : { at: next });
    }, 150);
    return () => window.clearInterval(timer);
  }, [playing]);

  const pick = (on: boolean) => cn('border-l border-border px-2 py-1 first:border-l-0', on ? 'bg-primary text-primary-foreground' : 'bg-surface hover:bg-muted');
  const tool = 'flex items-center gap-1 border border-border bg-surface px-2 py-1 hover:bg-muted';
  const over = at >= LENGTH;
  return (
    <div data-live="bar" className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-border bg-bar px-4 py-1.5 text-xs">
      <b>Live tests</b>
      <div className="flex border border-border">
        {LOOKS.map((l) => (
          <button key={l.id} onClick={() => set({ look: l.id })} className={pick(look === l.id)}>
            {l.name}
          </button>
        ))}
      </div>
      <div className="flex border border-border">
        <button onClick={() => set({ broken: false, at: 0, playing: true })} className={pick(!broken)}>
          All pass
        </button>
        <button onClick={() => set({ broken: true, at: 0, playing: true })} className={pick(broken)}>
          One fails
        </button>
      </div>
      <button onClick={() => set(over ? { at: 0, playing: true } : { playing: !playing })} className={tool}>
        {over ? <RotateCcw size={12} /> : playing ? <Pause size={12} /> : <Play size={12} />} {over ? 'Play again' : playing ? 'Pause' : 'Go on'}
      </button>
      <button onClick={() => set({ follow: !follow })} title="The view glides to the section where tests are running" className={cn(tool, follow && 'bg-primary text-primary-foreground hover:bg-primary')}>
        <LocateFixed size={12} /> Follow
      </button>
      <input aria-label="Moment in the run" type="range" min={0} max={LENGTH} step={0.1} value={at} onChange={(e) => set({ at: Number(e.target.value), playing: false })} className="w-24" />
      <span data-live="total" className="flex gap-2 tabular-nums">
        <span>{String(Math.floor(at)).padStart(2, '0')} s</span>
        <span style={{ color: COLOUR.passed }}>{total.running} running</span>
        <b style={{ color: COLOUR.passed }}>{total.passed} passed</b>
        {total.failed > 0 && <b style={{ color: COLOUR.failed }}>{total.failed} failed</b>}
        {total.blocked > 0 && <span className="text-muted-foreground">{total.blocked} blocked</span>}
        <span className="text-muted-foreground">{total.waiting} waiting</span>
      </span>
      <span className="ml-auto text-muted-foreground">{broken ? 'Replay, with a pretend failure' : 'Replay of a real run'}</span>
    </div>
  );
}
