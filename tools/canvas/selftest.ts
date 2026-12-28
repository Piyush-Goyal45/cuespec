/**
 * Trick cases for loading and saving flows: `npx tsx tools/canvas/selftest.ts`. No browser, a second or two.
 * Every case once lost somebody's work, or could have. The canvas's own logic (the store) runs here against the real server
 * code; only the drawing is left out.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Graph } from '@cuespec/schema';
import * as hosted from '../../packages/web/src/lib/hosted';
import { readFlows, writeFlows } from '../../packages/web/src/lib/flowsFile';
import { buildServer } from '../../packages/server/src/server';
import { useGraphStore, hasUnsaved } from '../../packages/web/src/store/graphStore';
import { absolute, sizeOf } from '../../packages/web/src/store/view';
import { labelSpot } from '../../packages/web/src/flow/edgePath';
import { compare, isDifferent, wordDiff } from '../../packages/web/src/store/compare';
import { useCompareStore } from '../../packages/web/src/store/compareStore';
import { marksOf, nextFlow, readShape, screenFor, sum } from '../../packages/web/src/live/marks';
import type { MapSection } from '../../packages/web/src/live/marks';
import type { LiveRun, LiveTest } from '../run/live-file.mjs';
import { liveFile, tellLive } from '../run/live-file.mjs';

const FLOW = {
  id: 'checkout',
  title: 'Checkout',
  version: 1,
  owner: 'Asha', // nobody told the canvas about this field
  nodes: [
    { id: 'start', type: 'workflow-start', workflowTitle: 'PAY', version: '1' },
    { type: 'action', id: 'pay', action: 'Pay', status: 'draft', expectedByRole: {}, ticket: 'T-1' },
    { id: 'down', type: 'action', action: 'The bank is down', status: 'draft', expectedByRole: {}, hidden: true },
    { id: 'note', type: 'comment', text: 'Ask about tips', flavor: 'personal' },
    { id: 'end', type: 'workflow-end', workflowTitle: 'PAY', version: '1' },
  ],
  edges: [
    { id: 'e1', source: 'start', target: 'pay', kind: 'flow', label: 'card', colour: 'red' },
    { id: 'e2', source: 'pay', target: 'down', kind: 'flow' },
    { id: 'e3', source: 'pay', target: 'end', kind: 'flow' },
  ],
} as unknown as Graph;

/** sign up (3 rows) -> verify -> saved customer; beside them a way in, and a step nobody has tested. */
const TESTED = [
  {
    id: 'acc',
    nodes: [
      { id: 'st', type: 'workflow-start', workflowTitle: 'SIGN UP', version: '1' },
      { id: 'open', type: 'action', action: 'Open the form', status: 'coded', expectedByRole: {} },
      { id: 'fill', type: 'looper', action: 'Fill it', status: 'coded', specRef: 'T-1, T-2, T-3', sheetRef: 'x.csv', expectedByRole: {} },
      { id: 'verify', type: 'action', kind: 'golden', action: 'Verify', status: 'coded', specRef: 'T-4', expectedByRole: {} },
      { id: 'later', type: 'action', kind: 'variant', action: 'Later', status: 'refined', specRef: 'T-9', expectedByRole: {} },
      { id: 'en', type: 'workflow-end', workflowTitle: 'SIGN UP', version: '1', produces: ['customer'] },
      { id: 'saved', type: 'credential', key: 'savedCustomer', requires: ['customer'], produces: ['store'] },
      { id: 'admin', type: 'credential', key: 'admin', produces: ['admin'] },
    ],
    edges: [['st', 'open'], ['open', 'fill'], ['fill', 'verify'], ['fill', 'later'], ['verify', 'en']].map(([source, target]) => ({ source, target })),
  },
] as unknown as MapSection[];
const RUN = (tests: Record<string, LiveTest['s']>, over = false): LiveRun => ({ id: 'r', by: 'runner', startedAt: 0, endedAt: over ? 9 : null, stopped: false, tests: Object.fromEntries(Object.entries(tests).map(([k, s]) => [k, { s }])) });
const shown = (run: LiveRun) => Object.fromEntries(Object.entries(marksOf(run, readShape(TESTED))).map(([k, m]) => [k.slice(5), m]));

type Store = ReturnType<typeof useGraphStore.getState>;
const S = (): Store => useGraphStore.getState();

/** A project on disk with its server, without opening a port. */
async function canvas(files: Record<string, unknown>, use: (c: { dir: string; get: (u: string, h?: object) => Promise<any>; put: (u: string, b: unknown, h?: object) => Promise<any>; file: (f: string) => string; write: (f: string, t: string) => void; git: (...a: string[]) => string }) => Promise<void>) {
  const dir = mkdtempSync(join(tmpdir(), 'cuespec canvas '));
  const write = (f: string, text: string) => {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    writeFileSync(join(dir, f), text);
  };
  for (const [f, content] of Object.entries(files)) write(f, typeof content === 'string' ? content : JSON.stringify(content, null, 2));
  const app = await buildServer({ host: '127.0.0.1', port: 0, logLevel: 'silent', appName: 'test', dataDir: dir, webDir: null } as Parameters<typeof buildServer>[0]);
  const local = { host: 'localhost:7790' };
  // the canvas talks to this server as it does in the browser
  const underway = new Set<Promise<unknown>>(); // the canvas saves places in the background; wait for that before cleaning up
  const talk = (async (url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) => {
    const r = await app.inject({ method: (init.method ?? 'GET') as 'GET', url, headers: { ...local, ...init.headers }, payload: init.body });
    return new Response(r.body, { status: r.statusCode, headers: r.headers as Record<string, string> });
  }) as unknown as typeof fetch;
  globalThis.fetch = ((...a: Parameters<typeof fetch>) => {
    const answer = talk(...a);
    underway.add(answer);
    void answer.finally(() => underway.delete(answer)).catch(() => undefined);
    return answer;
  }) as typeof fetch;
  useGraphStore.setState(useGraphStore.getInitialState(), true);
  useCompareStore.setState(useCompareStore.getInitialState(), true);
  try {
    await use({
      get: (url, headers = {}) => app.inject({ method: 'GET', url, headers: { ...local, ...headers } }),
      put: (url, payload, headers = {}) => app.inject({ method: 'PUT', url, payload: payload as object, headers: { ...local, ...headers } }),
      dir,
      file: (f) => readFileSync(join(dir, f), 'utf8'),
      write,
      git: (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.test', '-c', 'core.autocrlf=false', '-c', 'maintenance.auto=false', '-c', 'gc.auto=0', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }),
    });
  } finally {
    useCompareStore.getState().close();
    for (let quiet = 0; quiet < 3; quiet = underway.size ? 0 : quiet + 1) await new Promise((go) => setTimeout(go, 10));
    await app.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
}
const manifest = (...sections: object[]) => ({ project: 'p', version: 1, canvases: [{ id: 'web', title: 'Web' }, { id: 'phone', title: 'Phone' }], sections });
const web = { id: 'checkout', title: 'Checkout', canvas: 'web', graph: 'web.json' };
const menu = { id: 'menu', title: 'Menu', canvas: 'web', graph: 'menu.json' };
const MENU = {
  id: 'menu',
  title: 'Menu',
  version: 1,
  nodes: [
    { id: 'dish', type: 'action', feature: 'dishes', action: 'Add a dish', status: 'draft', expectedByRole: {} },
    { id: 'price', type: 'action', feature: 'prices', action: 'Set a price', status: 'draft', expectedByRole: {} },
  ],
  edges: [{ id: 'm1', source: 'dish', target: 'price', kind: 'flow' }],
} as unknown as Graph;
const phone = { id: 'checkout', title: 'Checkout', canvas: 'phone', graph: 'phone.json' };

const cases: Record<string, () => void | Promise<void>> = {
  'opening, switching and saving one edit changes only that, with cards hidden and unknown fields': () =>
    canvas({ 'manifest.json': manifest(web, menu), 'web.json': FLOW, 'menu.json': MENU }, async ({ file }) => {
      await S().init();
      assert.equal(S().nodes.some((n) => n.id === 'checkout::down'), false); // hidden
      S().updateNode('checkout::pay', (n) => ({ ...n, action: 'Pay by card' }) as typeof n);
      await S().selectSection('menu');
      await S().setViewMode('all');
      await S().setShowDetail(true);
      assert.equal(S().nodes.some((n) => n.id === 'checkout::down'), true);
      await S().save();
      assert.equal(file('web.json'), `${JSON.stringify({ ...FLOW, nodes: FLOW.nodes.map((n) => (n.id === 'pay' ? { ...n, action: 'Pay by card' } : n)) }, null, 2)}\n`);
      assert.equal(file('menu.json'), JSON.stringify(MENU, null, 2)); // not even touched
      assert.equal(hasUnsaved(S()), false);
    }),
  'every kind of card can be added in both views, empty, and saved': () =>
    canvas({ 'manifest.json': manifest(web, menu), 'web.json': FLOW, 'menu.json': MENU }, async ({ file }) => {
      await S().init();
      const kinds = ['action', 'looper', 'workflow-start', 'workflow-end', 'reference', 'comment', 'precondition', 'credential'] as const;
      for (const k of kinds) {
        S().select(null);
        await S().add(k, { x: 0, y: 0 });
      }
      assert.equal(JSON.parse(JSON.stringify(S().content!.docs['web/checkout']!.graph.nodes)).length, FLOW.nodes.length + 8);
      await S().setViewMode('all');
      for (const k of kinds) {
        S().select(null);
        await S().add(k, { x: 5000, y: 100 });
      }
      await S().save();
      assert.equal(S().error, null);
      assert.equal(JSON.parse(file('canvas/web/sections/loose-cards/graph.json')).nodes.length, 8); // selected nothing: belongs to no section
      assert.equal(S().nodes.some((n) => n.type === 'pmGroup' && /loose/i.test(n.id + n.data.label)), false); // and that is never drawn as a box
      const step = S().nodes.find((n) => n.id.startsWith('loose-cards::step'))!;
      assert.deepEqual([step.parentId, step.position.x], [undefined, 5000 - 130]); // where the person was looking
    }),
  'nothing else moves when a card is added, and its box makes room': () =>
    canvas({ 'manifest.json': manifest(web, menu), 'web.json': FLOW, 'menu.json': MENU }, async () => {
      await S().init();
      await S().setViewMode('all');
      const before = Object.fromEntries(S().nodes.map((n) => [n.id, absolute(S().nodes, n.id)]));
      S().select('checkout::end');
      await S().add('action', { x: 0, y: 0 });
      const now = S().nodes;
      for (const [id, at] of Object.entries(before)) assert.deepEqual(absolute(now, id), at, id);
      const added = now.find((n) => n.id === S().selectedId)!;
      const box = now.find((n) => n.id === added.parentId)!;
      assert.ok(added.position.y + sizeOf(added).height <= sizeOf(box).height && added.position.x + sizeOf(added).width <= sizeOf(box).width);
      const touch = now.filter((n) => n.id !== added.id && n.parentId === added.parentId && n.type === 'pm').filter((n) => Math.abs(n.position.x - added.position.x) < 260 && n.position.y < added.position.y + 60 && added.position.y < n.position.y + 60);
      assert.deepEqual(touch.map((n) => n.id), []);
    }),
  'undo takes back any edit, one by one, and then nothing is unsaved; redo brings all of it back': () =>
    canvas({ 'manifest.json': manifest(web, menu), 'web.json': FLOW, 'menu.json': MENU }, async ({ file }) => {
      await S().init();
      const say = () => JSON.stringify([S().content!.docs['web/checkout']?.graph, S().content!.docs['web/menu']?.graph, S().content!.manifest.sections.map((x) => x.title), S().content!.links]);
      const states = [say()];
      const did = async (what: () => unknown) => {
        await what();
        await new Promise((r) => setTimeout(r, 5));
        assert.notEqual(say(), states.at(-1), String(what));
        states.push(say());
      };
      await did(() => S().updateNode('checkout::pay', (n) => ({ ...n, action: 'x' }) as typeof n));
      await S().setViewMode('all');
      await did(() => S().add('group', { x: 0, y: 0 }).then(() => (S().select('group__checkout'), S().add('group', { x: 0, y: 0 }))));
      await did(() => S().renameGroup('checkout', 'new-group', 'Extra cards'));
      await did(() => S().moveTo('checkout::pay', 'menu', undefined));
      await did(() => S().onConnect({ source: 'checkout::start', target: 'menu::dish', sourceHandle: null, targetHandle: null }));
      await did(() => S().labelLine(`link::${S().content!.links.at(-1)!.id}`, 'see'));
      await did(() => S().removeItems(['checkout::start'], []));
      await did(() => S().renameSection('menu', 'The menu'));
      await did(() => S().deleteSection('checkout'));
      for (let i = states.length - 2; i >= 0; i -= 1) {
        await S().undo();
        assert.equal(say(), states[i], `undo to ${i}`);
      }
      assert.equal(hasUnsaved(S()), false);
      for (let i = 1; i < states.length; i += 1) {
        await S().redo();
        assert.equal(say(), states[i], `redo to ${i}`);
      }
      while (S().past.length) await S().undo();
      await S().save();
      assert.equal(file('web.json'), JSON.stringify(FLOW, null, 2));
    }),
  'a card moved to another section keeps its lines and its text, and nothing is left behind': () =>
    canvas({ 'manifest.json': manifest(web, menu), 'web.json': FLOW, 'menu.json': MENU }, async ({ file }) => {
      await S().init();
      await S().setViewMode('all');
      await S().moveTo('checkout::pay', 'menu', undefined);
      await S().save();
      const [a, b, links] = [JSON.parse(file('web.json')), JSON.parse(file('menu.json')), JSON.parse(file('links.json')).links];
      assert.deepEqual([a.nodes.some((n: { id: string }) => n.id === 'pay'), a.edges.length], [false, 0]);
      assert.equal(b.nodes.find((n: { id: string }) => n.id === 'pay').ticket, 'T-1');
      assert.deepEqual(links.map((l: { source: string; target: string; label?: string }) => [l.source, l.target, l.label]), [['checkout/start', 'menu/pay', 'card'], ['menu/pay', 'checkout/down', undefined], ['menu/pay', 'checkout/end', undefined]]);
      await S().moveTo('menu::pay', 'checkout', undefined); // and back: the lines are steps of the flow again
      assert.deepEqual([S().content!.links.length, S().content!.docs['web/checkout']!.graph.edges.length], [0, 3]);
    }),
  'dropped on another box a card belongs there; dropped on the map to none; inside its own box to the same one': () =>
    canvas({ 'manifest.json': manifest(web, menu), 'web.json': FLOW, 'menu.json': MENU }, async () => {
      await S().init();
      await S().setViewMode('all');
      const drop = async (id: string, to: { x: number; y: number }) => {
        S().dragStarted();
        const box = absolute(S().nodes, S().nodes.find((n) => n.id === id)!.parentId ?? '');
        useGraphStore.setState((s) => ({ nodes: s.nodes.map((n) => (n.id === id ? { ...n, position: { x: to.x - box.x, y: to.y - box.y } } : n)) }));
        await S().dropped([id]);
      };
      const menuBox = absolute(S().nodes, 'group__menu');
      await drop('checkout::pay', { x: menuBox.x + 20, y: menuBox.y + 40 });
      assert.equal(S().selectedId, 'menu::pay');
      assert.deepEqual(absolute(S().nodes, 'menu::pay'), { x: menuBox.x + 20, y: menuBox.y + 40 }); // it stays where it was dropped
      await drop('menu::pay', { x: 9000, y: 9000 });
      assert.deepEqual([S().selectedId, absolute(S().nodes, 'loose-cards::pay')], ['loose-cards::pay', { x: 9000, y: 9000 }]);
      const end = absolute(S().nodes, 'checkout::end');
      await drop('checkout::end', { x: end.x + 30, y: end.y + 30 });
      assert.ok(S().content!.docs['web/checkout']!.graph.nodes.some((n) => n.id === 'end'));
      await S().selectSection('checkout'); // the place is kept, also in the other view and after a reload
      await S().setViewMode('all');
      assert.deepEqual(absolute(S().nodes, 'loose-cards::pay'), { x: 9000, y: 9000 });
    }),
  'a new section gets its own file; a deleted one leaves the list but not the disk': () =>
    canvas({ 'manifest.json': manifest(web, menu), 'web.json': FLOW, 'menu.json': MENU }, async ({ file }) => {
      await S().init();
      await S().add('section', { x: 0, y: 0 });
      assert.equal(S().selectedId, 'group__new-section');
      assert.ok(S().nodes.some((n) => n.id === 'group__new-section')); // empty, but there is a box to put cards in
      S().renameSection('new-section', 'Gift cards');
      await S().add('action', { x: 0, y: 0 });
      await S().deleteSection('menu');
      await S().save();
      assert.equal(S().error, null);
      const list = JSON.parse(file('manifest.json')).sections;
      assert.deepEqual(list.map((x: { id: string; title: string }) => [x.id, x.title]), [['checkout', 'Checkout'], ['new-section', 'Gift cards']]);
      assert.equal(JSON.parse(file(list[1].graph)).nodes.length, 1);
      assert.equal(JSON.parse(file('menu.json')).id, 'menu');
      await S().undo(); // also after saving
      await S().save();
      assert.equal(JSON.parse(file('manifest.json')).sections.length, 3);
      assert.equal(JSON.parse(file('menu.json')).nodes.length, MENU.nodes.length);
    }),
  'editing and undoing words never writes the file with the places': () =>
    canvas({ 'manifest.json': manifest(web, menu), 'web.json': FLOW, 'menu.json': MENU }, async ({ file }) => {
      await S().init();
      await S().setViewMode('all');
      S().updateNode('checkout::pay', (n) => ({ ...n, action: 'x' }) as typeof n);
      await S().undo();
      await S().redo();
      await S().save();
      await new Promise((r) => setTimeout(r, 100));
      assert.throws(() => file('all-layout.json'));
    }),
  'a word on a line keeps off the cards': () => {
    const [left, right] = [{ left: 0, top: 0, right: 200, bottom: 80 }, { left: 300, top: 0, right: 500, bottom: 80 }];
    const straight = [{ x: 200, y: 40 }, { x: 300, y: 40 }];
    assert.deepEqual(labelSpot(straight, straight[1]!, 'approve', [left, right]), { x: 250, y: 40 }, 'the usual place is on the card, so the middle of the gap');
    const bent = [{ x: 200, y: 40 }, { x: 250, y: 40 }, { x: 250, y: 300 }, { x: 300, y: 300 }];
    assert.deepEqual(labelSpot(bent, bent[2]!, 'no', [left]), bent[2], 'nothing in the way: it stays where it was');
    // several lines end at one card: the word stands on the part that only this line has
    const below = [{ left: 230, top: 290, right: 290, bottom: 310 }];
    assert.deepEqual(labelSpot(bent, bent[2]!, 'no', below, 'target'), { x: 225, y: 40 });
    assert.deepEqual(labelSpot(bent, bent[2]!, 'no', below, 'source'), { x: 250, y: 170 });
  },
  'the gift card version of the example: only what gift cards change, and a new card says what everybody sees': () => {
    const example = join(dirname(fileURLToPath(import.meta.url)), '../../examples/food-delivery');
    const read = (dirs: string[], file: string) => JSON.parse(readFileSync(dirs.map((d) => join(example, d, file)).find((f) => existsSync(f))!, 'utf8'));
    const version = (dirs: string[]) => {
      const { sections } = read(dirs, 'manifest.json') as { sections: { id: string; canvas: string; title: string; graph: string }[] };
      return { sections, graphs: Object.fromEntries(sections.map((x) => [`${x.canvas}/${x.id}`, read(dirs, x.graph) as Graph])), sheets: {}, links: [], problems: [] };
    };
    const [was, is] = [version(['data']), version(['versions/gift-cards', 'data'])];
    const web = compare(was, is, 'web');
    const cards = web.sections.flatMap((x) => x.cards);
    assert.deepEqual(cards.filter((c) => c.status === 'changed').map((c) => c.id).sort(), ['checkout::co-pay', 'checkout::ct-add', 'checkout::ct-end', 'order-handling::cx1-do', 'order-handling::cx2-do']);
    assert.deepEqual([web.counts, isDifferent(compare(was, is, 'courier')) || isDifferent(compare(was, is, 'mobile'))], [{ new: 4, changed: 5, removed: 2 }, false]);
    const gift = cards.find((c) => c.id === 'checkout::co-gift')!;
    assert.deepEqual(gift.fields.filter((f) => f.field.endsWith('sees')).map((f) => [f.field, f.before, f.after !== '']), [['customer sees', '', true], ['restaurant sees', '', true]]);
    assert.ok(!gift.fields.some((f) => f.after === gift.title)); // not twice
  },
  'which way the map runs: steps and sections both follow it, and dragged places of one direction stay out of the other': () =>
    canvas({ 'manifest.json': manifest(web, menu), 'web.json': FLOW, 'menu.json': MENU }, async ({ file, write }) => {
      const at = (id: string) => absolute(S().nodes, id);
      const runs = () => {
        const line = S().edges.find((e) => e.source === 'checkout::start')!;
        const [a, b, c, d] = [at('checkout::start'), at('checkout::pay'), at('group__checkout'), at('group__menu')];
        return { steps: b.y > a.y && b.x < a.x + 260 ? 'down' : b.x >= a.x + 260 ? 'right' : '?', from: line.sourceHandle, to: line.targetHandle, sections: Math.abs(d.y - c.y) > Math.abs(d.x - c.x) ? 'down' : 'right' };
      };
      await S().init();
      await S().setViewMode('all');
      assert.deepEqual([S().direction, runs().steps, runs().from, runs().to], ['vertical', 'down', 'bottom', 'top']);
      // somebody drags a box
      S().dragStarted();
      S().onNodesChange([{ type: 'position', id: 'group__menu', position: { x: 777, y: 5555 } }]);
      await S().dropped(['group__menu']);
      await new Promise((r) => setTimeout(r, 100));
      const dragged = JSON.parse(file('all-layout.json')).positions['web/menu'];
      assert.deepEqual([dragged.x, dragged.y], [777, 5555]);
      // the agent writes the other direction; it counts at the next look
      write('manifest.json', JSON.stringify({ ...manifest(web, menu), direction: 'horizontal' }));
      await S().setViewMode('single');
      await S().setViewMode('all');
      assert.deepEqual([S().direction, runs().steps, runs().from, runs().to], ['horizontal', 'right', 'right', 'left']);
      assert.notDeepEqual([at('group__menu').x, at('group__menu').y], [777, 5555]);
      await S().undo(); // taking back the drag of the other direction doesn't pull anything apart
      assert.equal(runs().steps, 'right');
      S().select('checkout::pay'); // a new card goes after the selected one, which is to the right now
      await S().add('action', { x: 0, y: 0 });
      assert.ok(at(S().selectedId!).x >= at('checkout::pay').x + 260 || at(S().selectedId!).y > at('checkout::pay').y);
      await new Promise((r) => setTimeout(r, 100));
      const places = Object.keys(JSON.parse(file('all-layout.json')).positions);
      assert.ok(places.includes('across:web/menu') && places.includes('web/menu'));
      write('manifest.json', JSON.stringify(manifest(web, menu)));
      await S().setViewMode('single');
      await S().setViewMode('all');
      assert.deepEqual([S().direction, at('group__menu').x, at('group__menu').y], ['vertical', 777, 5555]);
    }),
  'places saved many times at once: the file stays whole, and the last one counts': () =>
    canvas({ 'manifest.json': manifest(web), 'web.json': FLOW }, async ({ put, get, file }) => {
      // long and short ones in turns: a short one written into a long one leaves a tail behind
      const places = (n: number) => Object.fromEntries(Array.from({ length: n % 2 ? 3 : 2500 }, (_, i) => [`web/box-${i}`, { x: n, y: i }]));
      for (let round = 0; round < 4; round += 1) {
        await Promise.all(Array.from({ length: 10 }, (_, n) => put('/api/all-layout', { positions: places(n) })));
        assert.deepEqual(JSON.parse(file('all-layout.json')).positions, places(9));
      }
      assert.deepEqual((await get('/api/all-layout')).json().positions, places(9));
    }),
  'broken flow rules are shown, never in the way of saving': () =>
    canvas({ 'manifest.json': manifest(web), 'web.json': FLOW }, async ({ file }) => {
      await S().init();
      S().updateNode('checkout::start', (n) => ({ ...n, version: '' }) as typeof n);
      await new Promise((r) => setTimeout(r, 300));
      assert.match(S().versionErrors.join(), /missing a version/);
      await S().save();
      assert.equal(JSON.parse(file('web.json')).nodes[0].version, '');
    }),
  'an agent changes a file while it is open: fresh when I look again, and never lost when I save': () =>
    canvas({ 'manifest.json': manifest(web, menu), 'web.json': FLOW, 'menu.json': MENU }, async ({ file, write }) => {
      await S().init();
      write('menu.json', JSON.stringify({ ...MENU, title: 'By the agent' }));
      await S().selectSection('menu');
      assert.equal(S().content!.docs['web/menu']!.graph.title, 'By the agent');
      S().updateNode('menu::dish', (n) => ({ ...n, action: 'mine' }) as typeof n);
      write('menu.json', JSON.stringify({ ...MENU, title: 'Again by the agent' }));
      await S().save();
      assert.match(S().conflict!.message, /changed by someone else/);
      assert.match(file('menu.json'), /Again by the agent/);
      await S().takeTheirs();
      assert.deepEqual([S().content!.docs['web/menu']!.graph.title, hasUnsaved(S()), S().conflict], ['Again by the agent', false, null]);
    }),
  'compare: a branch against now, with every kind of change, and nothing in the project is touched': () =>
    canvas({ 'app/readme.txt': 'x', 'manifest.json': manifest(web, menu, { ...menu, id: 'old', title: 'Old things', graph: 'old.json' }), 'web.json': { ...FLOW, nodes: [...FLOW.nodes, { id: 'loop', type: 'looper', action: 'Try amounts', sheetRef: 'sheets/pay.csv', status: 'draft', expectedByRole: {} }] }, 'sheets/pay.csv': 'id,value\na,1\nb,2\n', 'menu.json': MENU, 'old.json': { ...MENU, id: 'old', title: 'Old things', nodes: MENU.nodes.map((n) => ({ ...n, id: `old-${n.id}` })), edges: [] } }, async ({ git, write, file }) => {
      git('init', '-q', '-b', 'main');
      git('add', '-A');
      git('commit', '-q', '-m', 'first flows');
      git('branch', 'before');
      write('sheets/pay.csv', 'id,value\na,1\nb,3\nc,4\n');
      await S().init();
      await S().setViewMode('all');
      S().updateNode('checkout::pay', (n) => ({ ...n, action: 'Pay by card', expectedByRole: { customer: 'A receipt' } }) as typeof n);
      await S().removeItems(['checkout::end'], []);
      await S().moveTo('menu::dish', 'checkout', undefined);
      await S().add('action', { x: 9999, y: 0 });
      await S().deleteSection('old');
      S().renameSection('menu', 'The menu');
      const state = () => [git('status', '--porcelain'), git('rev-parse', 'HEAD'), git('branch', '--show-current'), file('web.json')].join();
      await new Promise((r) => setTimeout(r, 150)); // the edits above save where things are, in the background
      const before = state();
      await useCompareStore.getState().start();
      // one section at a time, starting with the first that has a change
      const onMap = () => [...new Set(useCompareStore.getState().nodes.map((n) => n.id.replace('group__', '').split('::')[0]!))].sort();
      assert.deepEqual([useCompareStore.getState().shown, onMap()], [['checkout'], ['checkout']]);
      await useCompareStore.getState().show('old');
      assert.deepEqual(onMap(), ['old']);
      // a click on what is open closes its list, and another one opens it again: the map stays
      useCompareStore.getState().fold('old');
      assert.deepEqual([useCompareStore.getState().folded, onMap()], [['old'], ['old']]);
      useCompareStore.getState().fold('old');
      assert.deepEqual([useCompareStore.getState().folded, onMap()], [[], ['old']]);
      await useCompareStore.getState().show('checkout', true);
      assert.deepEqual(onMap(), ['checkout', 'old']);
      await useCompareStore.getState().show('old', true);
      assert.deepEqual(onMap(), ['checkout']);
      await useCompareStore.getState().select('old::old-dish', true); // a change in another section opens that one
      assert.deepEqual([onMap(), useCompareStore.getState().focusId], [['old'], 'old::old-dish']);
      await useCompareStore.getState().showAll(true); // the whole map, and it stays when a section is clicked
      assert.deepEqual([onMap(), useCompareStore.getState().opened], [['checkout', 'menu', 'old'], 'old']);
      await useCompareStore.getState().show('checkout');
      assert.deepEqual([onMap().length, useCompareStore.getState().opened, useCompareStore.getState().focusId], [3, 'checkout', 'group__checkout']);
      await useCompareStore.getState().show('checkout');
      assert.deepEqual([onMap().length, useCompareStore.getState().opened], [3, null]); // closed, and nothing else opened
      await useCompareStore.getState().show('checkout');
      const c = useCompareStore.getState();
      assert.deepEqual([c.from, c.to, c.error, c.versions!.branches.sort(), c.versions!.commits.map((x) => x.subject)], ['git:HEAD', 'now', null, ['before', 'main'], ['first flows']]);
      const r = c.results.web!;
      const say = (id: string) => r.sections.find((x) => x.id === id)!.cards.map((x) => `${x.status} ${x.id.split('::')[1]!.replace(/^step-.*/, 'step')}: ${x.fields.map((f) => f.field).join(', ')}`);
      assert.deepEqual(say('checkout').sort(), ['changed dish: Section, Group', 'changed loop: pay.csv, row "b", pay.csv, row "c"', 'changed pay: What happens, customer sees', 'new step: Status', 'removed end: Version']);
      assert.deepEqual(r.sections.find((x) => x.id === 'checkout')!.cards.find((x) => x.id === 'checkout::dish')!.fields[0], { field: 'Section', before: 'The menu', after: 'Checkout' });
      assert.deepEqual([r.sections.find((x) => x.id === 'menu')!.was, say('menu'), r.sections.find((x) => x.id === 'old')!.status, say('old').length], ['Menu', [], 'removed', 2]);
      assert.deepEqual(r.counts, { new: 1, changed: 3, removed: 3 });
      assert.ok(['checkout::end', 'old::old-dish'].every((id) => c.nodes.some((n) => n.id === id && n.data.diff === 'removed'))); // still on the map
      const at = c.nodes.filter((n) => n.type === 'pm').map((n) => ({ ...absolute(c.nodes, n.id), id: n.id }));
      assert.deepEqual(at.filter((a) => at.some((b) => a.id < b.id && Math.abs(a.x - b.x) < 260 && Math.abs(a.y - b.y) < 60)).map((a) => a.id), []); // and covers nothing
      await c.showAll(true);
      assert.deepEqual([onMap(), useCompareStore.getState().edges.filter((e) => e.style?.strokeDasharray && !e.id.includes('::xdep') && c.results.web!.lines[e.id] === 'removed').length], [['checkout', 'menu', 'old'], 0]);
      await c.choose('from', 'git:before');
      assert.deepEqual(useCompareStore.getState().results.web!.counts, r.counts);
      await c.choose('to', 'saved');
      assert.deepEqual(useCompareStore.getState().results.web!.counts, { new: 0, changed: 1, removed: 0 }); // only the sheet was changed on disk
      await useCompareStore.getState().showAll(false);
      assert.deepEqual(onMap(), ['checkout']);
      await useCompareStore.getState().showAll(true); // the unchanged ones too, dimmed
      assert.deepEqual([onMap(), useCompareStore.getState().nodes.filter((n) => n.type === 'pm' && n.data.diff !== 'same').map((n) => n.id)], [['checkout', 'menu', 'old'], ['checkout::loop']]);
      await c.swap();
      assert.deepEqual([useCompareStore.getState().from, useCompareStore.getState().to], ['saved', 'git:before']);
      // someone clicks on the map while another version is still being compared: the comparison goes on
      for (const click of [() => useCompareStore.getState().showAll(false), () => useCompareStore.getState().showAll(true), () => useCompareStore.getState().setCanvas('web')]) {
        const comparing = useCompareStore.getState().choose('to', useCompareStore.getState().to === 'now' ? 'git:before' : 'now');
        await Promise.all([comparing, click()]);
        assert.deepEqual([useCompareStore.getState().loading, useCompareStore.getState().nodes.length > 0], [false, true]);
      }
      assert.equal(state(), before);
      assert.equal(S().past.length > 0 && hasUnsaved(S()), true); // editing goes on where it was
    }),
  'compare: no difference where there is none, and places or order in the file are not differences': () => {
    const v = (g: Graph) => ({ sections: [{ canvas: 'web', id: 'checkout', title: 'Checkout' }], graphs: { 'web/checkout': g }, sheets: {}, links: [], problems: [] });
    const shuffled = { ...FLOW, nodes: [...FLOW.nodes].reverse().map((n) => ({ ...n, position: { x: 5, y: 5 } })), edges: [...FLOW.edges].reverse().map((e) => ({ ...e, id: `${e.id}-x` })) } as unknown as Graph;
    const r = compare(v(FLOW), v(shuffled), 'web');
    assert.deepEqual([r.sections.map((s) => s.status), r.counts], [['same'], { new: 0, changed: 0, removed: 0 }]);
    assert.deepEqual(wordDiff('Pay with cash now', 'Pay by card now'), { before: [['Pay ', false], ['with', true], [' ', false], ['cash', true], [' now', false]], after: [['Pay ', false], ['by', true], [' ', false], ['card', true], [' now', false]] });
  },
  'website: an uploaded file is kept, compared with how it came, and a second tab can not overwrite newer work': async () => {
    const file = { manifest: { project: 'Shop & Co', version: 1, sections: [{ id: 'checkout', title: 'Checkout', graph: 'sections/checkout/graph.json' }] }, graphs: { '/checkout': FLOW }, links: [], places: { '/checkout': { x: 5, y: 6 } } };
    await hosted.putUpload(readFlows(writeFlows(file).text));
    hosted.openSet('upload');
    const here = await hosted.graph(null, 'checkout');
    assert.deepEqual([here.graph, (await hosted.layout()).positions], [FLOW, file.places]);
    const now = await hosted.saveGraph(null, 'checkout', { ...here.graph, title: 'Newer' }, here.revision);
    await assert.rejects(hosted.saveGraph(null, 'checkout', here.graph, here.revision), /changed in another tab/); // the other tab still has the old one
    assert.equal((await hosted.graph(null, 'checkout')).revision, now);
    assert.deepEqual([(await hosted.flows('original')).graphs['/checkout']!.title, (await hosted.flows(null)).graphs['/checkout']!.title], ['Checkout', 'Newer']);
    const { manifest, revision } = await hosted.manifest();
    await hosted.saveManifest({ ...manifest, sections: [] }, [], revision); // delete the section, then Undo: its cards are still there
    await hosted.saveManifest(manifest, [], null);
    assert.equal((await hosted.graph(null, 'checkout')).graph.title, 'Newer');
    await assert.rejects(hosted.saveGraph(null, 'checkout', { ...here.graph, nodes: [{ id: 'BAD ID', type: 'action' }] } as never, null), /Not saved/);
    await hosted.removeSet('upload');
    assert.equal(await hosted.hasUpload(), false);
  },
  'upload into a project: beside what is there, never on top, not saved before Save, and Undo takes it out': () =>
    canvas({ 'manifest.json': manifest(web), 'web.json': FLOW }, async ({ file }) => {
      await S().init();
      const before = file('manifest.json');
      const other = { ...FLOW, id: 'returns', title: 'Returns' };
      const flows = readFlows(
        writeFlows({
          manifest: { project: 'Theirs', version: 1, sections: [{ id: 'checkout', title: 'Checkout', graph: 'a.json' }, { id: 'returns', title: 'Returns', graph: 'b.json', summary: 'Sending it back' }] },
          graphs: { '/checkout': { ...FLOW, title: 'Checkout' }, '/returns': other },
          links: [{ id: 'l1', source: 'checkout/pay', target: 'returns/start' }],
          places: { '/returns': { x: 1, y: 2 } },
        }).text,
      );
      await S().addFlows(flows, 'a file');
      const list = () => S().content!.manifest.sections.map((x) => `${x.canvas}/${x.id}/${x.title}`);
      assert.deepEqual(list(), ['web/checkout/Checkout', 'web/checkout-2/Checkout (2)', 'web/returns/Returns']);
      assert.deepEqual(S().content!.links.map((l) => [l.canvas, l.source, l.target]), [['web', 'checkout-2/pay', 'returns/start']]);
      assert.deepEqual([file('manifest.json'), hasUnsaved(S())], [before, true]);
      await S().undo();
      assert.deepEqual([list(), hasUnsaved(S())], [['web/checkout/Checkout'], false]);
      await S().redo();
      await S().save();
      assert.deepEqual([S().error, hasUnsaved(S())], [null, false]);
      const saved = JSON.parse(file('manifest.json')).sections;
      assert.deepEqual(saved.map((x: { id: string; summary?: string }) => [x.id, x.summary]), [['checkout', undefined], ['checkout-2', undefined], ['returns', 'Sending it back']]);
      assert.deepEqual([JSON.parse(file(saved[1].graph)).id, JSON.parse(file(saved[2].graph)).nodes.length, JSON.parse(file('web.json'))], ['checkout-2', FLOW.nodes.length, FLOW]);
      for (const [text, says] of [['nonsense', /damaged/], ['{"hello":1}', /not a CueSpec file/], ['{"cuespec":"flows","format":2}', /newer CueSpec/], ['{"cuespec":"flows","format":1,"manifest":{"project":"X","version":1,"sections":[{"id":"a","title":"A","graph":"a.json"}]}}', /section "A": its cards are missing/]] as const) assert.throws(() => readFlows(text), says);
    }),
  'compare: no Git, a version without flows, a broken old file and an evil branch name each get a plain answer': async () => {
    await canvas({ 'manifest.json': manifest(web), 'web.json': FLOW }, async ({ get, git, write }) => {
      const outside = (await get('/api/versions')).json();
      assert.equal(typeof outside.git, 'boolean'); // a temp folder may itself be inside a repository
      git('init', '-q', '-b', 'main');
      assert.deepEqual((await get('/api/versions')).json(), { git: true, current: 'main', branches: [], commits: [] });
      write('manifest.json', 'later');
      git('commit', '-q', '--allow-empty', '-m', 'no flows yet');
      assert.deepEqual([(await get('/api/versions/flows?ref=HEAD')).statusCode, (await get('/api/versions/flows?ref=HEAD')).json().message], [404, 'There are no flows in this version yet']);
      write('manifest.json', JSON.stringify(manifest(web, menu)));
      write('menu.json', '{ "id": ');
      git('add', '-A');
      git('commit', '-q', '-m', 'one is broken');
      const half = (await get('/api/versions/flows?ref=main')).json();
      assert.deepEqual([Object.keys(half.graphs), half.problems.length], [['web/checkout'], 1]);
      assert.match(half.problems[0], /^Menu: menu\.json is not valid JSON/);
      for (const evil of ['--output=stolen.txt', 'nope', 'main; echo x', '-h']) assert.equal((await get(`/api/versions/flows?ref=${encodeURIComponent(evil)}`)).statusCode, 404, evil);
      assert.equal(git('status', '--porcelain'), '');
    });
  },
  'a newer file is not overwritten, unless the person says so': () =>
    canvas({ 'manifest.json': manifest(web), 'web.json': FLOW }, async ({ get, put, file, write }) => {
      const opened = (await get('/api/sections/checkout/graph?canvas=web')).headers['x-cuespec-revision'];
      const mine = { ...FLOW, title: 'Mine' };
      write('web.json', JSON.stringify({ ...FLOW, title: 'Theirs' }));
      const refused = await put('/api/sections/checkout/graph?canvas=web', mine, { 'if-match': opened });
      assert.equal(refused.statusCode, 409);
      assert.match(refused.json().message, /changed by someone else/);
      assert.match(file('web.json'), /Theirs/);
      assert.equal((await put('/api/sections/checkout/graph?canvas=web', mine)).statusCode, 200);
      const next = await put('/api/sections/checkout/graph?canvas=web', { ...mine, title: 'Again' }, { 'if-match': (await get('/api/sections/checkout/graph?canvas=web')).headers['x-cuespec-revision'] });
      assert.equal(next.statusCode, 200); // two saves in a row work
    }),
  'the same section name on two canvases stays two files': () =>
    canvas({ 'manifest.json': manifest(web, phone), 'web.json': FLOW, 'phone.json': { ...FLOW, title: 'On the phone' } }, async ({ get, put, file }) => {
      assert.equal((await get('/api/sections/checkout/graph?canvas=phone')).json().title, 'On the phone');
      await put('/api/sections/checkout/graph?canvas=phone', { ...FLOW, title: 'New' });
      assert.deepEqual([JSON.parse(file('phone.json')).title, JSON.parse(file('web.json')).title], ['New', 'Checkout']);
    }),
  'one broken or missing file is named, and the others open': () =>
    canvas({ 'manifest.json': manifest(web, { ...web, id: 'menu', graph: 'menu.json' }, { ...web, id: 'gone', graph: 'gone.json' }), 'web.json': FLOW, 'menu.json': '{\n "id": "menu"\n "nodes": []\n}' }, async ({ get }) => {
      const [ok, menu, gone] = (await get('/api/sections')).json().sections;
      assert.deepEqual([ok.nodeCount, ok.problem], [5, undefined]);
      assert.match(menu.problem, /^menu\.json is not valid JSON: look near line 3/);
      assert.equal(gone.problem, "gone.json doesn't exist");
    }),
  'a refused save says which card and why': () =>
    canvas({ 'manifest.json': manifest(web), 'web.json': FLOW }, async ({ put, file }) => {
      const bad = { ...FLOW, nodes: FLOW.nodes.map((n) => (n.id === 'pay' ? { ...n, status: 'nope' } : n)) };
      const r = await put('/api/sections/checkout/graph', bad);
      assert.equal(r.statusCode, 400);
      assert.match(r.json().message, /^Not saved\. card "pay": status /);
      assert.deepEqual(JSON.parse(file('web.json')), FLOW);
    }),
  // ---- live tests ----
  'live: between two rows of a data sheet the card is under way, but nothing moves': () => {
    const m = shown(RUN({ 'T-1': 'passed', 'T-2': 'waiting', 'T-3': 'waiting', 'T-4': 'waiting' }));
    assert.deepEqual([m.fill!.s, m.fill!.now, m.fill!.done, m.fill!.total], ['running', false, 1, 3]);
    assert.equal(shown(RUN({ 'T-1': 'passed', 'T-2': 'running', 'T-3': 'waiting', 'T-4': 'waiting' })).fill!.now, true);
  },
  'live: the way to a card lights up with it, and stays neutral when nobody got through': () => {
    assert.equal(shown(RUN({ 'T-1': 'passed', 'T-2': 'waiting', 'T-3': 'waiting', 'T-4': 'waiting' })).open!.s, 'passed');
    assert.equal(shown(RUN({ 'T-1': 'failed', 'T-2': 'failed', 'T-3': 'failed', 'T-4': 'blocked' }, true)).open!.s, 'waiting');
  },
  'live: a step on the way is done once a test got through it, also while others still run; the start of a flow is no step': () => {
    const { open, st } = shown(RUN({ 'T-1': 'passed', 'T-2': 'running', 'T-3': 'waiting' }));
    assert.deepEqual([open!.s, open!.step, st!.s, st!.step], ['passed', true, 'passed', undefined]);
    assert.deepEqual([shown(RUN({ 'T-1': 'running' })).open!.s, shown(RUN({ 'T-1': 'failed', 'T-2': 'failed' })).open!.s], ['running', 'waiting']);
  },
  'live: Follow goes down the map, from a flow to the one it feeds, and waits a little for it': () => {
    const flow = (id: string, test: string, needs: string[], gives: string[]) => ({
      nodes: [{ id, type: 'workflow-start', workflowTitle: id, version: '1', requires: needs }, { id: `${id}-do`, type: 'action', action: id, status: 'coded', specRef: test, expectedByRole: {} }, { id: `${id}-end`, type: 'workflow-end', workflowTitle: id, version: '1', produces: gives }],
      edges: [{ source: id, target: `${id}-do` }, { source: `${id}-do`, target: `${id}-end` }],
    });
    const parts = [flow('tips', 'T-9', [], ['tip']), flow('apply', 'T-1', [], ['applied']), flow('approve', 'T-2', ['applied'], ['ok']), flow('dish', 'T-3', ['store'], ['menu']), flow('empty', 'T-4', ['store'], []), flow('order', 'T-5', ['menu'], [])];
    const map = [{ id: 's', nodes: [...parts.flatMap((p) => p.nodes), { id: 'saved', type: 'credential', key: 'k', requires: ['ok'], produces: ['store'] }], edges: parts.flatMap((p) => p.edges) }] as unknown as MapSection[];
    const { flows } = readShape(map);
    assert.deepEqual(flows.map((f) => [f.id.slice(3), f.feeds.map((x) => x.slice(3))]), [['tips', []], ['apply', ['approve']], ['approve', ['dish', 'empty']], ['dish', ['order']], ['empty', []], ['order', []]]);
    const go = (tests: Record<string, LiveTest['s']>, at: string | null, idle = 0) => nextFlow(flows, Object.fromEntries(flows.map((f) => [f.id, sum(RUN(tests), f.tests)])), at && `s::${at}`, idle)?.slice(3) ?? null;
    const w = 'waiting' as const;
    assert.equal(go({ 'T-9': 'running', 'T-1': 'running', 'T-2': w }, null), 'apply'); // most depends on it
    assert.equal(go({ 'T-9': 'running', 'T-1': 'passed', 'T-2': w }, 'apply'), 'apply'); // its child comes any moment
    assert.equal(go({ 'T-9': 'running', 'T-1': 'passed', 'T-2': w }, 'apply', 9999), 'tips'); // or not
    assert.equal(go({ 'T-1': 'passed', 'T-2': 'passed', 'T-4': 'running', 'T-3': 'running', 'T-5': w }, 'approve'), 'dish'); // through the saved account, to the one with more below it
    assert.equal(go({ 'T-3': 'passed', 'T-4': 'running', 'T-5': 'running' }, 'dish'), 'order');
    assert.equal(go({ 'T-5': 'passed' }, 'order'), 'order'); // the end: it stays
  },
  'live: a step without a test says so; a test that is not in this run is something else': () => {
    const m = shown(RUN({ 'T-4': 'passed' }, true));
    assert.deepEqual([m.later!.s, m.fill!.s, m.verify!.s], ['none', 'out', 'passed']);
  },
  'live: an account is saved by its own test, and one that is provided never turns green': () => {
    const m = shown(RUN({ 'T-1': 'passed', 'T-2': 'passed', 'T-3': 'passed', 'T-4': 'passed' }, true));
    assert.deepEqual([m.saved!.s, m.saved!.saved, m.en!.saved, m.admin], ['passed', true, undefined, undefined]);
    assert.equal(shown(RUN({ 'T-1': 'passed', 'T-2': 'passed', 'T-3': 'passed', 'T-4': 'failed' }, true)).saved!.s, 'blocked');
  },
  'live: one red row makes the card red, and what is blocked is not red': () => {
    const m = shown(RUN({ 'T-1': 'failed', 'T-2': 'passed', 'T-3': 'passed', 'T-4': 'blocked' }, true));
    assert.deepEqual([m.fill!.s, m.fill!.failed, m.verify!.s], ['failed', 1, 'blocked']);
  },
  'live: an old result never comes up by itself, a red one stays, a green one fades': () => {
    const off = { runId: null, running: false, open: false, colours: false };
    const during = { runId: 'r', running: true, open: true, colours: true };
    const news = { first: false, closed: null };
    const [going, green, red] = [RUN({ 'T-1': 'running' }), RUN({ 'T-1': 'passed' }, true), RUN({ 'T-1': 'failed', 'T-4': 'blocked' }, true)];
    assert.deepEqual(screenFor(off, green, { first: true, closed: null }), { open: false, colours: false, fade: false });
    assert.deepEqual(screenFor(off, red, { first: true, closed: null }), { open: false, colours: false, fade: false });
    assert.deepEqual(screenFor(off, going, { first: true, closed: null }), { open: true, colours: true, fade: false }); // opened during a run
    assert.deepEqual(screenFor(during, green, news), { open: true, colours: true, fade: true });
    assert.deepEqual(screenFor(during, red, news), { open: true, colours: true, fade: false });
    assert.deepEqual(screenFor({ ...off, runId: 'older' }, green, news), { open: true, colours: true, fade: true }); // shorter than one look
    assert.deepEqual(screenFor(during, going, { first: false, closed: 'r' }), { open: false, colours: false, fade: false }); // somebody closed it
    assert.deepEqual(screenFor({ runId: 'r', running: false, open: true, colours: false }, green, news), { open: true, colours: false, fade: false }); // it has faded: it stays so
  },
  'live: the canvas server hands out what the runner tells, once per change': () =>
    canvas({ 'manifest.json': manifest(web), 'web.json': FLOW }, async ({ get, dir }) => {
      try {
        assert.equal((await get('/api/live')).json().run, null);
        const tell = tellLive(dir, { by: 'runner', tests: ['T-1', 'T-2'] });
        tell.start('T-1');
        const first = (await get('/api/live')).json();
        assert.deepEqual([first.run.tests['T-1'].s, first.run.tests['T-2'].s, first.run.endedAt], ['running', 'waiting', null]);
        assert.equal((await get(`/api/live?seen=${encodeURIComponent(first.stamp)}`)).statusCode, 204);
        tell.end('T-1', { status: 'failed', error: '\u001b[31mred\u001b[39m words' });
        tell.done();
        const last = (await get(`/api/live?seen=${encodeURIComponent(first.stamp)}`)).json();
        assert.equal(last.run.tests['T-1'].error, 'red words');
        assert.ok(last.run.endedAt);
      } finally {
        rmSync(liveFile(dir), { force: true });
      }
    }),
  'only this computer may use it: no other site, no foreign name': () =>
    canvas({ 'manifest.json': manifest(web), 'web.json': FLOW }, async ({ get }) => {
      assert.equal((await get('/api/sections', { origin: 'https://evil.example' })).headers['access-control-allow-origin'], undefined);
      assert.equal((await get('/api/sections', { host: 'evil.example' })).statusCode, 403);
    }),
};

let bad = 0;
for (const [name, run] of Object.entries(cases)) {
  try {
    await run();
    console.log(`ok    ${name}`);
  } catch (error: unknown) {
    bad += 1;
    console.log(`FAIL  ${name}\n      ${String((error as Error).message).split('\n').slice(0, 10).join('\n      ')}`);
  }
}
console.log(`\n${Object.keys(cases).length - bad} of ${Object.keys(cases).length} cases pass`);
process.exit(bad ? 1 : 0);
