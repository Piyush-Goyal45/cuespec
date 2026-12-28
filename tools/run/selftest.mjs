/**
 * Trick cases for the run plan, the scheduler and templates/e2e/cuespec.cjs (the file that finds CueSpec from a user's
 * project): `node tools/run/selftest.mjs`. No browser, no site, a few seconds.
 * Every case is a way this could quietly go wrong: a child that runs although its parent failed, a child that waits
 * for a test it doesn't depend on, a loop on the canvas that hangs the run.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { wantsFullSpeed } from './full-speed.mjs';
import { verdict } from './live-reporter.mjs';
import { chooseWorkers, declineSizing, drift, macFreeMB, offersSizing, saveSizing, sizingCommand, sizingMinutes, sizingOffer } from './machine.mjs';
import { judgePace, renderPace, usualTimes } from './pace.mjs';
import { readEvents } from './live-file.mjs';
import { buildPlan, isOrdered, renderGaps, renderPlan } from './plan.mjs';
import { linesNotPassedOn } from '../canvas/gaps.mjs';
import { schedule } from './schedule.mjs';
import { folderFrom } from '../run-ledger/served-from.mjs';

// ---- a user's project, for cuespec.cjs ----
/** A throwaway project and home folder. `where()` = what `node e2e/cuespec.cjs where` answers there. */
function project(use) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'cuespec self test ')); // spaces on purpose
  const home = path.join(dir, 'home');
  const e2e = path.join(dir, 'repo', 'e2e');
  const put = (file, text) => {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text);
    return file;
  };
  const copy = (folder, version) => {
    put(path.join(folder, 'package.json'), JSON.stringify({ version }));
    put(path.join(folder, 'tools', 'run', 'run.mjs'), 'console.log(JSON.stringify([process.cwd(), process.argv.slice(2), process.env.E2E_BASE_URL])); process.exit(7);');
    return folder;
  };
  const node = (args, env = {}) => {
    const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CUESPEC|E2E)_/.test(k)));
    const r = spawnSync(process.execPath, args, { cwd: e2e, encoding: 'utf8', env: { ...clean, HOME: home, USERPROFILE: home, ...env } });
    return { code: r.status, out: r.stdout.trim(), err: r.stderr.trim() };
  };
  try {
    put(path.join(dir, 'repo', 'cuespec.config.mjs'), "export default {\n  // setupMode: 'ui' is slower\n  setupMode: 'api',\n};\n");
    mkdirSync(e2e, { recursive: true });
    copyFileSync(fileURLToPath(new URL('../../templates/e2e/cuespec.cjs', import.meta.url)), path.join(e2e, 'cuespec.cjs'));
    return use({
      e2e,
      put,
      copy,
      node,
      beside: path.join(dir, 'cuespec'),
      home: path.join(home, 'cuespec'),
      where: (env) => node(['cuespec.cjs', 'where'], env).out,
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// ---- tiny builders ----
/** One workflow: steps are [kind, ids]. Every step leads to the end that `makes` a state. */
const flow = (name, needs, golden, makes, variants = []) => ({
  nodes: [
    { id: `${name}-start`, type: 'workflow-start', workflowTitle: name.toUpperCase(), version: '1', requires: needs },
    { id: `${name}-go`, type: 'action', kind: 'golden', action: name, specRef: golden },
    ...variants.map((v, i) => ({ id: `${name}-v${i}`, type: 'action', kind: 'variant', action: v, specRef: v })),
    { id: `${name}-end`, type: 'workflow-end', workflowTitle: name.toUpperCase(), version: '1', produces: makes },
  ],
  edges: [
    { source: `${name}-start`, target: `${name}-go` },
    ...variants.map((_, i) => ({ source: `${name}-start`, target: `${name}-v${i}` })),
    { source: `${name}-go`, target: `${name}-end` },
  ],
});
/** One workflow whose steps come one after another: start -> 0 -> 1 -> 2 -> end. */
const chain = (name, needs, ids, makes) => {
  const steps = ids.map((id, i) => ({ id: `${name}-${i}`, type: 'action', kind: 'golden', action: id, specRef: id }));
  const nodes = [{ id: `${name}-start`, type: 'workflow-start', workflowTitle: name, version: '1', requires: needs }, ...steps, { id: `${name}-end`, type: 'workflow-end', workflowTitle: name, version: '1', produces: makes }];
  return { nodes, edges: nodes.slice(1).map((n, i) => ({ source: nodes[i].id, target: n.id })) };
};
/** A step with a data sheet, and the steps it splits into. */
const sheetThen = (rows, below, makes = []) => ({
  nodes: [
    { id: 'st', type: 'workflow-start', workflowTitle: 'SHEET', version: '1' },
    { id: 'sheet', type: 'looper', action: 'fill', sheetRef: 'x.csv', specRef: rows },
    ...below.map((id, i) => ({ id: `c${i}`, type: 'action', kind: i ? 'variant' : 'golden', action: id, specRef: id })),
    { id: 'en', type: 'workflow-end', workflowTitle: 'SHEET', version: '1', produces: makes },
  ],
  edges: [{ source: 'st', target: 'sheet' }, ...below.map((_, i) => ({ source: 'sheet', target: `c${i}` })), { source: below.length ? 'c0' : 'sheet', target: 'en' }],
});
const graph = (...flows) => ({ nodes: flows.flatMap((f) => f.nodes), edges: flows.flatMap((f) => f.edges) });
const on = (canvas, g) => ({ canvas, section: 's', graph: g });
const T = (id, file = `${id}.spec.ts`, extra = {}) => ({ key: id, id, title: `${id} · test`, file, project: 'web', tags: [], fill: false, ...extra });
const FILL = (title, file = 'fill.ts') => ({ key: `${file} › ${title}`, id: null, title, file, project: 'fill', tags: [], fill: true });

/** Run a plan on a fake clock: `ms` per test (default 10), `fail` = ids that fail. Returns the story of the run. */
async function play(plan, { workers = 4, fail = [], ms = {}, skip = [], crash = [] } = {}) {
  const startedAt = new Map();
  const endedAt = new Map();
  let running = 0;
  let peak = 0;
  let clock = 0;
  const queue = [];
  const sleep = (d) => new Promise((r) => queue.push({ at: clock + d, r }));
  const alongside = new Map();
  const live = new Set();
  let circular = 0;
  const done = schedule({
    plan,
    workers,
    on: { circular: () => (circular += 1) },
    start: async (task, slots, onResult) => {
      const todo = [...task.tests];
      let broke = false;
      const lane = async () => {
        for (let t; (t = todo.shift()); ) {
          if (broke) {
            onResult(t.key, 'blocked'); // Playwright doesn't run the rest of a journey after a failed step
            continue;
          }
          if (task.ordered && fail.includes(t.key)) broke = true;
          running += 1;
          peak = Math.max(peak, running);
          live.add(t.key);
          for (const k of live) alongside.set(k, new Set([...(alongside.get(k) ?? []), ...live]));
          startedAt.set(t.key, clock);
          await sleep(ms[`${t.project}|${t.key}`] ?? ms[t.key] ?? 10);
          running -= 1;
          live.delete(t.key);
          endedAt.set(t.key, clock);
          if (!crash.includes(t.key)) onResult(t.key, fail.includes(t.key) ? 'failed' : skip.includes(t.key) ? 'skipped' : 'passed');
        }
      };
      await Promise.all(Array.from({ length: slots }, lane));
    },
  });
  let state = null;
  done.then((s) => (state = s));
  for (let i = 0; i < 10_000 && !state; i += 1) {
    await new Promise((r) => setImmediate(r)); // let everything that can start, start
    if (state || !queue.length) continue;
    queue.sort((a, b) => a.at - b.at);
    const next = queue.shift();
    clock = next.at;
    next.r();
  }
  assert.ok(state, 'the run never finished');
  return { state, startedAt, endedAt, peak, alongside, circular, clock };
}

const cases = {
  async 'A passes -> B..K all run together'() {
    const kids = 'BCDEFGHIJK'.split('').map((k) => `E2E-${k}-1`);
    const plan = buildPlan({ graphs: [on('web', graph(flow('a', [], 'E2E-A-1', ['load']), ...kids.map((k) => flow(k.toLowerCase(), ['load'], k, []))))], tests: ['E2E-A-1', ...kids].map((k) => T(k)) });
    const r = await play(plan, { workers: 10 });
    assert.equal(r.peak, 10);
    for (const k of kids) assert.equal(r.startedAt.get(k), r.endedAt.get('E2E-A-1'));
    assert.equal((await play(plan, { workers: 3 })).peak, 3); // never more than asked for
  },

  async 'A fails -> nothing below it runs, at any depth'() {
    const plan = buildPlan({
      graphs: [on('web', graph(flow('a', [], 'E2E-A-1', ['load']), flow('b', ['load'], 'E2E-B-1', ['bid']), flow('c', ['bid'], 'E2E-C-1', []), flow('x', [], 'E2E-X-1', [])))],
      tests: ['E2E-A-1', 'E2E-B-1', 'E2E-C-1', 'E2E-X-1'].map((k) => T(k)),
    });
    const r = await play(plan, { fail: ['E2E-A-1'] });
    assert.deepEqual([...r.state].sort(), [['E2E-A-1', 'failed'], ['E2E-B-1', 'blocked'], ['E2E-C-1', 'blocked'], ['E2E-X-1', 'passed']]);
    assert.ok(!r.startedAt.has('E2E-B-1') && !r.startedAt.has('E2E-C-1'));
  },

  async 'a child starts when ITS parent passes, not when the slowest unrelated test ends'() {
    const plan = buildPlan({
      graphs: [on('web', graph(flow('a', [], 'E2E-A-1', ['load']), flow('b', ['load'], 'E2E-B-1', []), flow('slow', [], 'E2E-S-1', [])))],
      tests: ['E2E-A-1', 'E2E-B-1', 'E2E-S-1'].map((k) => T(k)),
    });
    const r = await play(plan, { ms: { 'E2E-S-1': 1000 } });
    assert.equal(r.startedAt.get('E2E-B-1'), 10);
  },

  async 'a child does not wait for the rest of its parent\'s file'() {
    const f = '21-checkout.spec.ts';
    const plan = buildPlan({
      graphs: [on('web', graph(flow('pay', [], 'E2E-21-006', ['order'], ['E2E-21-001', 'E2E-21-002']), flow('accept', ['order'], 'E2E-30-001', [])))],
      tests: [T('E2E-21-001', f), T('E2E-21-002', f), T('E2E-21-006', f), T('E2E-30-001')],
    });
    const r = await play(plan, { workers: 2, ms: { 'E2E-21-001': 500, 'E2E-21-002': 500 } });
    assert.equal(r.startedAt.get('E2E-30-001'), 10);
  },

  async 'a parent\'s failed variant blocks nobody'() {
    const plan = buildPlan({
      graphs: [on('web', graph(flow('a', [], 'E2E-A-1', ['order'], ['E2E-A-2']), flow('b', ['order'], 'E2E-B-1', [])))],
      tests: ['E2E-A-1', 'E2E-A-2', 'E2E-B-1'].map((k) => T(k, 'a.spec.ts')),
    });
    const r = await play(plan, { fail: ['E2E-A-2'] });
    assert.equal(r.state.get('E2E-B-1'), 'passed');
  },

  async 'a known-bug test on the gate\'s step does not block: only the first id is the gate'() {
    const plan = buildPlan({
      graphs: [on('web', graph(flow('pay', [], 'E2E-A-1,E2E-A-2', ['order']), flow('b', ['order'], 'E2E-B-1', [])))],
      tests: ['E2E-A-1', 'E2E-A-2', 'E2E-B-1'].map((k) => T(k)),
    });
    assert.deepEqual(plan.gatesOf('E2E-B-1'), ['E2E-A-1']);
    assert.equal((await play(plan, { fail: ['E2E-A-2'] })).state.get('E2E-B-1'), 'passed');
  },

  async 'an unwritten parent is looked through to the grandparent, and reported'() {
    const plan = buildPlan({
      graphs: [on('web', graph(flow('a', [], 'E2E-A-1', ['dish']), flow('publish', ['dish'], 'E2E-P-1', ['menu']), flow('b', ['menu'], 'E2E-B-1', [])))],
      tests: ['E2E-A-1', 'E2E-B-1'].map((k) => T(k)),
    });
    assert.deepEqual(plan.gatesOf('E2E-B-1'), ['E2E-A-1']);
    assert.match(renderPlan(plan, { workers: 1 }), /"menu" from PUBLISH v1: E2E-P-1 not written/);
    assert.equal((await play(plan, { fail: ['E2E-A-1'] })).state.get('E2E-B-1'), 'blocked');
  },

  async 'a state two workflows can make: one pass is enough, blocked only when both fail'() {
    const plan = buildPlan({
      graphs: [on('web', graph(flow('auto', [], 'E2E-A-1', ['approved']), flow('manual', [], 'E2E-M-1', ['approved']), flow('b', ['approved'], 'E2E-B-1', [])))],
      tests: ['E2E-A-1', 'E2E-M-1', 'E2E-B-1'].map((k) => T(k)),
    });
    assert.equal((await play(plan, { fail: ['E2E-A-1'] })).state.get('E2E-B-1'), 'passed');
    assert.equal((await play(plan, { fail: ['E2E-A-1', 'E2E-M-1'] })).state.get('E2E-B-1'), 'blocked');
  },

  async 'the plan says "one of" for alternatives, "and" for two needed states, and stays short when it is long'() {
    const many = Array.from({ length: 70 }, (_, i) => `E2E-L-${i + 1}`);
    const plan = buildPlan({
      graphs: [on('web', graph(flow('auto', [], 'E2E-A-1', ['ok']), flow('manual', [], 'E2E-M-1', ['ok']), flow('c', [], 'E2E-C-1', ['cust']), flow('b', ['ok', 'cust'], many.join(','), [])))],
      tests: [...['E2E-A-1', 'E2E-M-1', 'E2E-C-1'].map((k) => T(k)), ...many.map((k) => T(k, 'specs/long.spec.ts'))],
    });
    const text = renderPlan(plan, { workers: 4 });
    assert.match(text, /When one of E2E-A-1 \/ E2E-M-1 and E2E-C-1 pass, together:\n {5}\+ {2}70 in long\.spec\.ts/);
    assert.ok(text.split('\n').length < 20);
    assert.ok(renderPlan(plan, { workers: 4, full: true }).split('\n').length > 70);
  },

  async 'two needed states: both must pass'() {
    const plan = buildPlan({
      graphs: [on('web', graph(flow('a', [], 'E2E-A-1', ['menu']), flow('c', [], 'E2E-C-1', ['customer']), flow('b', ['menu', 'customer'], 'E2E-B-1', [])))],
      tests: ['E2E-A-1', 'E2E-C-1', 'E2E-B-1'].map((k) => T(k)),
    });
    assert.equal((await play(plan, { fail: ['E2E-C-1'] })).state.get('E2E-B-1'), 'blocked');
    assert.equal((await play(plan, { ms: { 'E2E-C-1': 90 } })).startedAt.get('E2E-B-1'), 90);
  },

  async 'a loop on the canvas (reject -> resubmit -> review again) neither hangs nor gates backwards'() {
    const plan = buildPlan({
      graphs: [on('web', graph(flow('apply', [], 'E2E-A-1', ['in-review']), flow('reject', ['in-review'], 'E2E-R-1', ['rejected']), flow('resubmit', ['rejected'], 'E2E-S-1', ['in-review'])))],
      tests: ['E2E-A-1', 'E2E-R-1', 'E2E-S-1'].map((k) => T(k)),
    });
    assert.deepEqual(plan.gatesOf('E2E-R-1'), ['E2E-A-1']);
    const r = await play(plan);
    assert.equal(r.circular, 0);
    assert.ok([...r.state.values()].every((s) => s === 'passed'));
  },

  async 'a loop with no way in is reported and still runs'() {
    const plan = buildPlan({
      graphs: [on('web', graph(flow('a', ['y'], 'E2E-A-1', ['x']), flow('b', ['x'], 'E2E-B-1', ['y'])))],
      tests: ['E2E-A-1', 'E2E-B-1'].map((k) => T(k)),
    });
    assert.match(renderPlan(plan, { workers: 1 }), /only reachable from a loop/);
    assert.equal((await play(plan)).state.size, 2);
  },

  async 'the same state name on two canvases is two different states'() {
    const plan = buildPlan({
      graphs: [on('web', graph(flow('a', [], 'E2E-A-1', ['order']))), on('phone', graph(flow('p', [], 'E2E-P-1', ['order']), flow('b', ['order'], 'E2E-B-1', [])))],
      tests: ['E2E-A-1', 'E2E-P-1', 'E2E-B-1'].map((k) => T(k)),
    });
    assert.deepEqual(plan.gatesOf('E2E-B-1'), ['E2E-P-1']);
  },

  async '@serial runs with nothing else running, and does not hold others up'() {
    const ids = ['E2E-A-1', 'E2E-A-2', 'E2E-A-3'];
    const plan = buildPlan({
      graphs: [on('web', graph(...ids.map((k, i) => flow(`f${i}`, [], k, [])), flow('terms', [], 'E2E-T-1', [])))],
      tests: [...ids.map((k) => T(k)), T('E2E-T-1', 't.spec.ts', { tags: ['serial'] })],
    });
    const r = await play(plan, { ms: { 'E2E-A-3': 50 } });
    assert.deepEqual([...r.alongside.get('E2E-T-1')], ['E2E-T-1']);
    assert.equal(r.startedAt.get('E2E-A-2'), 0);
  },

  async 'a @serial gate frees its children only when its whole file is done'() {
    const f = 'terms.spec.ts';
    const plan = buildPlan({
      graphs: [on('web', graph(flow('terms', [], 'E2E-T-1', ['new-terms'], ['E2E-T-2']), flow('b', ['new-terms'], 'E2E-B-1', [])))],
      tests: [T('E2E-T-1', f, { tags: ['serial'] }), T('E2E-T-2', f, { tags: ['serial'] }), T('E2E-B-1')],
      sources: new Map([[f, "test.describe.serial('x', () => {"]]),
    });
    const r = await play(plan, { ms: { 'E2E-T-2': 80 } });
    assert.equal(r.startedAt.get('E2E-B-1'), 90);
  },

  async 'a file whose tests share an order stays in one piece, and still frees children early'() {
    const f = 'ordered.spec.ts';
    const plan = buildPlan({
      graphs: [on('web', graph(flow('a', [], 'E2E-A-1', ['load'], ['E2E-A-2', 'E2E-A-3']), flow('b', ['load'], 'E2E-B-1', [])))],
      tests: [T('E2E-A-1', f), T('E2E-A-2', f), T('E2E-A-3', f), T('E2E-B-1')],
      sources: new Map([[f, "test.describe.serial('x', () => {"]]),
    });
    assert.equal(plan.tasks.filter((t) => t.file === f).length, 1);
    const r = await play(plan, { ms: { 'E2E-A-2': 300 } });
    assert.equal(r.startedAt.get('E2E-A-2'), 10); // in order, although workers are free
    assert.equal(r.startedAt.get('E2E-B-1'), 10); // the gate's result is enough
  },

  async 'comments that mention describe.serial do not make a file ordered'() {
    assert.equal(isOrdered('/** used to be describe.serial */\n// test.beforeAll(\ntest("x")'), false);
    assert.equal(isOrdered("test.describe.configure({ mode: 'serial' })"), true);
    assert.equal(isOrdered('  test.beforeAll(async () => {})'), true);
    assert.equal(isOrdered("route('**/api/*');\ntest.describe.serial('x', () => {});\nroute('**/y');"), true); // a glob is not a comment
    assert.equal(isOrdered("goto('http://x'); // describe.serial('y')"), false);
  },

  async 'independent tests of one file spread over spare workers, never over the limit'() {
    const f = 'loop.spec.ts';
    const ids = Array.from({ length: 8 }, (_, i) => `E2E-L-${i + 1}`);
    const plan = buildPlan({ graphs: [on('web', graph(flow('l', [], ids.join(','), [])))], tests: ids.map((k) => T(k, f)) });
    const r = await play(plan, { workers: 4 });
    assert.equal(r.peak, 4);
    assert.equal(r.clock, 20);
  },

  async 'a Store waits for what it saves, and its users wait for the filler'() {
    const g = graph(flow('signup', [], 'E2E-A-1', ['customer']), flow('b', ['saved-customer'], 'E2E-B-1', []));
    g.nodes.push({ id: 'cast', type: 'credential', key: 'cast', requires: ['customer'], produces: ['saved-customer'] });
    const fill = FILL('fill: cast');
    const plan = buildPlan({ graphs: [on('web', g)], tests: [T('E2E-A-1'), T('E2E-B-1'), fill] });
    const ok = await play(plan);
    assert.equal(ok.startedAt.get(fill.key), 10);
    assert.equal(ok.startedAt.get('E2E-B-1'), 20);
    assert.equal((await play(plan, { fail: ['E2E-A-1'] })).state.get('E2E-B-1'), 'blocked');
    assert.equal((await play(plan, { fail: [fill.key] })).state.get('E2E-B-1'), 'blocked');
  },

  async 'a Store no filler names waits for the test that proves what it saves (and never borrows another app\'s filler)'() {
    const web = graph(flow('signup', [], 'E2E-A-1', ['customer']), flow('b', ['saved-customer'], 'E2E-B-1', []));
    web.nodes.push({ id: 'cast', type: 'credential', key: 'forkfulCast', requires: ['customer'], produces: ['saved-customer'] });
    const phone = graph(flow('courier', [], 'E2E-C-1', ['courier']), flow('d', ['saved-courier'], 'E2E-D-1', []));
    phone.nodes.push({ id: 'cc', type: 'credential', key: 'courierCast', requires: ['courier'], produces: ['saved-courier'] });
    const fill = FILL('fill: Forkful cast (1 customer + 2 restaurants)');
    const plan = buildPlan({ graphs: [on('web', web), on('phone', phone)], tests: [...['E2E-A-1', 'E2E-B-1', 'E2E-C-1', 'E2E-D-1'].map((k) => T(k)), fill] });
    assert.deepEqual(plan.gatesOf(fill.key), ['E2E-A-1']);
    assert.deepEqual(plan.gatesOf('E2E-D-1'), ['E2E-C-1']);
    assert.doesNotMatch(renderPlan(plan, { workers: 1 }), /without a test/); // that is a normal way to fill one
    const r = await play(plan, { fail: ['E2E-C-1'] });
    assert.equal(r.state.get('E2E-D-1'), 'blocked');
  },

  'the example and the template hand results on with the same file'() {
    const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r/g, '');
    assert.equal(read('../../examples/food-delivery/e2e/helpers/relay.ts'), read('../../templates/e2e/helpers/relay.ts'));
  },

  // ---- what an open canvas is told, and what is missing on the map ----
  'live: a run that was killed is not running any more; a half-written last line is no problem'() {
    const l = (o) => JSON.stringify({ run: 'a', at: 1, ...o });
    const text = [l({ e: 'begin', pid: 1, tests: ['x', 'y'] }), l({ e: 'end', id: 'x', status: 'passed', ms: 5 }), l({ e: 'start', id: 'y' }), '{"run":"a","at":2,"e":"en'].join('\n');
    assert.equal(readEvents(text, () => true).tests.y.s, 'running');
    const dead = readEvents(text, () => false);
    assert.deepEqual([dead.stopped, dead.tests.x.s, dead.tests.y.s], [true, 'passed', 'waiting']);
  },

  'live: an older run that is still writing does not get into the new one'() {
    const text = [{ run: 'b', e: 'begin', pid: 1, tests: ['x'] }, { run: 'a', e: 'end', id: 'x', status: 'failed' }].map((o) => JSON.stringify(o)).join('\n');
    assert.equal(readEvents(text, () => true).tests.x.s, 'waiting');
  },

  'gaps: flows without a test are named, a step that only leads there is not'() {
    const g = graph(flow('a', [], 'E2E-A-1', ['x']), flow('b', ['x'], 'E2E-B-1', []));
    g.nodes.push({ id: 'way', type: 'action', action: 'open the page' });
    const plan = buildPlan({ graphs: [on('web', g)], tests: [T('E2E-A-1')] });
    assert.deepEqual(plan.gaps.flows.map((f) => f.flow), ['B v1']);
    assert.match(renderGaps(plan.gaps), /No test yet[\s\S]*web\/s  B v1/);
    assert.equal(renderGaps(buildPlan({ graphs: [on('web', g)], tests: [T('E2E-A-1')], select: ['E2E-A-1'] }).gaps), ''); // not when you asked for one test
  },

  'gaps: a line on which nothing is passed on is named; a saved account and a suite without the relay are not'() {
    const g = graph(flow('a', [], 'E2E-A-1', ['x', 'y']), flow('b', ['x', 'y'], 'E2E-B-1', []), flow('s', [], 'E2E-S-1', ['acc']), flow('u', ['acc'], 'E2E-U-1', []));
    g.nodes.push({ id: 'st', type: 'credential', key: 'st', requires: ['acc'], produces: ['z'] });
    const lines = (text) => linesNotPassedOn([on('web', g)], () => true, text).map((l) => l.line);
    assert.deepEqual(lines("passOn('x', order)"), ['y']);
    assert.deepEqual(lines('no relay here'), []);
  },

  // ---- the order inside one workflow ----
  async 'a step waits for the step above it, and is blocked when that fails'() {
    const plan = buildPlan({ graphs: [on('web', graph(chain('a', [], ['E2E-A-1', 'E2E-A-2', 'E2E-A-3'], ['x']), flow('b', ['x'], 'E2E-B-1', [])))], tests: ['E2E-A-1', 'E2E-A-2', 'E2E-A-3', 'E2E-B-1'].map((k) => T(k, 'a.spec.ts')) });
    const ok = await play(plan);
    assert.deepEqual(['E2E-A-1', 'E2E-A-2', 'E2E-A-3', 'E2E-B-1'].map((k) => ok.startedAt.get(k)), [0, 10, 20, 30]);
    const r = await play(plan, { fail: ['E2E-A-2'] });
    assert.deepEqual(['E2E-A-1', 'E2E-A-2', 'E2E-A-3', 'E2E-B-1'].map((k) => r.state.get(k)), ['passed', 'failed', 'blocked', 'blocked']);
  },

  async 'a data sheet finishes all its rows first; then everything below it starts together'() {
    const plan = buildPlan({ graphs: [on('web', sheetThen('E2E-S-1,E2E-S-2,E2E-S-3', ['E2E-C-1', 'E2E-C-2', 'E2E-C-3']))], tests: ['E2E-S-1', 'E2E-S-2', 'E2E-S-3', 'E2E-C-1', 'E2E-C-2', 'E2E-C-3'].map((k) => T(k, 's.spec.ts')) });
    const r = await play(plan, { workers: 6, ms: { 'E2E-S-3': 50 } });
    assert.deepEqual(['E2E-C-1', 'E2E-C-2', 'E2E-C-3'].map((k) => r.startedAt.get(k)), [50, 50, 50]);
    assert.match(renderPlan(plan, { workers: 6 }), /When E2E-S-1 passes \(and the other 2 rows of its data sheet are done\), together/);
  },

  async 'a small red row stops nobody; the first row stops everything below'() {
    const plan = buildPlan({ graphs: [on('web', sheetThen('E2E-S-1,E2E-S-2', ['E2E-C-1']))], tests: ['E2E-S-1', 'E2E-S-2', 'E2E-C-1'].map((k) => T(k, 's.spec.ts')) });
    const small = await play(plan, { fail: ['E2E-S-2'] });
    assert.deepEqual([small.state.get('E2E-S-2'), small.state.get('E2E-C-1')], ['failed', 'passed']);
    const normal = await play(plan, { fail: ['E2E-S-1'] });
    assert.deepEqual([normal.state.get('E2E-S-2'), normal.state.get('E2E-C-1')], ['passed', 'blocked']);
  },

  async 'the rows of a data sheet at the END of a workflow hold up the next workflow too'() {
    const g = graph(sheetThen('E2E-S-1,E2E-S-2', [], ['dish']), flow('b', ['dish'], 'E2E-B-1', []));
    const plan = buildPlan({ graphs: [on('web', g)], tests: ['E2E-S-1', 'E2E-S-2', 'E2E-B-1'].map((k) => T(k)) });
    assert.equal((await play(plan, { ms: { 'E2E-S-2': 70 } })).startedAt.get('E2E-B-1'), 70);
  },

  async 'asking for a step below a data sheet brings its first row, and does not wait for rows that are not in the run'() {
    const plan = buildPlan({ graphs: [on('web', sheetThen('E2E-S-1,E2E-S-2', ['E2E-C-1']))], tests: ['E2E-S-1', 'E2E-S-2', 'E2E-C-1'].map((k) => T(k, 's.spec.ts')), select: ['E2E-C-1'] });
    assert.deepEqual(plan.tests.map((t) => t.key).sort(), ['E2E-C-1', 'E2E-S-1']);
    const r = await play(plan);
    assert.equal(r.startedAt.get('E2E-C-1'), 10);
    assert.equal(r.circular, 0);
  },

  async 'a step above without a test yet is looked through, and said'() {
    const plan = buildPlan({ graphs: [on('web', chain('a', [], ['E2E-A-1', 'E2E-A-2', 'E2E-A-3'], []))], tests: ['E2E-A-1', 'E2E-A-3'].map((k) => T(k)) });
    assert.deepEqual(plan.gatesOf('E2E-A-3'), ['E2E-A-1']);
    assert.match(renderPlan(plan, { workers: 1 }), /the card "a-1": E2E-A-2 not written/);
  },

  async 'two ways that meet again: one that passes is enough'() {
    const g = { nodes: [{ id: 's', type: 'workflow-start', workflowTitle: 'M', version: '1' }, ...['1', '2', '3'].map((i) => ({ id: `n${i}`, type: 'action', kind: 'golden', action: i, specRef: `E2E-M-${i}` }))], edges: [['s', 'n1'], ['s', 'n2'], ['n1', 'n3'], ['n2', 'n3']].map(([source, target]) => ({ source, target })) };
    const plan = buildPlan({ graphs: [on('web', g)], tests: ['E2E-M-1', 'E2E-M-2', 'E2E-M-3'].map((k) => T(k)) });
    assert.equal((await play(plan, { fail: ['E2E-M-1'] })).state.get('E2E-M-3'), 'passed');
    assert.equal((await play(plan, { fail: ['E2E-M-1', 'E2E-M-2'] })).state.get('E2E-M-3'), 'blocked');
  },

  async 'a "try again" line back up inside a workflow does not hang the run'() {
    const g = chain('a', [], ['E2E-A-1', 'E2E-A-2'], []);
    g.edges.push({ source: 'a-1', target: 'a-0' }); // declined -> back to the address
    const plan = buildPlan({ graphs: [on('web', g)], tests: ['E2E-A-1', 'E2E-A-2'].map((k) => T(k)) });
    const r = await play(plan);
    assert.equal(r.circular, 0);
    assert.deepEqual([r.startedAt.get('E2E-A-1'), r.startedAt.get('E2E-A-2')], [0, 10]);
  },

  async 'a restaurant is saved by the admin test only: another way to get approved does not open it'() {
    const g = graph(flow('apply', [], 'E2E-A-1', ['auto-approved']), flow('held', [], 'E2E-H-1', ['in-review']), flow('review', ['in-review'], 'E2E-R-1', ['approved']), flow('dish', ['saved'], 'E2E-D-1', []));
    g.nodes.push({ id: 'sr', type: 'credential', key: 'savedRestaurant', requires: ['approved'], produces: ['saved'] });
    const plan = buildPlan({ graphs: [on('web', g)], tests: ['E2E-A-1', 'E2E-H-1', 'E2E-R-1', 'E2E-D-1'].map((k) => T(k)) });
    assert.deepEqual(plan.gatesOf('E2E-D-1'), ['E2E-R-1']);
    assert.equal((await play(plan, { fail: ['E2E-R-1'] })).state.get('E2E-D-1'), 'blocked');
  },

  async 'a Store used by the workflow that also feeds it: the other way in fills it'() {
    // applying makes an approved restaurant; so does the admin's approval, whose test needs a SAVED bystander
    const g = graph(flow('apply', [], 'E2E-A-1', ['approved']), flow('review', ['saved'], 'E2E-R-1', ['approved']));
    g.nodes.push({ id: 'cast', type: 'credential', key: 'cast', requires: ['approved'], produces: ['saved'] });
    const fill = FILL('fill: cast');
    const plan = buildPlan({ graphs: [on('web', g)], tests: [T('E2E-A-1'), T('E2E-R-1'), fill] });
    assert.deepEqual(plan.gatesOf(fill.key), ['E2E-A-1']);
    const r = await play(plan);
    assert.equal(r.circular, 0);
    assert.equal(r.startedAt.get('E2E-R-1'), 20);
  },

  async 'a provided identity needs no filler and gates nobody'() {
    const g = graph(flow('b', ['admin'], 'E2E-B-1', []));
    g.nodes.push({ id: 'adm', type: 'credential', key: 'admin', produces: ['admin'] });
    const plan = buildPlan({ graphs: [on('web', g)], tests: [T('E2E-B-1'), FILL('fill: cast')] });
    assert.deepEqual(plan.gatesOf('E2E-B-1'), []);
    assert.doesNotMatch(renderPlan(plan, { workers: 1 }), /without a test/);
  },

  async 'asking for one test brings the gates above it, and says so'() {
    const plan = buildPlan({
      graphs: [on('web', graph(flow('a', [], 'E2E-A-1', ['x']), flow('b', ['x'], 'E2E-B-1', ['y']), flow('c', ['y'], 'E2E-C-1', []), flow('z', [], 'E2E-Z-1', [])))],
      tests: ['E2E-A-1', 'E2E-B-1', 'E2E-C-1', 'E2E-Z-1'].map((k) => T(k)),
      select: ['E2E-C-1', 'E2E-NOPE-1'],
    });
    assert.deepEqual(plan.tests.map((t) => t.id).sort(), ['E2E-A-1', 'E2E-B-1', 'E2E-C-1']);
    assert.deepEqual(plan.unknownSelectors, ['E2E-NOPE-1']);
    assert.match(renderPlan(plan, { workers: 1 }), /Added because your selection depends on them/);
  },

  async 'a human can run past a gate that is red for a known bug'() {
    const base = {
      graphs: [on('web', graph(flow('a', [], 'E2E-A-1', ['x']), flow('b', ['x'], 'E2E-B-1', [])))],
      tests: ['E2E-A-1', 'E2E-B-1'].map((k) => T(k)),
    };
    const r = await play(buildPlan({ ...base, ignoreGates: ['E2E-A-1'] }), { fail: ['E2E-A-1'] });
    assert.equal(r.state.get('E2E-A-1'), 'failed'); // still red, never hidden
    assert.equal(r.state.get('E2E-B-1'), 'passed');
  },

  async 'a gate that crashes without reporting counts as failed'() {
    const plan = buildPlan({
      graphs: [on('web', graph(flow('a', [], 'E2E-A-1', ['x']), flow('b', ['x'], 'E2E-B-1', [])))],
      tests: ['E2E-A-1', 'E2E-B-1'].map((k) => T(k)),
    });
    const r = await play(plan, { crash: ['E2E-A-1'] });
    assert.deepEqual([r.state.get('E2E-A-1'), r.state.get('E2E-B-1')], ['failed', 'blocked']);
  },

  async 'a test in two browsers gates only when both pass'() {
    const both = [T('E2E-A-1'), { ...T('E2E-A-1'), project: 'firefox' }, T('E2E-B-1')];
    const plan = buildPlan({ graphs: [on('web', graph(flow('a', [], 'E2E-A-1', ['x']), flow('b', ['x'], 'E2E-B-1', [])))], tests: both });
    const r = await play(plan, { workers: 2, ms: { 'firefox|E2E-A-1': 50 } });
    assert.equal(r.startedAt.get('E2E-B-1'), 50);
  },

  async 'a skipped gate proves nothing and blocks nothing'() {
    const plan = buildPlan({
      graphs: [on('web', graph(flow('a', [], 'E2E-A-1', ['x']), flow('b', ['x'], 'E2E-B-1', [])))],
      tests: ['E2E-A-1', 'E2E-B-1'].map((k) => T(k)),
    });
    assert.equal((await play(plan, { skip: ['E2E-A-1'] })).state.get('E2E-B-1'), 'passed');
  },

  async 'a gate that never ran, because an earlier step of its journey failed, blocks its children'() {
    const f = 'journey.spec.ts';
    const plan = buildPlan({
      graphs: [on('web', graph(flow('award', [], 'E2E-A-3', ['awarded'], ['E2E-A-1', 'E2E-A-2']), flow('b', ['awarded'], 'E2E-B-1', [])))],
      tests: [T('E2E-A-1', f), T('E2E-A-2', f), T('E2E-A-3', f), T('E2E-B-1')],
      sources: new Map([[f, "test.describe.serial('x', () => {"]]),
    });
    const r = await play(plan, { fail: ['E2E-A-1'] });
    assert.deepEqual([r.state.get('E2E-A-3'), r.state.get('E2E-B-1')], ['blocked', 'blocked']);
    assert.ok(!r.startedAt.has('E2E-B-1'));
  },

  async 'asking for a child of a journey step brings the whole journey, never one step of it'() {
    const f = 'journey.spec.ts';
    const plan = buildPlan({
      graphs: [on('web', graph(flow('award', [], 'E2E-A-3', ['awarded'], ['E2E-A-1', 'E2E-A-2']), flow('b', ['awarded'], 'E2E-B-1', [])))],
      tests: [T('E2E-A-1', f), T('E2E-A-2', f), T('E2E-A-3', f), T('E2E-B-1')],
      sources: new Map([[f, "test.describe.serial('x', () => {"]]),
      select: ['E2E-B-1'],
    });
    assert.deepEqual(plan.tasks.find((t) => t.file === f).keys, ['E2E-A-1', 'E2E-A-2', 'E2E-A-3']);
    assert.ok(plan.tasks.find((t) => t.file === f).whole);
  },

  async 'two ordered files that need each other run, and their real gates still hold'() {
    // f1 = A then B (B needs C's state); f2 = C (needs A's state). The canvas has no loop, the files do.
    const base = {
      graphs: [on('web', graph(flow('a', [], 'E2E-A-1', ['s1']), flow('c', ['s1'], 'E2E-C-1', ['s2']), flow('b', ['s2'], 'E2E-B-1', []), flow('d', [], 'E2E-D-1', ['s4']), flow('e', ['s4'], 'E2E-E-1', [])))],
      tests: [T('E2E-A-1', 'f1.ts'), T('E2E-B-1', 'f1.ts'), T('E2E-C-1', 'f2.ts'), T('E2E-D-1'), T('E2E-E-1')],
      sources: new Map([['f1.ts', 'test.describe.serial('], ['f2.ts', 'test.describe.serial(']]),
    };
    const plan = buildPlan(base);
    assert.match(renderPlan(plan, { workers: 1 }), /f1\.ts starts before E2E-C-1/);
    const ok = await play(plan);
    assert.equal(ok.circular, 0);
    assert.equal(ok.startedAt.get('E2E-A-1'), 0); // at once, not when everything else is done
    assert.ok([...ok.state.values()].every((s) => s === 'passed'));
    const red = await play(plan, { fail: ['E2E-A-1', 'E2E-D-1'] });
    assert.equal(red.state.get('E2E-C-1'), 'blocked');
    assert.equal(red.state.get('E2E-E-1'), 'blocked'); // one tangle never opens the other gates
  },

  async 'neighbours in one file never wait for each other\'s parents'() {
    // X needs A or B; Y needs A and B. Same gates, different question.
    const f = 'mixed.spec.ts';
    const plan = buildPlan({
      graphs: [on('web', graph(flow('a', [], 'E2E-A-1', ['s', 's1']), flow('b', [], 'E2E-B-1', ['s', 's2']), flow('x', ['s'], 'E2E-X-1', []), flow('y', ['s1', 's2'], 'E2E-Y-1', [])))],
      tests: [T('E2E-A-1'), T('E2E-B-1'), T('E2E-X-1', f), T('E2E-Y-1', f)],
    });
    const r = await play(plan, { fail: ['E2E-A-1'] });
    assert.deepEqual([r.state.get('E2E-X-1'), r.state.get('E2E-Y-1')], ['passed', 'blocked']);
    assert.match(renderPlan(plan, { workers: 1 }), /◆ E2E-A-1 .*1 below don't run/); // Y only: X has another way in
  },

  async 'a worker that comes free is used at once, not when its whole file is done'() {
    const f = 'loop.spec.ts';
    const ids = ['E2E-L-1', 'E2E-L-2', 'E2E-L-3', 'E2E-L-4'];
    const kids = ['E2E-B-1', 'E2E-C-1', 'E2E-D-1'];
    const plan = buildPlan({
      graphs: [on('web', graph(flow('a', [], 'E2E-A-1', ['x']), ...kids.map((k) => flow(k, ['x'], k, [])), flow('l', [], ids.join(','), [])))],
      tests: [T('E2E-A-1'), ...kids.map((k) => T(k)), ...ids.map((k) => T(k, f))],
    });
    const r = await play(plan, { workers: 4, ms: { 'E2E-A-1': 30, 'E2E-L-1': 1000 } });
    assert.deepEqual(kids.map((k) => r.startedAt.get(k)), [30, 30, 30]);
    assert.equal(r.peak, 4);
  },

  async 'a setup project gates every test of the projects that depend on it, canvas or not'() {
    const login = { ...FILL('sign in', 'auth.setup.ts'), project: 'setup', fill: false };
    const base = { graphs: [on('web', graph(flow('a', [], 'E2E-A-1', [])))], tests: [T('E2E-A-1'), T('E2E-Q-9'), login], deps: { web: ['setup'], setup: [] } };
    for (const gate of [true, false]) {
      const plan = buildPlan({ ...base, gate });
      const r = await play(plan, { fail: [login.key] });
      assert.deepEqual([r.state.get('E2E-A-1'), r.state.get('E2E-Q-9')], ['blocked', 'blocked']);
    }
    assert.equal(buildPlan({ ...base, select: ['E2E-Q-9'] }).tests.length, 2);
  },

  async 'a test the canvas doesn\'t know waits for the saved accounts; one it does know follows the canvas'() {
    const fill = FILL('fill: cast');
    const plan = buildPlan({ graphs: [on('web', graph(flow('a', [], 'E2E-A-1', [])))], tests: [T('E2E-A-1'), T('E2E-Q-9'), fill], deps: { web: ['fill'] } });
    const r = await play(plan);
    assert.deepEqual([r.startedAt.get('E2E-A-1'), r.startedAt.get('E2E-Q-9')], [0, 10]);
  },

  async 'a mistyped or phone-only first id never hands the gate to the known-bug id behind it'() {
    const base = {
      graphs: [on('web', graph(flow('a', [], 'E2E-A-1', ['dish']), flow('pay', ['dish'], 'E2E-P-1,E2E-P-2', ['order']), flow('b', ['order'], 'E2E-B-1', [])))],
      tests: ['E2E-A-1', 'E2E-P-2', 'E2E-B-1'].map((k) => T(k)),
    };
    assert.deepEqual(buildPlan(base).gatesOf('E2E-B-1'), ['E2E-A-1']);
    assert.match(renderPlan(buildPlan(base), { workers: 1 }), /E2E-P-1 not written/);
    assert.match(renderPlan(buildPlan({ ...base, phoneIds: new Set(['E2E-P-1']) }), { workers: 1 }), /E2E-P-1 runs with a phone, through the engine/);
  },

  async 'a state the environment provides stays open when another way to it fails'() {
    const g = graph(flow('signup', [], 'E2E-A-1', ['admin']), flow('b', ['admin'], 'E2E-B-1', []));
    g.nodes.push({ id: 'adm', type: 'credential', key: 'admin', produces: ['admin'] });
    const plan = buildPlan({ graphs: [on('web', g)], tests: [T('E2E-A-1'), T('E2E-B-1')] });
    assert.equal((await play(plan, { fail: ['E2E-A-1'] })).state.get('E2E-B-1'), 'passed');
  },

  async 'a filler is matched by whole words, and the longer Store name wins'() {
    const g = graph(flow('a', [], 'E2E-A-1', ['x']), flow('b', ['s1'], 'E2E-B-1', []), flow('c', ['s2'], 'E2E-C-1', []));
    g.nodes.push({ id: 's1', type: 'credential', key: 'cast', requires: ['x'], produces: ['s1'] }, { id: 's2', type: 'credential', key: 'forkfulCast', requires: ['x'], produces: ['s2'] });
    const [cast, forkful, other] = [FILL('fill: cast', 'f1.ts'), FILL('fill: Forkful cast', 'f2.ts'), FILL('broadcast settings', 'f3.ts')];
    const plan = buildPlan({ graphs: [on('web', g)], tests: [...['E2E-A-1', 'E2E-B-1', 'E2E-C-1'].map((k) => T(k)), cast, forkful, other] });
    assert.deepEqual([plan.gatesOf('E2E-B-1'), plan.gatesOf('E2E-C-1')], [[cast.key], [forkful.key]]);
  },

  async 'what one attempt means: retries, known bugs, and tests that never ran'() {
    const v = (status, expected = 'passed', retry = 0, retries = 0) => verdict({ status, expected, retry, retries });
    assert.deepEqual([v('passed'), v('failed'), v('timedOut'), v('skipped', 'skipped')], ['passed', 'failed', 'failed', 'skipped']);
    assert.equal(v('skipped'), 'notrun'); // an earlier step failed: not a declared skip
    assert.deepEqual([v('failed', 'passed', 0, 2), v('failed', 'passed', 2, 2), v('passed', 'passed', 1, 2)], [null, 'failed', 'passed']);
    assert.equal(v('failed', 'failed', 0, 2), 'pinned'); // Playwright doesn't retry an expected failure
    assert.equal(v('passed', 'failed'), 'failed'); // the bug is fixed: the mark must go
  },

  async 'free memory on a Mac counts what the system can hand out at once'() {
    const text = 'Mach Virtual Memory Statistics: (page size of 16384 bytes)\nPages free:    1000.\nPages active:   9999.\nPages inactive:   2000.\nPages speculative:   500.\nPages purgeable:   500.\n';
    assert.equal(macFreeMB(text), Math.round((4000 * 16384) / 1024 / 1024));
  },

  async 'a slow run: many tests slower blames the machine, a few are named'() {
    const names = Array.from({ length: 10 }, (_, i) => `t${i}`);
    const usual = new Map(names.map((n) => [`f\n${n}`, 3000]));
    const run = (slow, x) => names.map((n, i) => ({ flow: 'f', name: n, label: n, ms: i < slow ? 3000 * x : 3100 }));
    assert.equal(judgePace(run(0, 1), usual), null);
    assert.equal(judgePace(run(10, 1.2), usual), null); // ordinary noise
    assert.equal(judgePace(run(10, 2.5), usual).kind, 'all');
    assert.equal(judgePace(run(5, 4), usual).kind, 'all'); // a slow spell that ended halfway
    const few = judgePace(run(1, 4), usual);
    assert.deepEqual([few.kind, few.tests.map((t) => t.label)], ['some', ['t0']]);
    assert.match(renderPace(few), /t0 {2}12\.0s, usually 3\.0s/);
    assert.equal(judgePace([{ flow: 'f', name: 't0', label: 't0', ms: 900 }], new Map([['f\nt0', 200]])), null); // 4x, but under a second
    assert.equal(judgePace(run(10, 5), new Map()), null); // no history: say nothing
  },

  async 'the usual time of a test comes only from passes under the same conditions'() {
    const here = { machine: 'm1', workers: 4, setup: 'api', target: 'local' };
    const line = (ms, extra = {}, ok = true) => ({ ...here, flow: 'f', cases: [{ name: 'a', ok, ms }], ...extra });
    const of = (...lines) => usualTimes(lines, here).get('f\na');
    assert.equal(of(line(1000), line(2000)), undefined); // two passes are not a habit
    assert.equal(of(line(1000), line(9000), line(2000)), 2000); // the middle one: a single slow run doesn't move it
    const others = [{ machine: 'm2' }, { workers: 1 }, { setup: 'ui' }, { target: 'deployed' }].map((x) => line(50, x));
    assert.equal(of(line(1000), line(1000), line(1000), ...others, line(50, {}, false), { ...here, flow: 'f', cases: [{ name: 'a', ok: true }] }), 1000);
    assert.equal(of(...Array(20).fill(line(9000)), ...Array(10).fill(line(1000))), 1000); // follows the suite
  },

  async 'full speed: Windows only, only after a yes, and one run can override the setting'() {
    const w = (o) => wantsFullSpeed({ platform: 'win32', env: '', ...o });
    assert.deepEqual([w({}), w({ setting: false }), w({ env: 'off' }), w({ setting: true }), w({ setting: true, env: 'off' }), w({ env: 'on' })], [false, false, false, true, false, true]);
    assert.deepEqual(['darwin', 'linux'].map((platform) => wantsFullSpeed({ platform, env: 'on' })), [false, false]);
    const all = { kind: 'all', ratio: 2, slower: 9, of: 10 };
    assert.match(renderPace(all, { windows: true }), /another window/);
    assert.doesNotMatch(renderPace(all, { windows: true, fullSpeed: true }) + renderPace(all), /another window/); // don't blame what was ruled out
  },

  async 'a measurement on a machine that changed speed is refused'() {
    assert.deepEqual([drift(38, 40), drift(40, 33)], [null, null]);
    assert.ok(drift(38, 76) === 2 && drift(76, 38) === 2); // slower or faster at the end: both spoil it
  },

  async 'a computer nobody has measured: the runner offers it after a whole run, and a no is remembered'() {
    const root = mkdtempSync(path.join(os.tmpdir(), 'cuespec size '));
    try {
      const cfg = { root, e2eDir: 'e2e', run: { workers: 'auto' } };
      const env = process.env.E2E_WORKERS;
      delete process.env.E2E_WORKERS;
      const offers = (o = {}, flag) => offersSizing({ choice: chooseWorkers(cfg, flag), selected: false, tests: 30, ...o });
      assert.deepEqual([chooseWorkers(cfg).workers, offers()], [1, true]);
      assert.deepEqual([offers({ selected: true }), offers({ tests: 3 }), offers({}, '1')], [false, false, false]); // one flow, a few tests, or a number somebody gave
      // the command that works in this project
      assert.match(sizingCommand(cfg), /^node .*size-workers\.mjs$/);
      mkdirSync(path.join(root, 'e2e'));
      writeFileSync(path.join(root, 'e2e', 'cuespec.cjs'), '');
      assert.equal(sizingCommand(cfg), 'node e2e/cuespec.cjs size-workers');
      const text = sizingOffer({ command: sizingCommand(cfg), root, minutes: 3 });
      assert.match(text, /about 3 minutes[\s\S]*yes: node e2e\/cuespec\.cjs size-workers\n[\s\S]*size-workers --never/);
      assert.deepEqual([sizingMinutes(51, 2600), sizingMinutes(4, 100), sizingMinutes(300, 40_000)], [4, 2, 26]); // slow tests take longer, and that is said
      declineSizing(cfg);
      assert.deepEqual([chooseWorkers(cfg).workers, offers()], [1, false]);
      assert.match(chooseWorkers(cfg).from, /as somebody chose/);
      saveSizing(cfg, { measuredAt: '2026-01-01T00:00', recommended: 4 }); // measured after all
      assert.deepEqual([chooseWorkers(cfg).workers, offers()], [4, false]);
      if (env !== undefined) process.env.E2E_WORKERS = env;
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  },

  async 'CueSpec is found next to the project, else in the home folder; CUESPEC_DIR wins, and a wrong one is said'() {
    project(({ e2e, put, copy, beside, home, where }) => {
      assert.match(where(), /^CueSpec was not found on this computer\..*git clone .*cuespec"/s);
      copy(home, '0.1.0');
      assert.match(where(), /^CueSpec 0\.1\.0 in /);
      copy(beside, '0.2.0');
      assert.match(where(), /^CueSpec 0\.2\.0 in /);
      const clone = copy(path.join(e2e, '..', '..', 'my clone'), '0.1.5');
      assert.match(where({ CUESPEC_DIR: clone }), /^CueSpec 0\.1\.5 in /);
      put(path.join(e2e, '.env'), 'CUESPEC_DIR=../my clone\n');
      assert.match(where(), /^CueSpec 0\.1\.5 in /);
      assert.match(where({ CUESPEC_DIR: 'gone' }), /^CUESPEC_DIR is gone, but/); // not silently another copy
    });
  },

  async 'the instructions for an agent: complete, neutral, and every file they name exists'() {
    const root = fileURLToPath(new URL('../..', import.meta.url));
    project(({ node }) => {
      const list = node(['cuespec.cjs', 'skill'], { CUESPEC_DIR: root }).out;
      const names = [...list.matchAll(/^ {2}([a-z0-9-]+) /gm)].map((m) => m[1]);
      assert.ok(['start', 'author-flow', 'write-test', 'triage-red', 'track-changes', 'resume-work', 'e2e-setup', 'test-reviewer', 'impact-predictor'].every((n) => names.includes(n)));
      for (const name of names) {
        const { out, code } = node(['cuespec.cjs', 'skill', name], { CUESPEC_DIR: root });
        const file = /^\(From (.+?)\. Paths/.exec(out)[1];
        assert.equal(code, 0);
        for (const [, link] of out.matchAll(/`((?:\.\.\/)+[^`<\s]*)/g)) assert.ok(existsSync(path.resolve(path.dirname(file), link)), `${name}: ${link}`);
        for (const [, other] of out.matchAll(/cuespec\.cjs skill ([a-z-]+)/g)) assert.ok(names.includes(other), `${name}: skill ${other}`);
        assert.doesNotMatch(out, /\$\{|\b(sonnet|opus|gpt|gemini)\b/i);
      }
      assert.equal(node(['cuespec.cjs', 'skill', 'nope'], { CUESPEC_DIR: root }).code, 2);
    });
  },

  async 'without CueSpec the tests still run, and say once that nothing is recorded'() {
    project(({ node }) => {
      const load = ['-e', "const c = require('./cuespec.cjs'); console.log(JSON.stringify([c.cuespecReporters(), c.setupMode()]))"];
      const first = node(load);
      assert.equal(first.out, '[[],"api"]'); // and a setupMode in a comment isn't the choice
      assert.match(first.err, /NOT added to the run history.*git clone https:\/\/github\.com/s);
      assert.equal(node(load, { CUESPEC_MISSING_SAID: '1' }).err, ''); // a worker process
      assert.equal(node(['cuespec.cjs', 'run']).code, 2);
    });
  },

  async 'e2e/.env is read, the command line wins, and an empty line is not a value'() {
    project(({ e2e, put, node }) => {
      put(path.join(e2e, '.env'), '\uFEFFE2E_BASE_URL=http://file\r\nE2E_ADMIN_PASSWORD="a#b c"\r\nE2E_ADMIN_EMAIL=\r\n');
      const read = ['-e', "require('./cuespec.cjs'); const e = process.env; console.log(JSON.stringify([e.E2E_BASE_URL, e.E2E_ADMIN_PASSWORD, e.E2E_ADMIN_EMAIL ?? null]))"];
      assert.equal(node(read).out, '["http://file","a#b c",null]');
      assert.equal(node(read, { E2E_BASE_URL: 'http://typed' }).out, '["http://typed","a#b c",null]');
    });
  },

  async 'a tool gets its arguments, the repo root and the address, and its exit code comes back'() {
    project(({ e2e, put, copy, beside, node }) => {
      copy(beside, '0.9.0');
      put(path.join(e2e, '.env'), 'E2E_BASE_URL=http://file\n');
      const r = node(['cuespec.cjs', 'run', 'a b', '--yes']);
      const [cwd, args, url] = JSON.parse(r.out);
      assert.deepEqual([path.basename(cwd), args, url, r.code], ['repo', ['a b', '--yes'], 'http://file', 7]);
      assert.match(node(['cuespec.cjs', 'canvas']).out, /isn't prepared yet.*setup$/s);
      assert.match(node(['cuespec.cjs', 'nope']).out, /^Unknown command "nope"/);
    });
  },

  async 'status works before anything was ever run'() {
    project(({ e2e, put, node }) => {
      put(path.join(e2e, 'specs', 'mobile', 'delivery', 'accept-v1.orch.mjs'), 'export default {};');
      const r = node(['cuespec.cjs', 'status'], { CUESPEC_DIR: fileURLToPath(new URL('../..', import.meta.url)) });
      assert.deepEqual([r.code, r.err], [0, '']);
      assert.match(r.out, /0 passing, 0 failing, 1 never run \(of 1\); 0 runs on record/);
    });
  },

  async 'status counts web spec files, and one green test does not turn a red file green'() {
    project(({ e2e, put, node }) => {
      const spec = (name) => put(path.join(e2e, 'specs', 'web', ...name.split('/')), '');
      ['menu/10-add-v1.spec.ts', 'menu/11-hide-v1.spec.ts', 'cart/20-pay-v1.spec.ts', 'cart/21-new-v1.spec.ts', 'cart/pay.golden.ts'].forEach(spec);
      spec('cart/22-door-v1.web.spec.ts'); // the web half of a recipe is that recipe's, not a flow of its own
      spec('cart/22-door-v1.orch.mjs');
      const line = (day, flow, status, cases) =>
        JSON.stringify({ at: `2026-01-0${day}T10:00:00Z`, flow: `web:specs/web/${flow}.spec.ts`, status, target: 'local', cases: Object.entries(cases).map(([name, ok]) => ({ name, ok })) });
      put(
        path.join(e2e, 'run-ledger', 'runs.jsonl'),
        [
          line(1, 'menu/10-add-v1', 'FAILED', { 'E2E-10-001 · a': true, 'E2E-10-002 · b': false }),
          line(2, 'menu/10-add-v1', 'PASSED', { 'E2E-10-001 · a': true }), // only the green one was run again
          line(1, 'menu/11-hide-v1', 'FAILED', { 'E2E-11-001 · old name': false }),
          line(2, 'menu/11-hide-v1', 'PASSED', { 'E2E-11-001 · new name': true }), // the whole file, renamed test
          line(1, 'cart/20-pay-v1', 'PASSED', { 'E2E-20-001 · a': true }),
          line(2, 'cart/20-pay-v1', 'BLOCKED', { 'E2E-20-001 · a': 'blocked' }), // tested nothing: the pass stands
        ].join('\n'),
      );
      const r = node(['cuespec.cjs', 'status'], { CUESPEC_DIR: fileURLToPath(new URL('../..', import.meta.url)) });
      assert.match(r.out, /2 passing, 1 failing, 2 never run \(of 5\); 6 runs on record/); // never run: 21 and the recipe
      const md = readFileSync(path.join(e2e, 'run-ledger', 'STATUS.md'), 'utf8');
      assert.match(md, /10-add-v1 \| \*\*failed\*\* \(1 of 2 tests pass\).*red: E2E-10-002; last run covered only part/);
      assert.match(md, /20-pay-v1 \| pass \(1 of 1 tests pass\).*blocked .*so not tested then/);
    });
  },

  async 'context names the files of a feature and of what it builds on, also through a Store, and no others'() {
    project(({ e2e, put, node }) => {
      const sections = {
        accounts: flow('sign-up', [], 'E2E-1-1', ['customer']),
        saved: { nodes: [{ id: 'st', type: 'credential', requires: ['customer'], produces: ['saved-customer'] }], edges: [] },
        menu: flow('dish', [], 'E2E-2-1', ['menu']),
        checkout: flow('pay', ['saved-customer', 'menu'], 'E2E-3-1', ['order']),
        kitchen: flow('cook', ['order'], 'E2E-4-1', []),
      };
      for (const [id, g] of Object.entries(sections)) put(path.join(e2e, 'data', `${id}.json`), JSON.stringify(g));
      put(path.join(e2e, 'data', 'manifest.json'), JSON.stringify({ sections: Object.keys(sections).map((id) => ({ id, canvas: 'web', graph: `${id}.json` })) }));
      put(path.join(e2e, 'docs', 'DECISIONS.md'), 'x');
      for (const id of ['accounts', 'checkout', 'kitchen']) put(path.join(e2e, 'docs', 'features', `${id}.md`), 'x');
      const ask = (...a) => node(['cuespec.cjs', 'context', ...a], { CUESPEC_DIR: fileURLToPath(new URL('../..', import.meta.url)) });
      const { out } = ask('checkout');
      assert.deepEqual(out.match(/e2e\/docs\/\S+\.md/g), ['e2e/docs/DECISIONS.md', 'e2e/docs/features/checkout.md', 'e2e/docs/features/accounts.md']);
      assert.match(out, /builds on .*menu.*nothing recorded/);
      assert.match(ask('menu').out, /Nothing recorded about "menu" itself yet/);
      assert.deepEqual([ask('nope').code, ask().code], [2, 0]);
    });
  },

  async 'which copy of the app is running: mine, another one, or not known'() {
    const mine = path.resolve('/work/shop');
    const other = path.resolve('/work/shop-old');
    const vite = (dir) => `node "${path.join(dir, 'node_modules', '.bin', '..', 'vite', 'bin', 'vite.js')}"`;
    const npm = `"${path.resolve('/tools/nodejs/node.exe')}" "${path.resolve('/tools/nodejs/node_modules/npm/bin/npm-cli.js')}" run dev`;
    assert.equal(folderFrom([vite(mine)], mine), mine);
    assert.equal(folderFrom([vite(path.join(mine, 'frontend')), npm], mine), mine);
    assert.equal(folderFrom([vite(other), npm], mine), other); // "shop-old" starts like "shop" but isn't it
    assert.equal(folderFrom([`python ${path.join(mine, 'manage.py')} runserver`], mine), mine);
    assert.equal(folderFrom([npm, 'docker-proxy -p 3000'], mine), null);
  },

  async 'a run record that was cut off does not swallow the next one'() {
    project(({ e2e, put, node }) => {
      const file = put(path.join(e2e, 'run-ledger', 'runs.jsonl'), '{"at":"2026-01-01","flow":"web:a","sta');
      const env = { CUESPEC_DIR: fileURLToPath(new URL('../..', import.meta.url)) };
      const add = `import(${JSON.stringify(pathToFileURL(fileURLToPath(new URL('../run-ledger/ledger.mjs', import.meta.url))).href)}).then((l) => { l.appendRun({ flow: 'web:b', status: 'PASSED' }, { baseUrl: 'http://localhost:1' }); console.log(l.readLedger().map((r) => r.flow + ' ' + r.product.app?.mismatch).join()); })`;
      assert.equal(node(['-e', add], { ...env, CUESPEC_CONFIG: path.join(e2e, '..', 'cuespec.config.mjs') }).out.replace('undefined', 'null'), 'web:b null'); // nothing answers there: not known, not "fine"
      assert.equal(readFileSync(file, 'utf8').split('\n').length, 3);
    });
  },

  async 'broken files are named in one sentence, without a stack trace'() {
    project(({ e2e, put, node }) => {
      const env = { CUESPEC_DIR: fileURLToPath(new URL('../..', import.meta.url)) };
      put(path.join(e2e, 'data', 'manifest.json'), JSON.stringify({ sections: [{ id: 'menu', canvas: 'web', graph: 'menu.json' }] }));
      put(path.join(e2e, 'data', 'menu.json'), '{\n "id": "menu"\n "nodes": []\n}');
      const r = node(['cuespec.cjs', 'context', 'menu'], env);
      assert.match(r.err, /^e2e\/data\/menu\.json is not valid JSON: look near line 3 [^\n]*$/);
      assert.equal(r.code, 2);
      put(path.join(e2e, '..', 'cuespec.config.mjs'), 'export default {');
      assert.match(node(['cuespec.cjs', 'context', 'menu'], env).err, /^[^\n]*cuespec\.config\.mjs can't be read: [^\n]*$/);
    });
  },

  async 'a test that is not on the canvas runs, and is listed'() {
    const plan = buildPlan({ graphs: [on('web', graph(flow('a', [], 'E2E-A-1', [])))], tests: [T('E2E-A-1'), T('E2E-Q-9')] });
    assert.match(renderPlan(plan, { workers: 1 }), /Not on the canvas, so no flow gates them.*:\n {3}- E2E-Q-9/);
    assert.equal((await play(plan)).state.get('E2E-Q-9'), 'passed');
  },
};

let bad = 0;
for (const [name, run] of Object.entries(cases)) {
  try {
    await run();
    console.log(`ok    ${name}`);
  } catch (e) {
    bad += 1;
    console.log(`FAIL  ${name}\n      ${String(e.message).split('\n').slice(0, 8).join('\n      ')}`);
  }
}
console.log(`\n${Object.keys(cases).length - bad} of ${Object.keys(cases).length} cases pass`);
process.exit(bad ? 1 : 0);
