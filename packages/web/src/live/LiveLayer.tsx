/** LIVE TESTS, the part one sees: a light round the flow and the card whose test runs, and a bar with the numbers. Quiet on
 *  purpose: the cards have colours of their own, so the tests get one soft colour, thin lines and small marks. */
import { useEffect, useState } from 'react';
import { pauseSimulation, simulate, stopSimulation } from './simulate';
import { ViewportPortal, useReactFlow, useStore } from '@xyflow/react';
import { Ban, Check, Eye, EyeOff, LocateFixed, Pause, Play, RotateCcw, X } from 'lucide-react';
import { useGraphStore } from '../store/graphStore';
import { absolute, sizeOf } from '../store/view';
import type { CanvasNode } from '../flow/types';
import { cn } from '../utilities/cn';
import { useLive, watchTests } from './live';
import { needsLook, nextFlow, totals } from './marks';
import type { Mark, State } from './marks';

const RUN = 'var(--live)';
const BAD = 'var(--live-bad)';
const CALM = 'var(--muted-foreground)';
const WORD: Record<State, string> = { waiting: 'waiting', running: 'running', passed: 'passed', failed: 'failed', blocked: 'blocked', out: '', none: 'no test yet' };

/** Zoomed out, lines and marks keep their size on the screen. In steps: not every zoom redraws. */
const useGrow = () => useStore((s) => Math.round(Math.min(9, Math.max(1, 0.8 / s.transform[2])) * 4) / 4);

/** A hairline; while a test runs, a light with a soft tail glides along it. */
function Ring({ colour, now, radius, line, faint = 0.3 }: { colour: string; now: boolean; radius: number; line: number; faint?: number }) {
  const box = { x: line / 2, y: line / 2, rx: radius, width: `calc(100% - ${line}px)`, height: `calc(100% - ${line}px)`, fill: 'none', pathLength: 100, stroke: colour };
  return (
    <svg className="pointer-events-none absolute" style={{ left: -line - 2, top: -line - 2, width: `calc(100% + ${2 * line + 4}px)`, height: `calc(100% + ${2 * line + 4}px)`, overflow: 'visible' }}>
      <rect {...box} strokeWidth={line} opacity={now ? faint : 1} />
      {now && [26, 16, 7].map((length, i) => <rect key={length} {...box} className="live-run" strokeWidth={line * (1 + i * 0.25)} strokeDasharray={`0 ${26 - length} ${length} 74`} opacity={[0.25, 0.45, 1][i]} />)}
    </svg>
  );
}

/** "3 of 7", or for a red one how many failed. */
const told = (m: Mark) => (m.total < 2 || m.s === 'blocked' ? null : m.s === 'failed' ? `${m.failed} of ${m.total} failed` : `${m.done} of ${m.total}`);

/** On a card. Drawn inside it, so it moves with it. One small mark in the corner; the words are in the card's header. */
export function LiveCard({ id }: { id: string }) {
  const mark = useLive((s) => (s.colours ? s.cards[id] : undefined));
  const fading = useLive((s) => s.fading);
  const grow = useGrow();
  if (!mark || mark.s === 'waiting' || mark.s === 'out') return null;
  const bad = mark.s === 'failed';
  const now = mark.now && !mark.way;
  const Icon = mark.way && !mark.step && !mark.saved ? null : mark.s === 'passed' ? Check : bad ? X : mark.s === 'blocked' ? Ban : null;
  const colour = bad ? BAD : mark.s === 'passed' ? RUN : CALM;
  return (
    <div className={cn('live-in', fading && 'live-out')}>
      {now && <div className="live-halo pointer-events-none absolute inset-0" />}
      {(bad || now) && <Ring colour={bad ? BAD : RUN} now={now && !bad} radius={13} line={1.75 * grow} />}
      {Icon && (
        <span data-live-tag={mark.s} className="live-round pointer-events-none absolute -right-2 -top-2 z-10 flex h-[18px] w-[18px] origin-top-right items-center justify-center border bg-surface" style={{ borderColor: mark.s === 'blocked' ? 'var(--border)' : colour, color: colour, transform: `scale(${Math.min(grow, 2.5)})` }}>
          <Icon size={10} strokeWidth={3} />
        </span>
      )}
    </div>
  );
}

/** What the header of a card says instead of its id: "5 of 8", "saved". Only where the mark alone wouldn't say it. */
export const useLiveWord = (id: string) =>
  useLive((s) => {
    const mark = s.colours && !s.fading ? s.cards[id] : undefined;
    if (!mark) return null;
    if (mark.saved) return 'saved';
    if (mark.s === 'none') return WORD.none;
    if (mark.way) return null;
    return mark.total > 1 && (mark.s === 'running' || mark.s === 'failed') ? told(mark) : mark.s === 'failed' ? WORD.failed : null;
  });

/** What a card looks like while tests run. Everything starts grey; a card gets its own colours back when its test runs or has
 *  run. So the eye goes to what happens now, and a finished run looks like the ordinary map. */
export const useLiveFade = (id: string) =>
  useLive((s) => {
    if (!s.colours || s.fading) return '';
    const state = s.cards[id]?.s;
    return state === 'running' || state === 'passed' || state === 'failed' ? '' : 'opacity-40 grayscale';
  });
/** During a run the map talks about tests only: no yellow frames. */
export const useTesting = () => useLive((s) => s.colours && !s.fading);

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
        const box = mark && mark.s !== 'out' && mark.s !== 'waiting' ? around(nodes, f.cards, 16) : null;
        if (!mark || !box) return null;
        const bad = mark.s === 'failed';
        const going = mark.s === 'running';
        const colour = bad ? BAD : RUN;
        return (
          <div key={f.id} data-live-flow={mark.s} className={cn('live-in pointer-events-none absolute', fading && 'live-out')} style={{ transform: `translate(${box.x}px, ${box.y}px)`, width: box.width, height: box.height, zIndex: 1 }}>
            {(going || bad) && <Ring colour={colour} now={mark.now} radius={14} line={1.25 * grow} faint={0.22} />}
            {grow < 2 && mark.s !== 'blocked' && (
              // on the line, like the title of a group in a form
              <span className="absolute left-3 top-0 flex origin-left items-center gap-1.5 whitespace-nowrap bg-background px-1.5 text-[10px] font-medium leading-none text-muted-foreground" style={{ transform: `translateY(-50%) scale(${Math.min(grow, 1.4)})`, height: 14 }}>
                <span className="text-foreground">{f.title.charAt(0) + f.title.slice(1).toLowerCase()}</span>
                {mark.s === 'passed' ? (
                  <Check size={10} strokeWidth={3} style={{ color: RUN }} />
                ) : (
                  <>
                    <span className="live-round relative h-[3px] w-10 overflow-hidden" style={{ background: 'var(--border)' }}>
                      <span className="absolute inset-y-0 left-0 transition-[width] duration-500" style={{ width: `${(100 * mark.done) / mark.total}%`, background: colour }} />
                    </span>
                    <span className="tabular-nums">{told(mark) ?? WORD[mark.s]}</span>
                  </>
                )}
              </span>
            )}
          </div>
        );
      })}
    </ViewportPortal>
  );
}

/** The map glides along with the tests, from a flow to the flow it feeds (nextFlow). Moving the map by hand ends it. */
function useFollow() {
  const on = useLive((s) => s.colours && s.follow && s.run?.endedAt === null);
  const well = useLive((s) => s.colours && s.follow && s.run !== null && s.run.endedAt !== null && !needsLook(s.run));
  const runId = useLive((s) => s.run?.id);
  const map = useReactFlow();
  useEffect(() => {
    if (!on) return;
    let at: string | null = null;
    let busy = Date.now(); // when the flow we are at was last seen at work
    const seen = new Set<string>(); // reds that were looked at
    const look = () => {
      const { shape, flows } = useLive.getState();
      if (!shape) return;
      if (at && flows[at]?.s === 'running') busy = Date.now();
      // a new red is worth a look first
      const red = shape.flows.find((f) => flows[f.id]?.s === 'failed' && !seen.has(f.id));
      const id = red ? red.id : nextFlow(shape.flows, flows, at, Date.now() - busy);
      if (red) seen.add(red.id);
      const to = id === at ? undefined : shape.flows.find((f) => f.id === id);
      const box = to && around(useGraphStore.getState().nodes, to.cards, 60);
      if (!to || !box) return;
      at = to.id;
      busy = Date.now();
      void map.fitBounds(box, { duration: 1000 });
    };
    look();
    const timer = window.setInterval(look, 300);
    return () => window.clearInterval(timer);
  }, [on, runId, map]);
  // followed to the end and all is well: step back, so that the whole map is seen with all its colours
  useEffect(() => {
    if (well) void map.fitView({ padding: 0.06, duration: 1100 });
  }, [well, map]);
  // followed to the end and something is red: that is where somebody has to look
  const ill = useLive((s) => s.colours && s.follow && s.run !== null && s.run.endedAt !== null && needsLook(s.run));
  useEffect(() => {
    if (!ill) return;
    const { shape, flows } = useLive.getState();
    const red = shape?.flows.find((f) => flows[f.id]?.s === 'failed');
    const box = red && around(useGraphStore.getState().nodes, red.cards, 60);
    if (box) void map.fitBounds(box, { duration: 1000 });
  }, [ill, map]);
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
  const { run, open, colours, fading, follow, cards, simulation, clock } = useLive();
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
  const button = 'flex items-center gap-1 border border-border bg-surface px-2 py-1 hover:bg-muted';
  const other = simulation?.which === 'passed' ? 'failed' : 'passed';
  return (
    <div data-live="bar" role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-bar px-4 py-1.5 text-xs">
      <b className="flex items-center gap-1.5">
        {simulation && <span title="A real run of the example's tests, recorded and played faster" className="border border-border bg-surface px-1.5 font-medium text-muted-foreground">Simulation</span>}
        {running && !simulation?.paused && <span className="live-dot inline-block h-2 w-2" style={{ background: RUN }} />}
        {simulation?.paused && running ? 'Paused' : what}
      </b>
      <span data-live="total" className="flex flex-wrap gap-x-3 tabular-nums">
        <span>{seconds(Math.max(0, (run.endedAt ?? clock ?? now) - run.startedAt))}</span>
        {t.running > 0 && <span>{t.running} running</span>}
        <b className="font-semibold">{t.passed} passed</b>
        {t.failed > 0 && <b style={{ color: BAD }}>{t.failed} failed</b>}
        {t.blocked > 0 && <span title="They didn't run, because a test above them failed">{t.blocked} blocked</span>}
        {t.waiting > 0 && <span className="text-muted-foreground">{running ? `${t.waiting} waiting` : `${t.waiting} not run`}</span>}
        {none > 0 && <span className="text-muted-foreground">{none} {none === 1 ? 'step has' : 'steps have'} no test yet</span>}
      </span>
      <span className="ml-auto flex items-center gap-1.5">
        {simulation && running && (
          <button onClick={() => pauseSimulation(!simulation.paused)} className={button}>
            {simulation.paused ? <Play size={12} /> : <Pause size={12} />} {simulation.paused ? 'Go on' : 'Pause'}
          </button>
        )}
        {simulation && !running && (
          <button onClick={() => void simulate(other)} className={button}>
            <Play size={12} /> {other === 'failed' ? 'Now see one test fail' : 'Now see all tests pass'}
          </button>
        )}
        {simulation && (
          <button onClick={() => void simulate(simulation.which)} title="From the beginning" className={button}>
            <RotateCcw size={12} /> Restart
          </button>
        )}
        {running ? (
          <button onClick={() => setFollow(!follow)} aria-pressed={follow} title="The view glides to the tests that are running" className={cn('flex items-center gap-1 border border-border px-2 py-1', follow ? 'bg-primary text-primary-foreground' : 'bg-surface hover:bg-muted')}>
            <LocateFixed size={12} /> Follow
          </button>
        ) : (
          <button onClick={shown ? hide : show} title={shown ? 'Back to the normal colours' : 'Colour the cards with this result'} className="flex items-center gap-1 border border-border bg-surface px-2 py-1 hover:bg-muted">
            {shown ? <EyeOff size={12} /> : <Eye size={12} />} {shown ? 'Hide' : 'Show on canvas'}
          </button>
        )}
        <button onClick={simulation ? () => void stopSimulation() : close} aria-label="Close the test view" title={simulation ? 'Back to where you were' : running ? 'Back to the normal view. The tests go on.' : 'Close. Later: More, "Last test run".'} className="border border-border bg-surface p-1.5 hover:bg-muted">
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
            <b className="ml-auto" style={{ color: t.s === 'passed' || t.s === 'running' ? RUN : t.s === 'failed' ? BAD : undefined }}>
              {t.s === 'blocked' ? (t.cause ? `didn't run: ${t.cause} failed` : "didn't run") : t.known ? 'known bug' : t.s}
            </b>
            {t.ms ? <span className="tabular-nums text-muted-foreground">{(t.ms / 1000).toFixed(1)} s</span> : null}
          </div>
          {t.error && !t.known && <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap border-l-2 pl-2 text-[11px]" style={{ borderColor: BAD }}>{t.error}</pre>}
        </div>
      ))}
    </div>
  );
}
