/** LIVE TESTS, the part one sees: a light round the flow and the card whose test runs, and a bar with the numbers. */
import { useEffect, useRef, useState } from 'react';
import { ViewportPortal, useReactFlow, useStore } from '@xyflow/react';
import { Ban, Check, Eye, EyeOff, LocateFixed, PenLine, X } from 'lucide-react';
import { useGraphStore } from '../store/graphStore';
import { absolute, sizeOf } from '../store/view';
import type { CanvasNode } from '../flow/types';
import { cn } from '../utilities/cn';
import { useLive, watchTests } from './live';
import { needsLook, totals } from './marks';
import type { Mark, State } from './marks';

const COLOUR: Record<State, string> = {
  waiting: 'var(--muted-foreground)', running: 'var(--mark-new)', passed: 'var(--mark-new)', failed: 'var(--mark-removed)', blocked: 'var(--muted-foreground)', out: 'var(--muted-foreground)', none: 'var(--muted-foreground)',
};
const WORD: Record<State, string> = { waiting: 'Waiting', running: 'Running', passed: 'Passed', failed: 'Failed', blocked: 'Blocked', out: '', none: 'No test yet' };

/** Zoomed out, lines and labels get thicker, so that the whole map can be followed. In steps: not every zoom redraws. */
const useGrow = () => useStore((s) => Math.round(Math.min(3.5, Math.max(1, 0.8 / s.transform[2])) * 4) / 4);
/** So far out that no text can be read: only colours then. */
const FAR = 2.5;

/** An outline; while a test runs, a light goes round it. */
function Ring({ mark, radius, line }: { mark: Mark; radius: number; line: number }) {
  const box = { x: line / 2, y: line / 2, rx: radius + line / 2 + 1, width: `calc(100% - ${line}px)`, height: `calc(100% - ${line}px)`, fill: 'none', pathLength: 100 };
  return (
    <svg className="pointer-events-none absolute" style={{ left: -line - 1, top: -line - 1, width: `calc(100% + ${2 * line + 2}px)`, height: `calc(100% + ${2 * line + 2}px)`, overflow: 'visible' }}>
      <rect {...box} stroke={COLOUR[mark.s]} strokeWidth={line} opacity={mark.s === 'running' ? 0.3 : 1} {...(mark.s === 'blocked' ? { strokeDasharray: '1.2 1.2' } : {})} />
      {mark.now && <rect {...box} className="live-run" stroke={COLOUR.running} strokeWidth={line * 1.25} strokeLinecap="round" />}
    </svg>
  );
}

/** "3 of 7", or for a red one how many failed. */
const told = (m: Mark) => (m.total < 2 || m.s === 'blocked' ? null : m.s === 'failed' ? `${m.failed} of ${m.total} failed` : `${m.done} of ${m.total}`);

/** On a card. Drawn inside it, so it moves with it. */
export function LiveCard({ id }: { id: string }) {
  const mark = useLive((s) => (s.colours ? s.cards[id] : undefined));
  const fading = useLive((s) => s.fading);
  const grow = useGrow();
  if (!mark || mark.s === 'waiting' || mark.s === 'out') return null;
  const far = grow >= FAR;
  const coloured = mark.s === 'running' || mark.s === 'passed' || mark.s === 'failed';
  const Icon = mark.s === 'passed' ? Check : mark.s === 'failed' ? X : mark.s === 'blocked' ? Ban : mark.s === 'none' ? PenLine : null;
  const word = mark.saved ? 'Saved' : told(mark) ?? (mark.s === 'passed' ? null : WORD[mark.s]);
  return (
    <div className={cn('live-in', fading && 'live-out')}>
      {coloured && <div className="live-tint pointer-events-none absolute inset-0" style={{ background: COLOUR[mark.s], opacity: far ? 0.45 : mark.s === 'running' ? 0.16 : 0.1 }} />}
      {(coloured || mark.s === 'blocked') && <Ring mark={mark} radius={12} line={(mark.way ? 1.5 : 3) * grow} />}
      {!far && !(mark.way && !mark.saved) && (Icon || word) && (
        <span
          data-live-tag={mark.s}
          className="pointer-events-none absolute -top-2.5 right-2 z-10 flex origin-top-right items-center gap-0.5 whitespace-nowrap px-1.5 py-0.5 text-[10px] font-bold"
          style={{ color: 'var(--on-mark)', background: COLOUR[mark.s], transform: `scale(${Math.min(grow, 1.5)})` }}
        >
          {Icon && <Icon size={11} strokeWidth={3} />}
          {word}
        </span>
      )}
    </div>
  );
}

/** Cards fade while they wait or can't run, so that the eye goes to what happens now. */
export const useLiveFade = (id: string) =>
  useLive((s) => {
    if (!s.colours || s.fading) return '';
    const state = s.cards[id]?.s;
    return state === 'running' || state === 'passed' || state === 'failed' ? '' : state === 'blocked' || state === 'none' ? 'opacity-60 grayscale' : 'opacity-60';
  });

/** The smallest box round these cards, of those that are on the screen. */
function around(nodes: CanvasNode[], cards: string[], space: number) {
  const at = nodes.filter((n) => cards.includes(n.id)).map((n) => ({ ...absolute(nodes, n.id), ...sizeOf(n) }));
  if (!at.length) return null;
  const x = Math.min(...at.map((c) => c.x)) - space;
  const y = Math.min(...at.map((c) => c.y)) - space;
  return { x, y, width: Math.max(...at.map((c) => c.x + c.width)) + space - x, height: Math.max(...at.map((c) => c.y + c.height)) + space - y };
}

/** Round every flow that has tests in this run. */
export function LiveFlows() {
  const colours = useLive((s) => s.colours);
  return colours ? <Boxes /> : null;
}
function Boxes() {
  const nodes = useGraphStore((s) => s.nodes);
  const shape = useLive((s) => s.shape);
  const flows = useLive((s) => s.flows);
  const fading = useLive((s) => s.fading);
  const grow = useGrow();
  if (!shape) return null;
  return (
    <ViewportPortal>
      {shape.flows.map((f) => {
        const mark = flows[f.id];
        const box = mark && mark.s !== 'out' && mark.s !== 'waiting' ? around(nodes, f.cards, 20) : null;
        if (!mark || !box) return null;
        return (
          <div key={f.id} data-live-flow={mark.s} className={cn('live-in pointer-events-none absolute', fading && 'live-out')} style={{ transform: `translate(${box.x}px, ${box.y}px)`, width: box.width, height: box.height, zIndex: 1 }}>
            {mark.s !== 'blocked' && <div className="absolute inset-0" style={{ background: COLOUR[mark.s], opacity: mark.s === 'running' ? 0.1 : 0.05 }} />}
            <Ring mark={mark} radius={0} line={3 * grow} />
            {grow < FAR && (
              <span
                className="absolute left-0 top-0 flex origin-bottom-left items-center gap-1 whitespace-nowrap px-2 py-0.5 text-[11px] font-bold"
                style={{ color: 'var(--on-mark)', background: COLOUR[mark.s], transform: `translateY(-100%) scale(${Math.min(grow, 1.5)})` }}
              >
                {f.title} · {told(mark) ?? WORD[mark.s].toLowerCase()}
              </span>
            )}
          </div>
        );
      })}
    </ViewportPortal>
  );
}

/** The map glides to a flow whose tests run, and stays there while they do. Moving the map by hand ends it. */
function useFollow() {
  const on = useLive((s) => s.colours && s.follow && s.run?.endedAt === null);
  const well = useLive((s) => s.colours && s.follow && s.run !== null && s.run.endedAt !== null && !needsLook(s.run));
  const flows = useLive((s) => s.flows);
  const runId = useLive((s) => s.run?.id);
  const map = useReactFlow();
  const there = useRef<string | null>(null);
  const seen = useRef(new Set<string>());
  useEffect(() => {
    seen.current.clear();
    there.current = null;
  }, [runId]);
  useEffect(() => {
    if (!on) return void (there.current = null);
    const { shape } = useLive.getState();
    if (!shape || (there.current && flows[there.current]?.now)) return;
    // a new red is worth a look first; then whatever runs, lowest on the map
    const red = shape.flows.find((f) => flows[f.id]?.s === 'failed' && !seen.current.has(f.id));
    const to = red ?? [...shape.flows].reverse().find((f) => flows[f.id]?.now);
    const box = to && around(useGraphStore.getState().nodes, to.cards, 50);
    if (!to || !box) return;
    if (red) seen.current.add(red.id);
    there.current = to.id;
    void map.fitBounds(box, { duration: 700 });
  }, [flows, on, map]);
  // followed to the end and all is well: step back, so that the whole map is seen green for a moment
  useEffect(() => {
    if (well) void map.fitView({ padding: 0.06, duration: 1100 });
  }, [well, map]);
  useEffect(() => {
    if (!on) return;
    const byHand = (e: Event) => e.target instanceof Element && e.target.closest('.react-flow') && useLive.getState().setFollow(false);
    window.addEventListener('pointerdown', byHand, true);
    window.addEventListener('wheel', byHand, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', byHand, true);
      window.removeEventListener('wheel', byHand, true);
    };
  }, [on]);
}

const seconds = (ms: number) => (ms < 60_000 ? `${Math.round(ms / 1000)} s` : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`);

/** Always there and watching; to be seen only while tests run, or right after. */
export function LiveBar() {
  const { run, open, colours, fading, follow, cards } = useLive();
  const { close, setFollow, show, hide } = useLive.getState();
  const [now, setNow] = useState(Date.now());
  useEffect(watchTests, []);
  useFollow();
  const running = open && run !== null && run.endedAt === null;
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [running]);
  if (!open || !run) return null;
  const t = totals(run);
  const none = Object.values(cards).filter((m) => m.s === 'none').length;
  const what = running ? 'Tests are running' : run.stopped ? 'The tests were stopped' : needsLook(run) ? 'Tests are over: please look' : 'Tests are over: all passed';
  const shown = colours && !fading;
  return (
    <div data-live="bar" role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-bar px-4 py-1.5 text-xs">
      <b className="flex items-center gap-1.5">
        {running && <span className="live-dot inline-block h-2 w-2" style={{ background: COLOUR.running }} />}
        {what}
      </b>
      <span data-live="total" className="flex flex-wrap gap-x-3 tabular-nums">
        <span>{seconds(Math.max(0, (run.endedAt ?? now) - run.startedAt))}</span>
        {t.running > 0 && <span style={{ color: COLOUR.passed }}>{t.running} running</span>}
        <b style={{ color: COLOUR.passed }}>{t.passed} passed</b>
        {t.failed > 0 && <b style={{ color: COLOUR.failed }}>{t.failed} failed</b>}
        {t.blocked > 0 && <span title="They didn't run, because a test above them failed">{t.blocked} blocked</span>}
        {t.waiting > 0 && <span className="text-muted-foreground">{running ? `${t.waiting} waiting` : `${t.waiting} not run`}</span>}
        {none > 0 && <span className="text-muted-foreground">{none} {none === 1 ? 'step has' : 'steps have'} no test yet</span>}
      </span>
      <span className="ml-auto flex items-center gap-1.5">
        {running ? (
          <button onClick={() => setFollow(!follow)} aria-pressed={follow} title="The map glides to the tests that are running" className={cn('flex items-center gap-1 border border-border px-2 py-1', follow ? 'bg-primary text-primary-foreground' : 'bg-surface hover:bg-muted')}>
            <LocateFixed size={12} /> Follow
          </button>
        ) : (
          <button onClick={shown ? hide : show} title={shown ? 'Back to the normal map' : 'Colour the map with this result'} className="flex items-center gap-1 border border-border bg-surface px-2 py-1 hover:bg-muted">
            {shown ? <EyeOff size={12} /> : <Eye size={12} />} {shown ? 'Hide' : 'Show on map'}
          </button>
        )}
        <button onClick={close} aria-label="Close the test view" title={running ? 'Back to the normal map. The tests go on.' : 'Close. Later: More, "Last test run".'} className="border border-border bg-surface p-1.5 hover:bg-muted">
          <X size={12} />
        </button>
      </span>
    </div>
  );
}

/** For the inspector: what the tests of this card said. */
export function LiveResults({ id }: { id: string }) {
  const run = useLive((s) => (s.open ? s.run : null));
  const tests = useLive((s) => s.shape?.own.get(id));
  const list = run && tests ? tests.flatMap((t) => (run.tests[t] ? [{ id: t, ...run.tests[t] }] : [])) : [];
  if (!list.length) return null;
  return (
    <div data-live="results" className="space-y-1 border border-border bg-bar p-2 text-xs">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">This test run</span>
      {list.map((t) => (
        <div key={t.id}>
          <div className="flex gap-2">
            <span className="font-mono">{t.id}</span>
            <b className="ml-auto" style={{ color: t.s === 'passed' || t.s === 'running' ? COLOUR.passed : t.s === 'failed' ? COLOUR.failed : undefined }}>
              {t.s === 'blocked' ? (t.cause ? `didn't run: ${t.cause} failed` : "didn't run") : t.known ? 'known bug' : t.s}
            </b>
            {t.ms ? <span className="tabular-nums text-muted-foreground">{(t.ms / 1000).toFixed(1)} s</span> : null}
          </div>
          {t.error && !t.known && <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap border-l-2 pl-2 text-[11px]" style={{ borderColor: COLOUR.failed }}>{t.error}</pre>}
        </div>
      ))}
    </div>
  );
}
