/**
 * WATCH TESTS RUNNING, on the website: no tests run there, so it plays a real run of the example's tests, recorded in
 * tools/demo/runs/. The live view gets it exactly as it gets a run on somebody's own computer, only faster.
 * Nothing of the visitor's is changed, and at the end they are back where they were.
 */
import { runOf } from '../../../../tools/run/live-events.mjs';
import { theMap } from '../components/flyTo';
import { useCompareStore } from '../store/compareStore';
import { useGraphStore } from '../store/graphStore';
import { useSpaces } from '../store/spaces';
import { showRun, useLive } from './live';

export type Case = 'passed' | 'failed';
/** Times as fast as it was. */
const SPEED: Record<Case, number> = { passed: 3, failed: 2 };
const RUNS = { passed: () => import('../../../../tools/demo/runs/passed.json'), failed: () => import('../../../../tools/demo/runs/failed.json') };

type Recorded = { t: number } & Record<string, unknown>;
type Place = { activeCanvas: string | null; activeId: string | null; viewMode: 'single' | 'all'; view: { x: number; y: number; zoom: number } | undefined };

let timer = 0;
let number = 0;
let place: Place | null = null;
let unwatch: (() => void)[] = [];

function quit(): void {
  window.clearInterval(timer);
  unwatch.forEach((off) => off());
  unwatch = [];
}

export async function simulate(which: Case): Promise<void> {
  const mine = ++number;
  quit();
  const { default: recorded } = (await RUNS[which]()) as unknown as { default: Recorded[] };
  if (mine !== number) return; // somebody chose the other one meanwhile
  const G = useGraphStore.getState;
  place ??= { activeCanvas: G().activeCanvas, activeId: G().activeId, viewMode: G().viewMode, view: theMap.flow?.getViewport() };
  if (G().activeCanvas !== 'web') await G().selectCanvas('web');
  if (G().viewMode !== 'all') await G().setViewMode('all');
  if (mine !== number) return;

  const began = Date.now();
  const run = `simulation-${mine}`;
  const events = recorded.map(({ t, ...e }) => ({ run, at: began + t * 1000, pid: 0, by: 'simulation', ...e }));
  const end = recorded.at(-1)!.t;
  let at = 0;
  let last = performance.now();
  let told = -1;
  const step = () => {
    const now = performance.now();
    // a page in the background, or a computer that slept: go on from here, don't jump
    if (!useLive.getState().simulation?.paused) at = Math.min(end, at + (Math.min(now - last, 400) / 1000) * SPEED[which]);
    last = now;
    const n = recorded.filter((e) => e.t <= at).length;
    useLive.setState({ clock: began + at * 1000 });
    if (n !== told) showRun(runOf(events.slice(0, n), () => true), { first: told < 0 });
    told = n;
    if (at >= end) window.clearInterval(timer);
  };
  useLive.setState({ simulation: { which, paused: false }, follow: true });
  step();
  timer = window.setInterval(step, 100);
  // comparing, a tutorial or another file: then this makes room
  unwatch = [useCompareStore.subscribe((s) => s.open && void stopSimulation(false)), useSpaces.subscribe((s, p) => s.current !== p.current && void stopSimulation(false))];
}

export const pauseSimulation = (paused: boolean): void => {
  const { simulation } = useLive.getState();
  if (simulation) useLive.setState({ simulation: { ...simulation, paused } });
};

/** Over. `back`: to the section and the place on the map where the visitor was. */
export async function stopSimulation(back = true): Promise<void> {
  if (!useLive.getState().simulation) return;
  number += 1;
  quit();
  useLive.getState().close();
  useLive.setState({ simulation: null, clock: null, run: null });
  const was = place;
  place = null;
  if (!back || !was) return;
  const G = useGraphStore.getState;
  if (G().activeCanvas !== was.activeCanvas && was.activeCanvas) await G().selectCanvas(was.activeCanvas);
  if (was.viewMode === 'single' && was.activeId) await G().selectSection(was.activeId);
  // after the map has fitted itself to what it shows now
  window.setTimeout(() => was.view && void theMap.flow?.setViewport(was.view, { duration: 400 }), 120);
}
