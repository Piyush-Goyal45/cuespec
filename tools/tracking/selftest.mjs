#!/usr/bin/env node
// Trick tests for the change cards. Builds a tiny throwaway repo (a React web app, a Node server and a Flutter app
// in the default folder layout), makes one synthetic commit per trick, and checks each card carries the signal a
// judging agent needs. Touches nothing in your repo. Run it after changing the card logic.
//
//   node tools/tracking/selftest.mjs
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'cuespec-selftest-'));
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'cuespec-cards-'));
const ID = ['-c', 'user.name=cuespec-selftest', '-c', 'user.email=selftest@invalid', '-c', 'commit.gpgsign=false'];
const sh = (a) => execFileSync('git', ['-C', repo, ...ID, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

const write = (file, text) => {
  fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
  fs.writeFileSync(path.join(repo, file), text);
};
function edit(file, from, to) {
  const p = path.join(repo, file);
  const s = fs.readFileSync(p, 'utf8');
  if (!s.includes(from)) throw new Error(`selftest setup: "${from.slice(0, 50)}" not found in ${file}`);
  fs.writeFileSync(p, s.replace(from, to));
}

// ---- fixture: just enough of an app for every detector to have something to read ----
write('cuespec.config.mjs', 'export default { repo: "." };\n');
write(
  'frontend/src/features/orders/components/OrderList.tsx',
  `export function OrderList() {\n  return (\n    <EmptyState\n            title="No orders yet"\n    />\n  );\n}\n`,
);
write(
  'frontend/src/router/index.tsx',
  `export const routes = [\n  { path: '/orders', element: <OrdersPage /> },\n  { path: '/settings/audit', element: <AuditPage /> },\n];\n`,
);
write('frontend/src/components/button/index.tsx', `export function Button() { return null; }\n`);
for (const f of ['orders', 'menu', 'checkout'])
  write(`frontend/src/features/${f}/components/Uses.tsx`, `import { Button } from '@/components/button';\nexport const X = Button;\n`);
write(
  'backend/modules/orders/routes/index.ts',
  `export async function routes(app) {\n  app.get('/orders', async () => []);\n  void app;\n}\n`,
);
write('backend/modules/auth/schemas/signup.ts', `export const signup = z.object({\n  password: z.string().min(8),\n});\n`);
write(
  'mobile/lib/features/delivery/presentation/screens/handover_screen.dart',
  `Widget build(BuildContext c) => AppBar(title: Text('Hand over order'));\n`,
);
sh(['init', '-q']);
sh(['add', '-A']);
sh(['commit', '-q', '-m', 'fixture']);
const base = sh(['rev-parse', 'HEAD']).trim();

function commit(onto, message, change) {
  sh(['checkout', '-q', '--detach', onto]);
  change();
  sh(['add', '-A']);
  sh(['commit', '-q', '--no-verify', '-m', message]);
  return sh(['rev-parse', 'HEAD']).trim();
}
function cards(from, to) {
  const dir = path.join(out, `${from.slice(0, 9)}-${to.slice(0, 9)}`);
  execFileSync(process.execPath, [path.join(HERE, 'change-card.mjs'), '--from', from, '--to', to, '--out', dir], {
    stdio: 'ignore',
    env: { ...process.env, CUESPEC_CONFIG: path.join(repo, 'cuespec.config.mjs') },
  });
  const index = JSON.parse(fs.readFileSync(path.join(dir, 'cards.json'), 'utf8'));
  const md = index.cards.map((c) => fs.readFileSync(path.join(dir, c.card), 'utf8'));
  return { index, md: md.join('\n') };
}

const cases = [
  {
    name: 'label rename on a web screen',
    make: () => commit(base, 'rename empty title', () => edit('frontend/src/features/orders/components/OrderList.tsx', 'title="No orders yet"', 'title="Nothing here yet"')),
    expect: () => [
      ['removed wording marked screen', /Wording REMOVED[\s\S]*\[screen\] "No orders yet"/],
      ['added wording marked screen', /Wording ADDED[\s\S]*\[screen\] "Nothing here yet"/],
    ],
  },
  {
    name: 'removed page route',
    make: () => commit(base, 'drop the audit page', () => edit('frontend/src/router/index.tsx', "  { path: '/settings/audit', element: <AuditPage /> },\n", '')),
    expect: () => [['route listed as removed', /- - web page: \/settings\/audit/]],
  },
  {
    name: 'new endpoint nobody covers',
    make: () => commit(base, 'add a probe endpoint', () => edit('backend/modules/orders/routes/index.ts', '  void app;', "  void app;\n  app.get('/probe', async () => ({ ok: true }));")),
    expect: () => [['endpoint listed as added with its module', /\+ api \(module orders\): GET \/probe/]],
  },
  {
    name: 'whitespace-only edit',
    make: () => commit(base, 'reformat', () => edit('frontend/src/features/orders/components/OrderList.tsx', '            title="No orders yet"', '                title="No orders yet"')),
    expect: (c) => [
      ['marked whitespace-only', /Whitespace \/ formatting only/],
      ['summary flag set', () => c.index.cards[0]?.whitespaceOnly === true],
    ],
  },
  {
    name: 'shared component used by many features',
    make: () => commit(base, 'tweak the shared Button', () => fs.appendFileSync(path.join(repo, 'frontend/src/components/button/index.tsx'), '\nexport const FLAG = true;\n')),
    expect: () => [['shared use lists several features', /components\/button\/index\.tsx → used by: [^\n]*,[^\n]*,/]],
  },
  {
    name: 'server validation rule',
    make: () => commit(base, 'tighten the password rule', () => edit('backend/modules/auth/schemas/signup.ts', 'password: z.string().min(8),', 'password: z.string().min(12),')),
    expect: () => [
      ['old rule listed as removed', /- backend\/modules\/auth\/schemas\/signup\.ts: password: z\.string\(\)\.min\(8\)/],
      ['new rule listed as added', /\+ backend\/modules\/auth\/schemas\/signup\.ts: password: z\.string\(\)\.min\(12\)/],
    ],
  },
  {
    name: 'a message with an apostrophe',
    make: () => commit(base, 'friendlier text', () => edit('frontend/src/features/orders/components/OrderList.tsx', 'title="No orders yet"', 'title="You haven\'t ordered yet. Let\'s start"')),
    expect: () => [
      ['the whole sentence is there', /Wording ADDED[\s\S]*\[screen\] "You haven't ordered yet\. Let's start"/],
      ['no piece of it on its own', (() => (c) => !/"(t|s) /.test(c.md))()],
    ],
  },
  {
    name: 'phone-only wording change',
    make: () => commit(base, 'rename the handover title', () => edit('mobile/lib/features/delivery/presentation/screens/handover_screen.dart', "title: Text('Hand over order')", "title: Text('Deliver order')")),
    expect: (c) => [
      ['phone wording marked screen', /\[screen\] "Deliver order" — mobile\//],
      ['only the mobile app touched', () => c.index.cards[0]?.areas.every((a) => a.startsWith('mobile:'))],
    ],
  },
];

let failed = 0;
const results = [];
try {
  for (const tc of cases) {
    const sha = tc.make();
    const c = cards(base, sha);
    const checks = tc.expect(c).map(([label, test]) => ({ label, ok: typeof test === 'function' ? Boolean(test(c)) : test.test(c.md) }));
    const ok = c.index.cards.length === 1 && checks.every((x) => x.ok);
    if (!ok) failed += 1;
    results.push({ name: tc.name, ok, cards: c.index.cards.length, checks });
  }

  // history rewrite: the old side has X; the new side has X re-applied under another sha, then Y. Only Y is new.
  const x = commit(base, 'change X', () => edit('frontend/src/features/orders/components/OrderList.tsx', 'title="No orders yet"', 'title="Quiet so far"'));
  sh(['checkout', '-q', '--detach', base]);
  sh(['cherry-pick', '--allow-empty', x]);
  const xAgain = sh(['rev-parse', 'HEAD']).trim();
  const y = commit(xAgain, 'change Y', () => edit('mobile/lib/features/delivery/presentation/screens/handover_screen.dart', "title: Text('Hand over order')", "title: Text('Hand over')"));
  const rw = cards(x, y);
  const rwOk = rw.index.cards.length === 1 && rw.index.cards[0].subject === 'change Y';
  if (!rwOk) failed += 1;
  results.push({ name: 'history rewrite (old commit re-applied under a new sha)', ok: rwOk, cards: rw.index.cards.length, checks: [{ label: 'only the genuinely new commit gets a card', ok: rwOk }] });

  // a conflict settled with a third wording: it is in neither side's commits, only in the merge
  const list = 'frontend/src/features/orders/components/OrderList.tsx';
  const mine = commit(base, 'mine', () => edit(list, 'title="No orders yet"', 'title="Sign me up"'));
  const theirs = commit(base, 'theirs', () => edit(list, 'title="No orders yet"', 'title="Get started"'));
  sh(['checkout', '-q', '--detach', mine]);
  try {
    sh(['merge', '--no-edit', theirs]);
  } catch {
    // the conflict we want
  }
  write(list, fs.readFileSync(path.join(repo, list), 'utf8').replace(/<{7}[\s\S]*?>{7}[^\n]*/, '            title="Open my account"'));
  sh(['add', '-A']);
  sh(['commit', '-q', '--no-verify', '-m', 'merge theirs']);
  const mg = cards(base, 'HEAD');
  const last = mg.md.slice(mg.md.indexOf('A merge.'));
  const mgOk = mg.index.cards.length === 3 && /ADDED[\s\S]*\[screen\] "Open my account"/.test(last) && !/[-+](<{7}|={7}|>{7})/.test(last);
  // a merge without a conflict adds nothing, so it gets no card
  const side = commit(base, 'side', () => edit('backend/modules/auth/schemas/signup.ts', 'min(8)', 'min(9)'));
  sh(['checkout', '-q', '--detach', mine]);
  sh(['merge', '--no-edit', side]);
  const clean = cards(base, 'HEAD');
  const cleanOk = clean.index.cards.length === 2;
  if (!mgOk || !cleanOk) failed += 1;
  results.push({ name: 'text decided while merging', ok: mgOk && cleanOk, cards: mg.index.cards.length, checks: [{ label: 'the final wording is on the merge card, without conflict markers', ok: mgOk }, { label: 'a merge without a conflict gets no card', ok: cleanOk }] });

  // folder settings that don't fit must never read as "nothing changed"
  const tool = (script, args, config) => {
    const r = spawnSync(process.execPath, [path.join(HERE, script), ...args], { encoding: 'utf8', env: { ...process.env, CUESPEC_CONFIG: config } });
    return { code: r.status, text: `${r.stdout}${r.stderr}` };
  };
  const configAt = (name, text) => {
    fs.writeFileSync(path.join(repo, name), text);
    return path.join(repo, name);
  };
  const none = tool('change-card.mjs', ['--from', base, '--to', mine, '--out', path.join(out, 'none')], configAt('none.config.mjs', "export default { product: { screenDirs: ['web'], serverDirs: ['api'] } };"));
  const other = tool('change-card.mjs', ['--from', base, '--to', mine, '--out', path.join(out, 'other')], configAt('other.config.mjs', "export default { product: { screenDirs: ['mobile'], serverDirs: ['backend'] } };"));
  const foldersOk = none.code === 2 && /None of the app folders .*web, api.*Top folders: .*frontend/s.test(none.text) && /CAREFUL: 1 files changed.*frontend\/ \(1\)/s.test(other.text);
  if (!foldersOk) failed += 1;
  results.push({ name: 'wrong app folders in the settings', ok: foldersOk, cards: 0, checks: [{ label: 'stops, or warns with the folders that did change', ok: foldersOk }] });

  // a test written today, not added to Git yet
  const pack = path.join(out, 'pack');
  fs.mkdirSync(pack, { recursive: true });
  write('e2e/specs/web/orders/25-new-v1.spec.ts', "test('E2E-25-001 · new', async () => {});\n");
  fs.writeFileSync(path.join(pack, 'canvas.json'), JSON.stringify([{ key: 'web/orders/n', specRef: 'E2E-25-001' }, { key: 'web/orders/gone', specRef: 'E2E-77-001' }]));
  const early = tool('related-specs.mjs', ['--pack', pack], path.join(repo, 'cuespec.config.mjs'));
  fs.writeFileSync(path.join(pack, 'prediction.json'), JSON.stringify({ commits: { x: { affected: [{ node: 'web/orders/n', confidence: 'high' }, { node: 'web/orders/gone', confidence: 'high' }] } } }));
  const rel = tool('related-specs.mjs', ['--pack', pack], path.join(repo, 'cuespec.config.mjs'));
  const relOk = early.code === 2 && /^There is no prediction\.json/.test(early.text) && /playwright test specs\/web\/orders\/25-new-v1\.spec\.ts/.test(rel.text) && /test NOT FOUND[\s\S]*E2E-77-001/.test(rel.text);
  if (!relOk) failed += 1;
  results.push({ name: 'a test that is not in Git yet, and one that is gone', ok: relOk, cards: 0, checks: [{ label: 'the new one is run, the missing one is named', ok: relOk }] });
} finally {
  fs.rmSync(repo, { recursive: true, force: true });
  fs.rmSync(out, { recursive: true, force: true });
}

for (const r of results) {
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}  (cards: ${r.cards})`);
  for (const c of r.checks) if (!c.ok) console.log(`      ✗ ${c.label}`);
}
console.log(`\n${results.length - failed}/${results.length} trick tests passed`);
process.exit(failed ? 1 : 0);
