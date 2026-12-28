/** Orange boxes with numbers, for the pictures in the docs. Runs in the page: `page.evaluate(drawMarks, [[selector, corner]])`. */
export function drawMarks(list) {
  document.querySelectorAll('.docs-mark').forEach((m) => m.remove());
  list.forEach(([selector, corner = 'tl'], i) => {
    const found = document.querySelector(selector);
    if (!found) throw new Error(`nothing to mark: ${selector}`);
    const r = found.getBoundingClientRect();
    const pad = 4;
    const box = Object.assign(document.createElement('div'), { className: 'docs-mark' });
    const [left, top, right, bottom] = [Math.max(2, r.left - pad), Math.max(2, r.top - pad), Math.min(innerWidth - 2, r.right + pad), Math.min(innerHeight - 2, r.bottom + pad)];
    box.style.cssText = `position:fixed;z-index:9999;pointer-events:none;left:${left}px;top:${top}px;width:${right - left}px;height:${bottom - top}px;border:2px solid #e8590c;border-radius:6px!important`;
    const dot = Object.assign(document.createElement('div'), { textContent: String(i + 1) });
    const x = corner.includes('r') ? 'right:-17px' : 'left:-17px';
    dot.style.cssText = `position:absolute;${corner.includes('b') ? 'bottom' : 'top'}:-16px;${left < 14 ? 'left:4px' : right > innerWidth - 14 ? 'right:4px' : x};${top < 14 ? 'top:4px' : ''};width:22px;height:22px;border-radius:50%!important;background:#e8590c;color:#fff;font:700 13px Inter,system-ui;display:flex;align-items:center;justify-content:center`;
    box.append(dot);
    document.body.append(box);
  });
}
