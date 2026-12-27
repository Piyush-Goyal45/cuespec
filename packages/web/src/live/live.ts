/**
 * PROTOTYPE of the live test view: three looks to choose from. It replays a recorded run; nothing is running.
 * Only there when the address ends in ?live
 */
import { create } from 'zustand';
import type { GraphNode } from '@cuespec/schema';
import { isPmNode } from '../flow/types';
import type { CanvasNode, PmEdge } from '../flow/types';
import recording from './recording.json';

export const LIVE = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('live');

export type State = 'waiting' | 'running' | 'passed' | 'failed' | 'blocked';
export type Look = 'card' | 'flow' | 'line';
export interface Mark {
  s: State;
  done: number;
  failed: number;
  total: number;
  /** a test is running this very moment (not: between two rows of a sheet) */
  now: boolean;
  /** why it is red or didn't run */
  why?: string;
}
export interface FlowBox {
  id: string;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  mark: Mark;
}

const SAVED_BY: Record<string, string> = { savedCustomer: 'E2E-01-009', savedRestaurant: 'E2E-04-001' };
const FAILS = 'E2E-10-001';
const all = recording as { id: string; title: string; start: number; end: number; gates: string[] }[];
const FAIL_AT = all.find((t) => t.id === FAILS)!.end;
export const LENGTH = Math.max(...all.map((t) => t.end)) + 1;

function behindTheFailure(): Set<string> {
  const out = new Set<string>([FAILS]);
  for (let n = 0; n !== out.size; ) {
    n = out.size;
    for (const t of all) if (t.gates.some((g) => out.has(g))) out.add(t.id);
  }
  out.delete(FAILS);
  return out;
}
const BLOCKED = behindTheFailure();

function testAt(id: string, at: number, broken: boolean): State | null {
  const t = all.find((x) => x.id === id);
  if (!t) return null;
  if (broken && BLOCKED.has(id)) return at >= FAIL_AT ? 'blocked' : 'waiting';
  if (at < t.start) return 'waiting';
  if (at < t.end) return 'running';
  return broken && id === FAILS ? 'failed' : 'passed';
}

const WHY_FAILED = 'Clicked "Save", but the dish never appeared in the menu.';
const WHY_BLOCKED = 'Not run: "Add a dish" failed, and this needs a dish first.';

function sum(states: State[]): Mark | null {
  if (!states.length) return null;
  const count = (s: State) => states.filter((x) => x === s).length;
  const done = count('passed') + count('failed');
  const s: State = count('failed')
    ? 'failed'
    : count('running') || (count('passed') && count('waiting'))
      ? 'running'
      : count('blocked')
        ? 'blocked'
        : count('waiting')
          ? 'waiting'
          : 'passed';
  return { s, done, failed: count('failed'), total: states.length, now: count('running') > 0, ...(s === 'failed' ? { why: WHY_FAILED } : s === 'blocked' ? { why: WHY_BLOCKED } : {}) };
}

/** What belongs to what on the map that is on the screen. Worked out once per map, not on every tick. */
interface Shape {
  own: Map<string, string[]>; // card -> its tests
  near: Map<string, string[]>; // card without tests -> the tests it leads to, or comes from
  flows: { id: string; title: string; cards: string[]; tests: string[] }[];
}
let shapeOf: { nodes: string; shape: Shape } | null = null;

function readShape(nodes: CanvasNode[], edges: PmEdge[]): Shape {
  const key = nodes.map((n) => n.id).join();
  if (shapeOf?.nodes === key) return shapeOf.shape;
  const cards = new Map<string, GraphNode>(nodes.filter(isPmNode).map((n) => [n.id, n.data.node]));
  const own = new Map<string, string[]>();
  for (const [id, n] of cards) {
    // a saved account is ready when the test that proves it has passed; one that is provided has no test
    if (n.type === 'credential') {
      if (SAVED_BY[n.key]) own.set(id, [SAVED_BY[n.key]!]);
    } else if ('specRef' in n && n.specRef) {
      const ids = String(n.specRef).split(',').map((s) => s.trim()).filter((s) => all.some((t) => t.id === s));
      if (ids.length) own.set(id, ids);
    }
  }
  const lines = edges.filter((e) => (e.data?.kind ?? 'flow') === 'flow' && !e.data?.dependency && !e.id.startsWith('link::'));
  const next = new Map<string, string[]>();
  const before = new Map<string, string[]>();
  for (const e of lines) {
    next.set(e.source, [...(next.get(e.source) ?? []), e.target]);
    before.set(e.target, [...(before.get(e.target) ?? []), e.source]);
  }
  const collect = (from: string, way: Map<string, string[]>, nearest: boolean) => {
    const out = new Set<string>();
    const seen = new Set([from]);
    const go = (id: string) => {
      for (const n of way.get(id) ?? []) {
        if (seen.has(n)) continue;
        seen.add(n);
        const mine = own.get(n);
        mine?.forEach((t) => out.add(t));
        if (!(nearest && mine)) go(n);
      }
    };
    go(from);
    return [...out];
  };
  const near = new Map<string, string[]>();
  for (const [id, n] of cards) {
    if (own.has(id)) continue;
    const tests = n.type === 'workflow-end' ? collect(id, before, true) : collect(id, next, n.type !== 'workflow-start');
    if (tests.length) near.set(id, tests);
  }
  // a flow = everything joined by lines, so two versions that share cards get one box
  const flows: Shape['flows'] = [];
  const taken = new Set<string>();
  for (const [id, n] of cards) {
    if (n.type !== 'workflow-start' || taken.has(id)) continue;
    const group: string[] = [];
    const todo = [id];
    while (todo.length) {
      const c = todo.pop()!;
      if (taken.has(c) || !cards.has(c)) continue;
      taken.add(c);
      group.push(c);
      todo.push(...(next.get(c) ?? []), ...(before.get(c) ?? []));
    }
    const tests = [...new Set(group.flatMap((c) => own.get(c) ?? []))];
    if (tests.length) flows.push({ id, title: n.workflowTitle, cards: group, tests });
  }
  for (const [id, n] of cards) if (n.type === 'credential' && SAVED_BY[n.key]) flows.push({ id, title: n.label ?? n.key, cards: [id], tests: [SAVED_BY[n.key]!] });
  const shape = { own, near, flows };
  shapeOf = { nodes: key, shape };
  return shape;
}

interface LiveState {
  look: Look;
  broken: boolean;
  at: number;
  playing: boolean;
  follow: boolean;
  started: boolean;
  cards: Record<string, Mark>;
  /** cards that only pass the light on: the start, the end, steps without a test */
  passing: Record<string, Mark>;
  flows: Record<string, Mark>;
  shape: Shape | null;
  total: Record<State, number>;
  set: (p: Partial<Pick<LiveState, 'look' | 'broken' | 'at' | 'playing' | 'follow' | 'started'>>) => void;
  draw: (nodes: CanvasNode[], edges: PmEdge[]) => void;
}

const same = (a: Mark | undefined, b: Mark) => a && a.s === b.s && a.done === b.done && a.total === b.total && a.now === b.now;

export const useLive = create<LiveState>((set, get) => ({
  look: 'card',
  broken: false,
  at: 0,
  playing: false,
  follow: true,
  started: false,
  cards: {},
  passing: {},
  flows: {},
  shape: null,
  total: { waiting: all.length, running: 0, passed: 0, failed: 0, blocked: 0 },
  set: (p) => set(p),
  draw: (nodes, edges) => {
    const { at, broken, cards: c0, passing: p0, flows: f0 } = get();
    const shape = readShape(nodes, edges);
    const markOf = (tests: string[]) => sum(tests.map((t) => testAt(t, at, broken)).filter((s): s is State => s !== null));
    // an untouched card keeps the same object, so that React draws only what changed
    const table = (entries: Iterable<[string, string[]]>, old: Record<string, Mark>) => {
      const out: Record<string, Mark> = {};
      let changed = false;
      for (const [id, tests] of entries) {
        const m = markOf(tests);
        if (!m) continue;
        out[id] = same(old[id], m) ? old[id]! : m;
        if (out[id] !== old[id]) changed = true;
      }
      return changed || Object.keys(out).length !== Object.keys(old).length ? out : old;
    };
    const total: LiveState['total'] = { waiting: 0, running: 0, passed: 0, failed: 0, blocked: 0 };
    for (const t of all) total[testAt(t.id, at, broken)!] += 1;
    set({ shape, total, cards: table(shape.own, c0), passing: table(shape.near, p0), flows: table(shape.flows.map((f) => [f.id, f.tests] as [string, string[]]), f0) });
  },
}));
