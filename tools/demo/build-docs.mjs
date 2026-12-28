/**
 * The docs of the website: one page per file in packages/web/site/pages/, all in the same frame (site/frame.html) with the same
 * menu. Called by build-demo.mjs; nothing to run by hand.
 *
 * In a page, links are written by what they mean, and the build stops when one of them leads nowhere:
 *   page:run#when-a-test-fails      another page of the docs, and a heading on it
 *   site:#tutorial        the canvas on the website
 *   repo:docs/01-method.md#the-loop   a file in this repo, on GitHub
 *   shot:screen.png       a picture in site/docs/ or docs/images/; its size is filled in. With a second one in site/docs/dark/,
 *                         each theme gets its own
 * `<pre data-from="path">` quotes a file of this repo. Every line of it must really be there ("…" stands for lines left out),
 * so the code people read in the docs is the code that runs.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const GITHUB = 'https://github.com/Piyush-Goyal45/cuespec';
/** The menu, in reading order. The first page is docs.html; the others are docs/<name>.html. */
const MENU = [
  ['Introduction', ['docs', 'concepts', 'quickstart']],
  ['CueSpec Canvas', ['interface', 'flows', 'editing', 'review', 'compare', 'sharing']],
  ['CueSpec QA', ['qa', 'writing-tests', 'test-setup', 'running-tests', 'live-view', 'results', 'change-impact', 'web-and-mobile', 'ci']],
];

const text = (html) => html.replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim();
const slug = (s) => text(s).toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/\s/g, '-');
const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Width and height of a PNG or an animated WebP. */
function sizeOf(file) {
  const b = readFileSync(file);
  if (b.toString('latin1', 1, 4) === 'PNG') return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b.toString('latin1', 12, 16) === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  throw new Error(`what is the size of ${file}?`);
}

/** Just enough colour to read a test: strings, comments and the words of the language. */
function colour(code) {
  return code.replace(/(\/\/[^\n]*)|('(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|\b(await|async|const|return|import|from|test|expect)\b|([<>&])/g, (all, comment, string, word) =>
    comment ? `<i>${escape(comment)}</i>` : string ? `<s>${escape(string)}</s>` : word ? `<b>${word}</b>` : escape(all),
  );
}

export function buildDocs(root, out) {
  const site = join(root, 'packages', 'web', 'site');
  const images = join(root, 'docs', 'images');
  mkdirSync(join(out, 'docs', 'dark'), { recursive: true });
  const frame = readFileSync(join(site, 'frame.html'), 'utf8');
  const wrong = [];

  const pages = MENU.flatMap(([group, names]) =>
    names.map((name) => {
      const [, head, body] = /^<!--\s*(\{[\s\S]*?\})\s*-->([\s\S]*)$/.exec(readFileSync(join(site, 'pages', `${name}.html`), 'utf8'));
      const headings = [];
      const html = body.replace(/<h([23])([^>]*)>([\s\S]*?)<\/h\1>/g, (_, level, more, inside) => {
        const id = /id="([^"]+)"/.exec(more)?.[1] ?? slug(inside);
        headings.push({ level, id, title: text(inside) });
        return `<h${level} id="${id}"><a class="at" href="#${id}">${inside}</a></h${level}>`;
      });
      return { name, group, ...JSON.parse(head), html, headings, file: name === 'docs' ? 'docs.html' : `docs/${name}.html` };
    }),
  );
  const byName = Object.fromEntries(pages.map((p) => [p.name, p]));

  for (const page of pages) {
    const up = page.name === 'docs' ? '' : '../';
    const say = (what) => wrong.push(`${page.name}.html: ${what}`);
    const target = (kind, rest) => {
      const [path, anchor] = rest.split('#');
      if (kind === 'site') return `${up || './'}${rest}`;
      if (kind === 'page') {
        const to = byName[path];
        if (!to) say(`no page "${path}"`);
        else if (anchor && !to.headings.some((h) => h.id === anchor)) say(`no heading "${anchor}" on "${path}"`);
        return `${up}${to?.file}${anchor ? `#${anchor}` : ''}`;
      }
      const file = join(root, path);
      if (!existsSync(file)) say(`no file ${path}`);
      else if (anchor && !readFileSync(file, 'utf8').split('\n').some((l) => /^#+ /.test(l) && slug(l.replace(/^#+ /, '').replace(/[`*]/g, '')) === anchor)) say(`no heading #${anchor} in ${path}`);
      return `${GITHUB}/blob/main/${rest}`;
    };
    const html = page.html
      .replace(/<pre data-from="([^"]+)">([\s\S]*?)<\/pre>/g, (_, from, code) => {
        const plain = text(code.replace(/&lt;/g, '\u0001').replace(/&gt;/g, '\u0002')).replace(/\u0001/g, '<').replace(/\u0002/g, '>');
        const real = new Set(readFileSync(join(root, from), 'utf8').split('\n').map((l) => l.trim()));
        for (const line of plain.split('\n').map((l) => l.replace(/^\s*\[\d\] /, '').trim())) if (line && line !== '…' && !real.has(line)) say(`this line is not in ${from}:\n      ${line}`);
        const lines = plain.split('\n').map((l) => {
          const mark = /^(\s*)\[(\d)\] /.exec(l);
          return `<span class="l${mark ? ' on' : ''}"${mark ? ` data-n="${mark[2]}"` : ''}>${colour(mark ? mark[1] + l.slice(mark[0].length) : l) || ' '}</span>`;
        });
        return `<pre class="code">${lines.join('')}</pre>`;
      })
      .replace(/<img src="shot:([^"]+)"([^>]*)>/g, (_, name, more) => {
        const file = [join(site, 'docs', name), join(images, name)].find(existsSync);
        if (!file) return say(`no picture ${name}`), '';
        const one = (from, to, theme) => {
          const [w, h] = sizeOf(from);
          cpSync(from, join(out, 'docs', to));
          return `<img${theme ? ` class="${theme}"` : ''} src="${up}docs/${to}" width="${Math.round(w / 2)}" height="${Math.round(h / 2)}" loading="lazy"${more}>`;
        };
        const dark = join(site, 'docs', 'dark', name);
        return existsSync(dark) ? one(file, name, 'light') + one(dark, `dark/${name}`, 'dark') : one(file, name);
      })
      .replace(/href="(page|site|repo):([^"]*)"/g, (_, kind, rest) => `href="${target(kind, rest)}"${kind === 'repo' ? ' target="_blank" rel="opener"' : ''}`);

    const i = pages.indexOf(page);
    const step = (p, word, cls) => (p ? `<a class="${cls}" href="${up}${p.file}"><small>${word}</small>${p.menu}</a>` : '<span></span>');
    const menu = MENU.map(([group, names]) => `<h2>${group}</h2>${names.map((n) => `<a href="${up}${byName[n].file}"${n === page.name ? ' aria-current="page"' : ''}>${byName[n].menu}</a>`).join('')}`).join('');
    const here = page.headings.filter((h) => h.level === '2');
    const fill = {
      HOME: page.name === 'docs' ? ' home' : '',
      TITLE: page.name === 'docs' ? 'CueSpec docs' : `${page.menu} · CueSpec docs`,
      ABOUT: page.about,
      UP: up || './',
      MENU: menu,
      GROUP: page.name === 'docs' ? '' : `<p class="group">${page.group}</p>`,
      HERE: here.length > 1 ? `<h2>On this page</h2>${here.map((h) => `<a href="#${h.id}">${h.title}</a>`).join('')}` : '',
      BODY: html,
      STEPS: step(pages[i - 1], 'Back', 'back') + step(pages[i + 1], 'Next', 'next'),
      GITHUB,
    };
    writeFileSync(join(out, page.file), frame.replace(/\{\{(\w+)\}\}/g, (_, key) => fill[key]));
  }
  for (const file of ['docs.css', 'docs.js']) cpSync(join(site, file), join(out, 'docs', file));
  if (wrong.length) throw new Error(`The docs say something that isn't so:\n  - ${wrong.join('\n  - ')}`);
  console.log(`docs built: ${pages.length} pages, every link, picture and quoted line checked`);
}
