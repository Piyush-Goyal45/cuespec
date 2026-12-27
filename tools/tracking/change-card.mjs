#!/usr/bin/env node
// Change cards: one machine-made card per product commit between two refs, written for an agent that must say
// which canvas flows the change makes wrong (see docs/07-change-tracking.md and AGENT_GUIDE.md).
//
//   node tools/tracking/change-card.mjs --from <ref> --to <ref> [--out <dir>] [--commit <sha>]...
//
// The wording / route / rule detectors are written for a React + TypeScript web app, a Node server and a
// Flutter app (the defaults in tools/config.mjs). On another stack keep the card's SECTIONS — they are what the
// judging agent needs — and adapt the detectors in wordingOf / routesOf / rulesOf to your languages.
//
// History rewrites are expected (shared branches do get rewritten): commits are listed with
// `--cherry-pick --right-only`, so a commit already present on the old side under another sha is skipped, and
// all diffs are tree diffs, which do not need the old ref to be an ancestor.
import fs from 'node:fs';
import path from 'node:path';
import {
  CFG,
  OUT_DIR,
  PRODUCT_DIRS,
  appOf,
  featureOf,
  git,
  isProductFile,
  isScreenFile,
  isServerFile,
  resolveSha,
  shortSha,
} from './lib.mjs';
import { UserError } from '../config.mjs';

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const optAll = (name) => args.flatMap((a, i) => (a === name ? [args[i + 1]] : []));
const fromRef = opt('--from');
const toRef = opt('--to') ?? 'HEAD';
if (!fromRef) {
  console.error('usage: change-card.mjs --from <ref> --to <ref> [--out <dir>] [--commit <sha>]...');
  process.exit(2);
}
const from = resolveSha(fromRef);
const to = resolveSha(toRef);
const outDir = opt('--out') ?? path.join(OUT_DIR, 'cards', `${shortSha(from)}..${shortSha(to)}`);
const PRODUCT_PATHS = PRODUCT_DIRS;
const SERVER_DIFF_CAP = CFG.product.serverDiffCap;
const under = (dir, file) => Boolean(dir) && (file === dir || file.startsWith(`${dir.replace(/\/$/, '')}/`));

// ---------- commits ----------
function listCommits() {
  const only = optAll('--commit');
  if (only.length) return only.map((c) => resolveSha(c));
  const plain = git([
    'log',
    '--cherry-pick',
    '--right-only',
    '--no-merges',
    '--reverse',
    '--format=%H',
    `${from}...${to}`,
    '--',
    ...PRODUCT_PATHS,
  ])
    .split('\n')
    .filter(Boolean);
  // A merge gets a card only for what a person changed WHILE merging (a conflict settled with a third wording): that text
  // is in neither side's own commits. Everything else in a merge is already on those commits' cards.
  const merges = git(['log', '--right-only', '--merges', '--format=%H', `${from}...${to}`]).split('\n').filter(Boolean);
  const wanted = new Set([...plain, ...merges]);
  if (!merges.length) return plain;
  const order = git(['log', '--reverse', '--topo-order', '--format=%H', to]).split('\n');
  for (const sha of merges) isMerge.add(sha);
  return order.filter((sha) => wanted.has(sha));
}

const isMerge = new Set();
/** `git show` arguments for one commit. For a merge: only the difference with what Git would have merged by itself. */
const show = (sha, ...rest) => ['show', ...(isMerge.has(sha) ? ['--remerge-diff'] : []), ...rest];
/** In that difference, Git's conflict markers show up as removed lines. They were never in the app. */
const tidy = (sha, diff) => (isMerge.has(sha) ? diff.split('\n').filter((l) => !/^[-+](<{7}|={7}|>{7}|\|{7})/.test(l)).join('\n') : diff);

function filesOf(sha) {
  return git(show(sha, '--name-status', '--format=', '--find-renames', sha))
    .replace(/^remerge.*$/gm, '')
    .split('\n')
    .filter(Boolean)
    .map((l) => l.split('\t'))
    .map((p) => ({ status: p[0], file: p[p.length - 1], from: p.length > 2 ? p[1] : null }))
    .filter((f) => isProductFile(f.file) || (f.from && isProductFile(f.from)));
}

// ---------- wording ----------
const COMMENT = /^\s*(\/\/|\/?\*|#)/;
const VISIBLE_TS =
  /\b(toast|title|label|placeholder|description|aria-label|heading|header|caption|subtitle|hint|message|confirmLabel|cancelLabel|emptyText|helperText|tooltip|alt)\b/i;
const VISIBLE_DART =
  /\b(Text|label|title|hintText|helperText|message|tooltip|semanticLabel|content|labelText)\b/;
const SERVER_ERROR =
  /new \w*(Error|Exception|Unauthorized|Forbidden|Conflict|NotFound|Restricted)\b|\bmessage\s*:/;
// in-app / push / email notification text is set as `title:` / `body:` on the notify() call
const NOTIFICATION = /\b(title|body|subject)\s*:/;

/** Strings on +/- lines with a guess at whether a user can see them. */
function wordingOf(diff) {
  const added = new Map();
  const removed = new Map();
  let file = '';
  let recent = []; // the last few lines of this file — a server message often sits on the line after `throw new X(`
  for (const line of diff.split('\n')) {
    const f = /^\+\+\+ b\/(.+)$/.exec(line);
    if (f) {
      file = f[1];
      recent = [];
      continue;
    }
    if (/^(\+\+\+|---)/.test(line)) continue;
    const sign = line[0];
    recent = [...recent.slice(-3), line.slice(1)];
    if (sign !== '+' && sign !== '-') continue;
    const body = line.slice(1);
    if (COMMENT.test(body)) continue;
    const found = [];
    // each kind of quote on its own, so the apostrophe in "We couldn't sign you in." is just a letter
    const quoted = [/"([A-Z](?:[^"\\]|\\.){2,300})"/g, /'([A-Z](?:[^'\\]|\\.){2,300})'/g, /`([A-Z](?:[^`\\]|\\.){2,300})`/g]
      .flatMap((re) => [...body.matchAll(re)].map((m) => m[1].replace(/\\(['"`])/g, '$1')))
      .filter((text) => !text.includes('${'));
    for (const text of quoted) if (!quoted.some((other) => other !== text && other.includes(text))) found.push(text);
    // template strings with placeholders (`${courier} earned $${amount} on order ${number}.`) — shown with {…} slots
    for (const m of body.matchAll(/`([^`]{4,200})`/g)) {
      if (!m[1].includes('${')) continue;
      const shown = m[1].replace(/\$?\$\{[^}]*\}/g, (p) => (p.startsWith('$$') ? '${…}' : '{…}'));
      if ((shown.replace(/\{…\}/g, '').match(/\b[A-Za-z]{2,}\b/g) ?? []).length >= 2)
        found.push(shown);
    }
    for (const m of body.matchAll(/>\s*([A-Z][^<>{}]{2,300}?)\s*</g)) found.push(m[1].trim()); // JSX text
    if (/^\s*[A-Z][^<>{};=()]{3,300}$/.test(body) && file.endsWith('.tsx')) found.push(body.trim()); // JSX text on its own line
    for (const s of found) {
      if (
        /^[A-Z0-9_]+$/.test(s) ||
        (/[{}$]/.test(s) && !s.includes('{…}')) ||
        (/^[A-Z][a-zA-Z]+$/.test(s) && !/\s/.test(s) && s.length < 4)
      )
        continue;
      let where = 'code';
      if (isServerFile(file) && NOTIFICATION.test(body))
        where = 'notification text (bell / push / email)';
      else if (
        file.endsWith('.tsx') &&
        (VISIBLE_TS.test(body) || />\s*[A-Z]/.test(body) || /^\s*[A-Z]/.test(body))
      )
        where = 'screen';
      else if (file.endsWith('.dart') && VISIBLE_DART.test(body)) where = 'screen';
      else if (isServerFile(file) && recent.some((r) => SERVER_ERROR.test(r)))
        where = 'server message (can reach the screen)';
      else if (isScreenFile(file) && /\.(tsx?|jsx?|vue|svelte)$/.test(file) && VISIBLE_TS.test(body)) where = 'screen?';
      const map = sign === '+' ? added : removed;
      if (!map.has(s)) map.set(s, { text: s, where, file });
    }
  }
  for (const s of [...added.keys()])
    if (removed.has(s)) {
      added.delete(s);
      removed.delete(s);
    }
  return { added: [...added.values()], removed: [...removed.values()] };
}

// ---------- routes / endpoints ----------
function routesOf(diff) {
  const out = [];
  let file = '';
  for (const line of diff.split('\n')) {
    const f = /^\+\+\+ b\/(.+)$/.exec(line);
    if (f) {
      file = f[1];
      continue;
    }
    const sign = line[0];
    if (sign !== '+' && sign !== '-') continue;
    const body = line.slice(1);
    let m;
    if (under(CFG.product.webRouter, file) && (m = /path:\s*['"]([^'"]+)['"]/.exec(body)))
      out.push({ sign, kind: 'web page', route: m[1], file });
    else if (
      isServerFile(file) &&
      (m = /\.(get|post|put|patch|delete)\s*(?:<[^>]*>)?\(\s*['"`]([^'"`]+)/i.exec(body))
    )
      out.push({
        sign,
        kind: `api (module ${featureOf(file)})`,
        route: `${m[1].toUpperCase()} ${m[2]}`,
        file,
      });
    else if (
      isServerFile(file) &&
      (m = /method:\s*['"](\w+)['"].*url:\s*['"`]([^'"`]+)/i.exec(body))
    )
      out.push({
        sign,
        kind: `api (module ${featureOf(file)})`,
        route: `${m[1].toUpperCase()} ${m[2]}`,
        file,
      });
    else if (
      under(CFG.product.appRouter, file) &&
      (m = /(?:path:|static const \w+\s*=)\s*['"]([^'"]+)['"]/.exec(body))
    )
      out.push({ sign, kind: 'app screen', route: m[1], file });
    else if (
      /[?&][a-zA-Z_]+=/.test(body) &&
      /searchParams|URLSearchParams|queryParameters|\?tab=/.test(body)
    )
      out.push({ sign, kind: 'query param', route: body.trim().slice(0, 140), file });
  }
  return out;
}

// ---------- validation / server rules ----------
const RULE =
  /\bz\.\w+\(|\.(min|max|length|regex|refine|superRefine|email|url|uuid|positive|nonnegative|int)\(|throw new \w+|BusinessRuleError|Conflict\(|Forbidden\(|AccessRestricted|\bvalidate[A-Z]\w*\(|errors\.\w+\s*=|validator:|if \(!?\w+.*\)\s*(return|throw)/;
function rulesOf(diff) {
  const out = [];
  let file = '';
  for (const line of diff.split('\n')) {
    const f = /^\+\+\+ b\/(.+)$/.exec(line);
    if (f) {
      file = f[1];
      continue;
    }
    const sign = line[0];
    if (
      (sign === '+' || sign === '-') &&
      !/^(\+\+\+|---)/.test(line) &&
      RULE.test(line.slice(1)) &&
      !COMMENT.test(line.slice(1))
    )
      out.push({ sign, file, line: line.slice(1).trim().slice(0, 200) });
  }
  return out;
}

// ---------- status -> on-screen label lines ----------
function statusLabelsOf(diff) {
  const out = [];
  let file = '';
  for (const line of diff.split('\n')) {
    const f = /^\+\+\+ b\/(.+)$/.exec(line);
    if (f) {
      file = f[1];
      continue;
    }
    const sign = line[0];
    if (sign !== '+' && sign !== '-') continue;
    if (/^(\+\+\+|---)/.test(line)) continue;
    if (
      /status|label|badge|state/i.test(file) &&
      /^\s*['"]?[a-z][a-z0-9_.]*['"]?\s*:\s*['"`][A-Z]/.test(line.slice(1))
    )
      out.push({ sign, file, line: line.slice(1).trim() });
  }
  return out;
}

// ---------- shared components: who else renders a changed file ----------
const isShareable = (file) => CFG.re.sharedCode.some((re) => re.test(file));
function sharedUseOf(files, sha) {
  const out = [];
  for (const { file } of files) {
    if (!isShareable(file)) continue;
    let base = path.basename(file).replace(/\.(tsx?|dart)$/, '');
    // `components/button/index.tsx` and its `types.ts` are imported by folder (`@/components/button`)
    if (base === 'index' || base === 'types') base = path.basename(path.dirname(file));
    const app = appOf(file);
    const grepRoot = CFG.product.importRoots[app] ?? app;
    const hits = git([
      'grep',
      '-l',
      '-E',
      `(from|import) ['"][^'"]*/${base}(\\.dart|\\.tsx?)?['"]`,
      sha,
      '--',
      grepRoot,
    ])
      .split('\n')
      .filter(Boolean)
      .map((l) => l.replace(`${sha}:`, ''))
      .filter((f) => f !== file && isProductFile(f));
    const features = [...new Set(hits.map(featureOf))].sort();
    if (features.length) out.push({ file, usedBy: features, importers: hits.length });
  }
  return out;
}

// ---------- one card ----------
function cardFor(sha, index, total) {
  const meta = git(['show', '-s', '--format=%h%n%ad%n%an%n%B', '--date=short', sha]).split('\n');
  const [short, date, author, ...msg] = meta;
  const files = filesOf(sha);
  if (!files.length) return null;
  const ui = files.map((f) => f.file).filter(isScreenFile);
  const server = files.map((f) => f.file).filter(isServerFile);
  const uiDiff = ui.length
    ? tidy(sha, git(show(sha, '--format=', '--unified=4', '--find-renames', sha, '--', ...ui)))
    : '';
  const serverDiff = server.length
    ? tidy(sha, git(show(sha, '--format=', '--unified=3', '--find-renames', sha, '--', ...server)))
    : '';
  const diff = `${uiDiff}\n${serverDiff}`;
  const wording = wordingOf(diff);
  const routes = routesOf(diff);
  const rules = rulesOf(diff);
  const labels = statusLabelsOf(diff);
  const shared = sharedUseOf(files, sha);
  const areas = [...new Set(files.map((f) => `${appOf(f.file)}:${featureOf(f.file)}`))].sort();
  const serverLines = serverDiff.split('\n');
  // a commit whose product diff vanishes when whitespace is ignored cannot change behaviour
  const whitespaceOnly = !git([
    ...show(sha),
    '--format=',
    '-w',
    '--ignore-blank-lines',
    sha,
    '--',
    ...files.map((f) => f.file),
  ]).trim();

  const md = [
    `# Change card ${index}/${total} — ${short} (${date}, ${author})`,
    '',
    ...(whitespaceOnly
      ? [
          '> **Whitespace / formatting only** — no product line changes once spacing is ignored.',
          '',
        ]
      : []),
    ...(isMerge.has(sha)
      ? ['> **A merge.** Only what was changed by hand while merging is shown. The merged work itself is on its own cards.', '']
      : []),
    "## Developer's message",
    '```',
    msg.join('\n').trim(),
    '```',
    '',
    `## Files changed (${files.length}, tests excluded)`,
    ...files.map((f) => `- ${f.status} ${f.from ? `${f.from} -> ` : ''}${f.file}`),
    '',
    '## App areas touched (app:feature)',
    ...areas.map((a) => `- ${a}`),
    '',
    '## Shared code — other features that import a changed component / hook / widget',
    ...(shared.length
      ? shared.map((s) => `- ${s.file} → used by: ${s.usedBy.join(', ')} (${s.importers} files)`)
      : ['- (none)']),
    '',
    '## Wording ADDED (where: screen | screen? | server message | code)',
    ...(wording.added.length
      ? wording.added.map((w) => `- [${w.where}] "${w.text}" — ${w.file}`)
      : ['- (none)']),
    '',
    '## Wording REMOVED',
    ...(wording.removed.length
      ? wording.removed.map((w) => `- [${w.where}] "${w.text}" — ${w.file}`)
      : ['- (none)']),
    '',
    '## Routes / endpoints / screens / query params (+ added, - removed)',
    ...(routes.length
      ? routes.map((r) => `- ${r.sign} ${r.kind}: ${r.route} — ${r.file}`)
      : ['- (none found)']),
    '',
    '## Validation / server rules touched (+ added, - removed)',
    ...(rules.length
      ? rules.slice(0, 120).map((r) => `- ${r.sign} ${r.file}: ${r.line}`)
      : ['- (none found)']),
    '',
    '## Status → on-screen label lines',
    ...(labels.length ? labels.map((l) => `- ${l.sign} ${l.file}: ${l.line}`) : ['- (none found)']),
    '',
    '## Screen code diff (web + app, complete)',
    '```diff',
    uiDiff.trim() || '(no screen code changed)',
    '```',
    '',
    `## Server code diff (${serverLines.length > SERVER_DIFF_CAP ? `first ${SERVER_DIFF_CAP} of ${serverLines.length} lines` : 'complete'})`,
    '```diff',
    serverLines.slice(0, SERVER_DIFF_CAP).join('\n').trim() || '(no server code changed)',
    '```',
    '',
  ].join('\n');
  return {
    md,
    summary: {
      sha,
      short,
      date,
      author,
      subject: msg[0] ?? '',
      whitespaceOnly,
      files: files.length,
      areas,
      wordingAdded: wording.added.length,
      wordingRemoved: wording.removed.length,
      routes: routes.length,
      rules: rules.length,
      shared: shared.map((s) => s.file),
    },
  };
}

// ---------- what was NOT looked at ----------
/** Changed files outside the app folders, counted per top folder. A wrong folder setting must not look like "no changes". */
function notLookedAt() {
  const mine = [CFG.e2eDir, CFG.flowData, ...CFG.specDirs];
  const others = git(['diff', '--name-only', `${from}...${to}`])
    .split('\n')
    .filter((f) => f && !PRODUCT_DIRS.some((d) => under(d, f)) && !mine.some((d) => under(d, f)));
  const count = new Map();
  for (const f of others) count.set(f.includes('/') ? `${f.split('/')[0]}/` : f, (count.get(f.includes('/') ? `${f.split('/')[0]}/` : f) ?? 0) + 1);
  return { total: others.length, text: [...count].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([dir, k]) => (dir.endsWith('/') ? `${dir} (${k})` : dir)).join(', ') };
}

// ---------- main ----------
if (!PRODUCT_DIRS.some((d) => git(['ls-tree', '--name-only', to, '--', d.replace(/\/$/, '')]).trim()))
  throw new UserError(
    `None of the app folders in cuespec.config.mjs exist here: ${PRODUCT_DIRS.join(', ')}. Set product.screenDirs and product.serverDirs to the folders that hold your app's code. Top folders: ${git(['ls-tree', '-d', '--name-only', to]).trim().split('\n').join(', ')}`
  );
const ignored = notLookedAt();
const commits = listCommits();
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
const summaries = [];
let n = 0;
for (const sha of commits) {
  const card = cardFor(sha, n + 1, commits.length);
  if (!card) continue;
  n += 1;
  const name = `${String(n).padStart(3, '0')}-${shortSha(sha)}.md`;
  fs.writeFileSync(path.join(outDir, name), card.md);
  summaries.push({ card: name, ...card.summary });
}
const index = [
  `# Change cards ${shortSha(from)}..${shortSha(to)} — ${summaries.length} product commits`,
  '',
  `From \`${fromRef}\` (${shortSha(from)}) to \`${toRef}\` (${shortSha(to)}). Commits already on the old side under another sha are skipped.`,
  '',
  '| # | Commit | Date | Subject | Files | Areas |',
  '| --- | --- | --- | --- | --- | --- |',
  ...summaries.map(
    (s, i) =>
      `| ${i + 1} | ${s.short} | ${s.date} | ${s.subject.replace(/\|/g, '/')} | ${s.files} | ${s.areas.join(', ')} |`
  ),
  '',
  ...(ignored.total ? [`Not on any card, because they are outside the app folders (${PRODUCT_DIRS.join(', ')}): ${ignored.text}.`, ''] : []),
].join('\n');
fs.writeFileSync(path.join(outDir, 'INDEX.md'), index);
fs.writeFileSync(
  path.join(outDir, 'cards.json'),
  JSON.stringify({ from, to, fromRef, toRef, cards: summaries }, null, 1)
);
console.log(
  `change cards: ${summaries.length} product commits ${shortSha(from)}..${shortSha(to)} → ${path.relative(process.cwd(), outDir)}`
);
if (ignored.total)
  console.log(
    summaries.length
      ? `not looked at (outside ${PRODUCT_DIRS.join(', ')}): ${ignored.text}`
      : `\nCAREFUL: ${ignored.total} files changed, but none of them are in your app folders (${PRODUCT_DIRS.join(', ')}): ${ignored.text}.\nIf that is app code, correct product.screenDirs / product.serverDirs in cuespec.config.mjs and run this again.`
  );
