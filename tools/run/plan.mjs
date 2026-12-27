/**
 * THE RUN PLAN — which tests may start when, read from the canvas. Pure code: no files, no processes.
 *
 * The canvas already says what depends on what: a workflow's start `requires` a state, another workflow's end
 * `produces` it. The GATE of a state is the test of the step right before that end (the first id in its specRef):
 * the one test that proves the state can be reached. Inside a workflow the lines say the same: a step waits for the
 * step above it. The rules (docs/05, "Running tests in parallel"):
 *
 *   1. A test waits for the step above it in its own workflow, and for the gates of the states its workflow requires.
 *      Never for unrelated tests.
 *   2. Gate passed  -> everything waiting only on it may run, all together.
 *   3. Gate failed  -> everything behind it is BLOCKED: not run, not red.
 *   4. A variant that fails (a declined card) blocks nobody: nobody inherits its state.
 *   5. A state several workflows can produce is reached when ONE of them passes, blocked when none can.
 *   6. A parent with no test yet can't gate. Its own parents are used instead, and the plan says so.
 *   7. A Store is filled by the test that proves the state it `requires` (that test saves the account it made), so its
 *      users wait for that test. If a filler test's title names the Store's key, its users wait for the filler instead,
 *      and the filler for the workflows that build what it saves.
 *   8. Playwright's own project `dependencies` still hold: a setup project gates every test of the projects that name
 *      it. (The filler project is the exception: the canvas knows better, so it gates only tests that aren't on it.)
 *   9. A step with a data sheet finishes all its rows before anything below it starts, but only its FIRST row (the normal
 *      case) can block what is below. A small red row stays red and stops nobody.
 */

import { flowsWithoutTests, linesNotPassedOn } from '../canvas/gaps.mjs';

/** Tests in this file share a setup or an order, so the file is one unit: it can't be split over workers. */
export function isOrdered(source) {
  // Drop comments, but walk over strings: the glob '**/api/*' in a string looks like the start of one.
  const code = source.replace(/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/.*/g, (_, text) => text ?? '');
  return /describe\.serial\b|mode:\s*['"]serial['"]|\btest\.beforeAll\s*\(/.test(code);
}

/** Independent tests of one file per process. Smaller = better spread, but each process costs ~2 s to start. */
const PIECE = 4;

const list = (v) => String(v ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const uniq = (a) => [...new Set(a)];
const plain = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, ''); // "Forkful cast" and "forkfulCast" are the same name
/** Does a title name this key, as whole words? ("broadcast" doesn't name the Store `cast`.) */
const names = (title, key) => {
  const words = title.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return words.some((_, i) => {
    for (let j = i, joined = ''; j < words.length && joined.length < key.length; j += 1) if ((joined += words[j]) === key) return true;
    return false;
  });
};

/**
 * @param graphs  [{ canvas, section, graph }]
 * @param tests   [{ key, id, title, file, project, tags: string[], fill: boolean }]  key = id, or file + title
 * @param sources Map(file -> source text)
 * @param select  test ids, file path parts or project names; empty = everything
 * @param gate    false = ignore the canvas and start everything at once (used to measure worker counts)
 * @param deps    { project: [projects it depends on] }, from the Playwright config
 * @param phoneIds ids of web + phone tests: they exist, but the orchestration engine runs them, not this runner
 */
export function buildPlan({ graphs, tests, sources = new Map(), select = [], gate = true, ignoreGates = [], deps = {}, phoneIds = new Set() }) {
  const known = new Map(); // key -> tests (one per Playwright project)
  for (const t of tests) known.set(t.key, [...(known.get(t.key) ?? []), t]);
  const fillKeys = tests.filter((t) => t.fill).map((t) => t.key);
  const notes = [];

  /** The test keys a node points at: ids, or a spec file path. Unwritten ones are left out. */
  const refs = (node) =>
    uniq(
      list(node.specRef).flatMap((r) =>
        /\.(ts|js|mjs)$/.test(r)
          ? tests.filter((t) => t.file.endsWith(r.replace(/^.*?specs\//, ''))).map((t) => t.key)
          : known.has(r) ? [r] : [],
      ),
    );

  // ---- 1. read the canvas into units (a workflow start, or a Store) and the producers of every state ----
  const units = new Map(); // unit id -> { id, label, requires: ['canvas|state'], store?: { keys } }
  const producers = new Map(); // 'canvas|state' -> [{ unit, gates: [key], label, unwritten }]
  const unitsOf = new Map(); // test key -> Set(unit id)
  const elsewhere = new Set(); // ids marked coded on the canvas that this suite doesn't have (phone flows)
  const produce = (canvas, states, p) => {
    for (const s of states ?? []) {
      const k = `${canvas}|${s}`;
      producers.set(k, [...(producers.get(k) ?? []), p]);
    }
  };

  // Which filler fills which Store. If a title names two keys and one contains the other, the longer one is meant.
  const storeKeys = uniq(graphs.flatMap(({ graph }) => graph.nodes.filter((n) => n.type === 'credential').map((n) => plain(n.key))));
  const fillsStore = (t, key) => {
    const named = storeKeys.filter((k) => names(t.title, k));
    return named.includes(plain(key)) && !named.some((k) => k !== plain(key) && k.includes(plain(key)));
  };
  /** Every row of a data sheet: what is below waits until all of them are done (rule 9). */
  const rowsOf = (nodes) => uniq(nodes.filter((n) => n.type === 'looper').flatMap(refs));
  /** The test that proves the state a step leaves: its FIRST id. Later ids are extra outcomes (known bugs). */
  const proof = (node) => {
    const first = list(node.specRef)[0];
    return first ? refs({ specRef: first }).slice(0, 1) : [];
  };

  for (const { canvas, section, graph } of graphs) {
    const node = new Map(graph.nodes.map((n) => [n.id, n]));
    const into = new Map();
    for (const e of graph.edges) {
      if ((e.kind ?? 'flow') === 'flow') into.set(e.target, [...(into.get(e.target) ?? []), e.source]);
    }
    const isCase = (n) => n.type === 'action' || n.type === 'looper';
    /** Walk backwards from a node: the starts behind it, and the nearest steps that own a test. */
    const behind = (id) => {
      const starts = new Set();
      const cases = [];
      let direct = false; // a way from the start with no tested step on it
      const seen = new Set();
      const walk = (from, near) => {
        for (const src of into.get(from) ?? []) {
          const n = node.get(src);
          const mark = `${src}|${near}`;
          if (!n || seen.has(mark)) continue;
          seen.add(mark);
          if (n.type === 'workflow-start') {
            starts.add(n.id);
            direct ||= near;
            continue; // a start is the edge of its workflow: never walk into the one before it
          }
          const own = near && isCase(n) && n.specRef;
          if (own) cases.push(n);
          walk(src, near && !own);
        }
      };
      walk(id, true);
      return { starts: [...starts], cases, direct };
    };
    const uid = (id) => `${canvas}/${section}/${id}`;
    /**
     * The unit "after the step above", shared by every step below the same one. Several steps above = several ways to get
     * here, and one that passes is enough. A step above without a test yet is looked through, like a parent workflow.
     */
    const below = (n) => {
      const { cases, direct } = behind(n.id);
      const above = cases.filter((c) => c.id !== n.id);
      if (!above.length || direct) return null; // the start itself leads here: a "try again" line back up is no reason to wait
      const name = above.map((c) => c.id).sort().join('+');
      const id = uid(`below:${name}`);
      if (units.has(id)) return id;
      const h = `${canvas}|below ${section}/${name}`;
      units.set(id, { id, label: `below ${name}`, requires: [h] });
      producers.set(h, above.map((c) => ({ unit: below(c), gates: proof(c), rows: rowsOf([c]), label: `card ${c.id}`, unwritten: proof(c).length ? [] : list(c.specRef).slice(0, 1), step: c.id })));
      return id;
    };

    for (const n of graph.nodes) {
      if (n.type === 'workflow-start') {
        units.set(uid(n.id), {
          id: uid(n.id),
          label: `${n.workflowTitle} v${n.version}`,
          requires: (n.requires ?? []).map((s) => `${canvas}|${s}`),
        });
      }
      if (n.type === 'credential') {
        const label = `Store ${n.key}`;
        const built = (n.requires ?? []).length > 0; // no `requires` = provided by the environment, nothing to build
        const gates = built ? uniq(tests.filter((t) => t.fill && fillsStore(t, n.key)).map((t) => t.key)) : [];
        units.set(uid(n.id), {
          id: uid(n.id),
          label,
          requires: (n.requires ?? []).map((s) => `${canvas}|${s}`),
          store: true,
        });
        for (const g of gates) unitsOf.set(g, (unitsOf.get(g) ?? new Set()).add(uid(n.id)));
        produce(canvas, n.produces, { unit: uid(n.id), gates, label, provided: !built, store: true });
      }
    }
    for (const n of graph.nodes) {
      if (isCase(n) && n.specRef) {
        const { starts } = behind(n.id);
        for (const id of list(n.specRef)) if (n.status === 'coded' && !known.has(id) && !/\.\w+$/.test(id)) elsewhere.add(id);
        const own = uid(n.id);
        const after = below(n);
        // a step that itself needs a state is its own unit on top of its workflow's
        if (n.requires?.length) units.set(own, { id: own, label: n.label ?? n.action, requires: n.requires.map((s) => `${canvas}|${s}`) });
        for (const key of refs(n)) {
          const set = unitsOf.get(key) ?? new Set();
          for (const s of starts) set.add(uid(s));
          if (after) set.add(after);
          if (n.requires?.length) set.add(own);
          unitsOf.set(key, set);
        }
      }
      const makes = n.type === 'workflow-end' || (isCase(n) && n.produces?.length);
      if (!makes || !n.produces?.length) continue;
      const { starts, cases } = behind(n.id);
      const near = isCase(n) ? (n.specRef ? [n] : []) : cases;
      const golden = near.filter((c) => c.kind === 'golden');
      const steps = golden.length ? golden : near;
      const label = node.get(starts[0])?.workflowTitle ? `${node.get(starts[0]).workflowTitle} v${n.version ?? node.get(starts[0]).version}` : `${section}/${n.id}`;
      const p = {
        gates: uniq(steps.flatMap(proof)),
        rows: rowsOf(steps),
        label,
        // never fall through to a later id: that would quietly make a known-bug test the gate
        unwritten: uniq(steps.filter((c) => !proof(c).length).map((c) => list(c.specRef)[0])),
      };
      for (const s of starts.length ? starts : [null]) produce(canvas, n.produces, { ...p, unit: s ? uid(s) : null });
    }
  }

  // ---- 2. alternatives must never lead back to where they started ----
  // A rejected application can be resubmitted, which puts it "in review" again: that state has two producers, and
  // one of them comes AFTER the workflow that needs it. Give each unit its distance from "runnable from nothing",
  // and inside a loop keep only the producers that are closer to the start than the unit asking.
  const level = new Map([...units.keys()].map((u) => [u, Infinity]));
  const levelOf = (p) => (p.unit ? level.get(p.unit) ?? 0 : 0);
  for (let changed = true; changed; ) {
    changed = false;
    for (const u of units.values()) {
      const l = u.requires.reduce((max, h) => {
        const ps = producers.get(h);
        return Math.max(max, ps ? Math.min(...ps.map(levelOf)) + 1 : 0);
      }, 0);
      if (l < level.get(u.id)) {
        level.set(u.id, l);
        changed = true;
      }
    }
  }
  const loop = loops(units, producers);
  const usable = (u, h) =>
    (producers.get(h) ?? []).filter((p) => !p.unit || loop.get(p.unit) !== loop.get(u.id) || level.get(p.unit) < level.get(u.id));

  // ---- 3. the question the scheduler asks: may this test start? ----
  const forgiven = new Set(ignoreGates);
  const none = new Set();
  const and = (parts) =>
    parts.find((r) => r.s === 'fail') ?? parts.find((r) => r.s === 'wait') ?? parts.find((r) => r.s === 'pass') ?? { s: 'open' };
  const or = (parts) =>
    parts.find((r) => r.s === 'pass') ?? parts.find((r) => r.s === 'wait') ?? parts.find((r) => r.s === 'fail') ?? { s: 'open' };
  /** Tests of the projects this test's project depends on (see rule 8). */
  const projectTests = new Map();
  for (const t of tests) projectTests.set(t.project, [...(projectTests.get(t.project) ?? []), t]);
  const setupMemo = new Map();
  const setupOf = (key) => {
    if (!setupMemo.has(key)) {
      const needed = (known.get(key) ?? []).flatMap((t) => (deps[t.project] ?? []).flatMap((d) => projectTests.get(d) ?? []));
      setupMemo.set(key, uniq(needed.filter((t) => !t.fill || (gate && !unitsOf.get(key)?.size)).map((t) => t.key)).filter((k) => k !== key));
    }
    return setupMemo.get(key);
  };

  const chosen = new Set(); // the tests of this run, filled in step 4
  /** state: Map(key -> 'passed' | 'failed' | 'blocked' | 'skipped'). Returns { s: pass | open | wait | fail, by }. */
  function ready(keys, state, past = none) {
    const self = new Set(keys);
    const memo = new Map();
    const gateState = (k) => {
      if (self.has(k) || past.has(k)) return { s: 'pass' }; // a journey test that passes through its own gate
      const r = state.get(k);
      if (r === undefined) return { s: 'wait', by: k };
      if (r === 'passed' || forgiven.has(k)) return { s: 'pass' };
      return r === 'skipped' ? { s: 'open' } : { s: 'fail', by: k };
    };
    const unit = (id) => {
      if (memo.has(id)) return memo.get(id);
      const u = units.get(id);
      const r = and(u.requires.map((h) => or(usable(u, h).map(producer))));
      memo.set(id, r);
      return r;
    };
    const producer = (p) => {
      if (p.provided) return { s: 'pass' }; // it exists already, so another way that fails doesn't matter
      if (p.gates.length) {
        const r = and(p.gates.map(gateState));
        if (r.s === 'fail' || r.s === 'wait' || p.gates.every((g) => self.has(g) || past.has(g))) return r;
        const row = p.rows?.find((k) => chosen.has(k) && !self.has(k) && !state.has(k));
        return row ? { s: 'wait', by: row } : r;
      }
      return p.unit ? unit(p.unit) : { s: 'open' };
    };
    return and([...keys.flatMap(setupOf).map(gateState), ...(gate ? keys.flatMap((k) => [...(unitsOf.get(k) ?? [])]).map(unit) : [])]);
  }
  const readiness = (task, state) => ready(task.keys, state, task.past);

  /** Every gate a test waits for directly (looking through parents that have no test yet). */
  const gateMemo = new Map();
  const gatesOfUnit = (id) => {
    if (gateMemo.has(id)) return gateMemo.get(id);
    const u = units.get(id);
    const out = uniq(u.requires.flatMap((h) => usable(u, h).flatMap((p) => (p.provided ? [] : p.gates.length ? p.gates : p.unit ? gatesOfUnit(p.unit) : []))));
    gateMemo.set(id, out);
    return out;
  };
  const gatesOf = (key) => uniq([...setupOf(key), ...(gate ? [...(unitsOf.get(key) ?? [])].flatMap(gatesOfUnit) : [])]).filter((g) => g !== key);

  /** The same, as a sentence: every group must be met, and one gate of a group is enough. For showing, not deciding. */
  const needMemo = new Map();
  const needsOfUnit = (id) => {
    if (needMemo.has(id)) return needMemo.get(id);
    const u = units.get(id);
    const out = u.requires.flatMap((h) => {
      const ps = usable(u, h).filter((p) => !p.provided);
      const ways = ps.map((p) => (p.gates.length ? p.gates.map((g) => [g]) : p.unit ? needsOfUnit(p.unit) : []));
      const real = ways.filter((w) => w.length);
      return real.length === 1 ? real[0] : real.length ? [uniq(real.flat(2))] : [];
    });
    needMemo.set(id, out);
    return out;
  };
  const needsOf = (keys, past = none) => {
    const groups = new Map();
    for (const g of keys.flatMap(setupOf)) if (!keys.includes(g) && !past.has(g)) groups.set(g, [g]);
    for (const u of gate ? keys.flatMap((k) => [...(unitsOf.get(k) ?? [])]) : []) {
      for (const g of needsOfUnit(u)) if (!g.some((x) => keys.includes(x) || past.has(x))) groups.set([...g].sort().join('|'), [...g].sort());
    }
    return [...groups.values()];
  };

  // ---- 4. choose the tests, always with the gates above them ----
  const wanted = select.length
    ? tests.filter((t) => select.some((s) => s === t.id || s === t.project || (/[\\/.]/.test(s) && t.file.includes(s.replace(/\\/g, '/'))))).map((t) => t.key)
    : tests.filter((t) => gate || !t.fill).map((t) => t.key);
  const unknownSelectors = select.filter((s) => !tests.some((t) => s === t.id || s === t.project || (/[\\/.]/.test(s) && t.file.includes(s.replace(/\\/g, '/')))));
  // A file whose tests share an order or a setup, fill Stores, or have no id to pick them by, is one unit: one process,
  // and never a part of it. Step 3 of a journey means nothing without steps 1 and 2.
  const inFile = new Map();
  for (const t of tests) inFile.set(t.file, [...(inFile.get(t.file) ?? []), t]);
  const ordered = new Map([...inFile].map(([f, ts]) => [f, ts[0].fill || isOrdered(sources.get(f) ?? '')]));
  const oneUnit = (f) => ordered.get(f) || inFile.get(f).some((t) => !t.id);
  const added = new Set();
  const take = (k, asGate) => {
    if (chosen.has(k)) return;
    chosen.add(k);
    if (asGate) added.add(k);
    for (const g of gatesOf(k)) take(g, true);
    for (const t of known.get(k)) if (oneUnit(t.file)) for (const x of inFile.get(t.file)) take(x.key, true);
  };
  for (const k of wanted) take(k, false);
  for (const k of wanted) added.delete(k);

  // ---- 5. cut the work into tasks: one Playwright process each ----
  const isGate = new Set([...chosen].flatMap(gatesOf));
  // The rows of a data sheet: which gate each belongs to. What is below waits for all of them, so they are as urgent as it.
  const sheetGates = new Map();
  const rowsBeside = new Map(); // gate -> the other rows of its sheet, in this run
  for (const ps of producers.values())
    for (const p of ps)
      if (p.rows?.length)
        for (const g of p.gates.filter((k) => isGate.has(k) && p.rows.includes(k))) {
          const rows = p.rows.filter((k) => chosen.has(k));
          for (const k of rows) sheetGates.set(k, uniq([...(sheetGates.get(k) ?? []), g]));
          if (rows.length > 1) rowsBeside.set(g, rows.filter((k) => k !== g));
        }
  const followers = new Map([...isGate].map((g) => [g, new Set()]));
  for (const k of chosen) {
    const seen = new Set();
    const up = (x) => {
      for (const g of gatesOf(x)) {
        if (seen.has(g)) continue;
        seen.add(g);
        followers.get(g)?.add(k);
        up(g);
      }
    };
    up(k);
  }
  const byFile = new Map();
  for (const t of tests) {
    if (!chosen.has(t.key)) continue;
    const k = `${t.project}|${t.file}`;
    byFile.set(k, [...(byFile.get(k) ?? []), t]);
  }
  const tasks = [];
  const addTask = (ts, extra) => {
    const keys = uniq(ts.map((t) => t.key));
    tasks.push({
      n: tasks.length + 1,
      project: ts[0].project,
      file: ts[0].file,
      keys,
      tests: ts,
      past: none,
      serial: ts.some((t) => t.tags.includes('serial')),
      priority: new Set(keys.flatMap((k) => [k, ...(sheetGates.get(k) ?? [])]).flatMap((k) => [...(followers.get(k) ?? [])])).size,
      ...extra,
    });
  };
  for (const ts of byFile.values()) {
    if (oneUnit(ts[0].file)) {
      addTask(ts, { ordered: ordered.get(ts[0].file), whole: true });
      continue;
    }
    // Only tests that wait for exactly the same things share a process: nobody waits for a neighbour's parent.
    const groups = new Map();
    for (const t of ts) {
      const g = `${[...(unitsOf.get(t.key) ?? [])].sort().join('+')}|${setupOf(t.key).join('+')}|${t.tags.includes('serial')}`;
      groups.set(g, (groups.get(g) ?? new Map()).set(t.key, [...(groups.get(g)?.get(t.key) ?? []), t]));
    }
    for (const byKey of groups.values()) {
      // a gate runs alone, because it frees others; not one of a data sheet, because they wait for its other rows anyway
      const alone = (k) => isGate.has(k) && !rowsBeside.has(k);
      for (const [k, same] of byKey) if (alone(k)) addTask(same, { ordered: false });
      const rest = [...byKey].filter(([k]) => !alone(k)).map(([, same]) => same);
      // small pieces, so a worker that comes free later can still take some of a long file
      for (let i = 0; i < rest.length; i += PIECE) addTask(rest.slice(i, i + PIECE).flat(), { ordered: false });
    }
  }

  // Two files can need each other although the canvas has no loop: file 1 holds A and (later, in order) B, file 2 holds
  // C, C needs A, B needs C. Play the run with everything passing; where it gets stuck, let ONE file start without the
  // gates it can't have yet. Everything else keeps its gates, so C still doesn't run when A fails.
  const stuck = [];
  {
    const state = new Map();
    const left = new Map();
    for (const t of tasks) for (const k of t.keys) left.set(k, (left.get(k) ?? 0) + 1);
    const waiting = new Set(tasks);
    const can = (r) => r.s === 'pass' || r.s === 'open';
    while (waiting.size) {
      let go = [...waiting].filter((t) => can(readiness(t, state)));
      if (!go.length) {
        const score = (t) => (can(ready([t.keys[0]], state)) ? 2 : 0) + (t.keys.some((k) => isGate.has(k) && can(ready([k], state))) ? 1 : 0);
        const first = [...waiting].sort((a, b) => score(b) - score(a) || b.priority - a.priority || a.n - b.n)[0];
        first.past = new Set(first.keys.flatMap(gatesOf).filter((g) => !state.has(g) && !first.keys.includes(g)));
        stuck.push(`${first.file} starts before ${[...first.past].join(', ')}`);
        go = [first];
      }
      for (const t of go) {
        waiting.delete(t);
        for (const k of t.keys) {
          left.set(k, left.get(k) - 1);
          if (!left.get(k)) state.set(k, 'passed');
        }
      }
    }
  }
  for (const t of tasks) t.after = needsOf(t.keys, t.past); // [[a], [b, c]] = a, and one of b or c

  /** What really stops when a gate fails: a state with another way in doesn't. For showing. */
  const stops = new Map();
  for (const g of isGate) {
    const state = new Map([...chosen].map((k) => [k, k === g ? 'failed' : 'passed']));
    for (let again = true; again; ) {
      again = false;
      for (const k of followers.get(g) ?? []) {
        if (k === g || state.get(k) === 'blocked' || ready([k], state).s !== 'fail') continue;
        state.set(k, 'blocked');
        again = true;
      }
    }
    stops.set(g, [...state.values()].filter((s) => s === 'blocked').length);
  }

  // ---- 6. what the human should know before saying yes ----
  if (stuck.length)
    notes.push({ title: 'These files need each other, so one starts before everything it needs is proven (split the file to fix it)', lines: stuck });
  if (gate) {
    const missing = new Map();
    const absent = (ids) => ids.map((id) => (phoneIds.has(id) ? `${id} runs with a phone, through the engine` : `${id} not written`)).join(', ');
    const look = (id, seen = new Set()) => {
      if (seen.has(id)) return;
      seen.add(id);
      const u = units.get(id);
      for (const h of u.requires) {
        const ps = usable(u, h);
        const state = h.split('|')[1];
        // steps inside a workflow: only say it when the step above has no test, and don't call it a state
        const lone = ps.find((p) => p.step && !p.gates.length);
        if (lone) missing.set(state, `the card "${lone.step}": ${absent(lone.unwritten)}`);
        else if (!producers.has(h)) missing.set(state, `"${state}": no workflow on the canvas produces it`);
        else if (!ps.length) missing.set(state, `"${state}": only reachable from a loop on the canvas, so nothing can gate it`);
        // a Store without a filler is filled by the test that proves what it requires: nothing is missing
        else if (ps.every((p) => !p.provided && !p.gates.length && !(p.store && units.get(p.unit).requires.length))) {
          const p = ps[0];
          missing.set(state, `"${state}" from ${p.label}: ${p.store ? 'no filler test has its name in the title' : p.unwritten.length ? absent(p.unwritten) : 'no test on its last step'}`);
        }
        for (const p of ps) {
          if (p.gates.length && p.unwritten?.length) missing.set(`${state}|${p.label}`, `"${state}" from ${p.label}: ${absent(p.unwritten)}, so only ${p.gates.join(', ')} gates it`);
          if (!p.provided && !p.gates.length && p.unit) look(p.unit, seen);
        }
      }
    };
    for (const k of chosen) for (const u of unitsOf.get(k) ?? []) look(u);
    if (missing.size) notes.push({ title: 'Parents without a test in this run (their own parents gate instead)', lines: [...missing.values()] });
  }
  const setups = new Set(Object.values(deps).flat());
  const offCanvas = [...chosen].filter((k) => !unitsOf.get(k)?.size && !fillKeys.includes(k) && !known.get(k).every((t) => setups.has(t.project)));
  if (gate && offCanvas.length) notes.push({ title: 'Not on the canvas, so no flow gates them (they only wait for the setup and filler projects)', lines: offCanvas });
  if (added.size) notes.push({ title: 'Added because your selection depends on them', lines: [...added] });
  if (forgiven.size) notes.push({ title: 'Known reds you chose to run past', lines: [...forgiven] });
  if (!select.length && elsewhere.size)
    notes.push({ title: `${elsewhere.size} coded ids on the canvas are not in this suite (phone flows run through the orchestration engine)`, lines: [] });

  // what the map has and the tests don't: said with every full run, so that nobody has to look for it
  const isTested = (n) => list(n.specRef).some((id) => known.has(id) || phoneIds.has(id) || /\.\w+$/.test(id));
  const gaps = select.length ? null : { flows: flowsWithoutTests(graphs, isTested), lines: linesNotPassedOn(graphs, isTested, [...sources.values()].join('\n')) };

  return { gaps, tasks, tests: tests.filter((t) => chosen.has(t.key)), readiness, gatesOf, isGate, followers, stops, rowsBeside, notes, unknownSelectors };
}

/** Which loop each unit belongs to (Tarjan's strongly connected components; a unit outside any loop is alone). */
function loops(units, producers) {
  const index = new Map();
  const low = new Map();
  const out = new Map();
  const stack = [];
  let i = 0;
  let c = 0;
  const visit = (u) => {
    index.set(u, i);
    low.set(u, i);
    i += 1;
    stack.push(u);
    for (const h of units.get(u).requires) {
      for (const { unit: v } of producers.get(h) ?? []) {
        if (!v || !units.has(v)) continue;
        if (!index.has(v)) {
          visit(v);
          low.set(u, Math.min(low.get(u), low.get(v)));
        } else if (!out.has(v)) low.set(u, Math.min(low.get(u), index.get(v)));
      }
    }
    if (low.get(u) !== index.get(u)) return;
    for (let v; v !== u; ) {
      v = stack.pop();
      out.set(v, c);
    }
    c += 1;
  };
  for (const u of units.keys()) if (!index.has(u)) visit(u);
  return out;
}

const short = (t) => (t.id ? t.title.replace(t.id, '').replace(/^[\s·:–-]+/, '') : (t.path ?? t.title)).slice(0, 78);

/** The gaps as text: '' when there are none. */
export function renderGaps(gaps) {
  if (!gaps) return '';
  const out = [];
  if (gaps.flows.length) {
    out.push(`No test yet, so nothing ran there (${gaps.flows.length} flow${gaps.flows.length > 1 ? 's' : ''} on the canvas):`);
    for (const g of gaps.flows) out.push(`  - ${g.canvas}/${g.section}  ${g.flow}${g.all ? '' : `  only: ${g.steps.map((s) => `"${s.slice(0, 60)}"`).join(', ')}`}`);
  }
  if (gaps.lines.length) {
    out.push(`${out.length ? '\n' : ''}Nothing is passed on here, so the test below makes the same thing again (passOn, docs/05-writing-web-tests.md):`);
    for (const l of gaps.lines) out.push(`  - ${l.line}  (from ${l.from.slice(0, 70)})`);
  }
  return out.join('\n');
}

/** The plan as text, for the human who approves it. */
export function renderPlan(plan, { workers, setup, full = plan.tests.length <= 60 } = {}) {
  const out = [];
  const count = plan.tests.length;
  out.push(`RUN PLAN: ${count} test${count === 1 ? '' : 's'} · up to ${workers} at a time${setup ? ` · setup through the ${setup === 'ui' ? 'screens' : 'app\'s API'}` : ''}`);
  // a gate behind another gate in the list says nothing new: "after E2E-10-001" already means "after what it needs"
  const before = (a, b) => plan.followers.get(a)?.has(b) && !plan.followers.get(b)?.has(a);
  const last = (needs) => needs.filter((g) => !needs.some((x) => x !== g && x.length === 1 && g.some((a) => before(a, x[0]))));
  const depth = new Map();
  const depthOf = (g) => {
    if (depth.has(g)) return depth.get(g);
    depth.set(g, 0); // a loop stops here
    depth.set(g, 1 + Math.max(0, ...plan.gatesOf(g).map(depthOf)));
    return depth.get(g);
  };
  const groups = new Map();
  for (const t of plan.tasks.filter((x) => !x.serial)) {
    const after = last(t.after).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    const k = JSON.stringify(after);
    if (!groups.has(k)) groups.set(k, { after, tasks: [], depth: Math.max(0, ...after.flat().map(depthOf)) });
    groups.get(k).tasks.push(t);
  }
  const order = [...groups.values()].sort((a, b) => a.depth - b.depth);
  const name = (g) => plan.tests.find((t) => t.key === g)?.id ?? `"${plan.tests.find((t) => t.key === g)?.title ?? g}"`;
  const row = (task) => {
    for (const t of uniq(task.tests.map((x) => x.key)).map((k) => task.tests.find((x) => x.key === k))) {
      if (!full && !plan.isGate.has(t.key)) continue;
      const n = plan.stops.get(t.key) ?? 0;
      out.push(`   ${plan.isGate.has(t.key) ? '◆' : ' '} ${(t.id ?? (t.fill ? 'setup' : '(no id)')).padEnd(12)} ${short(t)}${n ? `   [if this fails, ${n} below don't run]` : ''}`);
    }
    if (full && task.ordered && task.tests.length > 1) out.push('       (one after another: these tests share an order or a setup)');
  };
  /** A long plan names every gate and counts the rest per file, so a person can still read it. */
  const rest = (tasks) => {
    if (full) return;
    const files = new Map();
    for (const t of tasks) for (const x of t.tests) if (!plan.isGate.has(x.key)) files.set(x.file, (files.get(x.file) ?? new Set()).add(x.key));
    for (const [f, keys] of files) out.push(`     + ${String(keys.size).padStart(3)} in ${f.replace(/^specs\//, '')}`);
  };
  for (const { after, tasks } of order) {
    const when = after.map((g) => (g.length > 1 ? `one of ${g.map(name).join(' / ')}` : name(g[0]))).join(' and ');
    const rows = after.flat().reduce((sum, g) => sum + (plan.rowsBeside.get(g)?.length ?? 0), 0);
    out.push('', after.length ? `When ${when} pass${after.length > 1 ? '' : 'es'}${rows ? ` (and the other ${rows} row${rows > 1 ? 's' : ''} of its data sheet ${rows > 1 ? 'are' : 'is'} done)` : ''}, together:` : 'Right away, together:');
    tasks.sort((a, b) => b.priority - a.priority).forEach(row);
    rest(tasks);
  }
  const alone = plan.tasks.filter((t) => t.serial);
  if (alone.length) {
    out.push('', 'One at a time, with nothing else running (@serial):');
    alone.forEach(row);
    rest(alone);
  }
  for (const n of plan.notes) {
    out.push('', `${n.title}${n.lines.length ? ':' : '.'}`);
    n.lines.slice(0, full ? 25 : 12).forEach((l) => out.push(`   - ${l}`));
    if (n.lines.length > (full ? 25 : 12)) out.push(`   … and ${n.lines.length - (full ? 25 : 12)} more`);
  }
  out.push('', '◆ = a gate: it proves the state the tests below it start from.');
  return out.join('\n');
}
