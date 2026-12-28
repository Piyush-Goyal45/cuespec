/**
 * The pictures of the website's docs (packages/web/site/docs/*.png, and the same in dark/), taken from the real canvas with
 * numbered marks on the parts the text talks about. Run it after the canvas has changed its looks:
 *   npm run build:demo
 *   npm exec -w @cuespec/web -- vite preview --outDir dist-demo --port 7795     (or any static server for that folder)
 *   node tools/demo/docs-shots.mjs http://localhost:7795/
 *   npm run build:demo                                                            (so that the new pictures are in it)
 * live.png (running tests) and ways.png (a map that runs to the right) come from repo-shots.mjs: the website shows neither.
 * Uses the Playwright of the example's tests: run `npm install` in examples/food-delivery/e2e once.
 */
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drawMarks } from './marks.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { chromium } = createRequire(join(root, 'examples', 'food-delivery', 'e2e', 'package.json'))('playwright');
const url = process.argv[2] ?? 'http://localhost:7795/';
const out = join(root, 'packages', 'web', 'site', 'docs');
mkdirSync(join(out, 'dark'), { recursive: true });

const node = (id) => `.react-flow__node[data-id="${id}"]`;
const on = (name) => `[data-tour="${name}"]`;
const [W, H] = [1120, 660]; // small on purpose: a page of the docs is 820 wide, and the words must still be readable there

const browser = await chromium.launch();
async function canvas(scheme, look, height = H) {
  const context = await browser.newContext({ viewport: { width: W, height }, deviceScaleFactor: 2, colorScheme: scheme, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Skip the tutorial' }).click();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.addStyleTag({ content: '.border-b.bg-muted:has(a[href*="forkful"]){display:none!important}' }); // the website's own line
  const section = async (name) => (await page.getByRole('button', { name: new RegExp(`^${name}`) }).first().click(), await page.waitForTimeout(700));
  const box = (selector) => page.locator(selector).first().boundingBox();
  /** Zoom and move the map until this card or box is so wide, with its middle at (x, y) of the screen. */
  const frame = async (selector, width, x, y) => {
    for (let i = 0; i < 6; i += 1) {
      const b = await box(selector);
      if (Math.abs(b.width / width - 1) < 0.01) break;
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.wheel(0, -Math.log2(width / b.width) / 0.002);
      await page.waitForTimeout(200);
    }
    const b = await box(selector);
    const map = await box('.react-flow__pane');
    await page.mouse.move(map.x + 6, map.y + map.height - 6);
    await page.mouse.down();
    await page.mouse.move(map.x + 6 + x - (b.x + b.width / 2), map.y + map.height - 6 + y - (b.y + b.height / 2), { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(250);
  };
  /** Take the picture. `marks`: [selector, where the number goes]. `clip`: the part around these selectors, or a rectangle. */
  const shot = async (name, marks, clip, pad = 26) => {
    await page.mouse.move(5, height - 10);
    await page.waitForTimeout(350);
    await page.evaluate(drawMarks, marks);
    let area = clip;
    if (Array.isArray(clip)) {
      const boxes = await Promise.all(clip.map(box));
      const x = Math.max(0, Math.min(...boxes.map((b) => b.x)) - pad);
      const y = Math.max(0, Math.min(...boxes.map((b) => b.y)) - pad);
      area = { x, y, width: Math.min(W, Math.max(...boxes.map((b) => b.x + b.width)) + pad) - x, height: Math.min(height, Math.max(...boxes.map((b) => b.y + b.height)) + pad) - y };
    }
    await page.screenshot({ path: join(out, scheme === 'dark' ? 'dark' : '', `${name}.png`), ...(area ? { clip: area } : {}) });
    await page.evaluate(() => document.querySelectorAll('.docs-mark').forEach((m) => m.remove()));
    console.log('  ', scheme, name);
  };
  await look({ page, shot, section, frame, box });
  await context.close();
}
const bare = (page) => page.addStyleTag({ content: '.react-flow__minimap,.react-flow__controls{display:none}' }); // they would cover cards in the close-ups

const LOOKS = [
  [async ({ page, shot, section, frame, box }) => {
    await section('Cart & Checkout');
    await page.locator(node('checkout::co-pay')).dblclick();
    await page.waitForTimeout(400);
    await page.evaluate((s) => document.querySelector(s).scrollIntoView({ block: 'end' }), on('roles'));
    await shot('screen', [[on('sections')], [on('map')], [on('roles')], [on('compare'), 'bl']]);
    await bare(page);
    // the picture on the first page: one card, and what everybody sees, big enough to read
    const panel = await box(on('roles'));
    await frame(node('checkout::co-pay'), 236, panel.x - 154, panel.y + 130);
    await shot('home', [], { x: panel.x - 296, y: panel.y - 14, width: 296 + panel.width + 10, height: 370 });
    await shot('who', [[node('checkout::co-pay')], [on('roles')]], [node('checkout::co-pay'), on('roles')]);
    await page.getByRole('button', { name: 'All sections' }).click();
    await page.waitForTimeout(900);
    await shot('all', [[on('views'), 'bl'], [on('maps'), 'br']]);
  }],
  [async ({ page, shot, section, frame }) => {
    await section('Cart & Checkout');
    await bare(page);
    await page.addStyleTag({ content: 'aside{visibility:hidden!important}' });
    await frame(node('group__checkout::payment'), 540, 510, 430);
    await shot('flow', [[node('checkout::co-start')], [node('checkout::co-pay'), 'bl'], [node('checkout::co-end'), 'bl'], [node('checkout::co-end-declined'), 'br']], [node('group__checkout::payment')], 14);
  }, 860],
  [async ({ page, shot, section }) => {
    await bare(page);
    await section('Menu Management');
    await page.locator(node('menu::ms-do')).dblclick();
    await page.waitForTimeout(400);
    await shot('review', [[node('menu::ms-do')], [on('review')]], [node('menu::ms-do'), on('review')]);
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await shot('add', [[on('add'), 'tr'], [on('undo')]], [on('undo'), `${on('add')} [role=menu]`]);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /^Notes/ }).click();
    await shot('notes', [[`aside${on('notes')}`]], [`aside${on('notes')}`, 'button[title^="Rules, reminders"]']);
    await page.getByRole('button', { name: 'Close the notes' }).click();
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await shot('more', [['[role=menu][aria-label=More]']], ['[role=menu][aria-label=More]', 'button[aria-label=More]']);
  }],
  [async ({ page, shot, frame }) => {
    await page.getByRole('button', { name: 'Compare' }).click();
    await page.getByText('4 new').waitFor();
    await bare(page);
    const cart = page.getByRole('button', { name: /^Cart & Checkout/ });
    if ((await cart.getAttribute('aria-expanded')) !== 'true') await cart.click(); // a click on an open one would close it
    await page.waitForTimeout(500);
    await page.locator('button[aria-pressed]').filter({ hasText: /^Changed/i }).first().click();
    await page.waitForTimeout(500);
    const map = await page.locator(on('map2')).boundingBox();
    await frame(`${on('map2')} ${node('checkout::co-pay')}`, 170, map.x + map.width * 0.36, map.y + map.height * 0.5);
    await shot('compare', [[on('versions')], [on('changes')], [on('map2')], ['[data-tour=map2] + aside']]);
    await page.getByRole('button', { name: /^After:/ }).click();
    await shot('versions', [[on('versions')]], [on('versions'), '[role=listbox]'], 20);
  }],
];
const wanted = process.argv[3]; // "light" or "dark": only those
await Promise.all(LOOKS.map(async ([look, height]) => {
  for (const scheme of ['light', 'dark']) if (!wanted || wanted === scheme) await canvas(scheme, look, height);
}));
await browser.close();
