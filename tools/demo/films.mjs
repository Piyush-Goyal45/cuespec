/**
 * The moving pictures of running tests: docs/images/film-*.webp. They start by themselves in a README; GitHub plays video files
 * only when somebody uploads them by hand.
 *   npm run build
 *   node tools/demo/films.mjs            all of them, or some: node tools/demo/films.mjs follow failed
 *
 * They show REAL runs of the example's tests, recorded in tools/demo/runs/*.json (which test started and ended when), played
 * faster. The canvas is the real one, on a copy of the example. All of them are dark, vertical, and led by the Follow button, so
 * they look alike in the README and in the docs. Time is stepped by hand, one picture at a time, so every glide is smooth however slow this computer is.
 * Needs Python with Pillow to put the pictures together, and the Playwright of examples/food-delivery/e2e.
 */
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { liveFile } from '../run/live-file.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const { chromium } = createRequire(join(root, 'examples', 'food-delivery', 'e2e', 'package.json'))('playwright');
const FPS = 20;
const STEP = 1000 / FPS;
const node = (id) => `.react-flow__node[data-id="${id}"]`;
const HIDE = '.react-flow__minimap, .react-flow__controls, .react-flow__panel.top.right { display: none !important }';

const LOOK = { dark: true, size: [1280, 760], width: 1100, quality: 80 };
const BARE = `${HIDE} nav, aside { display: none !important }`;
const follow = (page) => page.getByRole('button', { name: 'Follow' }).click();

const FILMS = {
  /** For the README: down the map, from the restaurant that applies to the order that is ready. */
  follow: {
    ...LOOK, run: 'passed', port: 7801, speed: 3.1, css: BARE,
    async play({ page, until, still }) {
      await still(0.7); // the whole map, still grey
      await follow(page);
      await until(0.3);
      await follow(page); // stay here: a finished run has all its colours back
      await until();
      await still(2.6);
    },
  },
  /** For the docs: how a run ends when all is well. */
  passed: {
    ...LOOK, run: 'passed', port: 7802, speed: 2.4, from: 57, css: BARE,
    async play({ page, until, still }) {
      await follow(page);
      await until(0.3);
      await follow(page);
      await until();
      await still(2);
      await still(0, 3.4); // (nobody needs to watch it wait)
      await still(2); // the marks fade, and it is an ordinary map
    },
  },
  /** For the docs: one test fails, everything that needs its result is blocked, and the card says why. */
  failed: {
    ...LOOK, run: 'failed', port: 7803, speed: 2.4, from: 8, css: `${HIDE} nav, .film-calm aside { display: none !important }`,
    async play({ page, until, still, look }) {
      await follow(page);
      await until();
      await still(1.6);
      await look('cast-store::saved-restaurant'); // the account that can't be made now
      await still(1.4);
      await look('menu::md-fill'); // and what needs it
      await still(1.4);
      await page.evaluate(() => document.body.classList.remove('film-calm')); // the details come with the click
      await look('accounts::ar-approve');
      await page.locator(node('accounts::ar-approve')).click();
      await still(4);
    },
  },
};

async function film(name) {
  const f = FILMS[name];
  const tmp = mkdtempSync(join(os.tmpdir(), `cuespec-film-${name}-`));
  const data = join(tmp, 'data');
  const shots = join(tmp, 'shots');
  mkdirSync(shots);
  cpSync(join(root, 'examples', 'food-delivery', 'data'), data, { recursive: true });
  const layout = JSON.parse(readFileSync(join(data, 'all-layout.json'), 'utf8'));
  layout.positions = Object.fromEntries(Object.entries(layout.positions).filter(([k]) => !k.startsWith('web/')));
  writeFileSync(join(data, 'all-layout.json'), JSON.stringify(layout));
  const server = spawn(process.execPath, [join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), join(root, 'packages', 'server', 'src', 'cli.ts'), '--web', join(root, 'packages', 'web', 'dist'), '--data', data, '--port', String(f.port)], { stdio: 'ignore' });
  const browser = await chromium.launch();
  try {
    const url = `http://localhost:${f.port}/`;
    for (let i = 0; !(await fetch(url).then((r) => r.ok, () => false)); i += 1) {
      if (i > 60) throw new Error(`the canvas did not start on port ${f.port}`);
      await new Promise((r) => setTimeout(r, 300));
    }
    const context = await browser.newContext({ viewport: { width: f.size[0], height: f.size[1] }, colorScheme: f.dark ? 'dark' : 'light' });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await page.clock.install();
    await page.goto(url);
    await page.locator('.pm-card').first().waitFor();
    await page.getByRole('button', { name: 'All sections' }).click();
    await page.waitForTimeout(1500);

    await page.addStyleTag({ content: f.css });
    await page.evaluate(() => document.body.classList.add('film-calm'));
    await page.getByRole('button', { name: 'All sections' }).click();
    await page.waitForTimeout(1500);

    // ---- time, by hand ----
    const cdp = await context.newCDPSession(page);
    const run = JSON.parse(readFileSync(join(here, 'runs', `${f.run}.json`), 'utf8'));
    const end = run.at(-1).t;
    let runAt = f.from ?? 0; // where the recorded run is, in seconds
    let playing = true;
    let clock = 0; // milliseconds of film
    let n = 0;
    await page.clock.pauseAt(new Date(Date.now() + 60_000));
    let told = false; // the last word has been said
    const tell = async () => {
      if (told) return;
      told = runAt >= end;
      const now = await page.evaluate(() => Date.now());
      const began = now - runAt * 1000;
      const lines = run.filter((e) => e.t <= runAt).map(({ t, ...e }) => JSON.stringify({ run: 'film', at: began + t * 1000, ...e, ...(e.e === 'begin' ? { by: 'runner', pid: process.pid } : {}) }));
      writeFileSync(liveFile(data), `${lines.join('\n')}\n`);
    };
    /** One step of time for everything on the page: timers, glides, and the lights (which CSS moves). */
    const step = async (keep) => {
      if (playing) runAt = Math.min(end, runAt + (STEP / 1000) * f.speed);
      await tell();
      await page.clock.runFor(STEP);
      clock += STEP;
      await page.waitForTimeout(12); // the canvas has asked the server: let the answer in
      await page.evaluate((t) => {
        const born = (window.filmBorn ??= new WeakMap());
        for (const a of document.getAnimations()) {
          if (!born.has(a)) born.set(a, t);
          const length = a.effect.getComputedTiming().endTime;
          if (t - born.get(a) >= length) a.finish();
          else a.pause(), (a.currentTime = t - born.get(a));
        }
      }, clock);
      if (!keep) return;
      // straight from the browser: page.screenshot() waits for the page's own clock, which stands still
      const { data: png } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(join(shots, `${String(n++).padStart(5, '0')}.png`), Buffer.from(png, 'base64'));
    };
    /** Film for `show` seconds; `skip` more seconds pass without a picture. */
    const still = async (show, skip = 0) => {
      for (let i = 0; i < show * FPS; i += 1) await step(true);
      for (let i = 0; i < skip * FPS; i += 1) await step(false);
    };
    /** Film until the run is over, or until so many seconds before. */
    const until = async (before = 0) => {
      while (runAt < end - before) await step(true);
      if (!before) playing = false;
    };
    /** Glide to a card. */
    const look = async (id) => {
      await page.locator(node(id)).dispatchEvent('dblclick');
      await still(0.9);
    };
    for (let i = 0; !(await page.locator('[data-live=bar]').count()); i += 1) {
      if (i > 200) throw new Error('the canvas does not show the run');
      playing = false;
      await step(false);
      playing = true;
    }
    playing = false;
    await page.locator('.react-flow__controls-fitview').evaluate((b) => b.click()); // the bar has made the map lower
    for (let i = 0; i < 1.6 * FPS; i += 1) await step(false); // the colours come in and the numbers settle before the first picture
    playing = true;
    await f.play({ page, until, still, look });

    console.log(`   film-${name}: ${n} pictures taken`);
    if (process.env.KEEP) cpSync(shots, join(process.env.KEEP, name), { recursive: true });
    writeFileSync(join(tmp, 'join.py'), [
      'import sys, glob', 'from PIL import Image',
      'files = sorted(glob.glob(sys.argv[1] + "/*.png"))',
      'same, frames, times = None, [], []',
      'for p in files:', '    im = Image.open(p).convert("RGB")', '    w = int(sys.argv[5])', '    if w < im.width: im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)', '    b = im.tobytes()',
      '    if b == same: times[-1] += int(sys.argv[3])', '    else: frames.append(im); times.append(int(sys.argv[3])); same = b',
      'times[-1] += 900',
      'frames[0].save(sys.argv[2], save_all=True, append_images=frames[1:], duration=times, loop=0, quality=int(sys.argv[4]), method=4, minimize_size=False, kmax=40)',
    ].join('\n'));
    const out = join(root, 'docs', 'images', `film-${name}.webp`);
    const r = spawnSync('python', ['-I', join(tmp, 'join.py'), shots, out, String(STEP), String(f.quality), String(f.width ?? f.size[0])], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`Python with Pillow is needed to join the pictures:\n${r.stderr}`);
    console.log(`   film-${name}.webp  ${(n / FPS).toFixed(0)} s, ${(readFileSync(out).length / 1e6).toFixed(1)} MB`);
  } finally {
    await browser.close();
    server.kill();
    rmSync(liveFile(data), { force: true });
    await new Promise((r) => setTimeout(r, 400));
    rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
  }
}

const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(FILMS);
for (const w of wanted) if (!FILMS[w]) throw new Error(`no film "${w}" (${Object.keys(FILMS).join(', ')})`);
const done = await Promise.allSettled(wanted.map(film));
for (const d of done) if (d.status === 'rejected') console.error(d.reason.message ?? d.reason), (process.exitCode = 1);
