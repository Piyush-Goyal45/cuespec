/**
 * The pictures of the canvas in the README and docs/ (docs/images/*.png), and two for the website's docs page: "tests are
 * running" and "to the right". Run it after the canvas has changed its looks:
 *   npm run build
 *   node tools/demo/repo-shots.mjs
 * It opens the canvas on a COPY of the example, so nobody's open canvas or files are touched. No test runs for the pictures of
 * running tests: they show a moment that is written down here.
 * Uses the Playwright of the example's tests: run `npm install` in examples/food-delivery/e2e once.
 */
import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { liveFile, tellLive } from '../run/live-file.mjs';
import { drawMarks } from './marks.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { chromium } = createRequire(join(root, 'examples', 'food-delivery', 'e2e', 'package.json'))('playwright');
const PORT = 7797;
const url = `http://localhost:${PORT}/`;
const images = join(root, 'docs', 'images');
const site = join(root, 'packages', 'web', 'site', 'docs');

const tmp = mkdtempSync(join(os.tmpdir(), 'cuespec-shots-'));
const data = join(tmp, 'data');
cpSync(join(root, 'examples', 'food-delivery', 'data'), data, { recursive: true });
const server = spawn(process.execPath, [join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), join(root, 'packages', 'server', 'src', 'cli.ts'), '--web', join(root, 'packages', 'web', 'dist'), '--data', data, '--port', String(PORT)], { stdio: 'ignore' });
const browser = await chromium.launch();

const node = (id) => `.react-flow__node[data-id="${id}"]`;
const on = (name) => `[data-tour="${name}"]`;

/** The tests of the web map, in the order they run, straight from its cards. */
const read = (section) => JSON.parse(readFileSync(join(data, 'canvas', 'web', 'sections', section, 'graph.json'), 'utf8')).nodes;
const idsOf = (section, card) => read(section).find((n) => n.id === card).specRef.split(',').map((s) => s.trim());
const all = ['accounts', 'menu', 'checkout', 'order-handling'].flatMap((s) => read(s).filter((n) => n.status === 'coded' && n.specRef).flatMap((n) => n.specRef.split(',').map((x) => x.trim())));

async function open(size = { width: 1440, height: 810 }, direction, colorScheme = 'light') {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 2, colorScheme, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  if (direction)
    await page.route('**/api/sections', async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...(await response.json()), direction } });
    });
  await page.goto(url);
  await page.locator('.pm-card').first().waitFor();
  await page.waitForTimeout(700);
  return page;
}
const section = async (page, name) => (await page.getByRole('button', { name: new RegExp(`^${name}`) }).first().click(), await page.waitForTimeout(700));
const zoomTo = async (page, id) => (await page.locator(node(id)).dblclick(), await page.waitForTimeout(500));
const save = async (page, name, options = {}) => {
  await page.mouse.move(5, 5);
  await page.waitForTimeout(250);
  await page.screenshot({ path: join(images, `${name}.png`), ...options });
  console.log('  ', name);
};
const wheel = async (page, by) => {
  await page.mouse.move(700, 420);
  for (let i = 0; i < Math.abs(by); i += 1) await page.mouse.wheel(0, Math.sign(by) * 120), await page.waitForTimeout(120);
};

/** The run in the pictures began this long ago. */
const began = (seconds) => {
  const file = liveFile(data);
  const [first, ...rest] = readFileSync(file, 'utf8').split('\n');
  writeFileSync(file, [JSON.stringify({ ...JSON.parse(first), at: Date.now() - seconds * 1000 }), ...rest].join('\n'));
};

const pictures = [
  async () => {
    const page = await open();
    await section(page, 'Cart & Checkout');
    await save(page, 'canvas-section');
    await zoomTo(page, 'checkout::co-pay');
    await save(page, 'canvas-inspector');
    await section(page, 'Order Handling');
    await page.locator('.react-flow__pane').click({ position: { x: 5, y: 300 } });
    await save(page, 'canvas-handoffs');
    await section(page, 'Menu Management');
    await zoomTo(page, 'menu::ms-do');
    await save(page, 'canvas-review-flag');
  },
  // the same section both ways; the right one is asked for in the browser, so no file has to change
  ...['vertical', 'horizontal'].map((direction) => async () => {
    const page = await open(direction === 'vertical' ? { width: 700, height: 900 } : { width: 1500, height: 420 }, direction);
    await section(page, 'Cart & Checkout');
    await page.addStyleTag({ content: 'header, nav, aside, .react-flow__panel { display: none !important }' });
    await page.waitForTimeout(300);
    await page.locator('.react-flow__controls-fitview').evaluate((b) => b.click());
    await page.waitForTimeout(700);
    await save(page, `direction-${direction}`);
  }),
  // and for the website: one section to the right, in both themes, big enough to read
  ...['light', 'dark'].map((scheme) => async () => {
    const page = await open({ width: 1240, height: 330 }, 'horizontal', scheme);
    await section(page, 'Cart & Checkout');
    await page.addStyleTag({ content: 'header, nav, aside, .react-flow__panel { display: none !important }' });
    await page.waitForTimeout(300);
    await page.locator('.react-flow__controls-fitview').evaluate((b) => b.click());
    await page.waitForTimeout(700);
    await page.mouse.move(5, 5);
    await page.screenshot({ path: join(site, scheme === 'dark' ? 'dark' : '', 'ways.png') });
  }),
  ...['web', 'courier'].map((name) => async () => {
    // only the map, as tall as it is: the panels and buttons would take room from it
    const page = await open({ width: 750, height: 2250 });
    if (name === 'courier') await page.getByRole('button', { name: 'Courier App' }).click(), await page.waitForTimeout(700);
    await page.getByRole('button', { name: 'All sections' }).click();
    await page.addStyleTag({ content: 'header, nav, aside, .react-flow__panel { display: none !important }' });
    await page.waitForTimeout(600);
    await page.evaluate(() => window.dispatchEvent(new Event('resize')));
    await page.locator('.react-flow__controls-fitview').evaluate((b) => b.click());
    await page.waitForTimeout(700);
    const boxes = await page.locator('.react-flow__node').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.left, r.top, r.right, r.bottom]));
    const [x, y, right, bottom] = [Math.min(...boxes.map((b) => b[0])) - 14, Math.min(...boxes.map((b) => b[1])) - 14, Math.max(...boxes.map((b) => b[2])) + 14, Math.max(...boxes.map((b) => b[3])) + 14];
    await save(page, `map-${name}`, { clip: { x: Math.max(0, x), y: Math.max(0, y), width: Math.min(750, right) - Math.max(0, x), height: Math.min(2250, bottom) - Math.max(0, y) } });
  }),
];

try {
  for (let i = 0; ; i += 1) {
    if (await fetch(url).then((r) => r.ok, () => false)) break;
    if (i > 60) throw new Error(`the canvas did not start on port ${PORT}`);
    await new Promise((r) => setTimeout(r, 300));
  }
  await Promise.all(pictures.map((take) => take()));

  // ---- tests are running: everything before paying has passed, paying and the declined card are on their way ----
  const pay = [...idsOf('checkout', 'co-pay'), ...idsOf('checkout', 'co-declined')];
  const until = all.indexOf(pay[0]);
  const tell = tellLive(data, { by: 'runner', tests: all });
  all.slice(0, until).forEach((id) => tell.end(id, { status: 'passed', ms: 1500 }));
  pay.forEach((id) => tell.start(id));
  began(52);
  const page = await open({ width: 1360, height: 800 });
  await section(page, 'Cart & Checkout');
  await page.locator('[data-live=bar]').waitFor();
  await zoomTo(page, 'checkout::co-address');
  await wheel(page, 2);
  await page.locator(node('checkout::co-pay')).click();
  await page.waitForTimeout(500);
  await page.addStyleTag({ content: '.react-flow__minimap{display:none}' });
  await save(page, 'canvas-live');
  await page.context().close();
  for (const scheme of ['light', 'dark']) {
    const p = await open({ width: 1120, height: 700 }, undefined, scheme);
    await section(p, 'Cart & Checkout');
    await p.locator('[data-live=bar]').waitFor();
    await zoomTo(p, 'checkout::co-address');
    await wheel(p, 1);
    await p.locator(node('checkout::co-pay')).click();
    await p.waitForTimeout(500);
    await p.addStyleTag({ content: '.react-flow__minimap{display:none}' });
    await p.evaluate(drawMarks, [['[data-live=total]', 'br'], [node('checkout::co-pay')], [node('checkout::co-address')], ['[data-live=results]']]);
    await p.mouse.move(5, 5);
    await p.waitForTimeout(250);
    await p.screenshot({ path: join(site, scheme === 'dark' ? 'dark' : '', 'live.png') });
    await p.context().close();
  }
} finally {
  await browser.close();
  server.kill();
  rmSync(liveFile(data), { force: true });
  await new Promise((r) => setTimeout(r, 400));
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
}
