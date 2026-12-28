/**
 * LIVE TESTS, the thinking part: which card stands for which tests, and what a card shows. No screen here, so that
 * tools/canvas/selftest.ts can check it.
 */
import type { GraphNode } from '@cuespec/schema';
import type { LiveRun, TestState } from '../../../../tools/run/live-file.mjs';

/**
 * out  = its test isn't part of this run
 * none = designed, but nobody has written a test
 */
export type State = Exclude<TestState, 'skipped'> | 'out' | 'none';
export interface Mark {
  s: State;
  done: number;
  failed: number;
  total: number;
  /** a test is running this very moment (not: between two rows of a data sheet) */
  now: boolean;
  /** only the way to the cards with the tests, or their result: it gets the colour, and no light runs round it */
  way?: boolean;
  /** a step on that way ("open the page"): the tests below did it, so it gets a check mark like any other step */
  step?: boolean;
  /** a saved account whose test has passed */
  saved?: boolean;
}
export interface FlowOnMap {
  id: string;
  title: string;
  cards: string[];
  tests: string[];
  /** the flows that go on with what this one leaves behind, also by way of a saved account */
  feeds: string[];
}
export interface Shape {
  /** card -> its own tests */
  own: Map<string, string[]>;
  /** card without a test -> the tests it leads to */
  way: Map<string, string[]>;
  /** the end of a flow, or a saved account -> the tests that prove it */
  after: Map<string, string[]>;
  /** the saved accounts among those */
  accounts: Set<string>;
  /** steps that should have a test and don't */
  none: Set<string>;
  /** the steps among the cards in `way` (the others are starts) */
  steps: Set<string>;
  flows: FlowOnMap[];
}

export interface MapSection {
  id: string;
  nodes: GraphNode[];
  edges: { source: string; target: string; kind?: string }[];
}

const isStep = (n: GraphNode) => n.type === 'action' || n.type === 'looper';
const idsOf = (n: GraphNode) => ('specRef' in n && n.specRef ? String(n.specRef).split(',').map((s) => s.trim()).filter(Boolean) : []);

export function readShape(sections: MapSection[]): Shape {
  const shape: Shape = { own: new Map(), way: new Map(), after: new Map(), accounts: new Set(), none: new Set(), steps: new Set(), flows: [] };
  const proof = new Map<string, string[]>(); // state -> the tests that prove it
  const needs = new Map<string, string[]>(); // flow -> states it starts from
  const leaves = new Map<string, string[]>(); // flow -> states it ends with
  for (const { id: section, nodes, edges } of sections) {
    const name = (id: string) => `${section}::${id}`;
    const node = new Map(nodes.map((n) => [n.id, n]));
    const next = new Map<string, string[]>();
    const before = new Map<string, string[]>();
    for (const e of edges) {
      if ((e.kind ?? 'flow') !== 'flow') continue;
      next.set(e.source, [...(next.get(e.source) ?? []), e.target]);
      before.set(e.target, [...(before.get(e.target) ?? []), e.source]);
    }
    const nearest = (from: string, to: Map<string, string[]>) => {
      const found = new Set<string>();
      const seen = new Set([from]);
      const go = (at: string) => {
        for (const id of to.get(at) ?? []) {
          const n = node.get(id);
          if (!n || seen.has(id)) continue;
          seen.add(id);
          const mine = isStep(n) ? idsOf(n) : [];
          if (mine.length) mine.forEach((t) => found.add(t));
          else go(id);
        }
      };
      go(from);
      return [...found];
    };
    for (const n of nodes) {
      const mine = isStep(n) ? idsOf(n) : [];
      const reach = n.type === 'action' && !n.kind;
      if (mine.length && 'status' in n && n.status === 'coded') shape.own.set(name(n.id), mine);
      else if (isStep(n) && !reach) shape.none.add(name(n.id));
      else if (isStep(n) || n.type === 'workflow-start') {
        shape.way.set(name(n.id), nearest(n.id, next));
        if (isStep(n)) shape.steps.add(name(n.id));
      }
      else if (n.type === 'workflow-end') {
        const tests = nearest(n.id, before);
        shape.after.set(name(n.id), tests);
        for (const h of n.produces ?? []) proof.set(h, [...(proof.get(h) ?? []), ...tests]);
      }
    }
    // one box for everything that hangs together: versions that share cards are one flow on the map
    const taken = new Set<string>();
    for (const n of nodes) {
      if (n.type !== 'workflow-start' || taken.has(n.id)) continue;
      const cards: string[] = [];
      const todo = [n.id];
      while (todo.length) {
        const id = todo.pop()!;
        if (taken.has(id) || !node.has(id)) continue;
        taken.add(id);
        cards.push(id);
        todo.push(...(next.get(id) ?? []), ...(before.get(id) ?? []));
      }
      const tests = [...new Set(cards.flatMap((c) => shape.own.get(name(c)) ?? []))];
      if (!tests.length) continue;
      const states = (what: 'requires' | 'produces') => cards.flatMap((c) => (node.get(c) as { requires?: string[]; produces?: string[] })[what] ?? []);
      shape.flows.push({ id: name(n.id), title: n.workflowTitle, cards: cards.map(name), tests, feeds: [] });
      needs.set(name(n.id), states('requires'));
      leaves.set(name(n.id), states('produces'));
    }
  }
  for (const { id: section, nodes } of sections)
    for (const n of nodes) {
      const tests = n.type === 'credential' ? (n.requires ?? []).flatMap((h) => proof.get(h) ?? []) : [];
      if (!tests.length) continue;
      shape.after.set(`${section}::${n.id}`, tests);
      shape.accounts.add(`${section}::${n.id}`);
    }
  // a saved account hands on what it was made from
  const saved = sections.flatMap((s) => s.nodes).flatMap((n) => (n.type === 'credential' ? [{ from: n.requires ?? [], to: n.produces ?? [] }] : []));
  for (const f of shape.flows) {
    const has = new Set(leaves.get(f.id));
    for (const { from, to } of saved) if (from.some((h) => has.has(h))) to.forEach((h) => has.add(h));
    f.feeds = shape.flows.filter((g) => g.id !== f.id && needs.get(g.id)!.some((h) => has.has(h))).map((g) => g.id);
  }
  return shape;
}

/** Everything below a flow, the nearest first. */
export function below(flows: FlowOnMap[], from: string): string[] {
  const byId = new Map(flows.map((f) => [f.id, f]));
  const out = [from];
  for (const id of out) for (const next of byId.get(id)?.feeds ?? []) if (!out.includes(next)) out.push(next);
  return out.slice(1);
}

/** So long the map waits at a flow that is done for the flow it feeds. */
export const PATIENCE = 6000;
/**
 * FOLLOW: which flow to look at next. It goes the way the results go, from a flow to a flow it feeds, so that one sees how one
 * thing leads to the next. Of several it takes the one that most others depend on. Only when nothing below comes for a while
 * does it look elsewhere. `idle` = for how long the flow we are at has been done.
 */
export function nextFlow(flows: FlowOnMap[], marks: Record<string, Mark>, at: string | null, idle: number): string | null {
  const many = new Map(flows.map((f) => [f.id, below(flows, f.id).length]));
  const most = (ids: string[]) => [...ids].sort((a, b) => many.get(b)! - many.get(a)!)[0] ?? null;
  const running = flows.filter((f) => marks[f.id]?.now).map((f) => f.id);
  if (at === null) return most(running);
  if (marks[at]?.s === 'running') return at;
  const next = flows.find((f) => f.id === at)?.feeds.filter((id) => running.includes(id)) ?? [];
  if (next.length) return most(next);
  const further = below(flows, at);
  const later = further.find((id) => running.includes(id));
  if (later) return later;
  if (idle < PATIENCE && further.some((id) => marks[id]?.s === 'waiting')) return at;
  return most(running) ?? at;
}

const NOTHING: Omit<Mark, 's'> = { done: 0, failed: 0, total: 0, now: false };

/** Several tests as one: red as soon as one is red, green only when all are. */
export function sum(run: LiveRun, tests: string[]): Mark {
  const all = tests.flatMap((t) => (run.tests[t] ? [run.tests[t]] : []));
  const count = (s: TestState) => all.filter((t) => t.s === s).length;
  const [running, passed, waiting, blocked, skipped] = [count('running'), count('passed'), count('waiting'), count('blocked'), count('skipped')];
  const failed = all.filter((t) => t.s === 'failed').length;
  const ran = all.length - skipped;
  if (!ran) return { ...NOTHING, s: 'out' };
  const over = run.endedAt !== null;
  const s: State = failed ? 'failed' : running || (passed && waiting && !over) ? 'running' : passed ? 'passed' : blocked ? 'blocked' : over ? 'out' : 'waiting';
  return { s, done: passed + failed, failed, total: ran, now: running > 0 };
}

/** What every card of this map shows. */
export function marksOf(run: LiveRun, shape: Shape): Record<string, Mark> {
  const out: Record<string, Mark> = {};
  for (const [id, tests] of shape.own) out[id] = sum(run, tests);
  for (const id of shape.none) out[id] = { ...NOTHING, s: 'none' };
  for (const [id, tests] of shape.way) {
    // the way there worked as soon as one test got through it; with only reds below, nobody can say
    const m = sum(run, tests);
    const passed = tests.some((t) => run.tests[t]?.s === 'passed');
    out[id] = { ...m, way: true, ...(shape.steps.has(id) ? { step: true } : {}), s: passed ? 'passed' : m.now ? 'running' : m.s === 'failed' || m.s === 'running' ? 'waiting' : m.s };
  }
  for (const [id, tests] of shape.after) {
    const m = sum(run, tests.slice(0, 1)); // the first one is the normal case, and it decides
    out[id] = { ...m, now: false, way: true, ...(m.s === 'passed' && shape.accounts.has(id) ? { saved: true } : {}), s: m.s === 'failed' ? 'blocked' : m.s === 'running' ? 'waiting' : m.s };
  }
  return out;
}

export function totals(run: LiveRun): Record<Exclude<TestState, never>, number> {
  const t = { waiting: 0, running: 0, passed: 0, failed: 0, blocked: 0, skipped: 0 };
  for (const { s } of Object.values(run.tests)) t[s] += 1;
  return t;
}

/** Is there something a person should look at? */
export const needsLook = (run: LiveRun) => Object.values(run.tests).some((t) => (t.s === 'failed' && !t.known) || t.s === 'blocked');

/**
 * What a new picture of the run means for the screen. `open` = the bar is there, `colours` = the map shows the tests.
 *   running               both
 *   just over, all well   the bar stays; the colours stay a moment and `fade`
 *   just over, a red      both stay until somebody closes them
 *   the page was opened   nothing: an old result never comes up by itself (it is under More, "Last test run")
 */
export function screenFor(before: { runId: string | null; running: boolean; open: boolean; colours: boolean }, run: LiveRun | null, how: { first: boolean; closed: string | null }): { open: boolean; colours: boolean; fade: boolean } {
  const nothing = { open: false, colours: false, fade: false };
  if (!run || run.id === how.closed) return nothing;
  if (run.endedAt === null) return before.runId === run.id && before.open ? { open: true, colours: before.colours, fade: false } : { open: true, colours: true, fade: false };
  if (how.first) return nothing;
  const justOver = before.runId !== run.id || before.running;
  if (!justOver) return { open: before.open, colours: before.colours, fade: false };
  // a run so short that it was over before we looked shows its colours too
  const colours = before.runId === run.id ? before.colours : true;
  return { open: true, colours: needsLook(run) || colours, fade: !needsLook(run) && colours };
}
