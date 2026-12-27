/**
 * The pictures of the docs page (packages/web/site/docs/*.png), taken from the real canvas with numbered marks on the parts the
 * text talks about. Run it after the canvas has changed its looks:
 *   npm run build:demo
 *   npm exec -w @cuespec/web -- vite preview --outDir dist-demo --port 7795     (or any static server for that folder)
 *   node tools/demo/docs-shots.mjs http://localhost:7795/
 *   npm run build:demo                                                            (so that the new pictures are in it)
 * Uses the Playwright of the example's tests: run `npm install` in examples/food-delivery/e2e once.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { chromium } = createRequire(join(root, 'examples', 'food-delivery', 'e2e', 'package.json'))('playwright');
const url = process.argv[2] ?? 'http://localhost:7795/';
const out = join(root, 'packages', 'web', 'site', 'docs');
mkdirSync(out, { recursive: true });

const node = (id) => `.react-flow__node[data-id="${id}"]`;
const on = (name) => `[data-tour="${name}"]`;

const browser = await chromium.launch();
async function canvas(look) {
  const context = await browser.newContext({ viewport: { width: 1360, height: 800 }, deviceScaleFactor: 1.5, colorScheme: 'light', reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Skip the tutorial' }).click();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.addStyleTag({ content: '.border-b.bg-muted:has(a[href*="forkful"]){display:none!important}' }); // the website's own line
  const section = async (name) => (await page.getByRole('button', { name: new RegExp(`^${name}`) }).first().click(), await page.waitForTimeout(700));
  /** Take the picture. `marks`: [selector, where the number goes]. `clip`: the part around these selectors. */
  const shot = async (name, marks, clip) => {
    await page.mouse.move(5, 790);
    await page.waitForTimeout(350);
    await page.evaluate((list) => {
      document.querySelectorAll('.docs-mark').forEach((m) => m.remove());
      list.forEach(([selector, corner = 'tl'], i) => {
        const found = typeof selector === 'string' ? document.querySelector(selector) : null;
        if (!found) throw new Error(`nothing to mark: ${selector}`);
        const r = found.getBoundingClientRect();
        const pad = 4;
        const box = Object.assign(document.createElement('div'), { className: 'docs-mark' });
        const [left, top, right, bottom] = [Math.max(2, r.left - pad), Math.max(2, r.top - pad), Math.min(innerWidth - 2, r.right + pad), Math.min(innerHeight - 2, r.bottom + pad)];
        box.style.cssText = `position:fixed;z-index:9999;pointer-events:none;left:${left}px;top:${top}px;width:${right - left}px;height:${bottom - top}px;border:3px solid #e8590c;border-radius:6px!important`;
        const dot = Object.assign(document.createElement('div'), { textContent: String(i + 1) });
        const x = corner.includes('r') ? 'right:-22px' : 'left:-22px';
        dot.style.cssText = `position:absolute;${corner.includes('b') ? 'bottom' : 'top'}:-20px;${left < 14 ? 'left:4px' : right > innerWidth - 14 ? 'right:4px' : x};${top < 14 ? 'top:4px' : ''};width:27px;height:27px;border-radius:50%!important;background:#e8590c;color:#fff;font:700 15px Inter,system-ui;display:flex;align-items:center;justify-content:center`;
        box.append(dot);
        document.body.append(box);
      });
    }, marks);
    let area;
    if (clip) {
      const boxes = await Promise.all(clip.map((s) => page.locator(s).first().boundingBox()));
      const pad = 26;
      const x = Math.max(0, Math.min(...boxes.map((b) => b.x)) - pad);
      const y = Math.max(0, Math.min(...boxes.map((b) => b.y)) - pad);
      area = { x, y, width: Math.min(1360, Math.max(...boxes.map((b) => b.x + b.width)) + pad) - x, height: Math.min(800, Math.max(...boxes.map((b) => b.y + b.height)) + pad) - y };
    }
    await page.screenshot({ path: join(out, `${name}.png`), ...(area ? { clip: area } : {}) });
    await page.evaluate(() => document.querySelectorAll('.docs-mark').forEach((m) => m.remove()));
    console.log('  ', name);
  };
  await look(page, shot, section);
  await context.close();
}

await Promise.all([
  canvas(async (page, shot, section) => {
    await section('Cart & Checkout');
    await page.locator(node('checkout::co-pay')).dblclick();
    await page.waitForTimeout(400);
    await page.evaluate((s) => document.querySelector(s).scrollIntoView({ block: 'end' }), on('roles'));
    await shot('screen', [[on('sections')], [on('map')], [on('roles')], [on('compare'), 'bl']]);
    await page.addStyleTag({ content: '.react-flow__minimap{display:none}' }); // it would cover cards in the close-ups
    await shot('who', [[node('checkout::co-pay')], [on('roles')]], [node('checkout::co-pay'), on('roles')]);
    await page.locator('.react-flow__pane').click({ position: { x: 5, y: 300 } });
    await page.locator('.react-flow__controls-fitview').click();
    await page.waitForTimeout(400);
    await shot('flow', [[node('checkout::co-start')], [node('checkout::co-pay'), 'bl'], [node('checkout::co-end'), 'bl'], [node('checkout::co-end-declined'), 'br']], [node('group__checkout::payment')]);
    await page.getByRole('button', { name: 'All sections' }).click();
    await page.waitForTimeout(900);
    await shot('all', [[on('views'), 'bl'], [on('maps'), 'br']]);
  }),
  canvas(async (page, shot, section) => {
    await section('Menu Management');
    await page.addStyleTag({ content: '.react-flow__minimap{display:none}' });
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
  }),
  canvas(async (page, shot) => {
    await page.getByRole('button', { name: 'Compare' }).click();
    await page.getByText('4 new').waitFor();
    await page.addStyleTag({ content: '.react-flow__minimap{display:none}' });
    await page.getByRole('button', { name: /^Cart & Checkout/ }).click();
    await page.waitForTimeout(500);
    await page.locator('[data-tour=map2] .react-flow__controls-fitview').click();
    await page.waitForTimeout(500);
    await page.locator('button[aria-pressed]').filter({ hasText: /^Changed/i }).first().click();
    await page.waitForTimeout(400);
    await page.locator('[data-tour=map2] .react-flow__controls-fitview').click();
    await page.waitForTimeout(500);
    const card = await page.locator(`${on('map2')} ${node('checkout::co-pay')}`).boundingBox();
    await page.mouse.move(card.x + card.width, card.y);
    for (let i = 0; i < 4 && (await page.locator(`${on('map2')} ${node('checkout::co-pay')}`).boundingBox()).width < 150; i += 1) await page.mouse.wheel(0, -120), await page.waitForTimeout(150);
    await shot('compare', [[on('versions')], [on('changes')], [on('map2')], ['[data-tour=map2] + aside']]);
    await page.getByRole('button', { name: /^After:/ }).click();
    await shot('versions', [[on('versions')]], [on('versions'), '[role=listbox]']);
  }),
]);
await browser.close();

// the page reserves the room of every picture, so that the text doesn't jump while they load
const docs = join(out, '..', 'docs.html');
writeFileSync(
  docs,
  readFileSync(docs, 'utf8').replace(/src="docs\/([\w-]+)\.png" width="[^"]*" height="[^"]*"/g, (_, name) => {
    const png = readFileSync(join(out, `${name}.png`));
    return `src="docs/${name}.png" width="${Math.round(png.readUInt32BE(16) / 1.5)}" height="${Math.round(png.readUInt32BE(20) / 1.5)}"`;
  }),
);
